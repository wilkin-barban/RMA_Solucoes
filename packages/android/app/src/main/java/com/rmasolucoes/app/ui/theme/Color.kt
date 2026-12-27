package com.rmasolucoes.app.ui.theme

import androidx.compose.ui.graphics.Color

/**
 * Design B «Clara» palette, taken from the approved mock-ups
 * (diseno-android-rma/diseno-B-*): airy light background, white cards with
 * large radii, indigo→violet gradient as the single accent.
 *
 * Accessibility pass (Android audit 2026-12, Fase 1): the text and control
 * tokens below were darkened — same hues, the minimum lightness step that
 * passes — until every real foreground/background pair of the app meets
 * WCAG AA (4.5:1 for text, 3:1 for control borders), including white and
 * 85%-white text over the worst stop of the indigo→violet gradient. The
 * pairs are pinned by ThemeContrastTest; do not lighten a token without
 * re-running it. ClaraSuccess already met AA and is unchanged.
 */
val ClaraIndigo = Color(0xFF5757D5)
val ClaraViolet = Color(0xFF723BF4)
val ClaraIndigoDeep = Color(0xFF4A3FD6)
val ClaraInk = Color(0xFF191C2E)
val ClaraMuted = Color(0xFF666C89)
val ClaraBackground = Color(0xFFF6F7FB)
val ClaraSurface = Color(0xFFFFFFFF)
val ClaraOutline = Color(0xFFECEEF4)
val ClaraDivider = Color(0xFFF0F1F6)

/**
 * The visible border for interactive controls (outlined buttons, chips,
 * fields): a lavender-grey dark enough to read as an edge on the Clara
 * background (≈3.3:1 against it, ≈3.5:1 on white cards and ≈3.1:1 on the
 * lavender-soft variant — WCAG 1.4.11 asks 3:1 for control boundaries —,
 * and clearly distinct from the decorative [ClaraOutline] hairline, which
 * measured ≈1.1:1 and made controls read as plain text — affordance
 * audit, 21/12/2026; AA figures re-measured in the accessibility pass of
 * the Android audit 2026-12, Fase 1).
 */
val ClaraBorder = Color(0xFF8087B1)
val ClaraLavender = Color(0xFFECEAFF)
val ClaraLavenderSoft = Color(0xFFEEF0FF)
val ClaraError = Color(0xFFCD2A1E)
val ClaraErrorContainer = Color(0xFFFFE9E9)
val ClaraSuccess = Color(0xFF1E7A3C)
val ClaraSuccessContainer = Color(0xFFE8F7EE)
val ClaraWarning = Color(0xFFA16000)
val ClaraWarningContainer = Color(0xFFFFF3E0)
val ClaraDangerAccent = Color(0xFFD04343)

/** The camera screen's own stage: pure black behind the preview, white over it. */
val ClaraCameraBackdrop = Color(0xFF000000)
val ClaraCameraForeground = Color(0xFFFFFFFF)

/**
 * The foreground over the indigo→violet gradient heroes (dashboard, month
 * total, closing total): pure white, also at 85% for the secondary lines
 * and 28% for the composition divider. Both stops of the gradient are
 * pinned against it by ThemeContrastTest (residual B-R2 of the 1.2.7
 * re-verification: these were loose Color.White literals).
 */
val ClaraOnGradient = Color(0xFFFFFFFF)

/**
 * The content over the solid indigo primary (the create FAB and its
 * mini-buttons, the selected context chip): pure white, the same value
 * the scheme exposes as onPrimary, pinned against ClaraIndigo by
 * ThemeContrastTest and ContextChipSpecTest.
 */
val ClaraOnPrimary = Color(0xFFFFFFFF)
