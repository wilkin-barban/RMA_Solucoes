package com.rmasolucoes.app.data.history

import com.rmasolucoes.app.core.network.HistoryRowDto

/** One contract's share of one month: its total, its paid share and the closing's state. */
data class ClientMonthContractTotal(
    val contractId: String,
    val totalCents: Long,
    val paidCents: Long,
    /** SENT | BILLED | PAID — the state of that contract's closing in the month. */
    val state: String,
    /**
     * The closing's fatura and payment, from the group's first row: the
     * enriched «Detalhe» (PR #176's web shape) prints the fatura with its
     * own value — when it differs from the closing total, both figures
     * stay on screen — and the payment line while the closing is PAID.
     */
    val invoiceNumber: String? = null,
    val invoiceTotalCents: Long? = null,
    val invoicePaid: Boolean = false,
    val paidAt: String? = null,
    val paidAmountCents: Long? = null,
) {
    val pendingCents: Long get() = totalCents - paidCents
}

/** One month of the accumulated reading: its total, the still-pending share and its contracts. */
data class ClientMonthTotal(
    val month: String,
    val totalCents: Long,
    val paidCents: Long,
    val contracts: List<ClientMonthContractTotal> = emptyList(),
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
 *
 * The counting rule of «Evolução do cliente» (Modelo B, 01/01/2027) is the
 * same on both apps: a month counts the fechamentos Enviado, Faturado and
 * Pago of every contract of the client. Drafts never count: the history
 * endpoint only returns them to a caller that asks for them, and this
 * summary drops them defensively so the rule holds whatever the caller
 * asked. A month's total is by construction the sum of its per-contract
 * breakdown — the chart and its breakdown cannot disagree.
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
            val counted = rows.filter { it.month.isNotEmpty() && it.state != "DRAFT" }
            val total = counted.sumOf { it.calculatedTotalCents ?: 0 }
            val paid = counted.filter { it.paymentStatus == "paid" }.sumOf { it.calculatedTotalCents ?: 0 }
            val months = counted.groupBy { it.month }
                .entries.sortedBy { it.key }
                .map { (month, monthRows) ->
                    ClientMonthTotal(
                        month = month,
                        totalCents = monthRows.sumOf { it.calculatedTotalCents ?: 0 },
                        paidCents = monthRows.filter { it.paymentStatus == "paid" }
                            .sumOf { it.calculatedTotalCents ?: 0 },
                        contracts = monthRows.groupBy { it.contractId }
                            .map { (contractId, contractRows) ->
                                val first = contractRows.first()
                                ClientMonthContractTotal(
                                    contractId = contractId,
                                    totalCents = contractRows.sumOf { it.calculatedTotalCents ?: 0 },
                                    paidCents = contractRows.filter { it.paymentStatus == "paid" }
                                        .sumOf { it.calculatedTotalCents ?: 0 },
                                    state = first.state,
                                    invoiceNumber = first.invoiceNumber,
                                    invoiceTotalCents = first.invoiceTotalCents,
                                    invoicePaid = first.paymentStatus == "paid",
                                    paidAt = first.paidAt,
                                    paidAmountCents = first.paidAmountCents,
                                )
                            }
                            .sortedByDescending { it.totalCents },
                    )
                }
            val contracts = counted.groupBy { it.contractId }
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
                closings = counted.size,
                parts = counted.sumOf { it.parts.size },
                months = months,
                contracts = contracts,
            )
        }
    }
}
