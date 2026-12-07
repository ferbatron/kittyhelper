package expo.modules.kittyplatform

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build

class ReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val key = intent.getStringExtra("key") ?: return
    val spec = ReminderStore.get(context, key) ?: return
    // Schedule the next calendar occurrence natively, even with the JS runtime closed.
    ReminderStore.schedule(context, spec)
    if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
    ReminderStore.createChannel(context)
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
    launch.data = Uri.parse("kittyhelper:///habits/habit?id=" + Uri.encode(spec.getString("habitId")))
    launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    val open = PendingIntent.getActivity(context, key.hashCode(), launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    var icon = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    if (icon == 0) icon = android.R.drawable.ic_menu_today
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, ReminderStore.CHANNEL) else Notification.Builder(context)
    val notification = builder
      .setSmallIcon(icon).setColor(0xFF6650D8.toInt()).setContentTitle(spec.getString("title"))
      .setContentText("Время для привычки 🐾").setContentIntent(open).setAutoCancel(true).build()
    (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(key, 0, notification)
  }
}

class ReminderRestoreReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val allowed = setOf(Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_TIMEZONE_CHANGED, Intent.ACTION_TIME_CHANGED, Intent.ACTION_MY_PACKAGE_REPLACED)
    if (intent.action !in allowed) return
    val reminders = ReminderStore.list(context)
    for (i in 0 until reminders.length()) ReminderStore.schedule(context, reminders.getJSONObject(i))
  }
}
