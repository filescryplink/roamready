package cv.roamready.app

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** RoamReady backend contract (direct call, no AI). */
object Api {
    const val BASE = "https://roamready.cv"

    data class TokenResult(
        val ok: Boolean,
        val status: Int,
        val voiceToken: String = "",
        val identity: String = "",
        val callerNumber: String = "",
        val numbers: List<String> = emptyList(),
        val directAppNumbers: List<String> = emptyList(),
        val pushConfigured: Boolean = false,
        val email: String = "",
        val balance: Double? = null,
        val error: String = "",
        val code: String = ""
    )

    data class AppVersion(
        val ok: Boolean,
        val status: Int,
        val versionCode: Int = 0,
        val versionName: String = "",
        val apkUrl: String = "",
        val notes: String = "",
        val updatedAt: String = "",
        val error: String = ""
    )

    data class HistoryResult(
        val ok: Boolean,
        val status: Int,
        val calls: List<CallHistory.Entry> = emptyList(),
        val error: String = ""
    )

    private fun request(
        method: String, path: String, session: String?, body: JSONObject? = null
    ): Pair<Int, JSONObject> {
        val conn = URL(BASE + path).openConnection() as HttpURLConnection
        conn.requestMethod = method
        conn.connectTimeout = 15000
        conn.readTimeout = 20000
        if (!session.isNullOrEmpty()) {
            conn.setRequestProperty("Authorization", "Bearer $session")
        }
        conn.setRequestProperty("Accept", "application/json")
        if (body != null) {
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json")
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        }
        val status = conn.responseCode
        val stream = if (status in 200..299) conn.inputStream else conn.errorStream
        val text = stream?.bufferedReader()?.readText() ?: "{}"
        conn.disconnect()
        return status to try { JSONObject(text) } catch (e: Exception) { JSONObject() }
    }

    private fun jsonList(obj: JSONObject, key: String): List<String> {
        val arr = obj.optJSONArray(key) ?: return emptyList()
        return (0 until arr.length()).mapNotNull { arr.optString(it).takeIf { s -> s.isNotEmpty() } }
    }

    fun fetchVoiceToken(session: String, callerNumber: String? = null): TokenResult {
        val path = if (callerNumber.isNullOrEmpty()) "/api/direct-call/token"
            else "/api/direct-call/token?callerNumber=" +
                java.net.URLEncoder.encode(callerNumber, "UTF-8")
        val (status, obj) = request("GET", path, session)
        return TokenResult(
            ok = obj.optBoolean("ok"),
            status = status,
            voiceToken = obj.optString("token"),
            identity = obj.optString("identity"),
            callerNumber = obj.optString("callerNumber"),
            numbers = jsonList(obj, "numbers"),
            directAppNumbers = jsonList(obj, "directAppNumbers"),
            pushConfigured = obj.optBoolean("pushConfigured"),
            email = obj.optString("email"),
            balance = if (obj.has("balance") && !obj.isNull("balance"))
                obj.optDouble("balance") else null,
            error = obj.optString("error"),
            code = obj.optString("code")
        )
    }

    fun setDirectApp(session: String, phoneNumber: String, directApp: Boolean): Pair<Int, JSONObject> {
        return request(
            "POST", "/api/direct-call/settings", session,
            JSONObject().put("phoneNumber", phoneNumber).put("directApp", directApp)
        )
    }

    /** GET /api/app/version — public, no session needed. */
    fun fetchAppVersion(): AppVersion {
        val (status, obj) = request("GET", "/api/app/version", null)
        return AppVersion(
            ok = obj.optBoolean("ok"),
            status = status,
            versionCode = obj.optInt("versionCode"),
            versionName = obj.optString("versionName"),
            apkUrl = obj.optString("apkUrl"),
            notes = obj.optString("notes"),
            updatedAt = obj.optString("updatedAt"),
            error = obj.optString("error")
        )
    }

    /** GET /api/direct-call/history (Bearer). */
    fun fetchHistory(session: String): HistoryResult {
        val (status, obj) = request("GET", "/api/direct-call/history", session)
        val arr = obj.optJSONArray("calls")
        val calls = if (arr == null) emptyList() else (0 until arr.length()).mapNotNull { i ->
            val o = arr.optJSONObject(i) ?: return@mapNotNull null
            CallHistory.Entry(
                id = o.optString("id"),
                direction = CallHistory.normalizeDirection(o.optString("direction")),
                peerNumber = o.optString("peerNumber"),
                ownNumber = o.optString("ownNumber"),
                status = CallHistory.normalizeStatus(o.optString("status")),
                seconds = o.optInt("seconds"),
                charged = o.optDouble("charged", 0.0),
                atMs = CallHistory.parseAtMs(o.opt("at")),
                fromServer = true
            )
        }.filter { it.atMs > 0 || it.peerNumber.isNotEmpty() }
        return HistoryResult(
            ok = obj.optBoolean("ok"),
            status = status,
            calls = calls,
            error = obj.optString("error")
        )
    }
}
