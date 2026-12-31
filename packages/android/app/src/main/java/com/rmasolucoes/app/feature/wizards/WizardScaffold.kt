package com.rmasolucoes.app.feature.wizards

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.ui.theme.ClaraIndigo

/**
 * The wizards' shared shell (organization remediation, 21/12/2026 —
 * the approved mockup, mirroring the web's WizardDialog): a header with
 * the wizard's name and its «como em Visão geral» subtitle, the step
 * segments with their labels, the «Passo X de N» heading, the step's own
 * content in the scroll, and the bottom bar — Voltar/Cancelar on the
 * left, Continuar/Concluir on the right. From step 2 on, Cancelar also
 * sits in the header, like the web dialog keeps it always at hand.
 */
@Composable
fun WizardScaffold(
    title: String,
    stepLabels: List<String>,
    step: Int,
    stepTitle: String,
    busy: Boolean,
    onClose: () -> Unit,
    onCancel: () -> Unit,
    onBack: (() -> Unit)?,
    nextLabel: String,
    nextEnabled: Boolean,
    onNext: () -> Unit,
    content: @Composable () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onClose, enabled = !busy) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Voltar")
            }
            Column(Modifier.weight(1f)) {
                Text(text = title, style = MaterialTheme.typography.headlineSmall)
                Spacer(Modifier.height(2.dp))
                Text(
                    text = "Assistente — como em Visão geral no painel web",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (onBack != null) {
                TextButton(onClick = onCancel, enabled = !busy) { Text("Cancelar") }
            }
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                stepLabels.forEachIndexed { index, _ ->
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(6.dp)
                            .background(
                                color = if (index < step) {
                                    ClaraIndigo
                                } else {
                                    MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.5f)
                                },
                                shape = RoundedCornerShape(50),
                            ),
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                stepLabels.forEachIndexed { index, label ->
                    Text(
                        text = "${index + 1}. $label",
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = if (index + 1 == step) FontWeight.SemiBold else FontWeight.Normal,
                        minLines = 2,
                        color = if (index + 1 == step) {
                            ClaraIndigo
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
            Text(
                text = "Passo $step de ${stepLabels.size} — $stepTitle",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
            content()
            Spacer(Modifier.height(8.dp))
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp, vertical = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OutlinedButton(
                onClick = { if (onBack != null) onBack() else onCancel() },
                enabled = !busy,
            ) {
                Text(if (onBack != null) "Voltar" else "Cancelar")
            }
            Button(
                onClick = onNext,
                enabled = nextEnabled && !busy,
                modifier = Modifier.weight(1f),
            ) {
                Text(if (busy) "Aguarde…" else nextLabel)
            }
        }
    }
}
