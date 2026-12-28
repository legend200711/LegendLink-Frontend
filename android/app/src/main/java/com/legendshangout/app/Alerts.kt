package com.legendshangout.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.Person

/** Everything the app puts in the notification shade, ringing included. */
object Alerts {
    private const val CALLS = "calls"
    private const val MESSAGES = "messages"
    private const val ONGOING = "ongoing"
    const val RING_MS = 45_000L

    private val over = LinkedHashSet<String>()
    private val ringing = HashMap<String, Long>()

    private fun manager(c: Context) = c.getSystemService(NotificationManager::class.java)

    fun channels(c: Context) {
        val ring = NotificationChannel(CALLS, "Incoming calls", NotificationManager.IMPORTANCE_HIGH).apply {
            setSound(
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build(),
            )
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 1000, 1000)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        manager(c).createNotificationChannels(listOf(
            ring,
            NotificationChannel(MESSAGES, "Messages", NotificationManager.IMPORTANCE_HIGH),
            NotificationChannel(ONGOING, "Call in progress", NotificationManager.IMPORTANCE_LOW),
        ))
    }

    /** Opens the app. The Uri keeps intents for different calls and chats apart. */
    fun open(c: Context, key: String, fill: Intent.() -> Unit = {}): PendingIntent = PendingIntent.getActivity(
        c, 0, Intent(c, MainActivity::class.java).setData(Uri.fromParts("legends", key, null)).apply(fill),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    fun answerIntent(c: Context, id: String): Intent = Intent(c, MainActivity::class.java)
        .setData(Uri.fromParts("legends", "answer:$id", null)).putExtra("answer", id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    @Synchronized
    fun ring(c: Context, id: String, name: String, text: String) {
        val now = SystemClock.elapsedRealtime()
        if (Bridge.visible || id in over || now - (ringing[id] ?: -RING_MS) < RING_MS) return
        ringing[id] = now
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val key = Uri.fromParts("legends", "call:$id", null)
        val screen = PendingIntent.getActivity(
            c, 0, Intent(c, IncomingCallActivity::class.java).setData(key).putExtra("id", id).putExtra("name", name).putExtra("text", text)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), flags,
        )
        val answer = PendingIntent.getActivity(c, 0, answerIntent(c, id), flags)
        val decline = PendingIntent.getBroadcast(
            c, 0, Intent(c, DeclineReceiver::class.java).setData(key).putExtra("id", id).addFlags(Intent.FLAG_RECEIVER_FOREGROUND), flags,
        )
        val alert = NotificationCompat.Builder(c, CALLS)
            .setSmallIcon(R.drawable.ic_call)
            .setContentTitle(name).setContentText(text)
            .setStyle(NotificationCompat.CallStyle.forIncomingCall(Person.Builder().setName(name).setImportant(true).build(), decline, answer))
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(screen)
            .setFullScreenIntent(screen, true)
            .setOngoing(true)
            .setTimeoutAfter(RING_MS)
            .build()
        alert.flags = alert.flags or Notification.FLAG_INSISTENT // the ringtone repeats until answered or stopped
        manager(c).notify("call:$id", 1, alert)
    }

    /** [final]: the call is answered or over, so a late push must not ring again. */
    @Synchronized
    fun stopRinging(c: Context, id: String, final: Boolean) {
        ringing.remove(id)
        if (final) {
            over.add(id)
            if (over.size > 50) over.remove(over.first())
        }
        manager(c).cancel("call:$id", 1)
        IncomingCallActivity.closeFor(id)
    }

    fun message(c: Context, title: String, body: String, tag: String, route: String) {
        if (Bridge.visible) return
        val quiet = manager(c).activeNotifications.any { it.tag == tag && it.notification.extras.getCharSequence(Notification.EXTRA_TEXT)?.toString() == body }
        manager(c).notify(tag, 2, NotificationCompat.Builder(c, MESSAGES)
            .setSmallIcon(R.drawable.ic_message)
            .setContentTitle(title).setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setOnlyAlertOnce(quiet)
            .setAutoCancel(true)
            .setContentIntent(open(c, route) { putExtra("route", route) })
            .build())
    }

    fun clear(c: Context, tag: String) = manager(c).cancel(tag, 2)

    fun ongoing(c: Context, name: String): Notification = NotificationCompat.Builder(c, ONGOING)
        .setSmallIcon(R.drawable.ic_call)
        .setContentTitle(name).setContentText("Call in progress. Tap to return.")
        .setCategory(NotificationCompat.CATEGORY_CALL)
        .setOngoing(true)
        .setContentIntent(open(c, "ongoing"))
        .build()

    /** From Android 14 the person can refuse the full-screen call page. */
    fun fullScreenAllowed(c: Context) =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE || manager(c).canUseFullScreenIntent()

    fun enabled(c: Context) = manager(c).areNotificationsEnabled()
}
