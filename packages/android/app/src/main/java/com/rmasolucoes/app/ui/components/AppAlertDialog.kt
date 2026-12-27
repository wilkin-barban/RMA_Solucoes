package com.rmasolucoes.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.core.network.AlertContent

/**
 * Design constants of the alert dialog (emergent-errors remediation,
 * 25/12/2026 — the approved mockup): the kind's icon in its tinted circle,
 * the alert's own title and body, the server detail behind a text
 * «Ver detalhes» when it adds anything, and one filled «Entendi» button.
 * Pinned by AppAlertDialogTest so a future restyle cannot quietly change
 * what the operator reads.
 */
object AppAlertDialogSpec {
    const val CONFIRM_LABEL = "Entendi"
    const val SHOW_DETAIL_LABEL = "Ver detalhes"
    const val HIDE_DETAIL_LABEL = "Ocultar detalhes"
    val iconContainerSize = 40.dp
    val iconSize = 22.dp
}

/**
 * The same alert as [AppAlertCard] — the same [AlertContent], title, body
 * and detail rule — presented as a modal window instead of a card in the
 * page. For the errors the study marked (25/12/2026): born of the
 * operator's own tap (save, delete…), blocking, and otherwise drawn at the
 * top of a long scroll, far from the button just tapped, where the
 * operator never saw them. The window comes to the operator, over the
 * dimmed screen, with the app's usual dialog (the «Atendimento longo»
 * family) and the single «Entendi» of the Histórico share error.
 *
 * Presentation only: the state and texts do not change. [alert] drives
 * visibility — a fresh alert shows the window; dismissing hides it (and
 * runs [onDismiss], for the states that consume their alert in the
 * ViewModel). One alert at a time: a state that is already on screen is
 * not re-shown until it clears and is set again.
 */
@Composable
fun AppAlertDialog(
    alert: AlertContent?,
    kind: AppAlertKind = AppAlertKind.ERROR,
    onDismiss: (() -> Unit)? = null,
) {
    var visible by remember(alert) { mutableStateOf(alert != null) }
    val current = alert
    if (!visible || current == null) return
    val palette = alertPalette(kind)
    val dismiss: () -> Unit = {
        visible = false
        if (onDismiss != null) onDismiss()
    }
    AlertDialog(
        // Same live-region contract as the alert card (B-A5): the window's
        // content is announced politely when it appears.
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        onDismissRequest = dismiss,
        confirmButton = {
            Button(onClick = dismiss) { Text(AppAlertDialogSpec.CONFIRM_LABEL) }
        },
        text = {
            Column {
                Box(
                    modifier = Modifier
                        .size(AppAlertDialogSpec.iconContainerSize)
                        .clip(CircleShape)
                        .background(palette.container),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = palette.icon,
                        contentDescription = null,
                        tint = palette.accent,
                        modifier = Modifier.size(AppAlertDialogSpec.iconSize),
                    )
                }
                Spacer(Modifier.height(12.dp))
                Text(
                    text = current.title,
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    text = current.body,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                val detail = current.visibleDetail()
                var expanded by remember(current) { mutableStateOf(false) }
                if (detail != null) {
                    TextButton(
                        onClick = { expanded = !expanded },
                        contentPadding = PaddingValues(0.dp),
                    ) {
                        Text(
                            if (expanded) {
                                AppAlertDialogSpec.HIDE_DETAIL_LABEL
                            } else {
                                AppAlertDialogSpec.SHOW_DETAIL_LABEL
                            },
                        )
                    }
                    if (expanded) {
                        Text(
                            text = detail,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        },
    )
}
