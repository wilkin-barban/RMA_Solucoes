package com.rmasolucoes.app.data.history

import com.rmasolucoes.app.core.network.HistoryRowDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * «Evolução do cliente» (Modelo B, 01/01/2027): the Android mirror of the
 * web chart's account. The identity under test is the one the screen
 * promises: a month's written total is exactly the sum of the per-contract
 * breakdown that touching the month shows, and drafts never count.
 */
class ClientEvolutionTest {

    private fun row(
        month: String,
        contractId: String,
        total: Long?,
        state: String,
        paymentStatus: String,
    ) = HistoryRowDto(
        contractId = contractId,
        clientId = "cl-1",
        clientName = "Mercado Santa Clara",
        contractType = "VARIABLE",
        billingMode = "HOURLY_FROM_FIRST_VISIT",
        month = month,
        closingId = "cl-$month-$contractId",
        state = state,
        calculatedTotalCents = total,
        totalMinutes = 0,
        paymentStatus = paymentStatus,
        paidAt = if (paymentStatus == "paid") "2026-12-20" else null,
    )

    private val santaClara = listOf(
        row("2026-08", "A", 150000, "PAID", "paid"),
        row("2026-09", "A", 150000, "PAID", "paid"),
        row("2026-10", "A", 150000, "PAID", "paid"),
        row("2026-11", "B", 546000, "PAID", "paid"),
        row("2026-12", "C", 198000, "SENT", "pending"),
    )

    @Test
    fun `every month total is the sum of its per-contract breakdown`() {
        val totals = ClientTotals.summarize(santaClara)
        assertEquals(5, totals.months.size)
        totals.months.forEach { month ->
            assertEquals(
                "month ${month.month}",
                month.totalCents,
                month.contracts.sumOf { it.totalCents },
            )
            assertEquals(
                "month ${month.month} paid",
                month.paidCents,
                month.contracts.sumOf { it.paidCents },
            )
        }
        val december = ClientEvolution.breakdown(totals, "2026-12")!!
        assertEquals(1, december.contracts.size)
        assertEquals("C", december.contracts[0].contractId)
        assertEquals(198000L, december.contracts[0].totalCents)
        assertEquals("SENT", december.contracts[0].state)
        assertEquals(198000L, december.contracts[0].pendingCents)
    }

    @Test
    fun `a month with two contracts breaks down by contract with its state, largest first`() {
        val totals = ClientTotals.summarize(
            listOf(
                row("2026-11", "A", 100000, "PAID", "paid"),
                row("2026-11", "B", 250000, "BILLED", "pending"),
            ),
        )
        val november = ClientEvolution.breakdown(totals, "2026-11")!!
        assertEquals(350000L, november.totalCents)
        assertEquals(listOf("B", "A"), november.contracts.map { it.contractId })
        assertEquals("BILLED", november.contracts[0].state)
        assertEquals(250000L, november.contracts[0].pendingCents)
        assertEquals("PAID", november.contracts[1].state)
        assertEquals(0L, november.contracts[1].pendingCents)
    }

    @Test
    fun `draft rows never count, not even as a month`() {
        val totals = ClientTotals.summarize(
            santaClara + listOf(
                row("2027-01", "C", 180000, "DRAFT", "pending"),
                row("2026-12", "A", 99900, "DRAFT", "pending"),
            ),
        )
        assertEquals(1194000L, totals.totalCents)
        assertEquals(5, totals.closings)
        assertEquals(5, totals.months.size)
        assertTrue(totals.months.none { it.month == "2027-01" })
        assertEquals(198000L, ClientEvolution.breakdown(totals, "2026-12")!!.totalCents)
    }

    @Test
    fun `the period total is the sum of the months`() {
        val totals = ClientTotals.summarize(santaClara)
        assertEquals(totals.totalCents, totals.months.sumOf { it.totalCents })
        assertEquals(1194000L, totals.totalCents)
    }

    @Test
    fun `bars are proportional to the largest month with a visible floor`() {
        val totals = ClientTotals.summarize(
            listOf(
                row("2026-08", "A", 100000, "PAID", "paid"),
                row("2026-09", "A", 1000, "PAID", "paid"),
                row("2026-10", "A", null, "SENT", "pending"),
            ),
        )
        val bars = ClientEvolution.bars(totals)
        assertEquals(3, bars.size)
        assertEquals(1f, bars[0].heightFraction, 0.0001f)
        assertEquals(ClientEvolution.MIN_FRACTION, bars[1].heightFraction, 0.0001f)
        assertEquals(0f, bars[2].heightFraction, 0.0001f)
        assertEquals(1000L, bars[1].pendingCents + bars[1].paidCents)
    }

    @Test
    fun `labels read like the web chart`() {
        assertEquals("12/2026", ClientEvolution.monthShortLabel("2026-12"))
        assertEquals("Enviado", ClientEvolution.stateLabel("SENT"))
        assertEquals("Faturado", ClientEvolution.stateLabel("BILLED"))
        assertEquals("Pago", ClientEvolution.stateLabel("PAID"))
    }
    @Test
    fun `the breakdown carries each contract fatura and payment`() {
        // The web's demanding fixture (PR #176): a fatura — and its payment —
        // smaller than the closing total, both figures kept on the contract's
        // share; and a billed contract whose fatura still awaits payment.
        val totals = ClientTotals.summarize(
            listOf(
                row("2026-12", "ctA", 225000, "PAID", "paid").copy(
                    invoiceNumber = "NF 2026-12-001",
                    invoiceTotalCents = 220000,
                    paidAmountCents = 220000,
                ),
                row("2026-12", "ctB", 130000, "BILLED", "pending").copy(
                    invoiceNumber = "NF 2026-12-002",
                    invoiceTotalCents = 130000,
                ),
            ),
        )
        val december = ClientEvolution.breakdown(totals, "2026-12")!!
        val a = december.contracts.first { it.contractId == "ctA" }
        assertEquals("NF 2026-12-001", a.invoiceNumber)
        assertEquals(220000L, a.invoiceTotalCents)
        assertEquals(220000L, a.paidAmountCents)
        assertEquals("2026-12-20", a.paidAt)
        val b = december.contracts.first { it.contractId == "ctB" }
        assertEquals("NF 2026-12-002", b.invoiceNumber)
        assertEquals(130000L, b.invoiceTotalCents)
        assertNull(b.paidAmountCents)
        assertNull(b.paidAt)
    }
}
