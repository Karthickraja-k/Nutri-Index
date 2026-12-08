const db = require('./database');
const { refundPayment, getSubPayments, getPayment } = require('./razorpay-client');

const REFERRAL_CLAIM_STALE_MS = 10 * 60 * 1000;

// Return true only when Razorpay already recorded a refund tied to this credit.
// This closes the crash window after a refund was sent but before the local
// credit was marked used: a later stale claim will see the provider-side refund
// and will not issue a second one.
const hasReferralRefund = async (paymentId, creditId) => {
  if (!paymentId || !creditId) return false;
  const res = await getPayment(paymentId);
  if (!res || !res.success || !res.payment) return false;
  const refunds = Array.isArray(res.payment.refunds) ? res.payment.refunds : [];
  return refunds.some((r) => {
    const notes = (r && r.notes) || {};
    return String(notes.referral_credit_id || '') === String(creditId);
  });
};

// Awaited (not fire-and-forget) so the webhook is only ACKed after the refund
// side-effect is finished. The credit is claimed atomically first; a replayed
// or concurrent webhook cannot claim it again.
const applyRenewalReferralRefund = async (subscriptionId) => {
  const subRow = await db.getSubscriptionByRazorpayId(subscriptionId);
  const userId = subRow && subRow.data && subRow.data.user_id;
  if (!userId) return { applied: false, reason: 'NO_SUBSCRIBER' };

  const creditRes = await db.findReclaimableCredit(userId, REFERRAL_CLAIM_STALE_MS);
  const credit = creditRes && creditRes.data;
  if (!credit || !credit.id) return { applied: false, reason: 'NO_CREDIT' };

  const claim = await db.claimReferralCredit(credit.id, REFERRAL_CLAIM_STALE_MS);
  if (!claim.claimed) return { applied: false, reason: 'CLAIM_CONFLICT', error: claim.error };

  const claimedCredit = claim.credit || credit;
  try {
    const payRes = await getSubPayments(subscriptionId);
    const payments = (payRes && payRes.payments) || [];
    if (payments.length === 0) {
      await db.releaseReferralCredit(credit.id, 'NO_PAYMENT');
      return { applied: false, reason: 'NO_PAYMENT' };
    }

    const latestPayment = payments[0];
    if (!latestPayment || !latestPayment.id || latestPayment.status !== 'captured') {
      await db.releaseReferralCredit(credit.id, 'PAYMENT_NOT_CAPTURED');
      return { applied: false, reason: 'PAYMENT_NOT_CAPTURED' };
    }

    const chargedPaise = Number(latestPayment.amount) || 0;
    const refundPct = Number(claimedCredit.pct) || 10;
    const refundAmount = Math.round(chargedPaise * refundPct / 100);
    if (chargedPaise <= 0 || refundAmount <= 0) {
      await db.releaseReferralCredit(credit.id, 'ZERO_REFUND');
      return { applied: false, reason: 'ZERO_REFUND' };
    }

    if (await hasReferralRefund(latestPayment.id, credit.id)) {
      await db.markReferralCreditUsed(credit.id, `already_refunded_${latestPayment.id}`);
      console.log(`[Webhook] Referral refund already present at provider: credit=${credit.id}, payment=${latestPayment.id}`);
      return { applied: true, alreadyRefunded: true };
    }

    console.log(`[Webhook] Applying referral credit: user=${userId}, payment=${latestPayment.id}, charged=${chargedPaise}p, refund=${refundAmount}p (${refundPct}%)`);
    const refundRes = await refundPayment(latestPayment.id, refundAmount, {
      reason: 'Referral discount on renewal',
      referral_credit_id: String(credit.id),
      subscription_id: String(subscriptionId)
    });

    if (!refundRes.success) {
      await db.releaseReferralCredit(credit.id, 'REFUND_FAILED');
      console.warn(`[Webhook] Referral refund failed: ${refundRes.error}`);
      return { applied: false, reason: 'REFUND_FAILED', error: refundRes.error };
    }

    await db.markReferralCreditUsed(credit.id, `renewal_refund_${latestPayment.id}`);
    console.log(`[Webhook] Referral refund issued: ${refundRes.refund && refundRes.refund.id}`);
    return { applied: true, refundId: refundRes.refund && refundRes.refund.id };
  } catch (e) {
    // Release the claim so the retry can start from a clean state.
    await db.releaseReferralCredit(credit.id, 'EXCEPTION:' + (e && e.message ? e.message : 'unknown'));
    throw e;
  }
};

// Handle Razorpay webhook events
const handleWebhook = async (event, payload) => {
  console.log(`[Webhook] Received event: ${event}`);

  try {
    if (!payload || !payload.payload) {
      console.warn('[Webhook] Missing payload');
      return { success: false, error: 'Missing payload' };
    }

    // The durable claim in index.js is the audit log: it inserts this exact
    // payload into webhook_logs before any side-effect runs. No second insert.
    switch (event) {
      // Payment captured successfully
      case 'payment.captured': {
        const payment = payload.payload.payment && payload.payload.payment.entity;
        if (!payment) { console.warn('[Webhook] payment.captured: missing payment entity'); break; }
        const { id, order_id, amount, method, status } = payment;
        console.log(`[Webhook] Payment captured: ${id} for order ${order_id}`);

        // Update order status
        await db.updateOrder(order_id, {
          status: 'captured',
          payment_id: id,
          payment_method: method,
          updated_at: new Date().toISOString()
        });

        // Update subscription if linked - only when not already cancelled so a late
        // payment.captured can never resurrect a cancelled subscription.
        await db.updateSubscriptionByOrderId(order_id, {
          status: 'active',
          razorpay_payment_id: id,
          activated_at: new Date().toISOString()
        }, { skipIf: { status: 'cancelled' } });

        break;
      }

      // Payment failed
      case 'payment.failed': {
        const failedPayment = payload.payload.payment && payload.payload.payment.entity;
        if (!failedPayment) { console.warn('[Webhook] payment.failed: missing payment entity'); break; }
        const { id, order_id, error_description } = failedPayment;
        console.log(`[Webhook] Payment failed: ${id} - ${error_description}`);

        await db.updateOrder(order_id, {
          status: 'failed',
          failure_reason: error_description,
          updated_at: new Date().toISOString()
        });

        break;
      }

      // Subscription activated
      case 'subscription.activated': {
        const sub = payload.payload.subscription && payload.payload.subscription.entity;
        if (!sub) { console.warn('[Webhook] subscription.activated: missing subscription entity'); break; }
        const { id, plan_id, current_end } = sub;
        console.log(`[Webhook] Subscription activated: ${id}`);

        await db.updateSubscription(id, {
          status: 'active',
          razorpay_plan_id: plan_id,
          current_end: new Date(current_end * 1000).toISOString(),
          activated_at: new Date().toISOString()
        });

        break;
      }

      // Subscription charged (renewal)
      case 'subscription.charged': {
        const chargedSub = payload.payload.subscription && payload.payload.subscription.entity;
        if (!chargedSub) { console.warn('[Webhook] subscription.charged: missing subscription entity'); break; }
        const { id, plan_id, current_end } = chargedSub;
        console.log(`[Webhook] Subscription charged/renewed: ${id}`);

        const newCurrentEnd = new Date(current_end * 1000).toISOString();
        await db.updateSubscription(id, {
          status: 'active',
          current_end: newCurrentEnd,
          last_renewed_at: new Date().toISOString(),
          end_date: newCurrentEnd
        });
        await db.incRenewalCount(id);

        // === REFERRAL DISCOUNT ON RENEWAL ===
        // Awaited: the webhook is not ACKed until the refund attempt finishes.
        // A replayed event cannot claim the same credit twice.
        const referralResult = await applyRenewalReferralRefund(id);
        if (referralResult && referralResult.error) {
          console.warn('[Webhook] Referral renewal discount could not be completed:', referralResult.error);
        }

        break;
      }

      // Subscription cancelled
      case 'subscription.cancelled': {
        const cancelledSub = payload.payload.subscription && payload.payload.subscription.entity;
        if (!cancelledSub) { console.warn('[Webhook] subscription.cancelled: missing subscription entity'); break; }
        const { id } = cancelledSub;
        console.log(`[Webhook] Subscription cancelled: ${id}`);

        await db.updateSubscription(id, {
          status: 'cancelled',
          cancelled_at: new Date().toISOString()
        });

        break;
      }

      // Subscription paused
      case 'subscription.paused': {
        const pausedSub = payload.payload.subscription && payload.payload.subscription.entity;
        if (!pausedSub) { console.warn('[Webhook] subscription.paused: missing subscription entity'); break; }
        const { id } = pausedSub;
        console.log(`[Webhook] Subscription paused: ${id}`);

        await db.updateSubscription(id, {
          status: 'paused',
          paused_at: new Date().toISOString()
        });

        break;
      }

      // Subscription updated
      case 'subscription.updated': {
        const updatedSub = payload.payload.subscription && payload.payload.subscription.entity;
        if (!updatedSub) { console.warn('[Webhook] subscription.updated: missing subscription entity'); break; }
        const { id, plan_id, current_end, status } = updatedSub;
        console.log(`[Webhook] Subscription updated: ${id}`);

        await db.updateSubscription(id, {
          razorpay_plan_id: plan_id,
          current_end: new Date(current_end * 1000).toISOString(),
          status: status,
          updated_at: new Date().toISOString()
        });

        break;
      }

      // Order paid
      case 'order.paid': {
        const paidOrder = payload.payload.order && payload.payload.order.entity;
        if (!paidOrder) { console.warn('[Webhook] order.paid: missing order entity'); break; }
        const { id } = paidOrder;
        console.log(`[Webhook] Order paid: ${id}`);

        // Note: the captured amount is stored at verify time from the Razorpay
        // payment entity. The orders table has no amount_paid/paid_at columns, so
        // only the status flip and payment_id (if present on the entity) are written.
        const paidPaymentId = (paidOrder && paidOrder.payment_id) || null;
        await db.updateOrder(id, {
          status: 'paid',
          ...(paidPaymentId ? { payment_id: paidPaymentId } : {}),
          updated_at: new Date().toISOString()
        });

        break;
      }

      default:
        console.log(`[Webhook] Unhandled event: ${event}`);
    }

    return { success: true };
  } catch (error) {
    console.error(`[Webhook] Error handling ${event}:`, error);
    return { success: false, error: error.message };
  }
};

module.exports = { handleWebhook };
