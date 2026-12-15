package com.ward.daily

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray

/** إشعارات المواعيد: AlarmManager + BroadcastReceiver، وبتترتب تاني بعد إعادة التشغيل. */
object Reminders {

    fun reschedule(ctx: Context, times: JSONArray) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        val store = ctx.getSharedPreferences("ward", Context.MODE_PRIVATE)
        store.edit().putString("times", times.toString()).apply()
        for (i in 0 until times.length()) {
            val o = times.optJSONObject(i) ?: continue
            val at = o.optLong("at", 0L)
            if (at <= System.currentTimeMillis()) continue
            val label = o.optString("label", "الورد")
            val pi = pending(ctx, i, label)
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
                } else {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
                }
            } catch (_: SecurityException) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            }
        }
    }

    fun restore(ctx: Context) {
        val raw = ctx.getSharedPreferences("ward", Context.MODE_PRIVATE).getString("times", null) ?: return
        try { reschedule(ctx, JSONArray(raw)) } catch (_: Throwable) { }
    }

    private fun pending(ctx: Context, id: Int, label: String): PendingIntent {
        val i = Intent(ctx, AlarmReceiver::class.java).putExtra("id", id).putExtra("label", label)
        return PendingIntent.getBroadcast(ctx, id, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
}

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val label = intent.getStringExtra("label") ?: "الورد"
        Notifications.show(ctx, intent.getIntExtra("id", 1), Notifications.CH_PRAYER, "وقت $label", "خد نصيبك من ورد النهاردة")
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) Reminders.restore(ctx)
    }
}
