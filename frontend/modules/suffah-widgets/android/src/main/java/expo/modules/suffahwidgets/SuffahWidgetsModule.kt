package expo.modules.suffahwidgets

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

object SuffahWidgetStore {
  const val PREFS_NAME = "suffah_prayer_widget_prefs"
  const val KEY_SNAPSHOT_JSON = "snapshot_json"

  fun saveSnapshot(context: Context, json: String) {
    context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_SNAPSHOT_JSON, json)
      .apply()
  }

  fun readSnapshot(context: Context): String? {
    return context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_SNAPSHOT_JSON, null)
  }

  fun triggerRefresh(context: Context) {
    val manager = AppWidgetManager.getInstance(context)
    val providers = listOf(
      ComponentName(context, SuffahPrayerSmallWidgetProvider::class.java),
      ComponentName(context, SuffahPrayerTimetableWidgetProvider::class.java)
    )
    for (component in providers) {
      val ids = manager.getAppWidgetIds(component)
      if (ids.isNotEmpty()) {
        val intent = Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE).apply {
          this.component = component
          putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
        }
        context.sendBroadcast(intent)
      }
    }
  }
}

class SuffahWidgetsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SuffahWidgets")

    AsyncFunction("updatePrayerWidgetAsync") { snapshotJson: String ->
      val ctx = appContext.reactContext ?: return@AsyncFunction false
      SuffahWidgetStore.saveSnapshot(ctx, snapshotJson)
      SuffahWidgetStore.triggerRefresh(ctx)
      true
    }
  }
}
