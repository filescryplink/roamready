package cv.roamready.app

import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.Build
import android.util.Log
import com.twilio.voice.Call
import com.twilio.voice.CallException
import com.twilio.voice.CallInvite
import com.twilio.voice.CancelledCallInvite
import com.twilio.voice.ConnectOptions
import com.twilio.voice.MessageListener
import com.twilio.voice.RegistrationException
import com.twilio.voice.RegistrationListener
import com.twilio.voice.Voice
import com.google.firebase.messaging.FirebaseMessaging

/**
 * Twilio Voice singleton: registration (FCM push + foreground),
 * incoming CallInvite handling, outgoing connect, active call state.
 * No AI anywhere: calls bridge app <-> PSTN via the purchased number.
 */
object CallManager {
    private const val TAG = "RoamCall"

    @Volatile var voiceToken: String? = null
    @Volatile var identity: String = ""
    @Volatile var fcmToken: String? = null
    @Volatile var registered: Boolean = false
    @Volatile var activeCall: Call? = null
    @Volatile var pendingInvite: CallInvite? = null
    @Volatile var callState: String = "idle" // idle|ringing-in|ringing-out|connected|ended
    @Volatile var peerNumber: String = ""
    @Volatile var callStartedAtMs: Long = 0L
    @Volatile var connectedAtMs: Long = 0L

    /** UI callback, set by MainActivity / IncomingCallActivity. */
    @Volatile var listener: ((String) -> Unit)? = null

    // --- Local call-history recording (additive; public contract unchanged) ---
    private class PendingRecord(
        val direction: String, // out|in
        val peer: String,
        val own: String,
        val startedAtMs: Long,
        var connectedAtMs: Long = 0L,
        var accepted: Boolean = false
    )

    @Volatile private var pendingRecord: PendingRecord? = null

    @Synchronized
    private fun beginRecord(direction: String, peer: String, own: String) {
        // A stale record (should not happen) is closed as cancelled first.
        pendingRecord?.let { finalizeRecord(null, "cancelled") }
        callStartedAtMs = System.currentTimeMillis()
        connectedAtMs = 0L
        pendingRecord = PendingRecord(direction, peer, own, callStartedAtMs)
    }

    /**
     * Close the pending history record exactly once. [statusOverride]
     * wins; otherwise the status is derived from direction/connection.
     */
    @Synchronized
    private fun finalizeRecord(ctx: Context?, statusOverride: String?) {
        val record = pendingRecord ?: return
        pendingRecord = null
        val connectedSeconds = if (record.connectedAtMs > 0)
            ((System.currentTimeMillis() - record.connectedAtMs) / 1000)
                .toInt().coerceAtLeast(0)
        else 0
        val status = statusOverride ?: when {
            record.connectedAtMs > 0 -> "completed"
            record.direction == "in" && !record.accepted -> "missed"
            record.direction == "out" -> "no_answer"
            else -> "failed"
        }
        val appCtx = ctx?.applicationContext ?: lastContext ?: return
        CallHistory.addLocal(
            appCtx,
            CallHistory.Entry(
                id = "local-${record.startedAtMs}-${record.peer}",
                direction = record.direction,
                peerNumber = record.peer,
                ownNumber = record.own,
                status = status,
                seconds = connectedSeconds,
                charged = 0.0,
                atMs = record.startedAtMs,
                fromServer = false
            )
        )
    }

    @Volatile private var lastContext: Context? = null

    private fun emit(event: String) {
        Log.i(TAG, "event=$event state=$callState peer=$peerNumber")
        listener?.invoke(event)
    }

    private val callListener = object : Call.Listener {
        override fun onRinging(call: Call) {
            callState = "ringing-out"; emit("ringing")
        }
        override fun onConnectFailure(call: Call, error: CallException) {
            callState = "ended"; activeCall = null
            finalizeRecord(null, "failed")
            emit("connect_failure:${error.message ?: error.errorCode}")
        }
        override fun onConnected(call: Call) {
            callState = "connected"
            connectedAtMs = System.currentTimeMillis()
            pendingRecord?.connectedAtMs = connectedAtMs
            emit("connected")
        }
        override fun onReconnecting(call: Call, error: CallException) { emit("reconnecting") }
        override fun onReconnected(call: Call) { emit("reconnected") }
        override fun onDisconnected(call: Call, error: CallException?) {
            callState = "ended"; activeCall = null
            finalizeRecord(null, if (error != null && connectedAtMs == 0L) "failed" else null)
            emit("disconnected")
        }
    }

    fun register(ctx: Context, token: String, identity: String) {
        voiceToken = token
        this.identity = identity
        val appCtx = ctx.applicationContext
        lastContext = appCtx
        FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
            val fcm = if (task.isSuccessful) task.result else null
            fcmToken = fcm
            doRegister(appCtx, token, fcm)
        }.addOnFailureListener {
            doRegister(appCtx, token, null)
        }
    }

    private fun doRegister(ctx: Context, token: String, fcm: String?) {
        val channel = Voice.RegistrationChannel.FCM
        val regToken = fcm ?: ""
        try {
            Voice.register(token, channel, regToken, object : RegistrationListener {
                override fun onRegistered(accessToken: String, fcmToken: String) {
                    registered = true; emit("registered")
                }
                override fun onError(error: RegistrationException, accessToken: String, fcmToken: String) {
                    registered = false
                    emit("register_error:${error.message ?: error.errorCode}")
                }
            })
        } catch (e: Exception) {
            emit("register_exception:${e.message}")
        }
    }

    fun onNewFcmToken(ctx: Context, token: String) {
        fcmToken = token
        val vt = voiceToken
        if (vt != null) doRegister(ctx.applicationContext, vt, token)
    }

    /** Called by FcmService for every push; returns true if it was a Twilio call push. */
    fun handlePush(ctx: Context, data: Map<String, String>): Boolean {
        val appCtx = ctx.applicationContext
        lastContext = appCtx
        return try {
            Voice.handleMessage(appCtx, data, object : MessageListener {
                override fun onCallInvite(callInvite: CallInvite) {
                    pendingInvite = callInvite
                    peerNumber = callInvite.from ?: ""
                    callState = "ringing-in"
                    beginRecord("in", peerNumber, callInvite.to ?: "")
                    CallService.startRinging(appCtx, peerNumber)
                    val intent = Intent(appCtx, IncomingCallActivity::class.java).apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                            Intent.FLAG_ACTIVITY_SINGLE_TOP or
                            Intent.FLAG_ACTIVITY_CLEAR_TOP
                        putExtra("from", peerNumber)
                    }
                    appCtx.startActivity(intent)
                    emit("incoming")
                }
                override fun onCancelledCallInvite(
                    cancelledCallInvite: CancelledCallInvite, callException: CallException?
                ) {
                    if (pendingInvite?.callSid == cancelledCallInvite.callSid) {
                        pendingInvite = null
                        if (activeCall == null) {
                            callState = "ended"
                            finalizeRecord(appCtx, "missed")
                            CallService.stop(appCtx)
                            Notifications.missedCall(appCtx, cancelledCallInvite.from ?: peerNumber)
                        }
                    }
                    emit("cancelled")
                }
            })
        } catch (e: Exception) {
            Log.w(TAG, "handlePush failed: ${e.message}")
            false
        }
    }

    fun accept(ctx: Context) {
        val invite = pendingInvite ?: return
        pendingInvite = null
        lastContext = ctx.applicationContext
        pendingRecord?.accepted = true
        peerNumber = invite.from ?: peerNumber
        setAudioMode(ctx, true)
        activeCall = invite.accept(ctx.applicationContext, callListener)
        CallService.startInCall(ctx.applicationContext, peerNumber)
        emit("accepting")
    }

    fun reject(ctx: Context) {
        val invite = pendingInvite ?: return
        pendingInvite = null
        lastContext = ctx.applicationContext
        invite.reject(ctx.applicationContext)
        callState = "ended"
        finalizeRecord(ctx, "rejected")
        CallService.stop(ctx.applicationContext)
        emit("rejected")
    }

    fun call(ctx: Context, destinationE164: String, callerNumber: String?) {
        val token = voiceToken ?: run { emit("no_token"); return }
        lastContext = ctx.applicationContext
        peerNumber = destinationE164
        callState = "ringing-out"
        setAudioMode(ctx, true)
        val params = mutableMapOf("To" to destinationE164)
        if (!callerNumber.isNullOrEmpty()) params["callerNumber"] = callerNumber
        val options = ConnectOptions.Builder(token).params(params).build()
        activeCall = Voice.connect(ctx.applicationContext, options, callListener)
        beginRecord("out", destinationE164, callerNumber ?: Prefs.callerNumber(ctx) ?: "")
        CallService.startInCall(ctx.applicationContext, destinationE164)
        emit("calling")
    }

    fun hangup(ctx: Context) {
        lastContext = ctx.applicationContext
        activeCall?.disconnect()
        activeCall = null
        callState = "ended"
        // Finalize here too: onDisconnected may not fire after a local
        // hangup. The record is cleared on first finalize, so a later
        // onDisconnected cannot double-record.
        finalizeRecord(
            ctx,
            if (connectedAtMs > 0) "completed"
            else if (pendingRecord?.direction == "out") "cancelled" else null
        )
        setAudioMode(ctx, false)
        CallService.stop(ctx.applicationContext)
        emit("hangup")
    }

    fun setMuted(muted: Boolean) { activeCall?.mute(muted) }
    fun isMuted(): Boolean = activeCall?.isMuted ?: false
    fun sendDigits(digits: String) { activeCall?.sendDigits(digits) }

    fun setSpeaker(ctx: Context, on: Boolean) {
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val devices = am.availableCommunicationDevices
            val target = devices.firstOrNull {
                it.type == if (on) android.media.AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
                else android.media.AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
            }
            if (target != null) am.setCommunicationDevice(target)
            else @Suppress("DEPRECATION") { am.isSpeakerphoneOn = on }
        } else {
            @Suppress("DEPRECATION") am.isSpeakerphoneOn = on
        }
    }

    private fun setAudioMode(ctx: Context, inCall: Boolean) {
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        am.mode = if (inCall) AudioManager.MODE_IN_COMMUNICATION else AudioManager.MODE_NORMAL
    }
}
