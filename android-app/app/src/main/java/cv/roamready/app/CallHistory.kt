package cv.roamready.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Call history: every call made/received through the app is recorded
 * locally (SharedPreferences JSON, newest first, capped) by CallManager,
 * so the history screen works offline. When online the server list
 * (GET /api/direct-call/history) is merged in and duplicates removed.
 *
 * Dedupe rule: same server id, or same direction + peer number with
 * start times within [DEDUPE_WINDOW_MS] of each other. On a duplicate
 * the server entry wins (it carries charged credits), except that a
 * longer locally-measured duration is kept if the server reports 0.
 */
object CallHistory {
    private const val PREFS = "roamready_history"
    private const val KEY = "calls_json"
    private const val MAX_ENTRIES = 200
    private const val DEDUPE_WINDOW_MS = 180_000L // 3 minutes

    // direction: "out" | "in"
    // status: completed | missed | rejected | failed | cancelled | no_answer
    data class Entry(
        val id: String,
        val direction: String,
        val peerNumber: String,
        val ownNumber: String,
        val status: String,
        val seconds: Int,
        val charged: Double = 0.0,
        val atMs: Long,
        val fromServer: Boolean = false
    )

    @Synchronized
    fun loadLocal(ctx: Context): List<Entry> {
        val raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { i ->
                val o = arr.optJSONObject(i) ?: return@mapNotNull null
                Entry(
                    id = o.optString("id"),
                    direction = normalizeDirection(o.optString("direction")),
                    peerNumber = o.optString("peerNumber"),
                    ownNumber = o.optString("ownNumber"),
                    status = normalizeStatus(o.optString("status")),
                    seconds = o.optInt("seconds"),
                    charged = o.optDouble("charged", 0.0),
                    atMs = o.optLong("at"),
                    fromServer = false
                )
            }.filter { it.atMs > 0 }
        } catch (e: Exception) {
            emptyList()
        }
    }

    @Synchronized
    fun addLocal(ctx: Context, entry: Entry) {
        val merged = merge(listOf(entry), loadLocal(ctx))
        val arr = JSONArray()
        merged.filter { !it.fromServer }.take(MAX_ENTRIES).forEach { e ->
            arr.put(
                JSONObject()
                    .put("id", e.id)
                    .put("direction", e.direction)
                    .put("peerNumber", e.peerNumber)
                    .put("ownNumber", e.ownNumber)
                    .put("status", e.status)
                    .put("seconds", e.seconds)
                    .put("charged", e.charged)
                    .put("at", e.atMs)
            )
        }
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY, arr.toString()).apply()
    }

    /**
     * Merge server + local lists, newest first, duplicates removed.
     * Server entries are considered first so they win a duplicate pair.
     */
    fun merge(server: List<Entry>, local: List<Entry>): List<Entry> {
        val out = mutableListOf<Entry>()
        for (candidate in server + local) {
            val dupIndex = out.indexOfFirst { isDuplicate(it, candidate) }
            if (dupIndex < 0) {
                out += candidate
            } else {
                val kept = out[dupIndex]
                // Keep the kept (server-first) entry, but do not lose a
                // real duration/charged value the other side knows.
                out[dupIndex] = kept.copy(
                    seconds = if (kept.seconds > 0) kept.seconds else candidate.seconds,
                    charged = if (kept.charged > 0) kept.charged else candidate.charged,
                    ownNumber = kept.ownNumber.ifEmpty { candidate.ownNumber }
                )
            }
        }
        return out.sortedByDescending { it.atMs }
    }

    private fun isDuplicate(a: Entry, b: Entry): Boolean {
        if (a.id.isNotEmpty() && a.id == b.id) return true
        return a.direction == b.direction &&
            a.peerNumber.isNotEmpty() && a.peerNumber == b.peerNumber &&
            kotlin.math.abs(a.atMs - b.atMs) <= DEDUPE_WINDOW_MS
    }

    fun normalizeDirection(raw: String): String {
        val s = raw.lowercase(Locale.US)
        return if (s.contains("out")) "out" else "in"
    }

    fun normalizeStatus(raw: String): String = when (raw.lowercase(Locale.US).trim()) {
        "completed", "answered", "complete", "connected" -> "completed"
        "missed" -> "missed"
        "rejected", "declined", "reject" -> "rejected"
        "failed", "failure", "error", "busy" -> "failed"
        "cancelled", "canceled", "cancel" -> "cancelled"
        "no_answer", "no-answer", "noanswer", "unanswered" -> "no_answer"
        "" -> "completed"
        else -> raw.lowercase(Locale.US).trim()
    }

    fun statusLabel(entry: Entry): String = when (entry.status) {
        "completed" -> if (entry.direction == "out") "Gọi đi" else "Gọi đến"
        "missed" -> "Cuộc gọi nhỡ"
        "rejected" -> "Đã từ chối"
        "failed" -> "Thất bại"
        "cancelled" -> "Đã hủy"
        "no_answer" -> "Không nghe máy"
        else -> entry.status
    }

    fun formatDuration(seconds: Int): String {
        if (seconds <= 0) return ""
        val m = seconds / 60
        val s = seconds % 60
        return if (m > 0) "${m} phút ${s} giây" else "${s} giây"
    }

    fun formatClock(seconds: Int): String =
        String.format(Locale.US, "%02d:%02d", seconds / 60, seconds % 60)

    fun formatTime(atMs: Long): String {
        if (atMs <= 0) return ""
        val time = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(atMs))
        val cal = java.util.Calendar.getInstance().apply {
            set(java.util.Calendar.HOUR_OF_DAY, 0)
            set(java.util.Calendar.MINUTE, 0)
            set(java.util.Calendar.SECOND, 0)
            set(java.util.Calendar.MILLISECOND, 0)
        }
        val startOfToday = cal.timeInMillis
        val dayMs = 24L * 60 * 60 * 1000
        return when {
            atMs >= startOfToday -> "Hôm nay $time"
            atMs >= startOfToday - dayMs -> "Hôm qua $time"
            else -> SimpleDateFormat("dd/MM/yyyy HH:mm", Locale.getDefault())
                .format(Date(atMs))
        }
    }

    /**
     * Parse a server timestamp that may be epoch ms, epoch seconds,
     * a numeric string, or an ISO-8601 string. Returns 0 if unknown.
     */
    fun parseAtMs(value: Any?): Long {
        return when (value) {
            null -> 0L
            is Number -> fromEpoch(value.toDouble())
            is String -> {
                val s = value.trim()
                s.toDoubleOrNull()?.let { return fromEpoch(it) }
                try {
                    java.time.Instant.parse(s).toEpochMilli()
                } catch (e: Exception) {
                    try {
                        java.time.OffsetDateTime.parse(s).toInstant().toEpochMilli()
                    } catch (e2: Exception) {
                        try {
                            java.time.LocalDateTime.parse(
                                s.replace(" ", "T").removeSuffix("Z")
                            ).atZone(java.time.ZoneId.systemDefault())
                                .toInstant().toEpochMilli()
                        } catch (e3: Exception) {
                            0L
                        }
                    }
                }
            }
            else -> 0L
        }
    }

    private fun fromEpoch(v: Double): Long = when {
        v <= 0 -> 0L
        v > 1e12 -> v.toLong()          // already milliseconds
        v > 1e9 -> (v * 1000).toLong()  // seconds
        else -> 0L
    }
}
