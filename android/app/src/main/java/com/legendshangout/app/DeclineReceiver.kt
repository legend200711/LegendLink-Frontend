package com.legendshangout.app

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.webkit.WebView

/** Declines without opening the app. */
class DeclineReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra("id") ?: return
        Alerts.stopRinging(context, id, true)
        if (Bridge.callAction(id, "decline")) return
        // Only the signed-in web app may change the call, so load it out of sight for a moment to tell the caller.
        val pending = goAsync()
        val web = quietPage(context.applicationContext, id)
        val main = Handler(Looper.getMainLooper())
        main.postDelayed({ pending.finish() }, 9_000) // the longest Android allows
        main.postDelayed({ web.destroy() }, 25_000)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun quietPage(c: Context, id: String) = WebView(c).apply {
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        loadUrl(MainActivity.address(id, "decline", "/calls"))
    }
}
