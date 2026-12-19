package com.rmasolucoes.app.ui.components

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.core.update.UpdateFailure
import com.rmasolucoes.app.core.update.UpdateStatus
import com.rmasolucoes.app.data.update.AppUpdateManager

/**
 * The §12 update card, shared by the Dashboard, Minha Conta and anywhere
 * else the update state is shown (Fase 1, increment 7). One card per
 * state, never a dialog, never blocking: the operator reads the notes,
 * watches a discreet progress, and installs only by his own tap.
 *
 * Renders nothing for [UpdateStatus.None].
 */
@Composable
fun UpdateStatusCard(
    status: UpdateStatus,
    onDismiss: () -> Unit,
    onStartDownload: () -> Unit,
    onRetry: () -> Unit,
    onInstall: () -> Unit,
    modifier: Modifier = Modifier,
) {
    when (status) {
        UpdateStatus.None -> Unit

        is UpdateStatus.Failed -> {
            val alert = when (status.failure) {
                UpdateFailure.HASH_MISMATCH -> AlertContent(
                    title = "Atualização descartada",
                    body = "O arquivo baixado não conferiu com a assinatura anunciada " +
                        "pelo servidor e foi apagado. Nada foi instalado.",
                )
                UpdateFailure.DOWNLOAD -> AlertContent(
                    title = "A atualização não foi baixada",
                    body = "A conexão falhou durante a transferência. " +
                        "Você pode tentar de novo quando quiser.",
                )
            }
            AppAlertCard(
                alert = alert,
                kind = AppAlertKind.ERROR,
                actionLabel = if (status.failure == UpdateFailure.HASH_MISMATCH) {
                    "Verificar novamente"
                } else {
                    "Tentar de novo"
                },
                onAction = onRetry,
                modifier = modifier,
            )
        }

        is UpdateStatus.Available -> UpdateOfferCard(
            title = "Atualização disponível — versão ${status.offer.versionName}",
            notes = status.offer.notes,
            modifier = modifier,
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = onStartDownload) { Text("Baixar atualização") }
                TextButton(onClick = onDismiss) { Text("Agora não") }
            }
        }

        is UpdateStatus.Downloading -> UpdateOfferCard(
            title = "Baixando atualização… ${status.percent?.let { "$it%" } ?: ""}".trim(),
            notes = status.offer.notes,
            modifier = modifier,
        ) {
            if (status.percent != null) {
                LinearProgressIndicator(
                    progress = { status.percent / 100f },
                    modifier = Modifier.fillMaxWidth(),
                )
            } else {
                LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
            }
            Spacer(Modifier.height(6.dp))
            Text(
                text = "A versão ${status.offer.versionName} está sendo baixada em segundo plano.",
                style = MaterialTheme.typography.bodySmall,
            )
        }

        is UpdateStatus.Ready -> UpdateOfferCard(
            title = "Atualização pronta para instalar — versão ${status.offer.versionName}",
            notes = status.offer.notes,
            modifier = modifier,
        ) {
            if (status.installAttemptFailed) {
                // The operator came back from the installer and the
                // package did not change (audit H-03): say so plainly and
                // keep the install action, never imply success.
                Text(
                    text = "A instalação não foi concluída: este aparelho continua " +
                        "na versão anterior. Toque em Instalar para tentar novamente.",
                    style = MaterialTheme.typography.bodyMedium,
                )
                Spacer(Modifier.height(8.dp))
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = onInstall) { Text("Instalar") }
            }
        }
    }
}

@Composable
private fun UpdateOfferCard(
    title: String,
    notes: String?,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    var showNotes by remember(title) { mutableStateOf(false) }
    Card(
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.primaryContainer,
        ),
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(18.dp)) {
            Text(text = title, style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.height(4.dp))
            Text(
                text = "Você pode continuar usando o app normalmente. " +
                    "A instalação acontece só quando você decidir.",
                style = MaterialTheme.typography.bodyMedium,
            )
            if (showNotes && !notes.isNullOrBlank()) {
                Spacer(Modifier.height(8.dp))
                Text(text = notes, style = MaterialTheme.typography.bodyMedium)
            }
            Spacer(Modifier.height(8.dp))
            content()
            if (!notes.isNullOrBlank()) {
                TextButton(onClick = { showNotes = !showNotes }) {
                    Text(if (showNotes) "Ocultar novidades" else "Ver novidades")
                }
            }
        }
    }
}

/**
 * The one install tap, shared by every surface: if Android has not yet
 * granted this app the unknown-sources permission, the tap goes to that
 * system setting first (explained by the card's own text); with the
 * permission in place, the tap opens the system installer over the
 * verified APK. The app never installs anything by itself.
 */
fun launchUpdateInstall(context: Context, manager: AppUpdateManager) {
    if (manager.canRequestPackageInstalls()) {
        manager.installIntent()?.let { intent ->
            manager.noteInstallLaunched()
            context.startActivity(intent)
        }
    } else {
        context.startActivity(manager.unknownSourcesIntent())
    }
}
