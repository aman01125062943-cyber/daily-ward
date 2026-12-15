package com.ward.daily

import android.annotation.SuppressLint
import android.content.Intent
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONArray

/**
 * غلاف WebView حوالين صفحة الورد اليومي.
 * الصفحة هي مصدر الحقيقة للمواعيد؛ بتنده AndroidBridge.schedule(timesJson) والغلاف بيحوّلها إشعارات.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var web: WebView

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        setContentView(web)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = android.webkit.WebSettings.LOAD_DEFAULT
            allowFileAccess = true
            allowContentAccess = true
            @Suppress("DEPRECATION")
            allowFileAccessFromFileURLs = true
            @Suppress("DEPRECATION")
            allowUniversalAccessFromFileURLs = true
        }
        web.webViewClient = WebViewClient()
        web.addJavascriptInterface(Bridge(), "AndroidBridge")
        Notifications.ensureChannels(this)
        Notifications.askPermission(this)
        open(intent)
    }

    private fun open(intent: Intent?) {
        val incoming = intent?.dataString
        val st = intent?.getStringExtra("state") ?: incoming?.let { u -> Regex("[?&]state=([a-z]+)").find(u)?.groupValues?.get(1) } ?: ""
        val base = BASE
        val extra = when (st) {
            "dark" -> "?theme=dark"
            "light" -> "?theme=light"
            "read" -> "?read=1"
            "search" -> "#/search"
            else -> ""
        }
        val url = when {
            base.startsWith("http") && incoming != null && incoming.startsWith(base) -> incoming
            else -> base + extra
        }
        web.loadUrl(url)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        open(intent)
    }

    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    inner class Bridge {
        /** timesJson: [{"key":"fajr","label":"الفجر","at":<epochMillis>}, ...] */
        @JavascriptInterface
        fun schedule(timesJson: String) {
            try {
                val arr = JSONArray(timesJson)
                Reminders.reschedule(this@MainActivity, arr)
            } catch (_: Throwable) { }
        }

        @JavascriptInterface
        fun requestDndPermission() {
            Notifications.openDndSettings(this@MainActivity)
        }
    }

    companion object {
        /** الجذر بيرجّع نسخة قديمة من الكاش — لازم index.html بالاسم. */
        const val BASE = "file:///android_asset/index.html"
    }
}
