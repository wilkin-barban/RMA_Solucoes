package com.rmasolucoes.app.feature.inbox

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Update
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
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
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.update.UpdateStatus
import com.rmasolucoes.app.core.update.offer
import androidx.compose.ui.platform.LocalContext
import com.rmasolucoes.app.ui.components.launchUpdateInstall
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.InboxItemDto
import com.rmasolucoes.app.data.inbox.InboxDeepLink
import com.rmasolucoes.app.data.inbox.InboxDestination
import com.rmasolucoes.app.data.inbox.InboxGrouping
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.theme.ClaraDangerAccent
import com.rmasolucoes.app.ui.theme.ClaraIndigo
import com.rmasolucoes.app.ui.theme.ClaraWarning
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import java.time.LocalDate

/** One row of the centre's list: a day header or a notice. */
private sealed interface InboxRow {
    data class Header(val label: String) : InboxRow
    data class Notice(val item: InboxItemDto) : InboxRow
}

/**
 * The complete notice centre (Fase 1, increment 6): the whole Fase 0.3
 * mailbox — including the events generated from the web (decision 7A) —
 * paged by cursor as the operator scrolls, grouped by day, with the level
 * told by icon and colour, and every notice opening its exact record.
 * The §12 update notice lives here too, as one more silent item.
 */
@Composable
fun InboxScreen(
    onBack: () -> Unit,
    onOpenClosing: (contractId: String, month: String) -> Unit,
    onOpenEntries: (contractId: String, month: String) -> Unit,
    onOpenAccount: () -> Unit,
    focusItemId: String? = null,
    viewModel: InboxViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val listState = rememberLazyListState()

    LaunchedEffect(focusItemId) { viewModel.load(focusItemId) }

    // Cursor pagination: nearing the end of the list fetches the older page.
    LaunchedEffect(listState, state.endReached, state.isOffline) {
        snapshotFlow {
            val info = listState.layoutInfo
            val lastVisible = info.visibleItemsInfo.lastOrNull()?.index ?: 0
            lastVisible >= (info.totalItemsCount - 3).coerceAtLeast(0) && info.totalItemsCount > 0
        }.distinctUntilChanged().filter { it }.collect { viewModel.loadMore() }
    }

    val sections = InboxGrouping.group(
        items = state.items,
        today = LocalDate.now(BrFormat.OPERATOR_ZONE),
        zone = BrFormat.OPERATOR_ZONE,
    )
    val rows: List<InboxRow> = buildList {
        if (state.updateStatus != UpdateStatus.None) add(InboxRow.Notice(UPDATE_ITEM))
        sections.forEach { section ->
            add(InboxRow.Header(section.label))
            section.items.forEach { add(InboxRow.Notice(it)) }
        }
    }

    // A system notification asked for one notice: bring it into view.
    LaunchedEffect(state.focusedId, state.items) {
        val focus = state.focusedId ?: return@LaunchedEffect
        val index = rows.indexOfFirst { it is InboxRow.Notice && it.item.id == focus }
        if (index >= 0) listState.animateScrollToItem(index)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(horizontal = 20.dp, vertical = 12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Voltar")
            }
            Text(
                text = "Avisos",
                style = MaterialTheme.typography.headlineSmall,
                modifier = Modifier.weight(1f),
            )
            if (state.unreadCount > 0 && !state.isOffline) {
                TextButton(onClick = viewModel::markAllRead) { Text("Marcar todos como lidos") }
            }
        }
        Spacer(Modifier.height(8.dp))

        if (state.cachedAtLabel != null) {
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surfaceVariant,
                ),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = "Sem conexão — mostrando os dados de ${state.cachedAtLabel}.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                )
            }
            Spacer(Modifier.height(10.dp))
        }

        when {
            state.isLoading -> Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.padding(vertical = 24.dp),
            ) {
                CircularProgressIndicator(strokeWidth = 2.5.dp)
                Text("Carregando avisos…", style = MaterialTheme.typography.bodyMedium)
            }

            state.errorMessage != null && state.items.isEmpty() -> Column {
                AppAlertCard(
                    alert = AlertPresentation.fromMessage(state.errorMessage!!, title = "Não foi possível carregar"),
                )
                Spacer(Modifier.height(10.dp))
                OutlinedButton(onClick = { viewModel.load() }) { Text("Tentar novamente") }
            }

            state.items.isEmpty() && state.updateStatus == UpdateStatus.None -> Text(
                text = "Nenhum aviso por aqui.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(vertical = 16.dp),
            )

            else -> LazyColumn(
                state = listState,
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxSize(),
            ) {
                rows.forEach { row ->
                    when (row) {
                        is InboxRow.Header -> item(key = "header-${row.label}") {
                            Text(
                                text = row.label,
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 6.dp, bottom = 2.dp),
                            )
                        }

                        is InboxRow.Notice -> item(key = "notice-${row.item.id}") {
                            if (row.item.id == UPDATE_ITEM_ID) {
                                UpdateNoticeCard(
                                    status = state.updateStatus,
                                    onClick = viewModel::openUpdateNotes,
                                )
                            } else {
                                InboxItemCard(
                                    item = row.item,
                                    expanded = state.expandedId == row.item.id,
                                    focused = state.focusedId == row.item.id,
                                    onClick = {
                                        viewModel.markRead(row.item)
                                        when (val destination = InboxDeepLink.resolve(row.item)) {
                                            is InboxDestination.Closing ->
                                                onOpenClosing(destination.contractId, destination.month)
                                            is InboxDestination.Entries ->
                                                onOpenEntries(destination.contractId, destination.month)
                                            InboxDestination.Account -> onOpenAccount()
                                            InboxDestination.None -> viewModel.toggleExpanded(row.item)
                                        }
                                    },
                                )
                            }
                        }
                    }
                }
                if (state.isLoadingMore) {
                    item(key = "loading-more") {
                        Row(
                            horizontalArrangement = Arrangement.Center,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 12.dp),
                        ) {
                            CircularProgressIndicator(strokeWidth = 2.5.dp, modifier = Modifier.size(22.dp))
                        }
                    }
                }
            }
        }
    }

    val updateOffer = state.updateStatus.offer
    if (state.showUpdateNotes && updateOffer != null) {
        val status = state.updateStatus
        val context = LocalContext.current
        AlertDialog(
            onDismissRequest = viewModel::closeUpdateNotes,
            title = { Text("Nova versão disponível — ${updateOffer.versionName}") },
            text = {
                Column {
                    Text(
                        text = updateOffer.notes?.takeIf { it.isNotBlank() }
                            ?: "Melhorias e correções nesta versão.",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    when (status) {
                        is UpdateStatus.Downloading -> Text(
                            text = "Baixando em segundo plano… " +
                                (status.percent?.let { "$it%" } ?: ""),
                            style = MaterialTheme.typography.bodySmall,
                        )
                        is UpdateStatus.Ready -> Text(
                            text = "A atualização já foi baixada e conferida. " +
                                "Instalar abre o instalador do sistema.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                        is UpdateStatus.Failed -> Text(
                            text = "A transferência não terminou. Nada foi instalado.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                        else -> Unit
                    }
                }
            },
            confirmButton = {
                when (status) {
                    is UpdateStatus.Available -> TextButton(
                        onClick = {
                            viewModel.startUpdateDownload()
                            viewModel.closeUpdateNotes()
                        },
                    ) { Text("Baixar atualização") }
                    is UpdateStatus.Ready -> TextButton(
                        onClick = {
                            launchUpdateInstall(context, viewModel.updateManager)
                            viewModel.closeUpdateNotes()
                        },
                    ) { Text("Instalar") }
                    is UpdateStatus.Failed -> TextButton(
                        onClick = {
                            viewModel.retryUpdate()
                            viewModel.closeUpdateNotes()
                        },
                    ) { Text("Tentar de novo") }
                    else -> TextButton(onClick = viewModel::closeUpdateNotes) { Text("Fechar") }
                }
            },
            dismissButton = {
                if (status is UpdateStatus.Available) {
                    TextButton(onClick = viewModel::dismissUpdate) { Text("Agora não") }
                } else {
                    TextButton(onClick = viewModel::closeUpdateNotes) { Text("Fechar") }
                }
            },
        )
    }
}


private const val UPDATE_ITEM_ID = "app-update-offer"

/** Placeholder row identity for the synthetic update notice (never a mailbox item). */
private val UPDATE_ITEM = InboxItemDto(
    id = UPDATE_ITEM_ID,
    kind = "app_update",
    level = "info",
    title = "",
    message = "",
    createdAt = "",
    readAt = null,
)

@Composable
private fun UpdateNoticeCard(status: UpdateStatus, onClick: () -> Unit) {
    val (title, body) = when (status) {
        is UpdateStatus.Available ->
            "Nova versão disponível — ${status.offer.versionName}" to
                "Toque para ver as novidades. O app continua funcionando normalmente."
        is UpdateStatus.Downloading ->
            "Baixando atualização…" to
                "A versão ${status.offer.versionName} está sendo baixada em segundo plano."
        is UpdateStatus.Ready ->
            "Atualização pronta para instalar" to
                "A versão ${status.offer.versionName} já foi baixada e conferida. " +
                    "Toque para instalar quando quiser."
        is UpdateStatus.Failed ->
            "A atualização precisa de atenção" to
                "Toque para ver o que aconteceu e tentar de novo."
        UpdateStatus.None -> "" to ""
    }
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() },
    ) {
        Row(
            modifier = Modifier.padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Icon(
                Icons.Filled.Update,
                contentDescription = null,
                tint = ClaraIndigo,
                modifier = Modifier.padding(top = 2.dp),
            )
            Column(Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    text = body,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}


@Composable
private fun InboxItemCard(
    item: InboxItemDto,
    expanded: Boolean,
    focused: Boolean,
    onClick: () -> Unit,
) {
    val unread = item.readAt == null
    val (icon, accent) = levelVisual(item.level)
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        border = if (focused) BorderStroke(1.5.dp, accent) else null,
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() },
    ) {
        Row(
            modifier = Modifier.padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Icon(
                icon,
                contentDescription = null,
                tint = if (unread) accent else MaterialTheme.colorScheme.outline,
                modifier = Modifier.padding(top = 2.dp),
            )
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = item.title,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = if (unread) FontWeight.Bold else FontWeight.Normal,
                        modifier = Modifier.weight(1f),
                    )
                    if (unread) {
                        Box(
                            modifier = Modifier
                                .padding(start = 8.dp)
                                .size(9.dp)
                                .background(accent, RoundedCornerShape(5.dp)),
                        )
                    }
                }
                Spacer(Modifier.height(2.dp))
                Text(
                    text = item.message,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = if (expanded) Int.MAX_VALUE else 3,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/** The level's icon and accent: alert reads red, reminder amber, info indigo. */
private fun levelVisual(level: String): Pair<ImageVector, Color> = when (level) {
    "alert" -> Icons.Filled.ErrorOutline to ClaraDangerAccent
    "reminder" -> Icons.Filled.WarningAmber to ClaraWarning
    else -> Icons.Filled.Info to ClaraIndigo
}
