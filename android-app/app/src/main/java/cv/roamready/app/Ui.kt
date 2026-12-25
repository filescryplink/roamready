package cv.roamready.app

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Shared code-built UI helpers (no layout XML, no extra libraries).
 * Brand green #0B7A55 on a light background, rounded white cards.
 */
object Ui {
    val BRAND: Int = Color.parseColor("#0B7A55")
    val BRAND_DARK: Int = Color.parseColor("#075C40")
    val BRAND_SOFT: Int = Color.parseColor("#E3F2EC")
    val BG: Int = Color.parseColor("#F4F7F5")
    val CARD: Int = Color.WHITE
    val TEXT: Int = Color.parseColor("#14201B")
    val MUTED: Int = Color.parseColor("#5B6B63")
    val BORDER: Int = Color.parseColor("#DCE6E0")
    val RED: Int = Color.parseColor("#C62828")
    val RED_SOFT: Int = Color.parseColor("#FDECEC")
    val AMBER: Int = Color.parseColor("#E08A00")
    val GREEN_DOT: Int = Color.parseColor("#1FA855")

    fun dp(ctx: Context, value: Int): Int =
        (value * ctx.resources.displayMetrics.density).toInt()

    fun rounded(color: Int, radiusDp: Int, ctx: Context, strokeColor: Int? = null): GradientDrawable =
        GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dp(ctx, radiusDp).toFloat()
            setColor(color)
            if (strokeColor != null) setStroke(dp(ctx, 1), strokeColor)
        }

    fun circle(color: Int): GradientDrawable =
        GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(color)
        }

    /** White rounded card, vertical, with padding. Caller sets layout params/margins. */
    fun card(ctx: Context): LinearLayout = LinearLayout(ctx).apply {
        orientation = LinearLayout.VERTICAL
        background = rounded(CARD, 16, ctx, BORDER)
        setPadding(dp(ctx, 16), dp(ctx, 16), dp(ctx, 16), dp(ctx, 16))
    }

    fun title(ctx: Context, text: String, sizeSp: Float = 20f): TextView =
        TextView(ctx).apply {
            this.text = text
            textSize = sizeSp
            setTextColor(TEXT)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }

    fun body(ctx: Context, text: String, sizeSp: Float = 14f, color: Int = TEXT): TextView =
        TextView(ctx).apply {
            this.text = text
            textSize = sizeSp
            setTextColor(color)
        }

    fun muted(ctx: Context, text: String, sizeSp: Float = 13f): TextView =
        body(ctx, text, sizeSp, MUTED)

    /** Full-width-ish primary (brand green) button with rounded corners. */
    fun primaryButton(ctx: Context, text: String, onClick: () -> Unit): Button =
        Button(ctx).apply {
            this.text = text
            textSize = 16f
            isAllCaps = false
            setTextColor(Color.WHITE)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            background = rounded(BRAND, 14, ctx)
            stateListAnimator = null
            minHeight = dp(ctx, 52)
            setOnClickListener { onClick() }
        }

    /** Secondary outlined button. */
    fun ghostButton(ctx: Context, text: String, onClick: () -> Unit): Button =
        Button(ctx).apply {
            this.text = text
            textSize = 15f
            isAllCaps = false
            setTextColor(BRAND_DARK)
            background = rounded(Color.WHITE, 14, ctx, BORDER)
            stateListAnimator = null
            minHeight = dp(ctx, 48)
            setOnClickListener { onClick() }
        }

    /** Small status dot (green/amber/red) as a plain View. */
    fun dot(ctx: Context, color: Int, sizeDp: Int = 10): View = View(ctx).apply {
        background = circle(color)
        layoutParams = LinearLayout.LayoutParams(dp(ctx, sizeDp), dp(ctx, sizeDp))
    }

    fun logo(ctx: Context, sizeDp: Int): ImageView = ImageView(ctx).apply {
        setImageResource(R.drawable.roamready_logo)
        scaleType = ImageView.ScaleType.FIT_CENTER
        layoutParams = LinearLayout.LayoutParams(dp(ctx, sizeDp), dp(ctx, sizeDp))
        contentDescription = "RoamReady"
    }

    /** Vertical spacer. */
    fun spacer(ctx: Context, heightDp: Int): View = View(ctx).apply {
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(ctx, heightDp)
        )
    }

    fun row(ctx: Context): LinearLayout = LinearLayout(ctx).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
    }

    /** MATCH_PARENT x WRAP_CONTENT params with optional top margin (dp). */
    fun matchWrap(ctx: Context, topMarginDp: Int = 0): LinearLayout.LayoutParams =
        LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(ctx, topMarginDp) }
}
