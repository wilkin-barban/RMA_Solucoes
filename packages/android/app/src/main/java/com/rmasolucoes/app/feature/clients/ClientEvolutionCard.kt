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
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.data.history.ClientEvolution
import com.rmasolucoes.app.data.history.ClientTotals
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
 */
@Composable
fun ClientEvolutionCard(
    totals: ClientTotals,
    contracts: List<ContractDto>,
    ratesByContract: Map<String, List<RateDto>>,
) {
    if (totals.months.isEmpty()) return
    val bars = remember(totals) { ClientEvolution.bars(totals) }
    var selectedMonth by remember(totals) { mutableStateOf(bars.lastOrNull()?.month) }
    val selected = selectedMonth?.let { ClientEvolution.breakdown(totals, it) }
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
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top,
                    ) {
                        Text(
                            text = contract?.let {
                                ContractFormLogic.contractLabel(it, ratesByContract[it.id] ?: emptyList())
                            } ?: "Contrato removido",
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
