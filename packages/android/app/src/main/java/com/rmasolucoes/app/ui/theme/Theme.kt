package com.rmasolucoes.app.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp

private val ClaraColorScheme = lightColorScheme(
    primary = ClaraIndigo,
    onPrimary = ClaraSurface,
    primaryContainer = ClaraLavender,
    onPrimaryContainer = ClaraIndigoDeep,
    secondary = ClaraViolet,
    onSecondary = ClaraSurface,
    secondaryContainer = ClaraLavenderSoft,
    onSecondaryContainer = ClaraIndigoDeep,
    background = ClaraBackground,
    onBackground = ClaraInk,
    surface = ClaraSurface,
    onSurface = ClaraInk,
    surfaceVariant = ClaraLavenderSoft,
    onSurfaceVariant = ClaraMuted,
    // The outline token is what Material uses for the borders of outlined
    // buttons, chips and text fields, so it carries the VISIBLE border
    // (ClaraBorder), not the decorative hairline: with #ECEEF4 those
    // controls measured ≈1.1:1 against the background and read as text
    // (affordance audit, 21/12/2026). Decorative dividers keep the soft
    // tone through outlineVariant.
    outline = ClaraBorder,
    outlineVariant = ClaraDivider,
    error = ClaraError,
    onError = ClaraSurface,
    errorContainer = ClaraErrorContainer,
    onErrorContainer = ClaraError,
)

/** Clara cards are generous: 20–24 dp radii are part of the design. */
private val ClaraShapes = Shapes(
    extraSmall = RoundedCornerShape(10.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(20.dp),
    extraLarge = RoundedCornerShape(24.dp),
)

@Composable
fun CentralNoturnaTheme(content: @Composable () -> Unit) {
    // Design B is a light design; the app ships it as its single theme in
    // this increment instead of following the system dark mode with an
    // undesigned palette.
    MaterialTheme(
        colorScheme = ClaraColorScheme,
        typography = ClaraTypography,
        shapes = ClaraShapes,
        content = content,
    )
}
