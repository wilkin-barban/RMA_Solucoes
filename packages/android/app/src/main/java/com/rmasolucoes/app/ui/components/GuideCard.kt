package com.rmasolucoes.app.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MenuBook
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.core.network.AlertPresentation

/**
 * The Guia de primeiros passos card: the operator guide's PDF — the
 * same file the web's Suporte downloads — offered for download/share.
 * It lived in Parâmetros until the organization remediation
 * (21/12/2026) moved it to Minha conta, where the approved «Mais»
 * mockup announces it.
 */
@Composable
fun GuideCard(
    isDownloading: Boolean,
    error: String?,
    onDownload: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.MenuBook, contentDescription = null)
                Spacer(Modifier.width(10.dp))
                Text(
                    text = "Guia de primeiros passos",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
            }
            Spacer(Modifier.height(4.dp))
            Text(
                text = "O mesmo guia em PDF do módulo Suporte do painel web, para ler " +
                    "ou compartilhar a partir do app.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            error?.let { message ->
                Spacer(Modifier.height(8.dp))
                AppAlertCard(alert = AlertPresentation.fromMessage(message, title = "Não foi possível baixar o guia"))
            }
            Spacer(Modifier.height(8.dp))
            OutlinedButton(
                onClick = onDownload,
                enabled = !isDownloading,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (isDownloading) "Baixando…" else "Baixar guia (PDF)")
            }
        }
    }
}
