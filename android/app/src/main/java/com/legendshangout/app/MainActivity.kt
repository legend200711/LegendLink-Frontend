package com.legendshangout.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.KeyguardManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject

/** Legends Hangout itself: the live web app, plus what only an installed app can do. */
class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private lateinit var cover: TextView
    private val main = Handler(Looper.getMainLooper())
    private val prefs by lazy { getSharedPreferences("app", MODE_PRIVATE) }
    private var token: String? = null
    private var overLock = false
    private var askedForCall: PermissionRequest? = null
    private var pickingFile: ValueCallback<Array<Uri>>? = null

    private val filePicker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        pickingFile?.onReceiveValue(pickedFiles(result.resultCode, result.data))
        pickingFile = null
    }

    private val callPermissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        askedForCall?.let(::grantWhatIsAllowed)
        askedForCall = null
    }

    private val setupPermissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        prefs.edit().putBoolean("asked", true).apply()
        tellState()
        if (Alerts.enabled(this) && !Alerts.fullScreenAllowed(this)) openFullScreenSettings()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Alerts.channels(this)
        web = WebView(this)
        cover = TextView(this).apply {
            setBackgroundColor(ContextCompat.getColor(context, R.color.night)); setTextColor(Color.WHITE)
            textSize = 20f; gravity = Gravity.CENTER; isClickable = true; visibility = View.GONE
        }
        val fill = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        val root = FrameLayout(this).apply { addView(web, fill); addView(cover, fill) }
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val i = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(i.left, i.top, i.right, i.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)
        setUpPage()
        onBackPressedDispatcher.addCallback(this) { if (web.canGoBack() && !overLock) web.goBack() else moveTaskToBack(true) }
        if (FirebaseApp.getApps(this).isNotEmpty()) {
            FirebaseMessaging.getInstance().token.addOnSuccessListener { token = it; tellState() }
        }
        val answer = answering(intent)
        web.loadUrl(if (answer != null) address(answer, "answer", "/calls") else "$HOME#${route(intent) ?: "/messages"}")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val answer = answering(intent)
        val route = route(intent)
        when {
            answer != null -> if (!Bridge.callAction(answer, "answer")) web.loadUrl(address(answer, "answer", "/calls"))
            route != null -> if (!Bridge.send(JSONObject().put("type", "open-route").put("route", route))) web.loadUrl("$HOME#$route")
        }
    }

    override fun onStart() { super.onStart(); Bridge.visible = true }
    override fun onResume() {
        super.onResume()
        if (overLock && !getSystemService(KeyguardManager::class.java).isKeyguardLocked) showOverLock(false) // unlocked during the call
        tellState()
    }
    override fun onStop() { Bridge.visible = false; super.onStop() }

    override fun onDestroy() {
        main.removeCallbacksAndMessages(null)
        Bridge.page = null
        CallService.stop(this)
        web.destroy()
        super.onDestroy()
    }

    // ─── Calls over the lock screen ───────────────────────────────────────────

    private fun answering(intent: Intent): String? {
        val id = intent.getStringExtra("answer") ?: return null
        intent.removeExtra("answer")
        Alerts.stopRinging(this, id, true)
        // Chats stay covered until the call itself is on screen: the phone may still be locked.
        cover.text = "Connecting…"
        cover.visibility = View.VISIBLE
        if (getSystemService(KeyguardManager::class.java).isKeyguardLocked) showOverLock(true)
        main.postDelayed(giveUp, 25_000)
        return id
    }

    private val giveUp = Runnable { leaveLock(); cover.visibility = View.GONE }

    private fun showOverLock(on: Boolean) {
        overLock = on
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) { setShowWhenLocked(on); setTurnScreenOn(on) }
        else {
            @Suppress("DEPRECATION")
            val flags = android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            if (on) window.addFlags(flags) else window.clearFlags(flags)
        }
    }

    /** Back to the lock screen, without showing any chats first. */
    private fun leaveLock() {
        if (!overLock) return
        val locked = getSystemService(KeyguardManager::class.java).isKeyguardLocked
        showOverLock(false)
        tellState()
        if (locked) moveTaskToBack(true)
    }

    private fun onCall(on: Boolean, name: String) {
        main.removeCallbacks(giveUp)
        if (on) {
            CallService.start(this, name)
            tellState()
            cover.visibility = View.GONE
        } else {
            CallService.stop(this)
            if (overLock) {
                cover.text = "Call ended"
                cover.visibility = View.VISIBLE
                leaveLock()
                main.postDelayed({ cover.visibility = View.GONE }, 1_500)
            } else cover.visibility = View.GONE
        }
    }

    // ─── The web app ──────────────────────────────────────────────────────────

    @SuppressLint("SetJavaScriptEnabled")
    private fun setUpPage() {
        web.setBackgroundColor(ContextCompat.getColor(this, R.color.night))
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false // the other person's voice must start by itself
            allowFileAccess = false
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "LegendsAndroid", setOf(SITE)) { _, message, _, isMainFrame, reply ->
                if (isMainFrame) {
                    Bridge.page = reply
                    message.data?.let { runCatching { hear(JSONObject(it)) } }
                }
            }
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.toString().startsWith(HOME)) return false
                if (request.url.scheme in listOf("https", "http", "mailto", "tel")) {
                    try { startActivity(Intent(Intent.ACTION_VIEW, request.url)) } catch (e: ActivityNotFoundException) { /* nothing opens it */ }
                }
                return true
            }

            override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) { Bridge.page = null }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (!request.isForMainFrame) return
                cover.text = "Can’t reach Legends Hangout.\nCheck your internet, then tap to try again."
                cover.visibility = View.VISIBLE
                cover.setOnClickListener { cover.setOnClickListener(null); cover.visibility = View.GONE; web.loadUrl(HOME) }
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { recreate(); return true }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                if (request.origin.toString().trimEnd('/') != SITE) return request.deny()
                val needed = request.resources.mapNotNull(::permissionFor).filterNot(::has)
                if (needed.isEmpty()) grantWhatIsAllowed(request)
                else { askedForCall?.deny(); askedForCall = request; callPermissions.launch(needed.toTypedArray()) }
            }

            override fun onShowFileChooser(view: WebView, done: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                pickingFile?.onReceiveValue(null)
                pickingFile = done
                val types = params.acceptTypes.filter { it.contains('/') }
                val pick = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(types.singleOrNull() ?: "*/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
                if (types.size > 1) pick.putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
                return try { filePicker.launch(pick); true } catch (e: ActivityNotFoundException) { pickingFile = null; false }
            }
        }
    }

    private fun pickedFiles(code: Int, data: Intent?): Array<Uri>? {
        if (code != RESULT_OK || data == null) return null
        val several = data.clipData ?: return data.data?.let { arrayOf(it) }
        return Array(several.itemCount) { several.getItemAt(it).uri }
    }

    private fun has(permission: String) = ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

    private fun permissionFor(resource: String) = when (resource) {
        PermissionRequest.RESOURCE_AUDIO_CAPTURE -> Manifest.permission.RECORD_AUDIO
        PermissionRequest.RESOURCE_VIDEO_CAPTURE -> Manifest.permission.CAMERA
        else -> null
    }

    private fun grantWhatIsAllowed(request: PermissionRequest) {
        val allowed = request.resources.filter { r -> permissionFor(r)?.let(::has) == true }
        if (allowed.isEmpty()) request.deny() else request.grant(allowed.toTypedArray())
    }

    private fun hear(m: JSONObject) {
        val alert = m.optJSONObject("alert")
        when (m.optString("type")) {
            "hello" -> tellState()
            "ask" -> ask()
            "ask-full-screen" -> openFullScreenSettings()
            "ring" -> alert?.let { Alerts.ring(this, it.getString("tag").removePrefix("call:"), it.getString("title"), it.getString("body")) }
            "stop-ringing" -> Alerts.stopRinging(this, m.getString("tag").removePrefix("call:"), false)
            "show" -> alert?.let { Alerts.message(this, it.getString("title"), it.getString("body"), it.getString("tag"), it.optString("route", "/messages")) }
            "clear" -> Alerts.clear(this, m.getString("tag"))
            "call" -> onCall(m.getBoolean("on"), m.optString("name", "Legends Hangout"))
        }
    }

    private fun ask() {
        // Asked together, so the first call can be answered straight from the lock screen.
        val wanted = listOf(Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA) +
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) listOf(Manifest.permission.POST_NOTIFICATIONS) else emptyList()
        if (prefs.getBoolean("asked", false) && !Alerts.enabled(this)) {
            startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
        } else setupPermissions.launch(wanted.toTypedArray())
    }

    private fun openFullScreenSettings() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return
        runCatching { startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.fromParts("package", packageName, null))) }
    }

    private fun tellState() {
        Bridge.send(JSONObject().put("type", "state")
            .put("notify", if (Alerts.enabled(this)) "on" else "ask")
            .put("overLock", overLock)
            .put("fullScreen", Alerts.fullScreenAllowed(this))
            .put("token", token ?: JSONObject.NULL))
    }

    private fun route(intent: Intent) = intent.getStringExtra("route")?.takeIf { it.startsWith("/") }

    companion object {
        fun address(callId: String, action: String, route: String) = "$HOME?call=${Uri.encode(callId)}&do=$action#$route"
    }
}
