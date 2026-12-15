# Kateb Android R8 / ProGuard rules
# Keeps Capacitor plugins, CafeBazaar AIDL billing, DownloadsPlugin, SMS User Consent, and Firebase Messaging intact
# while shrinking unused DEX classes & resources for faster APK installation.

-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Keep all Kateb native classes & Capacitor plugins
-keep class com.kateb.app.** { *; }

# Keep Capacitor bridge, plugins, and @PluginMethod annotated methods
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
    @android.webkit.JavascriptInterface <methods>;
}

# Keep CafeBazaar In-App Billing AIDL Binder interface
-keep class com.android.vending.billing.** { *; }
-keep interface com.android.vending.billing.** { *; }

# Keep Google SMS User Consent API & Play Services
-keep class com.google.android.gms.auth.api.phone.** { *; }
-dontwarn com.google.android.gms.**

# Keep Firebase Messaging, WorkManager & SplashScreen compat
-keep class com.google.firebase.** { *; }
-keep class androidx.core.splashscreen.** { *; }
-keep class androidx.work.** { *; }
-keep class * extends androidx.work.Worker { public <init>(android.content.Context, androidx.work.WorkerParameters); }
-dontwarn com.google.firebase.**

# Keep Cordova compatibility classes if present
-keep class org.apache.cordova.** { *; }
-dontwarn org.apache.cordova.**
