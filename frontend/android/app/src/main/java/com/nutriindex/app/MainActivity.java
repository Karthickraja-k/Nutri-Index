package com.nutriindex.app;

import android.content.pm.ApplicationInfo;
import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // v78.122: manual plugin registration (this project does not generate
        // capacitor.plugins.json). Must run BEFORE super.onCreate so the bridge
        // builder includes PlayBilling when the WebView bridge is created.
        registerPlugin(PlayBillingPlugin.class);
        super.onCreate(savedInstanceState);
        // SECURITY (v78.116): WebView remote debugging exposes the entire
        // authenticated WebView (including the Supabase session in localStorage)
        // over adb / chrome://inspect. It must NEVER be enabled in a release
        // build. Enable it only for debuggable (debug) builds so local E2E
        // testing still works without shipping the attack surface.
        // FLAG_DEBUGGABLE is read from the manifest, so no generated BuildConfig
        // class is required (this module does not emit one).
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
    }
}
