const Razorpay = require('razorpay');

if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
  console.warn('WARNING: RAZORPAY_KEY_ID and/or RAZORPAY_KEY_SECRET not set - payment operations will fail');
}

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET
});

// Create a new order
const createOrder = async (amount, currency, receipt, notes) => {
  try {
    const order = await razorpay.orders.create({
      amount,
      currency: currency || 'INR',
      receipt: receipt || `nutri_${Date.now()}`,
      notes: notes || {}
    });
    return { success: true, order };
  } catch (error) {
    console.error('Razorpay order creation failed:', error);
    return { success: false, error: error.message };
  }
};

// Create a subscription plan on Razorpay
const createPlan = async (planId, amount, currency, interval, name) => {
  try {
    const plan = await razorpay.plans.create({
      id: planId,
      item: {
        name,
        amount,
        currency: currency || 'INR',
        interval,
        interval_count: 1
      }
    });
    return { success: true, plan };
  } catch (error) {
    console.error('Razorpay plan creation failed:', error);
    return { success: false, error: error.message };
  }
};

// Create a subscription
const createSubscription = async (planId, customerId, totalCount) => {
  try {
    const subscription = await razorpay.subscriptions.create({
      plan_id: planId,
      customer_id: customerId,
      total_count: totalCount,
      notify: { sms: true, email: true },
      notes: { platform: 'nutri_index' }
    });
    return { success: true, subscription };
  } catch (error) {
    console.error('Razorpay subscription creation failed:', error);
    return { success: false, error: error.message };
  }
};

// Create a customer
const createCustomer = async (name, email, contact) => {
  try {
    const customer = await razorpay.customers.create({ name, email, contact });
    return { success: true, customer };
  } catch (error) {
    console.error('Razorpay customer creation failed:', error);
    return { success: false, error: error.message };
  }
};

// Verify payment signature (timing-safe to prevent side-channel attacks)
const verifyPaymentSignature = (orderId, paymentId, signature) => {
  try {
    const crypto = require('crypto');
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
    const expected = Buffer.from(expectedSignature, 'hex');
    const actual = Buffer.from(String(signature || ''), 'hex');
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch (error) {
    console.error('Payment verification failed:', error);
    return false;
  }
};

// Verify webhook signature (timing-safe to prevent side-channel attacks).
// `body` is already the raw request string (razorpay signs the exact raw payload).
// Never re-stringify: HMAC must be computed over the identical bytes Razorpay signed.
const verifyWebhookSignature = (body, signature) => {
  try {
    const crypto = require('crypto');
    const raw = String(body);
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(raw)
      .digest('hex');
    const expected = Buffer.from(expectedSignature, 'hex');
    const actual = Buffer.from(String(signature || ''), 'hex');
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch (error) {
    console.error('Webhook verification failed:', error);
    return false;
  }
};

// Fetch payment details
const getPayment = async (paymentId) => {
  try {
    const payment = await razorpay.payments.fetch(paymentId);
    return { success: true, payment };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

// Fetch subscription details
const getSubscription = async (subscriptionId) => {
  try {
    const subscription = await razorpay.subscriptions.fetch(subscriptionId);
    return { success: true, subscription };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

// Fetch an order back from Razorpay (authoritative source for the notes we stored
// at creation time, e.g. the used referral code and the target plan).
const fetchOrder = async (orderId) => {
  try {
    const order = await razorpay.orders.fetch(orderId);
    return { success: true, order };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

// Cancel subscription
const cancelSubscription = async (subscriptionId, cancelAtCycleEnd) => {
  try {
    const result = await razorpay.subscriptions.cancel(subscriptionId, {
      cancel_at_cycle_end: cancelAtCycleEnd || 0
    });
    return { success: true, result };
  } catch (error) {
    const desc = (error && error.error && (error.error.description || error.error.reason)) || error.message || 'Razorpay error';
    return { success: false, error: String(desc), statusCode: error && error.statusCode };
  }
};

// Issue a partial refund for a payment (amount in paise)
const refundPayment = async (paymentId, amountPaise, notes) => {
  try {
    const refund = await razorpay.payments.refund(paymentId, {
      amount: amountPaise,
      notes: notes || { reason: 'Referral discount on renewal' }
    });
    return { success: true, refund };
  } catch (error) {
    const desc = (error && error.error && (error.error.description || error.error.reason)) || error.message || 'Refund failed';
    console.error('Razorpay refund failed:', desc);
    return { success: false, error: String(desc) };
  }
};

// Fetch payments for a subscription (latest payment ID for renewal refunds)
const getSubPayments = async (subscriptionId) => {
  try {
    const payments = await razorpay.subscriptions.fetchPayments(subscriptionId, { count: 1 });
    const list = payments && payments.items ? payments.items : [];
    return { success: true, payments: list };
  } catch (error) {
    return { success: false, error: error.message, payments: [] };
  }
};

module.exports = {
  razorpay,
  createOrder,
  createPlan,
  createSubscription,
  createCustomer,
  verifyPaymentSignature,
  verifyWebhookSignature,
  getPayment,
  getSubscription,
  fetchOrder,
  cancelSubscription,
  refundPayment,
  getSubPayments
};
