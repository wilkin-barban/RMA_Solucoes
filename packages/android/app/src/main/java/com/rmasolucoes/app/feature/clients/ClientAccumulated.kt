package com.rmasolucoes.app.feature.clients

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.data.history.ClientTotals
import com.rmasolucoes.app.ui.theme.ClaraSuccess
import com.rmasolucoes.app.ui.theme.ClaraWarning

/**
 * «Acumulado do cliente» (Santa Clara review, Fase 3, 29/12/2026): the
 * client's whole history at a glance — total, paid and pending over
 * every contract, one bar per month (warning while anything of the
 * month is pending, success once fully paid) and the same reading per
 * contract with the one contract label. Read-only, like the web panel;
 * a month is opened from Histórico or Fechamento.
 */
@Composable
fun ClientAccumulatedCard(
    totals: ClientTotals,
    contracts: List<ContractDto>,
    ratesByContract: Map<String, List<RateDto>>,
    contractsCount: Int,
) {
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
                text = "Acumulado do cliente",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                AccumulatedFigure("Total fechado", BrFormat.brl(totals.totalCents), null)
                AccumulatedFigure("Pago", BrFormat.brl(totals.paidCents), ClaraSuccess)
                AccumulatedFigure(
                    "Pendente",
                    BrFormat.brl(totals.pendingCents),
                    if (totals.pendingCents > 0) ClaraWarning else null,
                )
            }
            Text(
                text = "$contractsCount ${if (contractsCount == 1) "contrato" else "contratos"} · " +
                    "${totals.closings} ${if (totals.closings == 1) "fechamento" else "fechamentos"} · " +
                    "${totals.parts} ${if (totals.parts == 1) "peça" else "peças"}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            val maxMonth = totals.months.maxOfOrNull { it.totalCents } ?: 1
            totals.months.forEach { bucket ->
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = BrFormat.monthLabel(bucket.month),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.width(118.dp),
                    )
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(12.dp)
                            .clip(RoundedCornerShape(50))
                            .background(MaterialTheme.colorScheme.surfaceVariant),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxHeight()
                                .fillMaxWidth(fraction = (bucket.totalCents.toFloat() / maxMonth).coerceIn(0.02f, 1f))
                                .background(if (bucket.pendingCents > 0) ClaraWarning else ClaraSuccess),
                        )
                    }
                    Text(
                        text = BrFormat.brl(bucket.totalCents),
                        style = MaterialTheme.typography.bodySmall,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
            totals.contracts.forEach { bucket ->
                val contract = contracts.firstOrNull { it.id == bucket.contractId }
                Column(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = contract?.let {
                            ContractFormLogic.contractLabel(it, ratesByContract[it.id] ?: emptyList())
                        } ?: "Contrato removido",
                        style = MaterialTheme.typography.bodyMedium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = if (bucket.pendingCents > 0) {
                            "${BrFormat.brl(bucket.totalCents)} · pendente ${BrFormat.brl(bucket.pendingCents)}"
                        } else {
                            "${BrFormat.brl(bucket.totalCents)} · pago"
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@Composable
private fun AccumulatedFigure(label: String, value: String, color: androidx.compose.ui.graphics.Color?) {
    Column {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(
            text = value,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold,
            color = color ?: MaterialTheme.colorScheme.onSurface,
        )
    }
}
