# NutriIndex release rules.
# minifyEnabled/shrinkResources are on for the Play technical-quality bar
# (R8 coverage required from February 2027). Capacitor and the WebView JS
# bridge must survive shrinking or the app white-screens on launch.

# Capacitor core + plugin bridge. The JS side calls these by exact class and
# method name through nativePromise/nativeCallback, so renaming breaks it.
-keep class com.getcapacitor.** { *; }
-keep class io.ionic.** { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod public *;
    @com.getcapacitor.annotation.CapacitorPlugin public *;
}
-keep class com.nutriindex.app.** { *; }

# Cordova compatibility layer used by some plugins.
-keep class org.apache.cordova.** { *; }

# Keep line numbers so crash reports stay symbolicable.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# JavascriptInterface methods are invoked by name from the WebView.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface public *;
}

# Enum values referenced from JSON/serialization.
-keepclassmembers enum * {
    public static **[] values();
    public static ** valueOf(java.lang.String);
}

# Supabase / OkHttp / Gson internals used reflectively.
-dontwarn org.slf4j.**
-dontwarn okhttp3.**
-dontwarn okio.**
-keep class com.google.gson.** { *; }

# Google Play Billing (v78.122). The AAR ships consumer rules, but the Capacitor
# bridge invokes BillingClient reflectively through PlayBillingPlugin, so keep
# the public API surface and Play Billing's own keep rules explicitly.
-keep class com.android.billingclient.** { *; }
-dontwarn com.android.billingclient.**
