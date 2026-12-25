package cv.roamready.app

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import androidx.core.content.FileProvider
import java.io.File
import kotlin.concurrent.thread

/**
 * In-app update: check GET /api/app/version, download the APK with
 * DownloadManager into the app's external Downloads folder, verify it
 * is a real APK (PK zip magic + package name), then hand it to the
 * system installer via FileProvider.
 */
object UpdateManager {

    fun currentVersionCode(ctx: Context): Int = try {
        val info = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P)
            info.longVersionCode.toInt()
        else @Suppress("DEPRECATION") info.versionCode
    } catch (e: Exception) {
        0
    }

    fun currentVersionName(ctx: Context): String = try {
        ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: ""
    } catch (e: Exception) {
        ""
    }

    /** Resolve a possibly-relative apkUrl against the site origin. */
    fun resolveApkUrl(apkUrl: String): String {
        val url = apkUrl.trim()
        return when {
            url.isEmpty() -> ""
            url.startsWith("http://") || url.startsWith("https://") -> url
            url.startsWith("/") -> Api.BASE + url
            else -> Api.BASE + "/" + url
        }
    }

    fun canInstall(ctx: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
            ctx.packageManager.canRequestPackageInstalls()

    /** Open the system screen where the user allows installs from this app. */
    fun openInstallPermissionSettings(ctx: Context) {
        try {
            ctx.startActivity(
                Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + ctx.packageName)
                ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        } catch (e: Exception) {
            try {
                ctx.startActivity(
                    Intent(Settings.ACTION_SECURITY_SETTINGS)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            } catch (ignored: Exception) { /* nothing else to do */ }
        }
    }

    sealed class DownloadResult {
        data class Success(val file: File) : DownloadResult()
        data class Failure(val message: String) : DownloadResult()
    }

    /**
     * Download [apkUrl] with DownloadManager and poll until it finishes
     * (polling avoids receiver-export pitfalls across Android versions
     * and gives progress). Callbacks run on a background thread;
     * [onProgress] receives 0..100, or -1 when size is unknown.
     */
    fun downloadApk(
        ctx: Context,
        apkUrl: String,
        versionName: String,
        onProgress: (Int) -> Unit,
        onDone: (DownloadResult) -> Unit
    ) {
        val appCtx = ctx.applicationContext
        val url = resolveApkUrl(apkUrl)
        if (url.isEmpty()) {
            onDone(DownloadResult.Failure("Máy chủ chưa có link tải bản mới (apkUrl trống)."))
            return
        }
        thread {
            try {
                val dir = appCtx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
                    ?: appCtx.filesDir
                if (!dir.exists()) dir.mkdirs()
                val safeName = versionName.replace(Regex("[^A-Za-z0-9._-]"), "_")
                    .ifEmpty { "latest" }
                val dest = File(dir, "roamready-$safeName.apk")
                if (dest.exists()) dest.delete()

                val dm = appCtx.getSystemService(Context.DOWNLOAD_SERVICE)
                    as DownloadManager
                val request = DownloadManager.Request(Uri.parse(url)).apply {
                    setTitle("RoamReady $versionName")
                    setDescription("Đang tải bản cập nhật RoamReady")
                    setNotificationVisibility(
                        DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
                    )
                    // App-specific external Downloads dir; matches the
                    // FileProvider external-files-path "Download/".
                    setDestinationInExternalFilesDir(
                        appCtx, Environment.DIRECTORY_DOWNLOADS, dest.name
                    )
                    setMimeType("application/vnd.android.package-archive")
                }
                val downloadId = dm.enqueue(request)

                val deadline = System.currentTimeMillis() + 10 * 60 * 1000L
                var lastPercent = -2
                while (System.currentTimeMillis() < deadline) {
                    val cursor = dm.query(
                        DownloadManager.Query().setFilterById(downloadId)
                    )
                    if (cursor == null || !cursor.moveToFirst()) {
                        cursor?.close()
                        onDone(DownloadResult.Failure("Không theo dõi được lượt tải. Hãy thử lại."))
                        return@thread
                    }
                    val status = cursor.getInt(
                        cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)
                    )
                    val downloaded = cursor.getLong(
                        cursor.getColumnIndexOrThrow(
                            DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR
                        )
                    )
                    val total = cursor.getLong(
                        cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)
                    )
                    val reason = cursor.getInt(
                        cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON)
                    )
                    cursor.close()

                    when (status) {
                        DownloadManager.STATUS_SUCCESSFUL -> {
                            val problem = verifyApk(appCtx, dest)
                            if (problem == null) {
                                onDone(DownloadResult.Success(dest))
                            } else {
                                onDone(DownloadResult.Failure(problem))
                            }
                            return@thread
                        }
                        DownloadManager.STATUS_FAILED -> {
                            onDone(
                                DownloadResult.Failure(
                                    "Tải bản cập nhật thất bại (mã $reason). " +
                                        "Kiểm tra mạng rồi thử lại."
                                )
                            )
                            return@thread
                        }
                        else -> {
                            val percent = if (total > 0)
                                ((downloaded * 100) / total).toInt() else -1
                            if (percent != lastPercent) {
                                lastPercent = percent
                                onProgress(percent)
                            }
                        }
                    }
                    Thread.sleep(700)
                }
                try { dm.remove(downloadId) } catch (ignored: Exception) {}
                onDone(DownloadResult.Failure("Tải quá lâu (hơn 10 phút) nên đã hủy. Hãy thử lại khi mạng tốt hơn."))
            } catch (e: Exception) {
                onDone(DownloadResult.Failure("Lỗi tải bản cập nhật: ${e.message}"))
            }
        }
    }

    /**
     * Verify the downloaded file really is our APK: exists, non-trivial
     * size, starts with the PK zip magic, and its package name matches.
     * Returns null when OK, otherwise a Vietnamese error message.
     */
    fun verifyApk(ctx: Context, file: File): String? {
        if (!file.exists() || file.length() < 100_000L) {
            return "File tải về không đầy đủ (${file.length()} byte). Hãy tải lại."
        }
        val magicOk = try {
            file.inputStream().use { input ->
                val b = ByteArray(2)
                input.read(b) == 2 && b[0] == 'P'.code.toByte() &&
                    b[1] == 'K'.code.toByte()
            }
        } catch (e: Exception) {
            false
        }
        if (!magicOk) {
            return "File tải về không phải APK thật. Hãy tải lại hoặc mở roamready.cv để tải thủ công."
        }
        val archive = try {
            ctx.packageManager.getPackageArchiveInfo(file.absolutePath, 0)
        } catch (e: Exception) {
            null
        }
        if (archive == null) {
            return "Không đọc được file APK tải về. Hãy tải lại."
        }
        if (archive.packageName != ctx.packageName) {
            return "File tải về không phải ứng dụng RoamReady (${archive.packageName}). Đã hủy cài đặt."
        }
        return null
    }

    /** Hand a verified APK to the system installer. */
    fun installApk(ctx: Context, file: File): Boolean {
        return try {
            val uri = FileProvider.getUriForFile(
                ctx, ctx.packageName + ".fileprovider", file
            )
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or
                        Intent.FLAG_ACTIVITY_NEW_TASK
                )
            }
            ctx.startActivity(intent)
            true
        } catch (e: Exception) {
            false
        }
    }
}
