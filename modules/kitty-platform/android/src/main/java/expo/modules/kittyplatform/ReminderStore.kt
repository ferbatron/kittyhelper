package expo.modules.kittyplatform

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/** Ordinary inexact alarms: works without the special exact-alarm permission. */
object ReminderStore {
  private const val PREFS = "kitty_reminders"
  const val CHANNEL = "kitty_habits"

  @Synchronized fun list(context: Context): JSONArray {
    val result = JSONArray()
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).all.values.forEach {
      if (it is String) result.put(JSONObject(it))
    }
    return result
  }

  @Synchronized fun put(context: Context, spec: JSONObject): String {
    val key = spec.getString("key")
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    check(prefs.edit().putString(key, spec.toString()).commit()) { "Could not persist reminder" }
    schedule(context, spec)
    return key
  }

  private fun pending(context: Context, key: String): PendingIntent {
    val intent = Intent(context, ReminderReceiver::class.java)
      .setAction("app.kittyhelper.REMINDER")
      .setData(Uri.parse("kitty-reminder://request/" + Uri.encode(key)))
      .putExtra("key", key)
    return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  fun schedule(context: Context, spec: JSONObject) {
    val now = System.currentTimeMillis()
    val hour = spec.getInt("hour")
    val minute = spec.getInt("minute")
    val mask = spec.getInt("mask")
    val next = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, hour)
      set(Calendar.MINUTE, minute)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    for (offset in 0..7) {
      val candidate = (next.clone() as Calendar).apply { add(Calendar.DAY_OF_MONTH, offset) }
      val weekday = (candidate.get(Calendar.DAY_OF_WEEK) + 5) % 7
      if (candidate.timeInMillis > now && (mask and (1 shl weekday)) != 0) {
        val alarm = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, candidate.timeInMillis, pending(context, spec.getString("key")))
        return
      }
    }
  }

  @Synchronized fun cancel(context: Context, key: String) {
    val alarm = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    alarm.cancel(pending(context, key))
    check(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(key).commit())
    (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(key, 0)
  }

  fun get(context: Context, key: String): JSONObject? {
    val value = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(key, null) ?: return null
    return JSONObject(value)
  }

  fun createChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.createNotificationChannel(NotificationChannel(CHANNEL, "Привычки", NotificationManager.IMPORTANCE_DEFAULT))
  }
}
