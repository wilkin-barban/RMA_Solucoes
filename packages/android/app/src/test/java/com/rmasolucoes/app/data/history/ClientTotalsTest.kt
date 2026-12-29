package com.rmasolucoes.app.data.history

import com.rmasolucoes.app.core.network.HistoryPartDto
import com.rmasolucoes.app.core.network.HistoryRowDto
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * The accumulated client reading (Santa Clara review, Fase 3): the same
 * sums the web's `clientTotals.js` makes, over the Santa Clara shape.
 */
class ClientTotalsTest {

    private fun row(
        month: String,
        contractId: String,
        total: Long?,
        status: String,
        parts: Int = 0,
    ) = HistoryRowDto(
        contractId = contractId,
        clientId = "cl-1",
        clientName = "Mercado Santa Clara",
        clientCnpj = "45678901000175",
        contractType = "VARIABLE",
        billingMode = "HOURLY_FROM_FIRST_VISIT",
        month = month,
        closingId = "cl-$month-$contractId",
        state = if (status == "paid") "PAID" else "BILLED",
        calculatedTotalCents = total,
        totalMinutes = 0,
        paymentStatus = status,
        paidAt = if (status == "paid") "2026-12-20" else null,
        parts = List(parts) { HistoryPartDto(name = "Peça $it", costCents = 100, date = "2026-11-05") },
    )

    @Test
    fun `the santa clara shape reads 11940 total, 9960 paid, 1980 pending`() {
        val totals = ClientTotals.summarize(
            listOf(
                row("2026-08", "A", 150000, "paid"),
                row("2026-09", "A", 150000, "paid"),
                row("2026-10", "A", 150000, "paid"),
                row("2026-11", "B", 546000, "paid", parts = 3),
                row("2026-12", "C", 198000, "pending", parts = 1),
            ),
        )
        assertEquals(1194000L, totals.totalCents)
        assertEquals(996000L, totals.paidCents)
        assertEquals(198000L, totals.pendingCents)
        assertEquals(5, totals.closings)
        assertEquals(4, totals.parts)
        assertEquals(
            listOf("2026-08", "2026-09", "2026-10", "2026-11", "2026-12"),
            totals.months.map { it.month },
        )
        assertEquals(198000L, totals.months.last().pendingCents)
        val byContract = totals.contracts.associateBy { it.contractId }
        assertEquals(450000L, byContract.getValue("A").totalCents)
        assertEquals(3, byContract.getValue("A").closings)
        assertEquals(198000L, byContract.getValue("C").pendingCents)
    }

    @Test
    fun `two closings in one month add into a single bar and null totals read as zero`() {
        val totals = ClientTotals.summarize(
            listOf(
                row("2026-11", "A", 100000, "paid"),
                row("2026-11", "B", null, "pending"),
            ),
        )
        assertEquals(1, totals.months.size)
        assertEquals(100000L, totals.months[0].totalCents)
        assertEquals(0L, totals.months[0].pendingCents)
    }
}
