package com.nutriindex.app;

import android.app.Activity;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryProductDetailsResult;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesResponseListener;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryPurchasesParams;

import org.json.JSONException;

import java.util.ArrayList;
import java.util.List;

/**
 * v78.122: Google Play Billing bridge for NutriIndex.
 *
 * Digital goods (subscriptions) sold inside the Android app MUST go through
 * Google Play Billing (Play policy). This plugin wraps BillingClient 8.3.0:
 *   - initialize(): connect to the Play billing service
 *   - queryProducts(): read the Play-hosted product catalogue (prices)
 *   - purchase(): launch the Play purchase sheet for a subscription product
 *   - acknowledge(): acknowledge a verified purchase (Google requires this)
 *   - queryOwned(): list owned subscriptions (restore-purchases path)
 *
 * Entitlement is NEVER granted here. The client only relays the purchaseToken
 * to the backend, which verifies it against the Google Play Developer API.
 */
@CapacitorPlugin(name = "PlayBilling")
public class PlayBillingPlugin extends Plugin implements PurchasesUpdatedListener {

    private static final String TAG = "PlayBilling";
    private static final String PRODUCT_TYPE_SUBS = BillingClient.ProductType.SUBS;

    private BillingClient billingClient;
    private PluginCall pendingPurchaseCall;
    private String pendingProductId;
    private boolean connecting = false;
    private final List<PendingReady> readyQueue = new ArrayList<>();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private static class PendingReady {
        final PluginCall call;
        final Runnable action;
        PendingReady(PluginCall call, Runnable action) {
            this.call = call;
            this.action = action;
        }
    }

    private void ensureClient() {
        if (billingClient != null) return;
        Context ctx = getContext();
        billingClient = BillingClient.newBuilder(ctx)
                .setListener(this)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .build();
    }

    /** Resolve a call with a uniform { ok:false } failure shape. */
    private void fail(PluginCall call, String message) {
        if (call == null) return;
        JSObject ret = new JSObject();
        ret.put("ok", false);
        ret.put("message", message == null ? "Billing unavailable" : message);
        call.resolve(ret);
    }

    private void failCode(PluginCall call, BillingResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        ret.put("ok", false);
        ret.put("responseCode", result == null ? -1 : result.getResponseCode());
        ret.put("message", result == null ? "Billing unavailable" :
                (result.getDebugMessage() == null || result.getDebugMessage().isEmpty())
                        ? "Google Play billing error " + result.getResponseCode()
                        : result.getDebugMessage());
        call.resolve(ret);
    }

    /**
     * Run {@code action} once the billing service is ready. Queues concurrent
     * callers and performs a single connection attempt (BillingClient throws if
     * startConnection is called while connecting).
     */
    private void runWhenReady(PluginCall call, Runnable action) {
        ensureClient();
        if (billingClient.isReady()) {
            action.run();
            return;
        }
        readyQueue.add(new PendingReady(call, action));
        if (connecting) return;
        connecting = true;
        mainHandler.post(() -> {
            try {
                billingClient.startConnection(new BillingClientStateListener() {
                    @Override
                    public void onBillingSetupFinished(BillingResult result) {
                        connecting = false;
                        boolean ok = result != null
                                && result.getResponseCode() == BillingClient.BillingResponseCode.OK
                                && billingClient.isReady();
                        List<PendingReady> queue = new ArrayList<>(readyQueue);
                        readyQueue.clear();
                        for (PendingReady p : queue) {
                            if (ok) p.action.run();
                            else failCode(p.call, result);
                        }
                    }

                    @Override
                    public void onBillingServiceDisconnected() {
                        connecting = false;
                        List<PendingReady> queue = new ArrayList<>(readyQueue);
                        readyQueue.clear();
                        for (PendingReady p : queue) {
                            fail(p.call, "Google Play billing disconnected");
                        }
                    }
                });
            } catch (Exception e) {
                connecting = false;
                Log.w(TAG, "startConnection failed", e);
                List<PendingReady> queue = new ArrayList<>(readyQueue);
                readyQueue.clear();
                for (PendingReady p : queue) {
                    fail(p.call, "Google Play billing unavailable on this device");
                }
            }
        });
    }

    @PluginMethod
    public void initialize(PluginCall call) {
        runWhenReady(call, () -> {
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("ready", billingClient.isReady());
            call.resolve(ret);
        });
    }

    /** Query the Play-hosted catalogue for the given subscription product ids. */
    @PluginMethod
    public void queryProducts(PluginCall call) {
        JSArray ids = call.getArray("productIds");
        if (ids == null || ids.length() == 0) {
            fail(call, "Missing productIds");
            return;
        }
        List<QueryProductDetailsParams.Product> productList = new ArrayList<>();
        try {
            for (int i = 0; i < ids.length(); i++) {
                String pid = ids.getString(i);
                if (pid == null || pid.isEmpty()) continue;
                productList.add(QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(pid)
                        .setProductType(PRODUCT_TYPE_SUBS)
                        .build());
            }
        } catch (JSONException e) {
            fail(call, "Invalid productIds");
            return;
        }
        if (productList.isEmpty()) {
            fail(call, "Missing productIds");
            return;
        }
        runWhenReady(call, () -> {
            QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
                    .setProductList(productList)
                    .build();
            billingClient.queryProductDetailsAsync(params, (result, queryResult) -> {
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    failCode(call, result);
                    return;
                }
                JSObject ret = new JSObject();
                ret.put("ok", true);
                JSArray out = new JSArray();
                List<ProductDetails> details = queryResult == null ? null : queryResult.getProductDetailsList();
                if (details != null) {
                    for (ProductDetails pd : details) {
                        JSObject item = new JSObject();
                        item.put("productId", pd.getProductId());
                        item.put("name", pd.getName());
                        item.put("title", pd.getTitle());
                        try {
                            if (pd.getSubscriptionOfferDetails() != null && !pd.getSubscriptionOfferDetails().isEmpty()
                                    && pd.getSubscriptionOfferDetails().get(0).getPricingPhases() != null
                                    && pd.getSubscriptionOfferDetails().get(0).getPricingPhases().getPricingPhaseList() != null
                                    && !pd.getSubscriptionOfferDetails().get(0).getPricingPhases().getPricingPhaseList().isEmpty()) {
                                item.put("formattedPrice",
                                        pd.getSubscriptionOfferDetails().get(0).getPricingPhases().getPricingPhaseList().get(0).getFormattedPrice());
                            }
                        } catch (Exception ignore) { /* price is optional */ }
                        out.put(item);
                    }
                }
                ret.put("products", out);
                call.resolve(ret);
            });
        });
    }

    /**
     * Launch the Play purchase sheet. The result is delivered asynchronously in
     * {@link #onPurchasesUpdated(BillingResult, List)}.
     */
    @PluginMethod
    public void purchase(PluginCall call) {
        String productId = call.getString("productId");
        if (productId == null || productId.isEmpty()) {
            fail(call, "Missing productId");
            return;
        }
        if (pendingPurchaseCall != null) {
            fail(call, "Another purchase is already in progress");
            return;
        }
        runWhenReady(call, () -> {
            QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
                    .setProductList(java.util.Collections.singletonList(
                            QueryProductDetailsParams.Product.newBuilder()
                                    .setProductId(productId)
                                    .setProductType(PRODUCT_TYPE_SUBS)
                                    .build()))
                    .build();
            billingClient.queryProductDetailsAsync(params, (result, queryResult) -> {
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    failCode(call, result);
                    return;
                }
                List<ProductDetails> details = queryResult == null ? null : queryResult.getProductDetailsList();
                if (details == null || details.isEmpty()) {
                    fail(call, "Product not found on Google Play: " + productId);
                    return;
                }
                ProductDetails pd = details.get(0);
                String offerToken = null;
                try {
                    if (pd.getSubscriptionOfferDetails() != null && !pd.getSubscriptionOfferDetails().isEmpty()) {
                        offerToken = pd.getSubscriptionOfferDetails().get(0).getOfferToken();
                    }
                } catch (Exception ignore) { /* offerToken optional for base plans */ }

                BillingFlowParams.ProductDetailsParams.Builder pdp =
                        BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(pd);
                if (offerToken != null && !offerToken.isEmpty()) {
                    pdp.setOfferToken(offerToken);
                }
                BillingFlowParams flowParams = BillingFlowParams.newBuilder()
                        .setProductDetailsParamsList(java.util.Collections.singletonList(pdp.build()))
                        .build();

                Activity activity = getActivity();
                if (activity == null) {
                    fail(call, "No active activity to launch billing flow");
                    return;
                }
                pendingPurchaseCall = call;
                pendingProductId = productId;
                mainHandler.post(() -> {
                    BillingResult lr = billingClient.launchBillingFlow(activity, flowParams);
                    if (lr.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                        pendingPurchaseCall = null;
                        pendingProductId = null;
                        failCode(call, lr);
                    }
                });
            });
        });
    }

    /** Acknowledge a purchase AFTER the backend verified it. */
    @PluginMethod
    public void acknowledge(PluginCall call) {
        String token = call.getString("purchaseToken");
        if (token == null || token.isEmpty()) {
            fail(call, "Missing purchaseToken");
            return;
        }
        runWhenReady(call, () -> {
            AcknowledgePurchaseParams params = AcknowledgePurchaseParams.newBuilder()
                    .setPurchaseToken(token)
                    .build();
            billingClient.acknowledgePurchase(params, (result) -> {
                JSObject ret = new JSObject();
                boolean ok = result.getResponseCode() == BillingClient.BillingResponseCode.OK;
                ret.put("ok", ok);
                if (!ok) {
                    ret.put("responseCode", result.getResponseCode());
                    ret.put("message", result.getDebugMessage());
                }
                call.resolve(ret);
            });
        });
    }

    /** List owned subscription purchases (restore-purchases path). */
    @PluginMethod
    public void queryOwned(PluginCall call) {
        runWhenReady(call, () -> {
            QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
                    .setProductType(PRODUCT_TYPE_SUBS)
                    .build();
            billingClient.queryPurchasesAsync(params, (PurchasesResponseListener) (result, purchases) -> {
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    failCode(call, result);
                    return;
                }
                JSObject ret = new JSObject();
                ret.put("ok", true);
                JSArray out = new JSArray();
                if (purchases != null) {
                    for (Purchase p : purchases) {
                        if (p == null) continue;
                        JSObject item = new JSObject();
                        item.put("purchaseToken", p.getPurchaseToken());
                        item.put("orderId", p.getOrderId() == null ? "" : p.getOrderId());
                        item.put("purchaseState", p.getPurchaseState());
                        item.put("acknowledged", p.isAcknowledged());
                        item.put("autoRenewing", p.isAutoRenewing());
                        List<String> prods = p.getProducts();
                        item.put("productId", (prods == null || prods.isEmpty()) ? "" : prods.get(0));
                        out.put(item);
                    }
                }
                ret.put("purchases", out);
                call.resolve(ret);
            });
        });
    }

    /** PurchasesUpdatedListener: resolves the in-flight purchase call. */
    @Override
    public void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        PluginCall call = pendingPurchaseCall;
        if (call == null) return;

        int code = result == null ? BillingClient.BillingResponseCode.ERROR : result.getResponseCode();

        if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            pendingPurchaseCall = null;
            pendingProductId = null;
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("canceled", true);
            call.resolve(ret);
            return;
        }

        if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            // Return the already-owned purchase so the client can verify + restore.
            pendingPurchaseCall = null;
            String pid = pendingProductId;
            pendingProductId = null;
            QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
                    .setProductType(PRODUCT_TYPE_SUBS)
                    .build();
            billingClient.queryPurchasesAsync(params, (PurchasesResponseListener) (qres, owned) -> {
                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("alreadyOwned", true);
                JSArray out = new JSArray();
                if (owned != null) {
                    for (Purchase p : owned) {
                        if (p == null) continue;
                        List<String> prods = p.getProducts();
                        String pPid = (prods == null || prods.isEmpty()) ? "" : prods.get(0);
                        if (pid != null && !pid.isEmpty() && !pid.equals(pPid)) continue;
                        JSObject item = new JSObject();
                        item.put("purchaseToken", p.getPurchaseToken());
                        item.put("productId", pPid);
                        item.put("orderId", p.getOrderId() == null ? "" : p.getOrderId());
                        item.put("acknowledged", p.isAcknowledged());
                        out.put(item);
                    }
                }
                ret.put("purchases", out);
                call.resolve(ret);
            });
            return;
        }

        if (code != BillingClient.BillingResponseCode.OK) {
            pendingPurchaseCall = null;
            pendingProductId = null;
            failCode(call, result);
            return;
        }

        if (purchases == null || purchases.isEmpty()) {
            pendingPurchaseCall = null;
            pendingProductId = null;
            fail(call, "No purchase returned");
            return;
        }

        for (Purchase p : purchases) {
            if (p == null) continue;
            List<String> prods = p.getProducts();
            String pPid = (prods == null || prods.isEmpty()) ? "" : prods.get(0);
            if (pendingProductId != null && !pendingProductId.isEmpty() && !pendingProductId.equals(pPid)) continue;

            if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                pendingPurchaseCall = null;
                pendingProductId = null;
                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("purchaseToken", p.getPurchaseToken());
                ret.put("productId", pPid);
                ret.put("orderId", p.getOrderId() == null ? "" : p.getOrderId());
                ret.put("acknowledged", p.isAcknowledged());
                ret.put("autoRenewing", p.isAutoRenewing());
                call.resolve(ret);
                return;
            }
            if (p.getPurchaseState() == Purchase.PurchaseState.PENDING) {
                pendingPurchaseCall = null;
                pendingProductId = null;
                JSObject ret = new JSObject();
                ret.put("ok", false);
                ret.put("pending", true);
                ret.put("message", "Purchase is pending confirmation");
                call.resolve(ret);
                return;
            }
        }

        pendingPurchaseCall = null;
        pendingProductId = null;
        fail(call, "Purchase not completed");
    }

    @Override
    protected void handleOnDestroy() {
        try {
            if (billingClient != null) {
                billingClient.endConnection();
            }
        } catch (Exception ignore) { /* best effort */ }
        billingClient = null;
        super.handleOnDestroy();
    }
}
