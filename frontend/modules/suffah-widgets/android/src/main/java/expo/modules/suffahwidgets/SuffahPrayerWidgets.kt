package expo.modules.suffahwidgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import org.json.JSONObject

private fun buildOpenPrayerPendingIntent(context: Context): PendingIntent {
  val intent = Intent(Intent.ACTION_VIEW, Uri.parse("madars-tus-salikat-lilbanat://prayer-times")).apply {
    setPackage(context.packageName)
    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
  }
  return PendingIntent.getActivity(
    context,
    0,
    intent,
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
  )
}

class SuffahPrayerSmallWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray
  ) {
    val raw = SuffahWidgetStore.readSnapshot(context)
    val json = try {
      if (raw != null) JSONObject(raw) else JSONObject()
    } catch (_: Exception) {
      JSONObject()
    }
    val city = json.optString("city", "SUFFAH")
    val hijri = json.optString("hijriDate", "Open app to sync")
    val nextName = json.optString("nextPrayerName", "Prayer Times")
    val nextTime = json.optString("nextPrayerTime", "--:--")
    val pendingIntent = buildOpenPrayerPendingIntent(context)

    for (appWidgetId in appWidgetIds) {
      val views = RemoteViews(context.packageName, R.layout.widget_prayer_small).apply {
        setTextViewText(R.id.widget_small_city, city)
        setTextViewText(R.id.widget_small_next_name, nextName)
        setTextViewText(R.id.widget_small_next_time, nextTime)
        setTextViewText(R.id.widget_small_hijri, hijri)
        setOnClickPendingIntent(R.id.widget_small_root, pendingIntent)
      }
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}

class SuffahPrayerTimetableWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray
  ) {
    val raw = SuffahWidgetStore.readSnapshot(context)
    val json = try {
      if (raw != null) JSONObject(raw) else JSONObject()
    } catch (_: Exception) {
      JSONObject()
    }
    val city = json.optString("city", "SUFFAH")
    val nextName = json.optString("nextPrayerName", "Prayer Times")
    val nextTime = json.optString("nextPrayerTime", "--:--")
    val fajr = json.optString("fajr", "--:--")
    val dhuhr = json.optString("dhuhr", "--:--")
    val asr = json.optString("asr", "--:--")
    val maghrib = json.optString("maghrib", "--:--")
    val isha = json.optString("isha", "--:--")
    val pendingIntent = buildOpenPrayerPendingIntent(context)

    for (appWidgetId in appWidgetIds) {
      val views = RemoteViews(context.packageName, R.layout.widget_prayer_timetable).apply {
        setTextViewText(R.id.widget_table_city, city)
        setTextViewText(R.id.widget_table_next, "Next: $nextName $nextTime")
        setTextViewText(R.id.widget_val_fajr, fajr)
        setTextViewText(R.id.widget_val_dhuhr, dhuhr)
        setTextViewText(R.id.widget_val_asr, asr)
        setTextViewText(R.id.widget_val_maghrib, maghrib)
        setTextViewText(R.id.widget_val_isha, isha)
        setOnClickPendingIntent(R.id.widget_table_root, pendingIntent)
      }
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}
