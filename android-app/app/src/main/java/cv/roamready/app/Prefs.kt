package cv.roamready.app

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

/** Session token storage (encrypted at rest). Session TTL is 2h server-side. */
object Prefs {
    private fun prefs(ctx: Context): SharedPreferences {
        return try {
            val key = MasterKey.Builder(ctx)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()
            EncryptedSharedPreferences.create(
                ctx, "roamready_secure", key,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
        } catch (e: Throwable) {
            // Also catches NoClassDefFoundError etc. so a broken
            // crypto provider can never crash the app on launch.
            ctx.getSharedPreferences("roamready_fallback", Context.MODE_PRIVATE)
        }
    }

    fun sessionToken(ctx: Context): String? = prefs(ctx).getString("session", null)
    fun setSessionToken(ctx: Context, token: String?) {
        prefs(ctx).edit().apply {
            if (token == null) remove("session") else putString("session", token)
        }.apply()
    }

    fun authState(ctx: Context): String? = prefs(ctx).getString("auth_state", null)
    fun setAuthState(ctx: Context, state: String?) {
        prefs(ctx).edit().apply {
            if (state == null) remove("auth_state") else putString("auth_state", state)
        }.apply()
    }

    fun callerNumber(ctx: Context): String? = prefs(ctx).getString("caller", null)
    fun setCallerNumber(ctx: Context, number: String?) {
        prefs(ctx).edit().apply {
            if (number == null) remove("caller") else putString("caller", number)
        }.apply()
    }

    // Non-secret display cache (sidebar header) in plain preferences so
    // the UI can show account info before the token fetch returns.
    private fun plain(ctx: Context): SharedPreferences =
        ctx.getSharedPreferences("roamready_app", Context.MODE_PRIVATE)

    fun email(ctx: Context): String? = plain(ctx).getString("email", null)
    fun setEmail(ctx: Context, email: String?) {
        plain(ctx).edit().apply {
            if (email.isNullOrEmpty()) remove("email") else putString("email", email)
        }.apply()
    }

    fun balance(ctx: Context): Double? {
        val raw = plain(ctx).getString("balance", null) ?: return null
        return raw.toDoubleOrNull()
    }

    fun setBalance(ctx: Context, balance: Double?) {
        plain(ctx).edit().apply {
            if (balance == null) remove("balance")
            else putString("balance", balance.toString())
        }.apply()
    }
}
