package expo.modules.kittyplatform

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

class KittyPlatformModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KittyPlatform")
    AsyncFunction("scheduleReminder") { json: String ->
      val context = requireNotNull(appContext.reactContext)
      ReminderStore.put(context, JSONObject(json))
    }
    AsyncFunction("cancelReminder") { key: String ->
      ReminderStore.cancel(requireNotNull(appContext.reactContext), key)
    }
    AsyncFunction("listReminders") {
      ReminderStore.list(requireNotNull(appContext.reactContext)).toString()
    }
    AsyncFunction("restoreReminders") {
      val context = requireNotNull(appContext.reactContext)
      val reminders = ReminderStore.list(context)
      for (i in 0 until reminders.length()) ReminderStore.schedule(context, reminders.getJSONObject(i))
    }
    AsyncFunction("excludeFromBackup") { _: String -> true }
  }
}
