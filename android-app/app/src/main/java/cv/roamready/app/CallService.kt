package cv.roamready.app

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.Ringtone
import android.media.RingtoneManager
import android.os.Build
import android.os.IBinder
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/** Foreground service: ringtone+vibration while ringing, ongoing notification in call. */
class CallService : Service() {
    private var ringtone: Ringtone? = null
    private var vibrator: Vibrator? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val mode = intent?.getStringExtra("mode") ?: "incall"
        val peer = intent?.getStringExtra("peer") ?: ""
        val notification = if (mode == "ringing")
            Notifications.incoming(this, peer) else Notifications.inCall(this, peer)
        val id = if (mode == "ringing") Notifications.ID_INCOMING else Notifications.ID_INCALL
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(id, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
            } else {
                startForeground(id, notification)
            }
        } catch (e: Exception) {
            // Foreground start can be restricted from background on some OEMs;
            // the full-screen notification still rings via IncomingCallActivity.
        }
        if (mode == "ringing") startRinging() else stopRinging()
        return START_STICKY
    }

    private fun startRinging() {
        if (ringtone?.isPlaying == true) return
        try {
            val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
            ringtone = RingtoneManager.getRingtone(this, uri)?.apply {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) isLooping = true
                play()
            }
        } catch (e: Exception) { /* silent */ }
        try {
            vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
            } else {
                @Suppress("DEPRECATION") getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            }
            vibrator?.vibrate(
                VibrationEffect.createWaveform(longArrayOf(0, 600, 400), 0))
        } catch (e: Exception) { /* silent */ }
    }

    private fun stopRinging() {
        try { ringtone?.stop() } catch (e: Exception) {}
        ringtone = null
        try { vibrator?.cancel() } catch (e: Exception) {}
    }

    override fun onDestroy() {
        stopRinging()
        super.onDestroy()
    }

    companion object {
        fun startRinging(ctx: Context, peer: String) = start(ctx, "ringing", peer)
        fun startInCall(ctx: Context, peer: String) = start(ctx, "incall", peer)
        private fun start(ctx: Context, mode: String, peer: String) {
            val intent = Intent(ctx, CallService::class.java).apply {
                putExtra("mode", mode); putExtra("peer", peer)
            }
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                    ctx.startForegroundService(intent) else ctx.startService(intent)
            } catch (e: Exception) { /* background restriction; activity still shows */ }
        }
        fun stop(ctx: Context) {
            try { ctx.stopService(Intent(ctx, CallService::class.java)) } catch (e: Exception) {}
        }
    }
}
