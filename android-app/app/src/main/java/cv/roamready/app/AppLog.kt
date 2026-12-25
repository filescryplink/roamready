package cv.roamready.app

import android.content.Context
import android.os.Build
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * File log trong bộ nhớ app: files/logs/roamready.log (xoay vòng,
 * tối đa ~512KB + 1 file cũ). Ghi crash + sự kiện chính để xem
 * trong mục "Nhật ký lỗi" và chia sẻ cho team. Không bao giờ ghi
 * token/mật khẩu/secret; số điện thoại được che bớt.
 */
object AppLog {
    private const val MAX_BYTES = 512 * 1024
    @Volatile private var appCtx: Context? = null
    @Volatile private var handlerInstalled = false

    fun init(ctx: Context) {
        appCtx = ctx.applicationContext
        installCrashHandler()
    }

    fun logFile(ctx: Context): File {
        val dir = File(ctx.filesDir, "logs")
        if (!dir.exists()) dir.mkdirs()
        return File(dir, "roamready.log")
    }

    private fun mask(text: String): String {
        var out = text
        // Che token/secret nếu lỡ lọt vào message
        out = out.replace(Regex("(?i)(token|password|secret|authorization)[=:\\s]+\\S+"), "$1=***")
        // Che số điện thoại: giữ 3 số đầu + 2 số cuối
        out = out.replace(Regex("\\+?\\d[\\d\\s().-]{6,}\\d")) { m ->
            val digits = m.value.filter { it.isDigit() }
            if (digits.length >= 7) {
                val prefix = if (m.value.trimStart().startsWith("+")) "+" else ""
                prefix + digits.take(3) + "***" + digits.takeLast(2)
            } else m.value
        }
        return out
    }

    @Synchronized
    fun log(tag: String, message: String) {
        val ctx = appCtx ?: return
        try {
            val file = logFile(ctx)
            if (file.exists() && file.length() > MAX_BYTES) {
                val old = File(file.parentFile, "roamready.log.1")
                if (old.exists()) old.delete()
                file.renameTo(old)
            }
            val ts = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(Date())
            file.appendText("$ts [$tag] ${mask(message)}\n")
        } catch (_: Throwable) {
            // Log không bao giờ được làm crash app
        }
    }

    fun logError(tag: String, message: String, e: Throwable? = null) {
        if (e == null) {
            log(tag, "ERROR $message")
        } else {
            val sw = StringWriter()
            e.printStackTrace(PrintWriter(sw))
            log(tag, "ERROR $message\n${sw.toString().take(4000)}")
        }
    }

    fun deviceLine(ctx: Context): String {
        val version = try {
            val pi = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
            "${pi.versionName} (${pi.longVersionCode})"
        } catch (_: Throwable) { "?" }
        return "app=$version model=${Build.MANUFACTURER} ${Build.MODEL} " +
            "android=${Build.VERSION.RELEASE} (SDK ${Build.VERSION.SDK_INT})"
    }

    private fun installCrashHandler() {
        if (handlerInstalled) return
        handlerInstalled = true
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, e ->
            try {
                val ctx = appCtx
                if (ctx != null) {
                    val sw = StringWriter()
                    e.printStackTrace(PrintWriter(sw))
                    log("CRASH", "thread=${thread.name} ${deviceLine(ctx)}\n${sw}")
                }
            } catch (_: Throwable) {
            }
            if (previous != null) {
                previous.uncaughtException(thread, e)
            } else {
                android.os.Process.killProcess(android.os.Process.myPid())
            }
        }
    }

    fun readRecent(ctx: Context, maxChars: Int = 60_000): String {
        return try {
            val file = logFile(ctx)
            if (!file.exists() || file.length() == 0L) return "(Chưa có log)"
            val text = file.readText()
            if (text.length > maxChars) "…(cắt bớt phần cũ)…\n" + text.takeLast(maxChars) else text
        } catch (e: Throwable) {
            "(Không đọc được log: ${e.message})"
        }
    }

    fun clear(ctx: Context) {
        try {
            logFile(ctx).delete()
            File(File(ctx.filesDir, "logs"), "roamready.log.1").delete()
        } catch (_: Throwable) {
        }
        log("LOG", "Đã xóa nhật ký")
    }
}
