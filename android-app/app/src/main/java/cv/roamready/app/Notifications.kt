package cv.roamready.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat

object Notifications {
    const val CHANNEL_CALLS = "calls"
    const val CHANNEL_MISSED = "missed"
    const val ID_INCOMING = 1001
    const val ID_INCALL = 1002
    const val ID_MISSED = 1003

    fun ensureChannels(ctx: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_CALLS, "Cuộc gọi RoamReady",
                NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Cuộc gọi đến/đang gọi qua số RoamReady"
                setBypassDnd(false)
            })
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_MISSED, "Cuộc gọi nhỡ",
                NotificationManager.IMPORTANCE_DEFAULT))
    }

    fun incoming(ctx: Context, from: String): Notification {
        ensureChannels(ctx)
        val fullScreen = PendingIntent.getActivity(
            ctx, 1,
            Intent(ctx, IncomingCallActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra("from", from)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(ctx, CHANNEL_CALLS)
            .setSmallIcon(R.drawable.ic_launcher)
            .setContentTitle("Cuộc gọi đến RoamReady")
            .setContentText(from.ifEmpty { "Số không xác định" })
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setFullScreenIntent(fullScreen, true)
            .setOngoing(true)
            .build()
    }

    fun inCall(ctx: Context, peer: String): Notification {
        ensureChannels(ctx)
        val open = PendingIntent.getActivity(
            ctx, 2, Intent(ctx, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(ctx, CHANNEL_CALLS)
            .setSmallIcon(R.drawable.ic_launcher)
            .setContentTitle("Đang gọi RoamReady")
            .setContentText(peer)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(open)
            .setOngoing(true)
            .build()
    }

    fun missedCall(ctx: Context, from: String) {
        ensureChannels(ctx)
        val open = PendingIntent.getActivity(
            ctx, 3, Intent(ctx, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val n = NotificationCompat.Builder(ctx, CHANNEL_MISSED)
            .setSmallIcon(R.drawable.ic_launcher)
            .setContentTitle("Cuộc gọi nhỡ RoamReady")
            .setContentText(from.ifEmpty { "Số không xác định" })
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(ID_MISSED, n)
    }
}
