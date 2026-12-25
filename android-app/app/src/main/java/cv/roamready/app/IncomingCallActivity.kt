package cv.roamready.app

import android.graphics.Color
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/**
 * Full-screen incoming-call screen. Behaviour unchanged: Nghe máy
 * accepts the pending invite, Từ chối/Kết thúc rejects while ringing
 * or hangs up once connected. Beautified to match the main UI, with
 * mute/speaker controls available during the call.
 */
class IncomingCallActivity : AppCompatActivity() {
    private lateinit var status: TextView
    private lateinit var answerBtn: Button
    private lateinit var inCallControls: LinearLayout
    private lateinit var muteBtn: Button
    private lateinit var speakerBtn: Button
    private var speakerOn = false

    private val ticker = Handler(Looper.getMainLooper())
    private val tickRunnable = object : Runnable {
        override fun run() {
            updateStatusTimer()
            ticker.postDelayed(this, 1000)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            )
        }
        val from = intent.getStringExtra("from") ?: CallManager.peerNumber

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setBackgroundColor(Ui.BG)
            setPadding(Ui.dp(this@IncomingCallActivity, 28),
                Ui.dp(this@IncomingCallActivity, 56),
                Ui.dp(this@IncomingCallActivity, 28),
                Ui.dp(this@IncomingCallActivity, 40))
        }
        root.addView(Ui.logo(this, 88))
        root.addView(Ui.muted(this, "Cuộc gọi đến RoamReady", 16f).apply {
            gravity = Gravity.CENTER
            layoutParams = Ui.matchWrap(this@IncomingCallActivity, 20)
        })
        root.addView(Ui.title(
            this, from.ifEmpty { "Số không xác định" }, 32f
        ).apply {
            gravity = Gravity.CENTER
            layoutParams = Ui.matchWrap(this@IncomingCallActivity, 10)
        })
        val statusRow = Ui.row(this).apply {
            gravity = Gravity.CENTER
            layoutParams = Ui.matchWrap(this@IncomingCallActivity, 14)
        }
        statusRow.addView(Ui.dot(this, Ui.GREEN_DOT, 10))
        status = Ui.body(this, "Đang đổ chuông…", 16f, Ui.MUTED).apply {
            setPadding(Ui.dp(this@IncomingCallActivity, 8), 0, 0, 0)
        }
        statusRow.addView(status)
        root.addView(statusRow)

        root.addView(Ui.spacer(this, 36))

        answerBtn = Button(this).apply {
            text = "☎  Nghe máy"
            textSize = 20f
            isAllCaps = false
            setTextColor(Color.WHITE)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            background = Ui.rounded(Ui.BRAND, 16, this@IncomingCallActivity)
            stateListAnimator = null
            minHeight = Ui.dp(this@IncomingCallActivity, 64)
            layoutParams = Ui.matchWrap(this@IncomingCallActivity)
            setOnClickListener {
                CallManager.accept(this@IncomingCallActivity)
                status.text = "Đang kết nối…"
                answerBtn.visibility = View.GONE
                inCallControls.visibility = View.VISIBLE
            }
        }
        root.addView(answerBtn)

        // Mute / speaker, shown once the call is accepted.
        inCallControls = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            visibility = View.GONE
            layoutParams = Ui.matchWrap(this@IncomingCallActivity)
        }
        muteBtn = Ui.ghostButton(this, "Tắt tiếng") {
            CallManager.setMuted(!CallManager.isMuted())
            refreshControlLabels()
        }.apply {
            layoutParams = LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        speakerBtn = Ui.ghostButton(this, "Loa ngoài") {
            speakerOn = !speakerOn
            CallManager.setSpeaker(this@IncomingCallActivity, speakerOn)
            refreshControlLabels()
        }.apply {
            layoutParams = LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                .apply { leftMargin = Ui.dp(this@IncomingCallActivity, 12) }
        }
        inCallControls.addView(muteBtn)
        inCallControls.addView(speakerBtn)
        root.addView(inCallControls)

        root.addView(Button(this).apply {
            text = "Từ chối / Kết thúc"
            textSize = 18f
            isAllCaps = false
            setTextColor(Color.WHITE)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            background = Ui.rounded(Ui.RED, 16, this@IncomingCallActivity)
            stateListAnimator = null
            minHeight = Ui.dp(this@IncomingCallActivity, 60)
            layoutParams = Ui.matchWrap(this@IncomingCallActivity, 14)
            setOnClickListener {
                if (CallManager.activeCall != null) CallManager.hangup(this@IncomingCallActivity)
                else CallManager.reject(this@IncomingCallActivity)
                finish()
            }
        })
        setContentView(root)

        CallManager.listener = { event ->
            runOnUiThread {
                when {
                    event == "connected" -> {
                        answerBtn.visibility = View.GONE
                        inCallControls.visibility = View.VISIBLE
                        updateStatusTimer()
                    }
                    event == "cancelled" -> { status.text = "Cuộc gọi đã hủy"; finish() }
                    event == "disconnected" || event.startsWith("connect_failure") -> finish()
                }
            }
        }
        if (CallManager.pendingInvite == null && CallManager.activeCall == null) {
            status.text = "Không còn cuộc gọi đến"
            answerBtn.visibility = View.GONE
        } else if (CallManager.activeCall != null) {
            answerBtn.visibility = View.GONE
            inCallControls.visibility = View.VISIBLE
            updateStatusTimer()
        }
    }

    override fun onResume() {
        super.onResume()
        ticker.removeCallbacks(tickRunnable)
        ticker.post(tickRunnable)
    }

    override fun onPause() {
        ticker.removeCallbacks(tickRunnable)
        super.onPause()
    }

    private fun updateStatusTimer() {
        if (!::status.isInitialized) return
        if (CallManager.callState == "connected" && CallManager.connectedAtMs > 0) {
            val seconds = ((System.currentTimeMillis() - CallManager.connectedAtMs) / 1000)
                .toInt().coerceAtLeast(0)
            status.text = "Đã kết nối — đang nói chuyện • " +
                CallHistory.formatClock(seconds)
        }
    }

    private fun refreshControlLabels() {
        muteBtn.text = if (CallManager.isMuted()) "Bật tiếng" else "Tắt tiếng"
        muteBtn.background = Ui.rounded(
            if (CallManager.isMuted()) Ui.BRAND_SOFT else Color.WHITE, 14, this, Ui.BORDER)
        speakerBtn.text = if (speakerOn) "Loa ngoài: BẬT" else "Loa ngoài"
        speakerBtn.background = Ui.rounded(
            if (speakerOn) Ui.BRAND_SOFT else Color.WHITE, 14, this, Ui.BORDER)
    }

    override fun onDestroy() {
        if (CallManager.listener != null && isFinishing) {
            // MainActivity re-registers its own listener on resume.
        }
        super.onDestroy()
    }
}
