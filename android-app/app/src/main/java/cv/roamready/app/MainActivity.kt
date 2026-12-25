package cv.roamready.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.SwitchCompat
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.GravityCompat
import androidx.drawerlayout.widget.DrawerLayout
import java.io.File
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.concurrent.thread

/**
 * RoamReady direct-call app (no AI).
 * Left sidebar (DrawerLayout) + screens: Quay số / Lịch sử gọi /
 * Số của tôi / Cập nhật ứng dụng. Login via Google Custom Tab ->
 * cv.roamready.app://auth deep link. Calling behaviour is unchanged:
 * outgoing dialer, per-number Direct app toggle, full-screen ringing,
 * in-call mute/speaker/DTMF/hangup, missed-call notification, FCM.
 */
class MainActivity : AppCompatActivity() {

    private enum class Screen { DIAL, HISTORY, NUMBERS, UPDATE, LOGS }
    private enum class Ready { LOGGED_OUT, LOADING, READY, NEED_DIRECT, NO_NUMBERS, ERROR, EXPIRED }

    private lateinit var drawer: DrawerLayout
    private lateinit var topTitle: TextView
    private lateinit var topDot: View
    private val screens = mutableMapOf<Screen, View>()
    private val menuItems = mutableMapOf<Screen, LinearLayout>()
    private var currentScreen = Screen.DIAL

    // Sidebar header
    private lateinit var sideEmail: TextView
    private lateinit var sideNumber: TextView
    private lateinit var sideDirectDot: View
    private lateinit var sideDirectText: TextView
    private lateinit var sideBalance: TextView
    private lateinit var updateBadge: TextView
    private lateinit var logoutItem: LinearLayout

    // Dial screen
    private lateinit var statusDot: View
    private lateinit var statusTitle: TextView
    private lateinit var statusDetail: TextView
    private lateinit var loginCard: LinearLayout
    private lateinit var dialCard: LinearLayout
    private lateinit var dialInput: EditText
    private lateinit var callBtn: Button
    private lateinit var inCallCard: LinearLayout
    private lateinit var inCallPeer: TextView
    private lateinit var inCallTimer: TextView
    private lateinit var muteBtn: Button
    private lateinit var speakerBtn: Button

    // Numbers screen
    private lateinit var numbersBox: LinearLayout
    private lateinit var numbersHint: TextView

    // History screen
    private lateinit var historyBox: LinearLayout
    private lateinit var historyStatus: TextView

    // Update screen
    private lateinit var updateStatus: TextView
    private lateinit var updateDetail: TextView
    private lateinit var updateBtn: Button
    private lateinit var installPermBtn: Button
    private lateinit var openSiteBtn: Button

    // Logs screen
    private lateinit var logsText: TextView

    private var numbers: List<String> = emptyList()
    private var directNumbers: Set<String> = emptySet()
    private var callerNumber: String = ""
    private var email: String = ""
    private var balance: Double? = null
    private var pushConfigured = false
    private var ready = Ready.LOGGED_OUT
    private var readyDetail = ""
    private var speakerOn = false
    private var suppressToggle = false

    private var latestVersion: Api.AppVersion? = null
    private var downloading = false
    private var pendingApk: File? = null
    private var installAfterPermission = false

    private val ticker = Handler(Looper.getMainLooper())
    private val tickRunnable = object : Runnable {
        override fun run() {
            updateCallTimer()
            ticker.postDelayed(this, 1000)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        email = Prefs.email(this) ?: ""
        balance = Prefs.balance(this)
        callerNumber = Prefs.callerNumber(this) ?: ""
        buildUi()
        handleAuthIntent(intent)
        requestPermissionsIfNeeded()
        showScreen(Screen.DIAL)
        refresh()
        checkUpdate(manual = false) // silent, does not block the UI
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleAuthIntent(intent)
        refresh()
    }

    override fun onResume() {
        super.onResume()
        CallManager.listener = { event -> runOnUiThread { onCallEvent(event) } }
        updateCallUi()
        ticker.removeCallbacks(tickRunnable)
        ticker.post(tickRunnable)
        // Returned from the "install unknown apps" settings screen.
        val apk = pendingApk
        if (installAfterPermission && apk != null && UpdateManager.canInstall(this)) {
            installAfterPermission = false
            if (!UpdateManager.installApk(this, apk)) {
                toast("Không mở được trình cài đặt. Hãy thử lại.")
            }
        }
    }

    override fun onPause() {
        ticker.removeCallbacks(tickRunnable)
        super.onPause()
    }

    // ------------------------------------------------------------------ UI

    private fun buildUi() {
        drawer = DrawerLayout(this).apply {
            setBackgroundColor(Ui.BG)
            setDrawerShadow(android.R.drawable.dialog_holo_light_frame, GravityCompat.START)
        }

        // Main column: top bar + screens
        val mainColumn = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Ui.BG)
        }
        mainColumn.addView(buildTopBar())
        val container = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f
            )
        }
        screens[Screen.DIAL] = scrollScreen(buildDialScreen())
        screens[Screen.HISTORY] = scrollScreen(buildHistoryScreen())
        screens[Screen.NUMBERS] = scrollScreen(buildNumbersScreen())
        screens[Screen.UPDATE] = scrollScreen(buildUpdateScreen())
        screens[Screen.LOGS] = scrollScreen(buildLogsScreen())
        screens.values.forEach { container.addView(it) }
        mainColumn.addView(container)
        drawer.addView(
            mainColumn,
            DrawerLayout.LayoutParams(
                DrawerLayout.LayoutParams.MATCH_PARENT,
                DrawerLayout.LayoutParams.MATCH_PARENT
            )
        )
        drawer.addView(
            buildSidebar(),
            DrawerLayout.LayoutParams(Ui.dp(this, 300), DrawerLayout.LayoutParams.MATCH_PARENT)
                .apply { gravity = GravityCompat.START }
        )
        setContentView(drawer)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (drawer.isDrawerOpen(GravityCompat.START)) {
                    drawer.closeDrawer(GravityCompat.START)
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
        renderStatus()
        renderSidebar()
        renderNumbers()
        renderUpdate()
    }

    private fun scrollScreen(content: LinearLayout): ScrollView =
        ScrollView(this).apply {
            setBackgroundColor(Ui.BG)
            isFillViewport = true
            addView(content)
        }

    private fun screenColumn(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(Ui.dp(this@MainActivity, 16), Ui.dp(this@MainActivity, 16),
            Ui.dp(this@MainActivity, 16), Ui.dp(this@MainActivity, 24))
    }

    private fun buildTopBar(): LinearLayout {
        val bar = Ui.row(this).apply {
            setBackgroundColor(Color.WHITE)
            setPadding(Ui.dp(this@MainActivity, 8), Ui.dp(this@MainActivity, 10),
                Ui.dp(this@MainActivity, 16), Ui.dp(this@MainActivity, 10))
            elevation = Ui.dp(this@MainActivity, 2).toFloat()
        }
        bar.addView(TextView(this).apply {
            text = "☰"
            textSize = 24f
            setTextColor(Ui.BRAND_DARK)
            gravity = Gravity.CENTER
            setPadding(Ui.dp(this@MainActivity, 12), Ui.dp(this@MainActivity, 4),
                Ui.dp(this@MainActivity, 12), Ui.dp(this@MainActivity, 4))
            contentDescription = "Mở menu"
            setOnClickListener { drawer.openDrawer(GravityCompat.START) }
        })
        bar.addView(Ui.logo(this, 34))
        topTitle = Ui.title(this, "RoamReady", 19f).apply {
            setPadding(Ui.dp(this@MainActivity, 10), 0, 0, 0)
            layoutParams = LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        bar.addView(topTitle)
        topDot = Ui.dot(this, Ui.RED, 11)
        bar.addView(topDot)
        return bar
    }

    private fun buildSidebar(): LinearLayout {
        val side = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.WHITE)
        }
        // Header
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = Ui.rounded(Ui.BRAND_SOFT, 0, this@MainActivity)
            setPadding(Ui.dp(this@MainActivity, 20), Ui.dp(this@MainActivity, 24),
                Ui.dp(this@MainActivity, 20), Ui.dp(this@MainActivity, 18))
        }
        val logoRow = Ui.row(this)
        logoRow.addView(Ui.logo(this, 52))
        logoRow.addView(Ui.title(this, "RoamReady", 21f).apply {
            setPadding(Ui.dp(this@MainActivity, 12), 0, 0, 0)
        })
        header.addView(logoRow)
        sideEmail = Ui.body(this, "Chưa đăng nhập", 14f).apply {
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            layoutParams = Ui.matchWrap(this@MainActivity, 12)
        }
        header.addView(sideEmail)
        sideNumber = Ui.muted(this, "Số đang dùng: —").apply {
            layoutParams = Ui.matchWrap(this@MainActivity, 2)
        }
        header.addView(sideNumber)
        val directRow = Ui.row(this).apply {
            layoutParams = Ui.matchWrap(this@MainActivity, 8)
        }
        sideDirectDot = Ui.dot(this, Ui.RED, 9)
        directRow.addView(sideDirectDot)
        sideDirectText = Ui.body(this, "Direct app: chưa bật", 13f).apply {
            setPadding(Ui.dp(this@MainActivity, 8), 0, 0, 0)
        }
        directRow.addView(sideDirectText)
        header.addView(directRow)
        sideBalance = Ui.muted(this, "").apply {
            layoutParams = Ui.matchWrap(this@MainActivity, 4)
            visibility = View.GONE
        }
        header.addView(sideBalance)
        side.addView(header)

        // Menu
        val menu = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(Ui.dp(this@MainActivity, 12), Ui.dp(this@MainActivity, 14),
                Ui.dp(this@MainActivity, 12), Ui.dp(this@MainActivity, 12))
        }
        menu.addView(menuItem(Screen.DIAL, "☎", "Quay số"))
        menu.addView(menuItem(Screen.HISTORY, "↺", "Lịch sử gọi"))
        menu.addView(menuItem(Screen.NUMBERS, "#", "Số của tôi"))
        val updateItem = menuItem(Screen.UPDATE, "↑", "Cập nhật ứng dụng")
        updateBadge = TextView(this).apply {
            text = "Mới"
            textSize = 11f
            setTextColor(Color.WHITE)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            background = Ui.rounded(Ui.RED, 10, this@MainActivity)
            setPadding(Ui.dp(this@MainActivity, 8), Ui.dp(this@MainActivity, 2),
                Ui.dp(this@MainActivity, 8), Ui.dp(this@MainActivity, 2))
            visibility = View.GONE
        }
        updateItem.addView(updateBadge)
        menu.addView(updateItem)
        menu.addView(menuItem(Screen.LOGS, "☰", "Nhật ký lỗi"))
        logoutItem = menuItem(null, "→", "Đăng xuất")
        menu.addView(logoutItem)
        side.addView(menu)

        side.addView(View(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
        })
        side.addView(Ui.muted(
            this,
            "Phiên bản ${UpdateManager.currentVersionName(this)} " +
                "(${UpdateManager.currentVersionCode(this)})",
            12f
        ).apply {
            setPadding(Ui.dp(this@MainActivity, 20), 0, 0, Ui.dp(this@MainActivity, 18))
        })
        return side
    }

    private fun menuItem(screen: Screen?, glyph: String, label: String): LinearLayout {
        val item = Ui.row(this).apply {
            setPadding(Ui.dp(this@MainActivity, 12), Ui.dp(this@MainActivity, 13),
                Ui.dp(this@MainActivity, 12), Ui.dp(this@MainActivity, 13))
            layoutParams = Ui.matchWrap(this@MainActivity, 2)
            isClickable = true
            isFocusable = true
            setOnClickListener {
                if (screen == null) {
                    drawer.closeDrawer(GravityCompat.START)
                    logout()
                } else {
                    showScreen(screen)
                    drawer.closeDrawer(GravityCompat.START)
                }
            }
        }
        item.addView(TextView(this).apply {
            text = glyph
            textSize = 16f
            gravity = Gravity.CENTER
            setTextColor(Ui.BRAND_DARK)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            background = Ui.rounded(Ui.BRAND_SOFT, 10, this@MainActivity)
            layoutParams = LinearLayout.LayoutParams(
                Ui.dp(this@MainActivity, 36), Ui.dp(this@MainActivity, 36))
        })
        item.addView(Ui.body(this, label, 16f).apply {
            setPadding(Ui.dp(this@MainActivity, 14), 0, 0, 0)
            layoutParams = LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        })
        if (screen != null) menuItems[screen] = item
        return item
    }

    private fun showScreen(screen: Screen) {
        currentScreen = screen
        screens.forEach { (key, view) ->
            view.visibility = if (key == screen) View.VISIBLE else View.GONE
        }
        menuItems.forEach { (key, item) ->
            item.background = if (key == screen)
                Ui.rounded(Ui.BRAND_SOFT, 12, this) else null
        }
        topTitle.text = when (screen) {
            Screen.DIAL -> "RoamReady"
            Screen.HISTORY -> "Lịch sử gọi"
            Screen.NUMBERS -> "Số của tôi"
            Screen.UPDATE -> "Cập nhật ứng dụng"
            Screen.LOGS -> "Nhật ký lỗi"
        }
        if (screen == Screen.HISTORY) loadHistory()
        if (screen == Screen.UPDATE) renderUpdate()
        if (screen == Screen.LOGS) renderLogs()
    }

    private fun buildDialScreen(): LinearLayout {
        val col = screenColumn()

        // Status card
        val statusCard = Ui.card(this)
        val statusRow = Ui.row(this)
        statusDot = Ui.dot(this, Ui.RED, 12)
        statusRow.addView(statusDot)
        statusTitle = Ui.title(this, "Chưa đăng nhập", 17f).apply {
            setPadding(Ui.dp(this@MainActivity, 10), 0, 0, 0)
        }
        statusRow.addView(statusTitle)
        statusCard.addView(statusRow)
        statusDetail = Ui.muted(this, "").apply {
            layoutParams = Ui.matchWrap(this@MainActivity, 8)
        }
        statusCard.addView(statusDetail)
        col.addView(statusCard)

        // Login card (shown when logged out)
        loginCard = Ui.card(this).apply {
            layoutParams = Ui.matchWrap(this@MainActivity, 16)
            gravity = Gravity.CENTER_HORIZONTAL
        }
        loginCard.addView(Ui.logo(this, 72))
        loginCard.addView(Ui.title(this, "Gọi trực tiếp bằng số RoamReady", 18f).apply {
            gravity = Gravity.CENTER
            layoutParams = Ui.matchWrap(this@MainActivity, 12)
        })
        loginCard.addView(Ui.muted(
            this,
            "Đăng nhập bằng tài khoản Google đã mua số trên roamready.cv. " +
                "Khách gọi vào số của anh, app này đổ chuông; anh gọi ra bằng chính số đó. Không AI."
        ).apply {
            gravity = Gravity.CENTER
            layoutParams = Ui.matchWrap(this@MainActivity, 8)
        })
        loginCard.addView(Ui.primaryButton(this, "Đăng nhập Google") { startLogin() }
            .apply { layoutParams = Ui.matchWrap(this@MainActivity, 16) })
        col.addView(loginCard)

        // Dial card
        dialCard = Ui.card(this).apply {
            layoutParams = Ui.matchWrap(this@MainActivity, 16)
        }
        dialCard.addView(Ui.title(this, "Quay số", 17f))
        dialCard.addView(Ui.muted(
            this, "Số quốc tế +84…, +1…, hoặc số Việt Nam 09…"
        ).apply { layoutParams = Ui.matchWrap(this@MainActivity, 4) })
        dialInput = EditText(this).apply {
            hint = "+1… hoặc 09…"
            textSize = 22f
            setTextColor(Ui.TEXT)
            setHintTextColor(Ui.MUTED)
            inputType = android.text.InputType.TYPE_CLASS_PHONE
            background = Ui.rounded(Ui.BG, 14, this@MainActivity, Ui.BORDER)
            setPadding(Ui.dp(this@MainActivity, 16), Ui.dp(this@MainActivity, 14),
                Ui.dp(this@MainActivity, 16), Ui.dp(this@MainActivity, 14))
            layoutParams = Ui.matchWrap(this@MainActivity, 14)
        }
        dialCard.addView(dialInput)
        callBtn = Ui.primaryButton(this, "☎  Gọi") { startOutgoing() }.apply {
            textSize = 19f
            minHeight = Ui.dp(this@MainActivity, 60)
            layoutParams = Ui.matchWrap(this@MainActivity, 14)
        }
        dialCard.addView(callBtn)
        dialCard.addView(Ui.ghostButton(this, "Làm mới / Đăng ký nhận cuộc gọi") { refresh() }
            .apply { layoutParams = Ui.matchWrap(this@MainActivity, 10) })
        col.addView(dialCard)

        // In-call card
        inCallCard = Ui.card(this).apply {
            layoutParams = Ui.matchWrap(this@MainActivity, 16)
            visibility = View.GONE
        }
        inCallPeer = Ui.title(this, "", 20f).apply { gravity = Gravity.CENTER }
        inCallCard.addView(inCallPeer)
        inCallTimer = Ui.muted(this, "Đang gọi…", 15f).apply {
            gravity = Gravity.CENTER
            layoutParams = Ui.matchWrap(this@MainActivity, 4)
        }
        inCallCard.addView(inCallTimer)
        val controlRow = Ui.row(this).apply {
            layoutParams = Ui.matchWrap(this@MainActivity, 16)
        }
        muteBtn = Ui.ghostButton(this, "Tắt tiếng") {
            CallManager.setMuted(!CallManager.isMuted())
            updateCallUi()
        }.apply {
            layoutParams = LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        speakerBtn = Ui.ghostButton(this, "Loa ngoài") {
            speakerOn = !speakerOn
            CallManager.setSpeaker(this@MainActivity, speakerOn)
            updateCallUi()
        }.apply {
            layoutParams = LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                .apply { leftMargin = Ui.dp(this@MainActivity, 10) }
        }
        controlRow.addView(muteBtn)
        controlRow.addView(speakerBtn)
        inCallCard.addView(controlRow)
        // DTMF keypad 3 x 4
        val keys = listOf(
            listOf("1", "2", "3"), listOf("4", "5", "6"),
            listOf("7", "8", "9"), listOf("*", "0", "#")
        )
        for ((rowIndex, rowKeys) in keys.withIndex()) {
            val row = Ui.row(this).apply {
                layoutParams = Ui.matchWrap(this@MainActivity, if (rowIndex == 0) 14 else 8)
            }
            for ((colIndex, key) in rowKeys.withIndex()) {
                row.addView(Ui.ghostButton(this, key) { CallManager.sendDigits(key) }
                    .apply {
                        textSize = 18f
                        layoutParams = LinearLayout.LayoutParams(0,
                            LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                            if (colIndex > 0) leftMargin = Ui.dp(this@MainActivity, 8)
                        }
                    })
            }
            inCallCard.addView(row)
        }
        inCallCard.addView(Button(this).apply {
            text = "Kết thúc cuộc gọi"
            textSize = 17f
            isAllCaps = false
            setTextColor(Color.WHITE)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            background = Ui.rounded(Ui.RED, 14, this@MainActivity)
            stateListAnimator = null
            minHeight = Ui.dp(this@MainActivity, 56)
            layoutParams = Ui.matchWrap(this@MainActivity, 16)
            setOnClickListener { CallManager.hangup(this@MainActivity); updateCallUi() }
        })
        col.addView(inCallCard)
        return col
    }

    private fun buildNumbersScreen(): LinearLayout {
        val col = screenColumn()
        col.addView(Ui.title(this, "Số của tôi", 20f))
        numbersHint = Ui.muted(
            this,
            "Bật Direct app để app đổ chuông khi khách gọi vào số đó. " +
                "Chạm vào một số để chọn làm số gọi đi."
        ).apply { layoutParams = Ui.matchWrap(this@MainActivity, 6) }
        col.addView(numbersHint)
        numbersBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = Ui.matchWrap(this@MainActivity, 14)
        }
        col.addView(numbersBox)
        col.addView(Ui.ghostButton(this, "Làm mới danh sách số") { refresh() }
            .apply { layoutParams = Ui.matchWrap(this@MainActivity, 14) })
        return col
    }

    private fun buildHistoryScreen(): LinearLayout {
        val col = screenColumn()
        val headerRow = Ui.row(this)
        headerRow.addView(Ui.title(this, "Lịch sử gọi", 20f).apply {
            layoutParams = LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        })
        headerRow.addView(Ui.ghostButton(this, "Làm mới") { loadHistory() }.apply {
            minHeight = Ui.dp(this@MainActivity, 42)
            setPadding(Ui.dp(this@MainActivity, 16), 0, Ui.dp(this@MainActivity, 16), 0)
        })
        col.addView(headerRow)
        historyStatus = Ui.muted(this, "").apply {
            layoutParams = Ui.matchWrap(this@MainActivity, 6)
        }
        col.addView(historyStatus)
        historyBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = Ui.matchWrap(this@MainActivity, 12)
        }
        col.addView(historyBox)
        return col
    }

    private fun buildUpdateScreen(): LinearLayout {
        val col = screenColumn()
        val card = Ui.card(this).apply { gravity = Gravity.CENTER_HORIZONTAL }
        card.addView(Ui.logo(this, 72))
        card.addView(Ui.title(this, "Cập nhật ứng dụng", 19f).apply {
            gravity = Gravity.CENTER
            layoutParams = Ui.matchWrap(this@MainActivity, 12)
        })
        updateStatus = Ui.body(this, "", 16f).apply {
            gravity = Gravity.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            layoutParams = Ui.matchWrap(this@MainActivity, 10)
        }
        card.addView(updateStatus)
        updateDetail = Ui.muted(this, "").apply {
            gravity = Gravity.CENTER
            layoutParams = Ui.matchWrap(this@MainActivity, 8)
        }
        card.addView(updateDetail)
        updateBtn = Ui.primaryButton(this, "Cập nhật ngay") { startUpdateDownload() }
            .apply {
                layoutParams = Ui.matchWrap(this@MainActivity, 18)
                visibility = View.GONE
            }
        card.addView(updateBtn)
        installPermBtn = Ui.primaryButton(this, "Mở cài đặt cấp quyền cài đặt") {
            installAfterPermission = true
            UpdateManager.openInstallPermissionSettings(this)
        }.apply {
            layoutParams = Ui.matchWrap(this@MainActivity, 10)
            visibility = View.GONE
        }
        card.addView(installPermBtn)
        card.addView(Ui.ghostButton(this, "Kiểm tra lại") { checkUpdate(manual = true) }
            .apply { layoutParams = Ui.matchWrap(this@MainActivity, 10) })
        openSiteBtn = Ui.ghostButton(this, "Mở roamready.cv") {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(Api.BASE)))
            } catch (e: Exception) {
                toast("Không mở được trình duyệt")
            }
        }.apply {
            layoutParams = Ui.matchWrap(this@MainActivity, 10)
            visibility = View.GONE
        }
        card.addView(openSiteBtn)
        col.addView(card)
        return col
    }

    private fun buildLogsScreen(): LinearLayout {
        val col = screenColumn()
        col.addView(Ui.title(this, "Nhật ký lỗi", 20f))
        col.addView(Ui.muted(
            this,
            "Log lưu trong máy (files/logs/roamready.log), tự xoay vòng. " +
                "Khi app lỗi, bấm Chia sẻ file log gửi cho team. " +
                "Log không chứa token/mật khẩu, số điện thoại đã che bớt."
        ).apply { layoutParams = Ui.matchWrap(this@MainActivity, 6) })
        val btnRow = Ui.row(this).apply {
            layoutParams = Ui.matchWrap(this@MainActivity, 12)
        }
        btnRow.addView(Ui.primaryButton(this, "Chia sẻ file log") { shareLog() }.apply {
            layoutParams = LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        })
        btnRow.addView(Ui.ghostButton(this, "Làm mới") { renderLogs() }.apply {
            layoutParams = LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                leftMargin = Ui.dp(this@MainActivity, 10)
            }
        })
        btnRow.addView(Ui.ghostButton(this, "Xóa log") {
            AppLog.clear(this)
            renderLogs()
            toast("Đã xóa nhật ký")
        }.apply {
            layoutParams = LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                leftMargin = Ui.dp(this@MainActivity, 10)
            }
        })
        col.addView(btnRow)
        val card = Ui.card(this).apply {
            layoutParams = Ui.matchWrap(this@MainActivity, 14)
        }
        logsText = TextView(this).apply {
            textSize = 11.5f
            typeface = Typeface.MONOSPACE
            setTextColor(Ui.TEXT)
            setTextIsSelectable(true)
        }
        card.addView(logsText)
        col.addView(card)
        return col
    }

    private fun renderLogs() {
        try {
            logsText.text = AppLog.readRecent(this)
        } catch (e: Throwable) {
            logsText.text = "(Không đọc được log: ${e.message})"
        }
    }

    private fun shareLog() {
        try {
            AppLog.log("LOG", "Người dùng chia sẻ file log")
            val file = AppLog.logFile(this)
            if (!file.exists()) file.writeText("(Chưa có log)\n")
            val uri = androidx.core.content.FileProvider.getUriForFile(
                this, "cv.roamready.app.fileprovider", file)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT,
                    "RoamReady log ${UpdateManager.currentVersionName(this@MainActivity)}")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(intent, "Gửi file log RoamReady"))
        } catch (e: Throwable) {
            AppLog.logError("LOG", "Chia sẻ log thất bại", e)
            toast("Không chia sẻ được log: ${e.message}")
        }
    }

    // ------------------------------------------------------------- rendering

    private fun isLoggedIn(): Boolean = !Prefs.sessionToken(this).isNullOrEmpty()

    private fun formatCredits(value: Double): String =
        if (value % 1.0 == 0.0) "${value.toLong()} credits"
        else String.format(Locale.US, "%.1f credits", value)

    private fun renderStatus() {
        val inCall = CallManager.callState in setOf("ringing-out", "connected", "ringing-in")
        val (dotColor, title) = when {
            inCall && CallManager.callState == "connected" ->
                Ui.GREEN_DOT to "Đang nói chuyện"
            inCall -> Ui.AMBER to "Đang gọi…"
            ready == Ready.READY -> Ui.GREEN_DOT to "Sẵn sàng nhận cuộc gọi"
            ready == Ready.LOADING -> Ui.AMBER to "Đang tải…"
            ready == Ready.NEED_DIRECT -> Ui.AMBER to "Chưa bật Direct app"
            ready == Ready.NO_NUMBERS -> Ui.RED to "Chưa có số Twilio"
            ready == Ready.EXPIRED -> Ui.RED to "Phiên đăng nhập hết hạn"
            ready == Ready.ERROR -> Ui.RED to "Có lỗi"
            else -> Ui.RED to "Chưa đăng nhập"
        }
        statusDot.background = Ui.circle(dotColor)
        topDot.background = Ui.circle(dotColor)
        statusTitle.text = title
        statusDetail.text = readyDetail
        statusDetail.visibility = if (readyDetail.isEmpty()) View.GONE else View.VISIBLE
        loginCard.visibility = if (isLoggedIn()) View.GONE else View.VISIBLE
        dialCard.visibility = if (isLoggedIn()) View.VISIBLE else View.GONE
    }

    private fun renderSidebar() {
        sideEmail.text = when {
            !isLoggedIn() -> "Chưa đăng nhập"
            email.isNotEmpty() -> email
            else -> "Đã đăng nhập Google"
        }
        sideNumber.text = "Số đang dùng: ${callerNumber.ifEmpty { "—" }}"
        val directOn = directNumbers.isNotEmpty()
        sideDirectDot.background = Ui.circle(if (directOn) Ui.GREEN_DOT else Ui.RED)
        sideDirectText.text = if (directOn)
            "Direct app: ĐÃ BẬT (${directNumbers.size} số)"
        else "Direct app: chưa bật"
        val bal = balance
        if (bal != null && isLoggedIn()) {
            sideBalance.text = "Số dư: ${formatCredits(bal)}"
            sideBalance.visibility = View.VISIBLE
        } else {
            sideBalance.visibility = View.GONE
        }
        logoutItem.visibility = if (isLoggedIn()) View.VISIBLE else View.GONE
        val latest = latestVersion
        updateBadge.visibility = if (latest != null && latest.ok &&
            latest.versionCode > UpdateManager.currentVersionCode(this)
        ) View.VISIBLE else View.GONE
    }

    private fun renderNumbers() {
        numbersBox.removeAllViews()
        if (!isLoggedIn()) {
            numbersBox.addView(Ui.card(this).apply {
                addView(Ui.body(this@MainActivity,
                    "Đăng nhập Google ở màn hình Quay số để xem số của anh."))
            })
            return
        }
        if (numbers.isEmpty()) {
            numbersBox.addView(Ui.card(this).apply {
                addView(Ui.body(this@MainActivity,
                    if (ready == Ready.LOADING) "Đang tải danh sách số…"
                    else "Chưa có số nào. Mua số trên roamready.cv rồi bấm Làm mới."))
            })
            return
        }
        val session = Prefs.sessionToken(this) ?: return
        for ((index, number) in numbers.withIndex()) {
            val isCaller = number == callerNumber
            val card = Ui.card(this).apply {
                layoutParams = Ui.matchWrap(this@MainActivity, if (index == 0) 0 else 12)
                if (isCaller) background =
                    Ui.rounded(Ui.BRAND_SOFT, 16, this@MainActivity, Ui.BRAND)
                isClickable = true
                setOnClickListener { selectCallerNumber(number) }
            }
            val topRow = Ui.row(this)
            topRow.addView(Ui.title(this, number, 18f).apply {
                layoutParams = LinearLayout.LayoutParams(0,
                    LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            })
            if (isCaller) {
                topRow.addView(TextView(this).apply {
                    text = "Số gọi đi"
                    textSize = 12f
                    setTextColor(Color.WHITE)
                    typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                    background = Ui.rounded(Ui.BRAND, 10, this@MainActivity)
                    setPadding(Ui.dp(this@MainActivity, 10), Ui.dp(this@MainActivity, 4),
                        Ui.dp(this@MainActivity, 10), Ui.dp(this@MainActivity, 4))
                })
            }
            card.addView(topRow)
            val toggleRow = Ui.row(this).apply {
                layoutParams = Ui.matchWrap(this@MainActivity, 10)
            }
            val directDot = Ui.dot(
                this, if (directNumbers.contains(number)) Ui.GREEN_DOT else Ui.RED, 9)
            toggleRow.addView(directDot)
            toggleRow.addView(Ui.body(
                this,
                if (directNumbers.contains(number))
                    "Direct app ĐÃ BẬT — app đổ chuông khi khách gọi vào"
                else "Direct app đang TẮT",
                13f
            ).apply {
                setPadding(Ui.dp(this@MainActivity, 8), 0, 0, 0)
                layoutParams = LinearLayout.LayoutParams(0,
                    LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            })
            val toggle = SwitchCompat(this).apply {
                isChecked = directNumbers.contains(number)
                setOnCheckedChangeListener { _, checked ->
                    if (suppressToggle) return@setOnCheckedChangeListener
                    thread {
                        try {
                            val (statusCode, obj) =
                                Api.setDirectApp(session, number, checked)
                            runOnUiThread {
                                if (obj.optBoolean("ok")) {
                                    toast("$number Direct app ${if (checked) "BẬT" else "TẮT"}")
                                    refresh()
                                } else {
                                    toast("Lỗi $statusCode: ${obj.optString("error")}")
                                    suppressToggle = true
                                    isChecked = !checked
                                    suppressToggle = false
                                }
                            }
                        } catch (e: Exception) {
                            runOnUiThread {
                                toast("Lỗi mạng: ${e.message}")
                                suppressToggle = true
                                isChecked = !checked
                                suppressToggle = false
                            }
                        }
                    }
                }
            }
            toggleRow.addView(toggle)
            card.addView(toggleRow)
            if (!isCaller) {
                card.addView(Ui.muted(this, "Chạm để chọn làm số gọi đi", 12f)
                    .apply { layoutParams = Ui.matchWrap(this@MainActivity, 8) })
            }
            numbersBox.addView(card)
        }
    }

    private fun selectCallerNumber(number: String) {
        if (number == callerNumber) {
            toast("$number đang là số gọi đi")
            return
        }
        callerNumber = number
        Prefs.setCallerNumber(this, number)
        renderNumbers()
        renderSidebar()
        toast("Số gọi đi: $number")
        if (!directNumbers.contains(number)) {
            toast("Lưu ý: số này chưa bật Direct app")
        }
        refresh() // re-fetch token bound to the chosen caller number
    }

    // --------------------------------------------------------------- history

    private fun loadHistory() {
        // Local first: instant and works offline.
        renderHistory(CallHistory.loadLocal(this), "Đang tải lịch sử từ máy chủ…")
        val session = Prefs.sessionToken(this)
        if (session.isNullOrEmpty()) {
            renderHistory(
                CallHistory.loadLocal(this),
                "Chưa đăng nhập — chỉ hiện lịch sử lưu trên máy này."
            )
            return
        }
        thread {
            try {
                val result = Api.fetchHistory(session)
                runOnUiThread {
                    val local = CallHistory.loadLocal(this)
                    if (result.ok) {
                        renderHistory(
                            CallHistory.merge(result.calls, local),
                            "Đã đồng bộ với máy chủ • chạm một mục để điền số, " +
                                "bấm Gọi để gọi lại ngay."
                        )
                    } else {
                        renderHistory(
                            local,
                            "Không tải được lịch sử từ máy chủ " +
                                "(${result.error.ifEmpty { "lỗi ${result.status}" }}) — " +
                                "đang hiện lịch sử trên máy."
                        )
                    }
                }
            } catch (e: Exception) {
                runOnUiThread {
                    renderHistory(
                        CallHistory.loadLocal(this),
                        "Mất mạng — đang hiện lịch sử lưu trên máy."
                    )
                }
            }
        }
    }

    private fun renderHistory(entries: List<CallHistory.Entry>, note: String) {
        historyStatus.text = note
        historyBox.removeAllViews()
        if (entries.isEmpty()) {
            historyBox.addView(Ui.card(this).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                addView(Ui.muted(this@MainActivity, "Chưa có cuộc gọi nào", 16f)
                    .apply { gravity = Gravity.CENTER })
            })
            return
        }
        for ((index, entry) in entries.withIndex()) {
            val missedLike = entry.status in setOf("missed", "rejected", "failed")
            val card = Ui.card(this).apply {
                layoutParams = Ui.matchWrap(this@MainActivity, if (index == 0) 0 else 10)
                setPadding(Ui.dp(this@MainActivity, 14), Ui.dp(this@MainActivity, 12),
                    Ui.dp(this@MainActivity, 14), Ui.dp(this@MainActivity, 12))
                isClickable = true
                setOnClickListener {
                    dialInput.setText(entry.peerNumber)
                    showScreen(Screen.DIAL)
                    toast("Đã điền số ${entry.peerNumber}")
                }
            }
            val row = Ui.row(this)
            row.addView(TextView(this).apply {
                text = when {
                    entry.status == "missed" -> "✕"
                    entry.direction == "out" -> "↗"
                    else -> "↙"
                }
                textSize = 17f
                gravity = Gravity.CENTER
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                setTextColor(if (missedLike) Ui.RED else Ui.BRAND_DARK)
                background = Ui.circle(if (missedLike) Ui.RED_SOFT else Ui.BRAND_SOFT)
                layoutParams = LinearLayout.LayoutParams(
                    Ui.dp(this@MainActivity, 40), Ui.dp(this@MainActivity, 40))
            })
            val texts = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(Ui.dp(this@MainActivity, 12), 0, 0, 0)
                layoutParams = LinearLayout.LayoutParams(0,
                    LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            }
            texts.addView(Ui.title(
                this, entry.peerNumber.ifEmpty { "Số không xác định" }, 16f))
            val meta = mutableListOf(CallHistory.statusLabel(entry))
            if (entry.seconds > 0) meta += CallHistory.formatDuration(entry.seconds)
            if (entry.charged > 0) meta += "-${formatCredits(entry.charged)}"
            if (entry.ownNumber.isNotEmpty()) meta += "qua ${entry.ownNumber}"
            texts.addView(Ui.muted(this, meta.joinToString(" • "), 12.5f)
                .apply { layoutParams = Ui.matchWrap(this@MainActivity, 2) })
            texts.addView(Ui.muted(this, CallHistory.formatTime(entry.atMs), 12.5f)
                .apply { layoutParams = Ui.matchWrap(this@MainActivity, 1) })
            row.addView(texts)
            row.addView(Ui.ghostButton(this, "Gọi") {
                dialInput.setText(entry.peerNumber)
                showScreen(Screen.DIAL)
                startOutgoing()
            }.apply {
                minHeight = Ui.dp(this@MainActivity, 42)
                setPadding(Ui.dp(this@MainActivity, 14), 0,
                    Ui.dp(this@MainActivity, 14), 0)
            })
            card.addView(row)
            historyBox.addView(card)
        }
    }

    // ---------------------------------------------------------------- update

    private fun checkUpdate(manual: Boolean) {
        if (manual) {
            updateStatus.text = "Đang kiểm tra bản mới…"
            updateDetail.text = currentVersionLine()
        }
        thread {
            try {
                val result = Api.fetchAppVersion()
                AppLog.log("UPDATE", "Kiểm tra update status=${result.status} ok=${result.ok} latest=${result.versionName} (${result.versionCode})")
                runOnUiThread {
                    latestVersion = result
                    renderUpdate()
                    renderSidebar()
                    if (result.ok &&
                        result.versionCode > UpdateManager.currentVersionCode(this)
                    ) {
                        if (!manual && !updateToastShown) {
                            updateToastShown = true
                            toast("Có bản cập nhật mới ${result.versionName} — " +
                                "mở menu ☰ → Cập nhật ứng dụng")
                        }
                    } else if (manual && result.ok) {
                        toast("Đang dùng bản mới nhất")
                    }
                }
            } catch (e: Exception) {
                AppLog.logError("UPDATE", "Kiểm tra update lỗi mạng", e)
                runOnUiThread {
                    if (manual) {
                        updateStatus.text = "Không kiểm tra được bản mới"
                        updateDetail.text = currentVersionLine() +
                            "\nLỗi mạng: ${e.message}"
                        openSiteBtn.visibility = View.VISIBLE
                    }
                }
            }
        }
    }

    private fun currentVersionLine(): String =
        "Bản đang dùng: ${UpdateManager.currentVersionName(this)} " +
            "(${UpdateManager.currentVersionCode(this)})"

    private fun renderUpdate() {
        if (downloading) return // progress text owns the screen
        val latest = latestVersion
        installPermBtn.visibility = View.GONE
        when {
            latest == null -> {
                updateStatus.text = "Đang kiểm tra bản mới…"
                updateDetail.text = currentVersionLine()
                updateBtn.visibility = View.GONE
                openSiteBtn.visibility = View.GONE
            }
            !latest.ok -> {
                updateStatus.text = "Không kiểm tra được bản mới"
                updateDetail.text = currentVersionLine() + "\n" +
                    latest.error.ifEmpty { "Máy chủ trả lỗi ${latest.status}." }
                updateBtn.visibility = View.GONE
                openSiteBtn.visibility = View.VISIBLE
            }
            latest.versionCode > UpdateManager.currentVersionCode(this) -> {
                updateStatus.text = "Có bản mới: ${latest.versionName}"
                val updated = CallHistory.parseAtMs(latest.updatedAt)
                val updatedLine = when {
                    updated > 0 -> "Ngày phát hành: " + SimpleDateFormat(
                        "dd/MM/yyyy", Locale.getDefault()).format(Date(updated))
                    latest.updatedAt.isNotEmpty() -> "Ngày phát hành: ${latest.updatedAt}"
                    else -> ""
                }
                updateDetail.text = listOf(
                    currentVersionLine(),
                    "Bản mới nhất: ${latest.versionName} (${latest.versionCode})",
                    updatedLine,
                    if (latest.notes.isNotEmpty()) "Ghi chú: ${latest.notes}"
                    else "Không có ghi chú phát hành."
                ).filter { it.isNotEmpty() }.joinToString("\n")
                if (UpdateManager.resolveApkUrl(latest.apkUrl).isEmpty()) {
                    updateDetail.text = updateDetail.text.toString() +
                        "\n\nMáy chủ chưa có link tải APK cho bản này. " +
                        "Anh mở roamready.cv để tải thủ công nhé."
                    updateBtn.visibility = View.GONE
                    openSiteBtn.visibility = View.VISIBLE
                } else {
                    updateBtn.visibility = View.VISIBLE
                    updateBtn.isEnabled = true
                    updateBtn.text = "Cập nhật ngay lên ${latest.versionName}"
                    openSiteBtn.visibility = View.GONE
                }
            }
            else -> {
                updateStatus.text = "Đang dùng bản mới nhất"
                updateDetail.text = currentVersionLine() +
                    if (latest.versionName.isNotEmpty())
                        "\nBản mới nhất trên máy chủ: ${latest.versionName} " +
                            "(${latest.versionCode})"
                    else ""
                updateBtn.visibility = View.GONE
                openSiteBtn.visibility = View.GONE
            }
        }
    }

    private fun startUpdateDownload() {
        val latest = latestVersion ?: return
        if (downloading) return
        if (UpdateManager.resolveApkUrl(latest.apkUrl).isEmpty()) {
            toast("Máy chủ chưa có link tải bản mới")
            openSiteBtn.visibility = View.VISIBLE
            return
        }
        downloading = true
        updateBtn.isEnabled = false
        updateBtn.text = "Đang tải…"
        updateStatus.text = "Đang tải bản ${latest.versionName}…"
        updateDetail.text = "Giữ app mở trong lúc tải. File APK sẽ lưu vào " +
            "thư mục Downloads của ứng dụng."
        UpdateManager.downloadApk(
            this, latest.apkUrl, latest.versionName,
            onProgress = { percent ->
                runOnUiThread {
                    updateStatus.text = if (percent >= 0)
                        "Đang tải bản ${latest.versionName}… $percent%"
                    else "Đang tải bản ${latest.versionName}…"
                }
            },
            onDone = { result ->
                runOnUiThread {
                    downloading = false
                    when (result) {
                        is UpdateManager.DownloadResult.Success -> {
                            pendingApk = result.file
                            if (UpdateManager.canInstall(this)) {
                                updateStatus.text = "Đã tải xong — đang mở trình cài đặt…"
                                updateDetail.text = "Bấm Cài đặt/Cập nhật trong " +
                                    "màn hình hệ thống để hoàn tất."
                                updateBtn.visibility = View.GONE
                                if (!UpdateManager.installApk(this, result.file)) {
                                    updateStatus.text = "Không mở được trình cài đặt"
                                    updateDetail.text = "File đã tải về nhưng hệ " +
                                        "thống không mở được trình cài đặt. " +
                                        "Hãy thử lại hoặc mở roamready.cv."
                                    openSiteBtn.visibility = View.VISIBLE
                                }
                            } else {
                                updateStatus.text = "Đã tải xong bản ${latest.versionName}"
                                updateDetail.text =
                                    "Android cần anh cho phép RoamReady cài ứng dụng " +
                                        "trước khi cập nhật:\n" +
                                        "1. Bấm nút bên dưới để mở Cài đặt.\n" +
                                        "2. Bật \"Cho phép từ nguồn này\" cho RoamReady.\n" +
                                        "3. Quay lại app — trình cài đặt sẽ tự mở."
                                updateBtn.visibility = View.GONE
                                installPermBtn.visibility = View.VISIBLE
                            }
                        }
                        is UpdateManager.DownloadResult.Failure -> {
                            updateStatus.text = "Cập nhật thất bại"
                            updateDetail.text = result.message
                            updateBtn.visibility = View.VISIBLE
                            updateBtn.isEnabled = true
                            updateBtn.text = "Thử tải lại"
                            openSiteBtn.visibility = View.VISIBLE
                        }
                    }
                }
            }
        )
    }

    // ------------------------------------------------------------------ auth

    private fun toast(msg: String) =
        Toast.makeText(this, msg, Toast.LENGTH_LONG).show()

    private fun requestPermissionsIfNeeded() {
        val wanted = mutableListOf(Manifest.permission.RECORD_AUDIO)
        if (Build.VERSION.SDK_INT >= 33) wanted += Manifest.permission.POST_NOTIFICATIONS
        val missing = wanted.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) ActivityCompat.requestPermissions(this, missing.toTypedArray(), 10)
    }

    private fun startLogin() {
        val state = ByteArray(24).also { SecureRandom().nextBytes(it) }
            .joinToString("") { "%02x".format(it) }
        Prefs.setAuthState(this, state)
        val url = "${Api.BASE}/auth/android/start?state=$state"
        try {
            CustomTabsIntent.Builder().build().launchUrl(this, Uri.parse(url))
        } catch (e: Exception) {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        }
    }

    private fun handleAuthIntent(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme != "cv.roamready.app" || data.host != "auth") return
        val state = data.getQueryParameter("state")
        val expected = Prefs.authState(this)
        if (expected == null || state != expected) {
            AppLog.log("AUTH", "Đăng nhập thất bại: state không khớp")
            ready = Ready.ERROR
            readyDetail = "Đăng nhập thất bại: state không khớp"
            renderStatus()
            return
        }
        Prefs.setAuthState(this, null)
        val token = data.getQueryParameter("token")
        val error = data.getQueryParameter("error")
        if (!token.isNullOrEmpty()) {
            AppLog.log("AUTH", "Đăng nhập Google thành công")
            Prefs.setSessionToken(this, token)
            ready = Ready.LOADING
            readyDetail = "Đăng nhập xong, đang tải số…"
        } else {
            AppLog.log("AUTH", "Đăng nhập thất bại error=${error ?: ""}")
            ready = Ready.ERROR
            readyDetail = "Đăng nhập thất bại${if (error != null) ": $error" else ""}"
        }
        renderStatus()
        renderSidebar()
    }

    private fun logout() {
        Prefs.setSessionToken(this, null)
        Prefs.setEmail(this, null)
        Prefs.setBalance(this, null)
        email = ""
        balance = null
        numbers = emptyList()
        directNumbers = emptySet()
        pushConfigured = false
        CallManager.voiceToken = null
        CallManager.registered = false
        ready = Ready.LOGGED_OUT
        readyDetail = "Đã đăng xuất. Đăng nhập Google để gọi và nhận cuộc gọi."
        renderStatus()
        renderSidebar()
        renderNumbers()
        showScreen(Screen.DIAL)
        toast("Đã đăng xuất")
    }

    // --------------------------------------------------------------- refresh

    @Volatile private var refreshing = false

    private fun refresh() {
        if (refreshing) return
        val session = Prefs.sessionToken(this)
        if (session.isNullOrEmpty()) {
            ready = Ready.LOGGED_OUT
            if (readyDetail.isEmpty()) {
                readyDetail = "Đăng nhập Google để gọi và nhận cuộc gọi " +
                    "bằng số RoamReady của anh."
            }
            renderStatus()
            renderSidebar()
            renderNumbers()
            return
        }
        ready = Ready.LOADING
        readyDetail = "Đang tải số và đăng ký nhận cuộc gọi…"
        renderStatus()
        refreshing = true
        thread {
            try {
                val savedCaller = Prefs.callerNumber(this)
                val result = Api.fetchVoiceToken(session, savedCaller)
                runOnUiThread { refreshing = false; onTokenResult(result) }
            } catch (e: Exception) {
                AppLog.logError("API", "fetchVoiceToken lỗi mạng", e)
                runOnUiThread {
                    refreshing = false
                    ready = Ready.ERROR
                    readyDetail = "Lỗi mạng: ${e.message}\nBấm Làm mới để thử lại."
                    renderStatus()
                    renderSidebar()
                }
            }
        }
    }

    private fun onTokenResult(r: Api.TokenResult) {
        AppLog.log("API", "fetchVoiceToken status=${r.status} ok=${r.ok} code=${r.code} numbers=${r.numbers.size} direct=${r.directAppNumbers.size} push=${r.pushConfigured}")
        numbers = r.numbers
        directNumbers = r.directAppNumbers.toSet()
        pushConfigured = r.pushConfigured
        if (r.callerNumber.isNotEmpty()) {
            callerNumber = r.callerNumber
            Prefs.setCallerNumber(this, callerNumber)
        }
        if (r.email.isNotEmpty()) {
            email = r.email
            Prefs.setEmail(this, email)
        }
        if (r.balance != null) {
            balance = r.balance
            Prefs.setBalance(this, balance)
        }
        when {
            r.status == 401 -> {
                Prefs.setSessionToken(this, null)
                Prefs.setEmail(this, null)
                Prefs.setBalance(this, null)
                email = ""
                balance = null
                ready = Ready.EXPIRED
                readyDetail = "Phiên đăng nhập hết hạn (2 giờ) — đăng nhập lại nhé."
            }
            r.ok -> {
                CallManager.register(this, r.voiceToken, r.identity)
                ready = Ready.READY
                readyDetail = buildString {
                    append("Số gọi đi: $callerNumber")
                    balance?.let { append("\nSố dư: ${formatCredits(it)}") }
                    append(
                        "\nĐổ chuông khi app đóng: " +
                            if (r.pushConfigured) "ĐÃ bật"
                            else "chưa cấu hình (chỉ đổ chuông khi app đang mở)"
                    )
                    append("\nGiá tạm tính: gọi vào 5 credits/phút, gọi ra 10 credits/phút")
                }
            }
            r.code == "direct_app_disabled" -> {
                ready = Ready.NEED_DIRECT
                readyDetail = "Bật Direct app cho ít nhất 1 số ở mục \"Số của tôi\" " +
                    "(menu ☰) rồi bấm Làm mới."
            }
            r.code == "no_numbers" -> {
                ready = Ready.NO_NUMBERS
                readyDetail = "Tài khoản chưa có số Twilio — mua số trên " +
                    "roamready.cv trước nhé."
            }
            else -> {
                ready = Ready.ERROR
                readyDetail = "Lỗi: ${r.error.ifEmpty { r.code }} (${r.status})"
            }
        }
        renderStatus()
        renderSidebar()
        renderNumbers()
        updateCallUi()
    }

    // ------------------------------------------------------------------ call

    private fun startOutgoing() {
        // Normalize like the server: 00 -> +, Vietnamese trunk
        // 0xxxxxxxxx / bare 84xxxxxxxxx -> +84xxxxxxxxx, so Lee
        // can dial a VN number the way he types it on his phone.
        var dest = dialInput.text.toString().replace(Regex("[\\s().-]"), "")
        if (dest.startsWith("00")) dest = "+" + dest.substring(2)
        if (Regex("^0[35789]\\d{8}$").matches(dest) ||
            Regex("^02\\d{9}$").matches(dest)) {
            dest = "+84" + dest.substring(1)
        } else if (Regex("^84[35789]\\d{8}$").matches(dest)) {
            dest = "+$dest"
        }
        if (!Regex("^\\+[1-9]\\d{6,14}$").matches(dest)) {
            toast("Nhập số dạng +849... hoặc 09... (VN), +1... (Mỹ/Canada)")
            return
        }
        if (CallManager.voiceToken.isNullOrEmpty()) {
            toast("Chưa sẵn sàng — bấm Làm mới trước")
            refresh()
            return
        }
        requestPermissionsIfNeeded()
        AppLog.log("CALL", "Gọi đi tới $dest từ ${callerNumber.ifEmpty { "?" }}")
        CallManager.call(this, dest, callerNumber.ifEmpty { null })
        updateCallUi()
    }

    private fun onCallEvent(event: String) {
        AppLog.log("CALL", "Sự kiện gọi: $event state=${CallManager.callState}")
        when {
            event == "registered" -> {
                if (ready == Ready.READY &&
                    !readyDetail.contains("Đã đăng ký nhận cuộc gọi")
                ) {
                    readyDetail = readyDetail.replace(
                        "Đổ chuông khi app đóng:",
                        "Đã đăng ký nhận cuộc gọi ✓\nĐổ chuông khi app đóng:"
                    )
                }
                renderStatus()
            }
            event.startsWith("register_error") ||
                event.startsWith("register_exception") -> {
                readyDetail = "Đăng ký nhận cuộc gọi lỗi: " +
                    event.substringAfter(":") + "\nBấm Làm mới để thử lại."
                if (ready == Ready.READY) ready = Ready.ERROR
                renderStatus()
            }
            event == "incoming" -> {
                readyDetail = "Cuộc gọi đến: ${CallManager.peerNumber}"
                renderStatus()
            }
            event == "calling" || event == "ringing" -> renderStatus()
            event == "connected" -> renderStatus()
            event == "disconnected" || event == "hangup" ||
                event == "rejected" || event == "cancelled" -> {
                speakerOn = false
                if (isLoggedIn() && ready != Ready.NEED_DIRECT &&
                    ready != Ready.NO_NUMBERS && ready != Ready.EXPIRED
                ) {
                    // Recompute the ready detail (balance may have changed).
                    refresh()
                } else {
                    renderStatus()
                }
                if (currentScreen == Screen.HISTORY) loadHistory()
            }
            event.startsWith("connect_failure") -> {
                readyDetail = "Gọi thất bại: ${event.removePrefix("connect_failure:")}\n" +
                    "Kiểm tra số đích đúng định dạng quốc tế, bấm Làm mới rồi gọi lại. " +
                    "Nếu gọi số nước ngoài, nước đó cần được bật quyền gọi ra trên Twilio."
                renderStatus()
                if (currentScreen == Screen.HISTORY) loadHistory()
            }
        }
        updateCallUi()
    }

    private fun updateCallUi() {
        if (!::inCallCard.isInitialized) return
        val inCall = CallManager.activeCall != null ||
            CallManager.callState in setOf("ringing-out", "connected", "ringing-in")
        inCallCard.visibility = if (inCall) View.VISIBLE else View.GONE
        callBtn.isEnabled = !inCall
        callBtn.alpha = if (inCall) 0.5f else 1f
        if (inCall) {
            inCallPeer.text = CallManager.peerNumber.ifEmpty { "Đang gọi…" }
            muteBtn.text = if (CallManager.isMuted()) "Bật tiếng" else "Tắt tiếng"
            muteBtn.background = Ui.rounded(
                if (CallManager.isMuted()) Ui.BRAND_SOFT else Color.WHITE,
                14, this, Ui.BORDER
            )
            speakerBtn.text = if (speakerOn) "Loa ngoài: BẬT" else "Loa ngoài"
            speakerBtn.background = Ui.rounded(
                if (speakerOn) Ui.BRAND_SOFT else Color.WHITE, 14, this, Ui.BORDER
            )
            updateCallTimer()
        }
        renderStatus()
    }

    private fun updateCallTimer() {
        if (!::inCallTimer.isInitialized) return
        if (inCallCard.visibility != View.VISIBLE) return
        val now = System.currentTimeMillis()
        inCallTimer.text = when {
            CallManager.callState == "connected" && CallManager.connectedAtMs > 0 ->
                "Đang nói chuyện • " + CallHistory.formatClock(
                    ((now - CallManager.connectedAtMs) / 1000).toInt().coerceAtLeast(0)
                )
            CallManager.callState == "ringing-in" -> "Đang đổ chuông…"
            CallManager.callStartedAtMs > 0 ->
                "Đang gọi… " + CallHistory.formatClock(
                    ((now - CallManager.callStartedAtMs) / 1000).toInt().coerceAtLeast(0)
                )
            else -> "Đang gọi…"
        }
    }

    companion object {
        @Volatile private var updateToastShown = false
    }
}
