package com.rmasolucoes.app.feature.trash

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.TrashClientDto
import com.rmasolucoes.app.core.network.TrashContractDto
import com.rmasolucoes.app.data.trash.TrashLogic
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.components.AppAlertDialog
import com.rmasolucoes.app.ui.components.AppAlertKind

/**
 * Lixeira (Fase 2, increment 4): the web panel's trash on the phone —
 * the trashed clients and contracts with who sent them and when, the
 * restore in the server's order (the client before its contract, whose
 * button stays disabled with the reason, like the web), the audit trail
 * and the definitive purge of each section (or of everything) behind
 * the strong confirmation: the purge text, the ticked ConfirmationRow
 * and only then the awake «Esvaziar» button. The server backs up before
 * deleting; the screen says so before the operator confirms.
 */
@Composable
fun TrashScreen(
    onBack: () -> Unit,
    viewModel: TrashViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()

    // Reload on entry, the house pattern: coming back from Clientes or
    // Contratos after sending something to the Lixeira must show it here.
    LaunchedEffect(Unit) { viewModel.load() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Voltar")
            }
            Column {
                Text(text = "Lixeira", style = MaterialTheme.typography.headlineSmall)
                Spacer(Modifier.height(2.dp))
                Text(
                    text = "Recuperação e histórico",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        val trash = state.trash
        when {
            state.isLoading && trash == null -> Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center,
            ) { CircularProgressIndicator() }

            trash == null -> Box(Modifier.padding(horizontal = 20.dp)) {
                AppAlertCard(
                    alert = AlertPresentation.fromMessage(
                        state.errorMessage ?: "Não foi possível carregar a lixeira.",
                        title = "Não foi possível carregar a lixeira",
                    ),
                    actionLabel = "Tentar novamente",
                    onAction = viewModel::load,
                )
            }

            else -> LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 20.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item {
                    Text(
                        text = "Restaure registros ou exclua-os definitivamente. " +
                            "A exclusão definitiva cria um backup automático.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                if (state.cachedAtLabel != null) {
                    item {
                        Text(
                            text = "Sem conexão — mostrando os dados de ${state.cachedAtLabel}. " +
                                "Toque em «Tentar novamente» para atualizar.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }

                state.notice?.let { notice ->
                    item { NoticeCard(notice) { viewModel.consumeNotice() } }
                }

                item {
                    PurgeButton(
                        kind = TrashLogic.KIND_ALL,
                        state = state,
                        onPurge = viewModel::requestPurge,
                    )
                }

                item {
                    TrashSectionCard(title = "Clientes (${trash.clients.size})") {
                        PurgeButton(
                            kind = TrashLogic.KIND_CLIENTS,
                            state = state,
                            onPurge = viewModel::requestPurge,
                        )
                        if (trash.clients.isEmpty()) {
                            EmptySectionText()
                        }
                    }
                }
                items(trash.clients, key = { "client-${it.id}" }) { client ->
                    ClientTrashRow(
                        client = client,
                        enabled = state.isWritable && !state.isSaving,
                        onRestore = {
                            viewModel.requestRestore(
                                TrashRestoreRequest(TrashLogic.KIND_CLIENTS, client.id, client.name),
                            )
                        },
                    )
                }

                item {
                    TrashSectionCard(title = "Contratos (${trash.contracts.size})") {
                        PurgeButton(
                            kind = TrashLogic.KIND_CONTRACTS,
                            state = state,
                            onPurge = viewModel::requestPurge,
                        )
                        if (trash.contracts.isEmpty()) {
                            EmptySectionText()
                        }
                    }
                }
                items(trash.contracts, key = { "contract-${it.id}" }) { contract ->
                    ContractTrashRow(
                        contract = contract,
                        enabled = state.isWritable && !state.isSaving,
                        onRestore = {
                            viewModel.requestRestore(
                                TrashRestoreRequest(
                                    TrashLogic.KIND_CONTRACTS,
                                    contract.id,
                                    contract.clientName,
                                ),
                            )
                        },
                    )
                }

                item {
                    Text(
                        text = "Histórico de auditoria",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                }
                if (!state.auditAvailable) {
                    item {
                        Text(
                            text = "Histórico indisponível. Tente atualizar.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                } else if (state.audit.isEmpty()) {
                    item {
                        Text(
                            text = "Nenhum evento registrado.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                } else {
                    items(state.audit, key = { "audit-${it.id}" }) { event ->
                        Column(Modifier.fillMaxWidth()) {
                            Text(
                                text = TrashLogic.auditActionLabel(event.action),
                                style = MaterialTheme.typography.bodyMedium,
                            )
                            Text(
                                text = "${TrashLogic.auditEntityLabel(event.entity)} " +
                                    "${TrashLogic.shortId(event.entityId)} · " +
                                    "${TrashLogic.timestampLabel(event.createdAt)} · " +
                                    "Operador: ${event.actor?.takeIf { it.isNotBlank() } ?: "Não informado"}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                    if (state.auditHasMore) {
                        item {
                            OutlinedButton(
                                onClick = viewModel::loadMoreAudit,
                                enabled = !state.isLoadingMoreAudit,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(if (state.isLoadingMoreAudit) "Carregando…" else "Carregar mais")
                            }
                        }
                    }
                }

                item { Spacer(Modifier.height(8.dp)) }
            }
        }
    }

    // ── Restore confirmation (the web's question, the app's dialog) ──
    state.restoreRequest?.let { request ->
        AlertDialog(
            onDismissRequest = viewModel::cancelRestore,
            title = { Text("Restaurar") },
            text = {
                Text(
                    TrashLogic.restoreConfirmText(request.kind == TrashLogic.KIND_CLIENTS),
                )
            },
            confirmButton = {
                Button(onClick = viewModel::confirmRestore) { Text("Restaurar") }
            },
            dismissButton = {
                TextButton(onClick = viewModel::cancelRestore) { Text("Cancelar") }
            },
        )
    }

    // ── Purge confirmation (strong: text + ticked row + explicit tap) ──
    state.purgeKind?.let { kind ->
        AlertDialog(
            onDismissRequest = viewModel::cancelPurge,
            title = { Text(TrashLogic.purgeButtonLabel(kind)) },
            text = {
                Column {
                    Text(TrashLogic.purgeConfirmText(kind))
                    Spacer(Modifier.height(8.dp))
                    ConfirmationRow(
                        checked = state.purgeConfirmed,
                        text = TrashLogic.PURGE_CHECKBOX_TEXT,
                        onCheckedChange = viewModel::setPurgeConfirmed,
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = viewModel::confirmPurge,
                    enabled = state.purgeConfirmed && !state.isSaving,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) { Text(TrashLogic.purgeButtonLabel(kind)) }
            },
            dismissButton = {
                TextButton(onClick = viewModel::cancelPurge) { Text("Cancelar") }
            },
        )
    }

    // A refused restore/purge is a window now, not the card that used to
    // sit at the top of this long list, far from the row just tapped
    // (emergent-errors remediation, 25/12/2026).
    AppAlertDialog(alert = state.actionError, onDismiss = viewModel::consumeActionError)
}

@Composable
private fun TrashSectionCard(
    title: String,
    content: @Composable () -> Unit,
) {
    Column {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
        }
        Spacer(Modifier.height(8.dp))
        content()
    }
}

@Composable
private fun EmptySectionText() {
    Text(
        text = "Nenhum registro nesta seção.",
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(vertical = 8.dp),
    )
}

/**
 * A purge button with the web's honesty: disabled while an operation
 * runs, while offline (the visible lists are a read-only copy) or while
 * its section is empty — always with the reason written under it.
 */
@Composable
private fun PurgeButton(
    kind: String,
    state: TrashUiState,
    onPurge: (String) -> Unit,
) {
    val trash = state.trash ?: return
    val offlineReason = if (!state.isWritable) {
        "Sem conexão: a lixeira exibida é uma cópia e não pode ser alterada."
    } else {
        null
    }
    val reason = offlineReason
        ?: TrashLogic.purgeDisabledReason(trash, kind, state.isSaving)
    Column {
        Button(
            onClick = { onPurge(kind) },
            enabled = reason == null,
            colors = ButtonDefaults.buttonColors(
                containerColor = MaterialTheme.colorScheme.error,
                contentColor = MaterialTheme.colorScheme.onError,
            ),
            modifier = Modifier.fillMaxWidth(),
        ) { Text(TrashLogic.purgeButtonLabel(kind)) }
        if (reason != null) {
            Text(
                text = reason,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun ClientTrashRow(
    client: TrashClientDto,
    enabled: Boolean,
    onRestore: () -> Unit,
) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    text = "Cliente: ${client.name}",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = TrashLogic.deletedLine(client.deletedAt, client.deletedByName),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            OutlinedButton(onClick = onRestore, enabled = enabled) { Text("Restaurar") }
        }
    }
}

@Composable
private fun ContractTrashRow(
    contract: TrashContractDto,
    enabled: Boolean,
    onRestore: () -> Unit,
) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    text = "Contrato: ${contract.clientName}",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = TrashLogic.contractBillingLabel(contract.billingMode),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    text = TrashLogic.deletedLine(contract.deletedAt, contract.deletedByName),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (contract.clientTrashed) {
                    Text(
                        text = TrashLogic.RESTORE_CLIENT_FIRST_TEXT,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error,
                    )
                }
            }
            OutlinedButton(
                onClick = onRestore,
                enabled = enabled && !contract.clientTrashed,
            ) { Text("Restaurar") }
        }
    }
}

/** The house confirmation row: the whole row toggles, not only the small box (H-07 pattern). */
@Composable
private fun ConfirmationRow(
    checked: Boolean,
    text: String,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .padding(vertical = 6.dp)
            .toggleable(
                value = checked,
                role = Role.Checkbox,
                onValueChange = onCheckedChange,
            ),
    ) {
        Checkbox(checked = checked, onCheckedChange = null)
        Text(text, style = MaterialTheme.typography.bodyMedium)
    }
}

/** The house one-shot success notice, dismissed with its OK. */
@Composable
private fun NoticeCard(text: String, onOk: () -> Unit) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(text, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
            TextButton(onClick = onOk) { Text("OK") }
        }
    }
}
