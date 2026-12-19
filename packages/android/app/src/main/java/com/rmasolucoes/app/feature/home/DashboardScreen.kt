package com.rmasolucoes.app.feature.home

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.RadarLabels
import com.rmasolucoes.app.data.dashboard.RadarPendency
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.theme.ClaraDangerAccent
import com.rmasolucoes.app.ui.theme.ClaraIndigo
import com.rmasolucoes.app.ui.theme.ClaraViolet

/**
 * The Dashboard of design B «Clara» (Fase 1, increment 2): greeting and the
 * bell with the inbox badge, the month's total in the gradient hero card,
 * the operational radar with its full count, the month total per client and
 * the non-blocking update card (§12) — a card on this screen, never a dialog.
 */
@Composable
fun DashboardScreen(
    onOpenInbox: () -> Unit,
    onOpenLancamentos: () -> Unit,
    onOpenFechamento: () -> Unit,
    viewModel: DashboardViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()

    LaunchedEffect(Unit) { viewModel.load() }

    Box(Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 20.dp),
        ) {
            // Header: greeting, date and the bell with the unread badge.
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.Top,
            ) {
                Column(Modifier.weight(1f)) {
                    val name = state.data?.operatorName?.let { BrFormat.firstName(it) }.orEmpty()
                    Text(
                        text = if (name.isNotBlank()) "${BrFormat.greeting()}, $name" else "Central Noturna",
                        style = MaterialTheme.typography.headlineMedium,
                    )
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = BrFormat.headerDate(),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                IconButton(onClick = onOpenInbox) {
                    BadgedBox(
                        badge = {
                            val unread = state.data?.unreadCount ?: 0
                            if (unread > 0) {
                                Badge(containerColor = ClaraDangerAccent) {
                                    Text(if (unread > 99) "99+" else unread.toString())
                                }
                            }
                        },
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Notifications,
                            contentDescription = "Avisos",
                            modifier = Modifier.size(28.dp),
                        )
                    }
                }
            }

            Spacer(Modifier.height(16.dp))

            when {
                state.isLoading -> Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    modifier = Modifier.padding(vertical = 24.dp),
                ) {
                    CircularProgressIndicator(strokeWidth = 2.5.dp)
                    Text("Carregando o painel…", style = MaterialTheme.typography.bodyMedium)
                }

                state.errorMessage != null && state.data == null -> Column {
                    AppAlertCard(
                        alert = AlertPresentation.fromMessage(state.errorMessage!!, title = "Não foi possível carregar"),
                    )
                    Spacer(Modifier.height(10.dp))
                    OutlinedButton(onClick = viewModel::load) { Text("Tentar novamente") }
                }

                state.data != null -> {
                    val data = state.data!!

                    if (state.cachedAtLabel != null) {
                        Card(
                            shape = RoundedCornerShape(16.dp),
                            colors = CardDefaults.cardColors(
                                containerColor = MaterialTheme.colorScheme.surfaceVariant,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Text(
                                    text = "Sem conexão — mostrando os dados de ${state.cachedAtLabel}",
                                    style = MaterialTheme.typography.bodyMedium,
                                    modifier = Modifier.weight(1f),
                                )
                                TextButton(onClick = viewModel::load) { Text("Tentar de novo") }
                            }
                        }
                        Spacer(Modifier.height(14.dp))
                    }

                    // Hero: the month's total, from the server's summaries.
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(
                                brush = Brush.linearGradient(listOf(ClaraIndigo, ClaraViolet)),
                                shape = RoundedCornerShape(24.dp),
                            )
                            .padding(20.dp),
                    ) {
                        Column {
                            Text(
                                text = "Total apurado em ${BrFormat.monthName(data.monthKey)}",
                                style = MaterialTheme.typography.bodyMedium,
                                color = Color.White.copy(alpha = 0.85f),
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = BrFormat.brl(data.totalCents),
                                style = MaterialTheme.typography.headlineLarge,
                                color = Color.White,
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = "${data.visitsCount} ${if (data.visitsCount == 1) "visita" else "visitas"} · " +
                                    "${data.activeClients} ${if (data.activeClients == 1) "cliente ativo" else "clientes ativos"}",
                                style = MaterialTheme.typography.bodyMedium,
                                color = Color.White.copy(alpha = 0.85f),
                            )
                        }
                    }

                    // Non-blocking update card (§12): notes visible, dismissible,
                    // never a dialog and never in the way of the work.
                    state.updateOffer?.let { offer ->
                        Spacer(Modifier.height(14.dp))
                        var showNotes by remember(offer.versionCode) { mutableStateOf(false) }
                        Card(
                            shape = RoundedCornerShape(20.dp),
                            colors = CardDefaults.cardColors(
                                containerColor = MaterialTheme.colorScheme.primaryContainer,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(Modifier.padding(18.dp)) {
                                Text(
                                    text = "Atualização disponível — versão ${offer.versionName}",
                                    style = MaterialTheme.typography.titleMedium,
                                )
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    text = "Você pode continuar usando o app normalmente. " +
                                        "A instalação acontece só quando você decidir.",
                                    style = MaterialTheme.typography.bodyMedium,
                                )
                                if (showNotes && !offer.notes.isNullOrBlank()) {
                                    Spacer(Modifier.height(8.dp))
                                    Text(
                                        text = offer.notes,
                                        style = MaterialTheme.typography.bodyMedium,
                                    )
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    if (!offer.notes.isNullOrBlank()) {
                                        TextButton(onClick = { showNotes = !showNotes }) {
                                            Text(if (showNotes) "Ocultar novidades" else "Ver novidades")
                                        }
                                    }
                                    TextButton(onClick = viewModel::dismissUpdate) {
                                        Text("Agora não")
                                    }
                                }
                            }
                        }
                    }

                    // Radar: the same pendencies as the web panel, with the total.
                    Spacer(Modifier.height(20.dp))
                    Text("Pendências", style = MaterialTheme.typography.titleLarge)
                    Spacer(Modifier.height(10.dp))
                    if (data.radarItems.isEmpty()) {
                        Text(
                            text = "Nenhuma pendência no momento.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    } else {
                        data.radarItems.forEach { pendency ->
                            RadarCard(pendency = pendency, onClick = onOpenFechamento)
                            Spacer(Modifier.height(10.dp))
                        }
                        if (data.radarTotal > data.radarItems.size) {
                            Text(
                                text = "+${data.radarTotal - data.radarItems.size} mais pendências",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }

                    // Month total per client.
                    Spacer(Modifier.height(20.dp))
                    Text("Seus clientes", style = MaterialTheme.typography.titleLarge)
                    Spacer(Modifier.height(10.dp))
                    Card(
                        shape = RoundedCornerShape(20.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.surface,
                        ),
                        elevation = CardDefaults.cardElevation(defaultElevation = 3.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(Modifier.padding(horizontal = 18.dp, vertical = 8.dp)) {
                            if (data.clients.isEmpty()) {
                                Text(
                                    text = "Nenhum cliente ativo no momento.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(vertical = 10.dp),
                                )
                            }
                            data.clients.forEachIndexed { index, client ->
                                if (index > 0) {
                                    Box(
                                        Modifier
                                            .fillMaxWidth()
                                            .height(1.dp)
                                            .background(MaterialTheme.colorScheme.outlineVariant),
                                    )
                                }
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(vertical = 12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(Modifier.weight(1f)) {
                                        Text(
                                            text = client.clientName,
                                            style = MaterialTheme.typography.titleMedium,
                                        )
                                        Text(
                                            text = listOfNotNull(
                                                client.contractLabel,
                                                client.detail,
                                            ).joinToString(" · "),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                    Text(
                                        text = BrFormat.brl(client.totalCents),
                                        style = MaterialTheme.typography.titleMedium,
                                    )
                                }
                            }
                        }
                    }

                    Spacer(Modifier.height(22.dp))
                    OutlinedButton(
                        onClick = viewModel::logout,
                        enabled = !state.isSigningOut,
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(if (state.isSigningOut) "Saindo…" else "Sair da conta")
                    }
                    Spacer(Modifier.height(72.dp))
                }
            }
        }

        FloatingActionButton(
            onClick = onOpenLancamentos,
            containerColor = ClaraIndigo,
            contentColor = Color.White,
            shape = CircleShape,
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(20.dp),
        ) {
            Icon(Icons.Filled.Add, contentDescription = "Novo lançamento")
        }
    }
}

@Composable
private fun RadarCard(pendency: RadarPendency, onClick: () -> Unit) {
    val urgent = RadarLabels.isUrgent(pendency.code)
    Card(
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 3.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(
                        if (urgent) ClaraDangerAccent.copy(alpha = 0.15f)
                        else ClaraIndigo.copy(alpha = 0.12f),
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Filled.Warning,
                    contentDescription = null,
                    tint = if (urgent) ClaraDangerAccent else ClaraIndigo,
                    modifier = Modifier.size(22.dp),
                )
            }
            Column(Modifier.weight(1f)) {
                Text(
                    text = RadarLabels.label(pendency.code),
                    style = MaterialTheme.typography.titleSmall,
                )
                val subtitle = listOfNotNull(
                    pendency.clientName,
                    pendency.month?.let { BrFormat.monthLabel(it) },
                    pendency.until?.let { "vigência até ${it.substring(8, 10)}/${it.substring(5, 7)}" },
                ).joinToString(" · ")
                if (subtitle.isNotBlank()) {
                    Text(
                        text = subtitle,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}
