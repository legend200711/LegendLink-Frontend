package com.legendshangout.app

import androidx.webkit.JavaScriptReplyProxy
import org.json.JSONObject

const val SITE = "https://legend200711.github.io"
const val HOME = "$SITE/LegendLink-Frontend/"

/** The running web app, if there is one. Used on the main thread only. See src/lib/androidApp.ts for the other end. */
object Bridge {
    var page: JavaScriptReplyProxy? = null
    /** The app is on screen, so it shows calls and messages itself. */
    @Volatile var visible = false

    fun send(message: JSONObject): Boolean {
        val to = page ?: return false
        return runCatching { to.postMessage(message.toString()) }.isSuccess
    }

    fun callAction(id: String, action: String) =
        send(JSONObject().put("type", "call-action").put("id", id).put("action", action))
}
