package com.rmasolucoes.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.ui.theme.ClaraSuccess
import com.rmasolucoes.app.ui.theme.ClaraSuccessContainer
import com.rmasolucoes.app.ui.theme.ClaraWarning
import com.rmasolucoes.app.ui.theme.ClaraWarningContainer

/** The one alert card of the app: every error or attention message reads through it. */
enum class AppAlertKind { ERROR, WARNING, INFO, SUCCESS }

/**
 * A single, calm alert: soft tinted card with a thin accent border and icon,
 * a one-line bold title, a body of at most a couple of lines, and the full
 * server text only behind «Ver detalhes» when it adds anything. Replaces the
 * old wall-of-red paragraphs (and their stacked duplicates) everywhere.
 */
@Composable
fun AppAlertCard(
    alert: AlertContent,
    modifier: Modifier = Modifier,
    kind: AppAlertKind = AppAlertKind.ERROR,
    onDismiss: (() -> Unit)? = null,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    val palette = when (kind) {
        AppAlertKind.ERROR -> AlertPalette(
            container = MaterialTheme.colorScheme.errorContainer,
            onContainer = MaterialTheme.colorScheme.onErrorContainer,
            accent = MaterialTheme.colorScheme.error,
            icon = Icons.Filled.ErrorOutline,
        )
        AppAlertKind.WARNING -> AlertPalette(
            container = ClaraWarningContainer,
            onContainer = ClaraWarning,
            accent = ClaraWarning,
            icon = Icons.Filled.WarningAmber,
        )
        AppAlertKind.SUCCESS -> AlertPalette(
            container = ClaraSuccessContainer,
            onContainer = ClaraSuccess,
            accent = ClaraSuccess,
            icon = Icons.Filled.CheckCircle,
        )
        AppAlertKind.INFO -> AlertPalette(
            container = MaterialTheme.colorScheme.surfaceVariant,
            onContainer = MaterialTheme.colorScheme.onSurfaceVariant,
            accent = MaterialTheme.colorScheme.primary,
            icon = Icons.Filled.Info,
        )
    }
    var expanded by remember(alert) { mutableStateOf(false) }
    val detail = alert.detail?.takeIf { it.isNotBlank() && it != alert.body }

    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = palette.container),
        border = BorderStroke(1.dp, palette.accent.copy(alpha = 0.35f)),
        modifier = modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(
                imageVector = palette.icon,
                contentDescription = null,
                tint = palette.accent,
                modifier = Modifier
                    .padding(top = 1.dp)
                    .size(22.dp),
            )
            Column(Modifier.weight(1f)) {
                Text(
                    text = alert.title,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = palette.onContainer,
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    text = alert.body,
                    style = MaterialTheme.typography.bodyMedium,
                    color = palette.onContainer,
                )
                if (expanded && detail != null) {
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = detail,
                        style = MaterialTheme.typography.bodySmall,
                        color = palette.onContainer,
                    )
                }
                if (detail != null || onAction != null || onDismiss != null) {
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        if (detail != null) {
                            TextButton(onClick = { expanded = !expanded }) {
                                Text(if (expanded) "Ocultar detalhes" else "Ver detalhes")
                            }
                        }
                        if (onAction != null && actionLabel != null) {
                            TextButton(onClick = onAction) { Text(actionLabel) }
                        }
                        if (onDismiss != null) {
                            TextButton(onClick = onDismiss) { Text("Fechar") }
                        }
                    }
                }
            }
        }
    }
}

private data class AlertPalette(
    val container: Color,
    val onContainer: Color,
    val accent: Color,
    val icon: ImageVector,
)
