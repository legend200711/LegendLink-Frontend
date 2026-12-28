package com.legendshangout.app

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.Space
import android.widget.TextView
import java.lang.ref.WeakReference

/** The full-screen page of an incoming call, also over the lock screen. The notification plays the ringtone. */
class IncomingCallActivity : Activity() {
    private var callId = ""
    private val timeout = Handler(Looper.getMainLooper())

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) { setShowWhenLocked(true); setTurnScreenOn(true) }
        @Suppress("DEPRECATION")
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
        current = WeakReference(this)
        show(intent)
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); show(intent) }

    override fun onDestroy() {
        timeout.removeCallbacksAndMessages(null)
        if (current?.get() === this) current = null
        super.onDestroy()
    }

    private fun show(intent: Intent) {
        callId = intent.getStringExtra("id") ?: return finish()
        timeout.removeCallbacksAndMessages(null)
        timeout.postDelayed({ finish() }, Alerts.RING_MS)
        setContentView(page(intent.getStringExtra("name").orEmpty(), intent.getStringExtra("text").orEmpty()))
    }

    private fun page(name: String, text: String): View {
        val dp = resources.displayMetrics.density
        fun px(v: Int) = (v * dp).toInt()
        fun label(value: String, size: Float, color: Int) = TextView(this).apply {
            this.text = value; textSize = size; setTextColor(color); gravity = Gravity.CENTER; maxLines = 2
        }
        fun circle(color: Int) = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(color) }
        fun button(title: String, color: Int, turn: Float, act: () -> Unit) = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            addView(ImageButton(context).apply {
                setImageResource(R.drawable.ic_call); scaleType = ImageView.ScaleType.FIT_CENTER; setPadding(px(25), px(25), px(25), px(25))
                rotation = turn; background = circle(color); contentDescription = title
                setOnClickListener { act() }
            }, LinearLayout.LayoutParams(px(84), px(84)))
            addView(label(title, 15f, Color.WHITE).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO; setPadding(0, px(14), 0, 0) })
        }
        fun space(weight: Float) = Space(this).also { it.layoutParams = LinearLayout.LayoutParams(0, 0, weight) }
        val buttons = LinearLayout(this).apply {
            gravity = Gravity.CENTER
            val each = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            addView(button("Decline", Color.parseColor("#E5293E"), 135f) {
                sendBroadcast(Intent(this@IncomingCallActivity, DeclineReceiver::class.java).putExtra("id", callId).addFlags(Intent.FLAG_RECEIVER_FOREGROUND))
                finish()
            }, each)
            addView(button("Answer", Color.parseColor("#1FA855"), 0f) {
                startActivity(Alerts.answerIntent(this@IncomingCallActivity, callId))
                finish()
            }, LinearLayout.LayoutParams(each))
        }
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(Color.parseColor("#0E2A55"), Color.parseColor("#05080F")))
            setPadding(px(24), px(40), px(24), px(56))
            addView(space(1f))
            addView(label(name.trim().take(1).uppercase(), 46f, Color.WHITE).apply { background = circle(Color.parseColor("#2F6FD6")) }, LinearLayout.LayoutParams(px(120), px(120)))
            addView(label(name, 32f, Color.WHITE).apply { setPadding(0, px(24), 0, px(8)) })
            addView(label(text, 17f, Color.parseColor("#B9C8E0")))
            addView(space(2f))
            addView(buttons, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        }
    }

    companion object {
        private var current: WeakReference<IncomingCallActivity>? = null
        fun closeFor(id: String) {
            Handler(Looper.getMainLooper()).post { current?.get()?.takeIf { it.callId == id }?.finish() }
        }
    }
}
