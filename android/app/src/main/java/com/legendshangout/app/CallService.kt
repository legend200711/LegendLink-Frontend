package com.legendshangout.app

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/** Keeps the call and its microphone going while the person uses other apps. */
class CallService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0
        try {
            ServiceCompat.startForeground(this, 3, Alerts.ongoing(this, intent?.getStringExtra("name") ?: "Legends Hangout"), type)
        } catch (e: RuntimeException) { // no microphone permission: the call still works while the app is open
            stopSelf()
        }
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) = stopSelf()

    companion object {
        fun start(c: Context, name: String) {
            if (ContextCompat.checkSelfPermission(c, android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) return
            runCatching { ContextCompat.startForegroundService(c, Intent(c, CallService::class.java).putExtra("name", name)) }
        }
        fun stop(c: Context) { c.stopService(Intent(c, CallService::class.java)) }
    }
}
