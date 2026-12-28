package com.legendshangout.app

import android.os.Handler
import android.os.Looper
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject

/** Calls and messages from the push Worker (workers/push), also while the app is closed. */
class PushService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        val d = message.data
        Alerts.channels(this)
        d["closes"]?.takeIf { it.startsWith("call:") }?.let { Alerts.stopRinging(this, it.removePrefix("call:"), true) }
        val tag = d["tag"] ?: return
        val title = d["title"] ?: return
        if (d["ringing"] == "true") Alerts.ring(this, tag.removePrefix("call:"), title, d["body"].orEmpty())
        else Alerts.message(this, title, d["body"].orEmpty(), tag, d["route"] ?: "/messages")
    }

    override fun onNewToken(token: String) {
        // A running app registers it now; a closed one does when it next opens.
        Handler(Looper.getMainLooper()).post { Bridge.send(JSONObject().put("type", "token").put("token", token)) }
    }
}
