package com.rmasolucoes.app.ui.theme

import androidx.compose.ui.graphics.Color
import java.util.Locale
import kotlin.math.pow
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * WCAG AA contrast pins for the Clara palette (Android audit 2026-12,
 * A-A1/B-A5): every real foreground/background pair the app renders must
 * stay at or above 4.5:1 for text and 3:1 for control borders, including
 * white and 85%-white text over the worst stop of the indigo→violet
 * gradient hero. The ratios are computed from the token definitions
 * themselves, so lightening a token below AA fails this suite (and with
 * it the android job in CI) instead of reaching the operator's phone.
 */
class ThemeContrastTest {

    private fun linear(channel: Float): Double {
        val c = channel.toDouble()
        return if (c <= 0.04045) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
    }

    private fun luminance(color: Color): Double =
        0.2126 * linear(color.red) + 0.7152 * linear(color.green) + 0.0722 * linear(color.blue)

    private fun contrast(foreground: Color, background: Color): Double {
        val a = luminance(foreground)
        val b = luminance(background)
        return (maxOf(a, b) + 0.05) / (minOf(a, b) + 0.05)
    }

    /** [foreground] at [alpha] composited over [background], in sRGB. */
    private fun over(foreground: Color, alpha: Float, background: Color): Color = Color(
        red = alpha * foreground.red + (1 - alpha) * background.red,
        green = alpha * foreground.green + (1 - alpha) * background.green,
        blue = alpha * foreground.blue + (1 - alpha) * background.blue,
    )

    private fun lerp(a: Color, b: Color, t: Float): Color = Color(
        red = a.red + (b.red - a.red) * t,
        green = a.green + (b.green - a.green) * t,
        blue = a.blue + (b.blue - a.blue) * t,
    )

    private fun assertPair(name: String, foreground: Color, background: Color, minimum: Double) {
        val ratio = contrast(foreground, background)
        assertTrue(
            String.format(Locale.US, "%s: %.2f:1 < %.1f:1", name, ratio, minimum),
            ratio >= minimum,
        )
    }

    @Test
    fun `muted text meets AA on every background it sits on`() {
        assertPair("muted/surface", ClaraMuted, ClaraSurface, 4.5)
        assertPair("muted/background", ClaraMuted, ClaraBackground, 4.5)
        assertPair("muted/lavenderSoft (INFO alert, surfaceVariant)", ClaraMuted, ClaraLavenderSoft, 4.5)
    }

    @Test
    fun `alert text meets AA on its container and on white`() {
        assertPair("warning/warningContainer", ClaraWarning, ClaraWarningContainer, 4.5)
        assertPair("warning/surface (alert actions)", ClaraWarning, ClaraSurface, 4.5)
        assertPair("error/errorContainer", ClaraError, ClaraErrorContainer, 4.5)
        assertPair("error/surface (alert actions)", ClaraError, ClaraSurface, 4.5)
        assertPair("success/successContainer", ClaraSuccess, ClaraSuccessContainer, 4.5)
        assertPair("success/surface (alert actions)", ClaraSuccess, ClaraSurface, 4.5)
    }

    @Test
    fun `white badge text meets AA on the danger accent`() {
        assertPair("white/dangerAccent (inbox badge)", Color.White, ClaraDangerAccent, 4.5)
    }

    @Test
    fun `gradient hero text meets AA at the worst stop`() {
        // The heroes (Dashboard, Entries, Closings) run white and 85%-white
        // text over the indigo→violet gradient; the violet end is the worst
        // stop, but the whole run is sampled so no tramo can slip below AA.
        for (step in 0..20) {
            val t = step / 20f
            val stop = lerp(ClaraIndigo, ClaraViolet, t)
            assertPair("white/gradient t=$t", ClaraOnGradient, stop, 4.5)
            assertPair("white85/gradient t=$t", over(ClaraOnGradient, 0.85f, stop), stop, 4.5)
        }
    }

    @Test
    fun `control border meets 3 to 1 on its real backgrounds`() {
        assertPair("border/background", ClaraBorder, ClaraBackground, 3.0)
        assertPair("border/surface", ClaraBorder, ClaraSurface, 3.0)
        assertPair("border/lavenderSoft", ClaraBorder, ClaraLavenderSoft, 3.0)
    }

    @Test
    fun `core pairs keep meeting AA`() {
        assertPair("ink/background", ClaraInk, ClaraBackground, 4.5)
        assertPair("ink/surface", ClaraInk, ClaraSurface, 4.5)
        assertPair("white/indigo (primary buttons, FAB)", ClaraOnPrimary, ClaraIndigo, 4.5)
        assertPair("indigoDeep/lavender (onPrimaryContainer)", ClaraIndigoDeep, ClaraLavender, 4.5)
        assertPair("indigo/surface (INFO accent)", ClaraIndigo, ClaraSurface, 4.5)
    }

    @Test
    fun `labelMedium respects the 13sp type floor`() {
        assertTrue(
            "labelMedium is ${ClaraTypography.labelMedium.fontSize.value}sp, below the 13sp floor",
            ClaraTypography.labelMedium.fontSize.value >= 13f,
        )
    }
}
