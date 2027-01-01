package com.rmasolucoes.app.feature.clients

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.core.network.SummaryVisitDto
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.data.history.ClientComposition
import com.rmasolucoes.app.data.history.ClientEvolution
import com.rmasolucoes.app.data.history.ClientMonthContractTotal
import com.rmasolucoes.app.data.history.ClientTotals
import com.rmasolucoes.app.data.history.FeeKind
import com.rmasolucoes.app.data.history.MonthSummarySlot
import com.rmasolucoes.app.data.history.MonthSummaryStore
import com.rmasolucoes.app.ui.theme.ClaraSuccess

/**
 * «Evolução do cliente» (Modelo B, 01/01/2027): the Android mirror of the
 * web chart in Visão geral — one stacked bar per month (Pago in green,
 * Pendente in the accent) with the month's total written over it, the
 * per-contract breakdown of the touched month, and the period total. It
 * lives in the client detail, beside «Acumulado do cliente», because
 * Android's Início has no client scope: the operator reaches it from
 * Clientes, on the client's own page, fed by the same [ClientTotals]
 * summary — so the two cards and the web chart read the same cents.
 * Read-only: money moves in Fechamento, not here.
 *
 * Detalhe enriquecido (01/01/2027, the port of the web's PR #176): each
 * contract of the opened month also shows its fatura and payment lines —
 * the fatura with its own value, so a fatura below the closing total
 * keeps both figures on screen — and, one tap further, the composition
 * of its fechamento (fee, visits by kind, parts) read from the same month
 * summary Fechamento prints, fetched lazily per contract and month
 * through [summaries], plus the month's visits one tap beyond that,
 * presented the way Lançamentos presents them. The composition unfolds
 * per contract so the card never grows without end on a small screen.
 */
@Composable
fun ClientEvolutionCard(
    totals: ClientTotals,
    contracts: List<ContractDto>,
    ratesByContract: Map<String, List<RateDto>>,
    summaries: Map<String, MonthSummarySlot> = emptyMap(),
    onMonthSelected: (month: String, contractIds: List<String>) -> Unit = { _, _ -> },
) {
    if (totals.months.isEmpty()) return
    val bars = remember(totals) { ClientEvolution.bars(totals) }
    var selectedMonth by remember(totals) { mutableStateOf(bars.lastOrNull()?.month) }
    val selected = selectedMonth?.let { ClientEvolution.breakdown(totals, it) }
    var expandedContracts by remember(totals) { mutableStateOf<Set<String>>(emptySet()) }
    var openVisits by remember(totals) { mutableStateOf<Set<String>>(emptySet()) }
    // The composition of the opened month rides on the month summary of
    // each of its contracts — the same read Fechamento makes — asked for
    // once, when the month is opened.
    LaunchedEffect(selectedMonth, totals) {
        val month = selectedMonth ?: return@LaunchedEffect
        val bucket = totals.months.firstOrNull { it.month == month } ?: return@LaunchedEffect
        onMonthSelected(month, bucket.contracts.map { it.contractId })
    }
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = "Evolução do cliente",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = "todos os contratos",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                bars.forEach { bar ->
                    val isSelected = bar.month == selectedMonth
                    val reading = "${BrFormat.monthLabel(bar.month)}: ${BrFormat.brl(bar.totalCents)}" +
                        if (bar.pendingCents > 0) {
                            " (${BrFormat.brl(bar.paidCents)} pago, ${BrFormat.brl(bar.pendingCents)} pendente)"
                        } else {
                            " (pago)"
                        }
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier
                            .width(64.dp)
                            .clickable { selectedMonth = bar.month }
                            .semantics { contentDescription = "$reading. Toque para ver por contrato." },
                    ) {
                        Text(
                            text = BrFormat.brlShort(bar.totalCents),
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                            maxLines = 1,
                            softWrap = false,
                        )
                        Box(
                            modifier = Modifier.height(130.dp),
                            contentAlignment = Alignment.BottomCenter,
                        ) {
                            Column(
                                modifier = Modifier
                                    .width(40.dp)
                                    .height((130f * bar.heightFraction).dp)
                                    .clip(RoundedCornerShape(topStart = 6.dp, topEnd = 6.dp)),
                            ) {
                                if (bar.pendingCents > 0) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .weight(bar.pendingCents.toFloat())
                                            .background(MaterialTheme.colorScheme.primary),
                                    )
                                }
                                if (bar.paidCents > 0) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .weight(bar.paidCents.toFloat())
                                            .background(ClaraSuccess),
                                    )
                                }
                            }
                        }
                        Text(
                            text = ClientEvolution.monthShortLabel(bar.month),
                            style = MaterialTheme.typography.bodySmall,
                            color = if (isSelected) {
                                MaterialTheme.colorScheme.primary
                            } else {
                                MaterialTheme.colorScheme.onSurfaceVariant
                            },
                            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                LegendDot(ClaraSuccess, "Pago")
                LegendDot(MaterialTheme.colorScheme.primary, "Pendente")
            }
            if (selected != null) {
                HorizontalDivider()
                Text(
                    text = "${BrFormat.monthLabel(selected.month)} · ${BrFormat.brl(selected.totalCents)}",
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                )
                selected.contracts.forEach { share ->
                    val contract = contracts.firstOrNull { it.id == share.contractId }
                    ContractDetail(
                        share = share,
                        label = contract?.let {
                            ContractFormLogic.contractLabel(it, ratesByContract[it.id] ?: emptyList())
                        } ?: "Contrato removido",
                        slot = summaries[MonthSummaryStore.key(share.contractId, selected.month)],
                        compositionExpanded = share.contractId in expandedContracts,
                        onToggleComposition = {
                            expandedContracts = if (share.contractId in expandedContracts) {
                                expandedContracts - share.contractId
                            } else {
                                expandedContracts + share.contractId
                            }
                        },
                        visitsOpen = share.contractId in openVisits,
                        onToggleVisits = {
                            openVisits = if (share.contractId in openVisits) {
                                openVisits - share.contractId
                            } else {
                                openVisits + share.contractId
                            }
                        },
                    )
                }
            }
            HorizontalDivider()
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = "Total do período",
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    text = BrFormat.brl(totals.totalCents),
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    softWrap = false,
                )
            }
            Text(
                text = "Pago ${BrFormat.brl(totals.paidCents)} · Pendente ${BrFormat.brl(totals.pendingCents)}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                text = "Soma dos fechamentos enviados, faturados e pagos de todos os contratos " +
                    "do cliente. Rascunhos não entram na conta.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

/**
 * One contract inside the opened month: its name, total and state, its
 * fatura and payment lines, and — behind its own toggle, so the card
 * stays short until asked — the composition of its fechamento and the
 * month's visits.
 */
@Composable
private fun ContractDetail(
    share: ClientMonthContractTotal,
    label: String,
    slot: MonthSummarySlot?,
    compositionExpanded: Boolean,
    onToggleComposition: () -> Unit,
    visitsOpen: Boolean,
    onToggleVisits: () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Top,
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.bodyMedium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f).padding(end = 12.dp),
            )
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    text = BrFormat.brl(share.totalCents),
                    style = MaterialTheme.typography.bodyMedium,
                    maxLines = 1,
                    softWrap = false,
                )
                Text(
                    text = if (share.pendingCents > 0) {
                        "${ClientEvolution.stateLabel(share.state)} · pendente ${BrFormat.brl(share.pendingCents)}"
                    } else {
                        ClientEvolution.stateLabel(share.state)
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
        if (share.invoiceNumber != null) {
            CompositionLine(
                label = "Fatura ${share.invoiceNumber}" +
                    if (share.invoicePaid) "" else " · aguardando pagamento",
                value = BrFormat.brl(share.invoiceTotalCents ?: 0),
                muted = true,
            )
            if (share.invoicePaid && share.paidAt != null) {
                CompositionLine(
                    label = "Pagamento em ${ClientComposition.dateLabel(share.paidAt) ?: share.paidAt}",
                    value = share.paidAmountCents?.let { BrFormat.brl(it) } ?: "",
                    muted = true,
                )
            }
        }
        ExpandToggle(
            expanded = compositionExpanded,
            showLabel = "Ver composição",
            hideLabel = "Ocultar composição",
            onToggle = onToggleComposition,
        )
        if (compositionExpanded) {
            when (slot) {
                null, MonthSummarySlot.Loading -> Text(
                    text = "Carregando composição…",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                MonthSummarySlot.Failed -> Text(
                    text = "Não foi possível carregar a composição deste contrato.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                is MonthSummarySlot.Ready -> {
                    val composition = ClientComposition.of(slot.summary)
                    if (composition == null) {
                        Text(
                            text = "Não foi possível carregar a composição deste contrato.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    } else {
                        if (composition.feeKind != null) {
                            CompositionLine(
                                label = when (composition.feeKind) {
                                    FeeKind.FIXED -> "Mensalidade do contrato"
                                    FeeKind.RETAINER ->
                                        "Abono mensal · cota de ${composition.includedVisits} visita(s), " +
                                            "${composition.includedUsed} utilizada(s)"
                                },
                                value = BrFormat.brl(composition.feeCents),
                            )
                        }
                        val counts = ClientComposition.countsLabel(composition.visits)
                        CompositionLine(
                            label = "Visitas" + if (counts.isNotEmpty()) " ($counts)" else "",
                            value = BrFormat.brl(composition.visitsCents),
                        )
                        CompositionLine(
                            label = "Peças (${composition.partsCount})",
                            value = BrFormat.brl(composition.partsTotalCents),
                        )
                        CompositionLine(
                            label = "Total do fechamento",
                            value = BrFormat.brl(share.totalCents),
                            strong = true,
                        )
                        if (!(composition.reconciles && composition.totalCents == share.totalCents)) {
                            Text(
                                text = "A composição difere do total do fechamento; confira em Fechamento.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        val visits = slot.summary.breakdown?.visits ?: emptyList()
                        if (visits.isNotEmpty()) {
                            ExpandToggle(
                                expanded = visitsOpen,
                                showLabel = "Ver as visitas do mês",
                                hideLabel = "Ocultar visitas do mês",
                                onToggle = onToggleVisits,
                            )
                            if (visitsOpen) {
                                val partsByEntry = ClientComposition.partsByEntry(slot.summary)
                                visits.forEach { visit ->
                                    VisitDetail(
                                        visit = visit,
                                        modality = composition.modality,
                                        parts = partsByEntry[visit.id] ?: emptyList(),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

/** One month visit of the unfolded list, as Lançamentos presents it. */
@Composable
private fun VisitDetail(
    visit: SummaryVisitDto,
    modality: String?,
    parts: List<com.rmasolucoes.app.core.network.SummaryPartDto>,
) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(
            text = ClientComposition.visitHeadline(visit, modality),
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.SemiBold,
        )
        if (visit.schedule != null) {
            Text(
                text = "Valor da visita: ${BrFormat.brl(visit.amountCents)}",
                style = MaterialTheme.typography.bodySmall,
            )
        }
        ClientComposition.visitNote(visit, modality)?.let { note ->
            Text(
                text = note,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        parts.forEach { part ->
            CompositionLine(
                label = "Peça: ${part.name}",
                value = BrFormat.brl(part.costCents),
            )
        }
    }
}

/** A small label/value line of the composition and the fatura block. */
@Composable
private fun CompositionLine(
    label: String,
    value: String,
    muted: Boolean = false,
    strong: Boolean = false,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.Top,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = if (muted) {
                MaterialTheme.colorScheme.onSurfaceVariant
            } else {
                MaterialTheme.colorScheme.onSurface
            },
            modifier = Modifier.weight(1f).padding(end = 12.dp),
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodySmall,
            fontWeight = if (strong) FontWeight.Bold else FontWeight.Normal,
            maxLines = 1,
            softWrap = false,
        )
    }
}

/** The text toggle that unfolds and folds a block of the detail. */
@Composable
private fun ExpandToggle(
    expanded: Boolean,
    showLabel: String,
    hideLabel: String,
    onToggle: () -> Unit,
) {
    val label = if (expanded) hideLabel else showLabel
    Text(
        text = label,
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.primary,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier
            .clickable { onToggle() }
            .semantics { contentDescription = label },
    )
}

@Composable
private fun LegendDot(color: androidx.compose.ui.graphics.Color, label: String) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(
            modifier = Modifier
                .size(9.dp)
                .clip(RoundedCornerShape(3.dp))
                .background(color),
        )
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}
