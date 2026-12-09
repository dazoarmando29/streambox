# StreamBox Native - R8 rules (§22 build optimization).
# The app talks to WebView JS through @JavascriptInterface and strings;
# keep the bridge + reflection-touched surfaces safe under minification.

# The SB_HOOK bridge: JS calls Android.event(...) by class+method name.
-keepclassmembers class com.streambox.nativeapp.ui.PlayerScreenKt$* {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.streambox.nativeapp.BuildConfig { *; }

# org.json is platform-provided on Android (never shrunk); OkHttp/Coil ship
# their own consumer rules. Compose is fully compile-time wired.
-dontwarn org.json.**
-keep class kotlin.Metadata { *; }
