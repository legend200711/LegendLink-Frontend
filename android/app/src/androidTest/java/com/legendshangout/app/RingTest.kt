package com.legendshangout.app

import android.content.Context
import android.content.Intent
import android.app.NotificationManager
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/** Rings a locked phone, the way a push does. Screenshots go to the app's files for the build to collect. */
@RunWith(AndroidJUnit4::class)
class RingTest {
    private val inst = InstrumentationRegistry.getInstrumentation()
    private val app: Context = inst.targetContext
    private val phone = UiDevice.getInstance(inst)

    @Before fun setUp() {
        for (p in listOf("POST_NOTIFICATIONS", "RECORD_AUDIO", "CAMERA")) phone.executeShellCommand("pm grant ${app.packageName} android.permission.$p")
        Alerts.channels(app)
        phone.wakeUp()
        phone.executeShellCommand("wm dismiss-keyguard")
        phone.pressHome()
    }

    @After fun tidy() { phone.wakeUp(); phone.executeShellCommand("wm dismiss-keyguard"); phone.pressHome() }

    private fun shot(name: String) = phone.takeScreenshot(File(app.getExternalFilesDir(null), "$name.png"))
    private fun ringing(id: String) = app.getSystemService(NotificationManager::class.java).activeNotifications.any { it.tag == "call:$id" }

    private fun ringLocked(id: String) {
        phone.sleep()
        Thread.sleep(1500)
        inst.runOnMainSync { Alerts.ring(app, id, "Sam Legend", "Incoming voice call") }
        assertNotNull("the full-screen call page opens on a locked phone", phone.wait(Until.findObject(By.desc("Answer")), 10_000))
        assertTrue("the screen turns on", phone.isScreenOn)
        assertTrue("the ringtone notification is there", ringing(id))
    }

    @Test fun declineOnLockScreen() {
        ringLocked("t1")
        shot("1-locked-incoming")
        phone.findObject(By.desc("Decline")).click()
        assertTrue(phone.wait(Until.gone(By.desc("Answer")), 5_000))
        Thread.sleep(1000)
        assertFalse("ringing stops", ringing("t1"))
        inst.runOnMainSync { Alerts.ring(app, "t1", "Sam Legend", "Late") }
        Thread.sleep(500)
        assertFalse("a late push does not ring again", ringing("t1"))
    }

    @Test fun callerHangsUp() {
        ringLocked("t2")
        inst.runOnMainSync { Alerts.stopRinging(app, "t2", true) }
        assertTrue("the call page closes", phone.wait(Until.gone(By.desc("Answer")), 5_000))
        Thread.sleep(500)
        assertFalse(ringing("t2"))
    }

    @Test fun answerOnLockScreen() {
        ringLocked("t3")
        phone.findObject(By.desc("Answer")).click()
        assertNotNull("chats stay covered while the call connects", phone.wait(Until.findObject(By.text("Connecting…")), 10_000))
        shot("2-locked-answered")
        assertFalse(ringing("t3"))
    }

    @Test fun ringsWhileUsingThePhone() {
        inst.runOnMainSync { Alerts.ring(app, "t4", "Sam Legend", "Incoming video call") }
        Thread.sleep(2500)
        shot("3-unlocked-incoming")
        assertTrue(ringing("t4"))
        inst.runOnMainSync { Alerts.stopRinging(app, "t4", true) }
    }

    @Test fun opensTheApp() {
        app.startActivity(Intent(app, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        phone.wait(Until.findObject(By.clazz("android.webkit.WebView")), 15_000)
        Thread.sleep(12_000)
        shot("4-app")
        assertTrue(phone.currentPackageName == app.packageName)
        inst.runOnMainSync { CallService.start(app, "Sam Legend") }
        Thread.sleep(1500)
        assertTrue("the call keeps running in the background", app.getSystemService(NotificationManager::class.java).activeNotifications.any { it.id == 3 })
        inst.runOnMainSync { CallService.stop(app) }
    }
}
