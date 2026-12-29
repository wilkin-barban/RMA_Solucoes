package com.rmasolucoes.app.data.history

import com.rmasolucoes.app.core.network.HistoryRowDto

/** One month of the accumulated reading: its total and the still-pending share. */
data class ClientMonthTotal(
    val month: String,
    val totalCents: Long,
    val paidCents: Long,
) {
    val pendingCents: Long get() = totalCents - paidCents
}

/** One contract of the accumulated reading. */
data class ClientContractTotal(
    val contractId: String,
    val totalCents: Long,
    val paidCents: Long,
    val closings: Int,
) {
    val pendingCents: Long get() = totalCents - paidCents
}

/**
 * The client-wide reading of the Histórico rows — the web's
 * `summarizeClientHistory` (Santa Clara review, Fase 3, 29/12/2026),
 * aggregated from the rows the history endpoint already returns for one
 * client. A row's money is its frozen calculated total; a paid row counts
 * as paid in full, the same reading the web panel makes.
 */
data class ClientTotals(
    val totalCents: Long,
    val paidCents: Long,
    val closings: Int,
    val parts: Int,
    val months: List<ClientMonthTotal>,
    val contracts: List<ClientContractTotal>,
) {
    val pendingCents: Long get() = totalCents - paidCents

    companion object {
        fun summarize(rows: List<HistoryRowDto>): ClientTotals {
            val total = rows.sumOf { it.calculatedTotalCents ?: 0 }
            val paid = rows.filter { it.paymentStatus == "paid" }.sumOf { it.calculatedTotalCents ?: 0 }
            val months = rows.groupBy { it.month }
                .entries.sortedBy { it.key }
                .map { (month, monthRows) ->
                    ClientMonthTotal(
                        month = month,
                        totalCents = monthRows.sumOf { it.calculatedTotalCents ?: 0 },
                        paidCents = monthRows.filter { it.paymentStatus == "paid" }
                            .sumOf { it.calculatedTotalCents ?: 0 },
                    )
                }
            val contracts = rows.groupBy { it.contractId }
                .map { (contractId, contractRows) ->
                    ClientContractTotal(
                        contractId = contractId,
                        totalCents = contractRows.sumOf { it.calculatedTotalCents ?: 0 },
                        paidCents = contractRows.filter { it.paymentStatus == "paid" }
                            .sumOf { it.calculatedTotalCents ?: 0 },
                        closings = contractRows.size,
                    )
                }
            return ClientTotals(
                totalCents = total,
                paidCents = paid,
                closings = rows.size,
                parts = rows.sumOf { it.parts.size },
                months = months,
                contracts = contracts,
            )
        }
    }
}
