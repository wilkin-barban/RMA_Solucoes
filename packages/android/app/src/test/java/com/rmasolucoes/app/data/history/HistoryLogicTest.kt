package com.rmasolucoes.app.data.history

import com.rmasolucoes.app.core.network.HistoryPartDto
import com.rmasolucoes.app.core.network.HistoryRowDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Histórico logic (Fase 2, increment 3): the web panel's own rules —
 * the query of `History.jsx`, the competence order of `historyOrder.js`,
 * the type label of `contractLabel.js` and the WhatsApp summary text.
 */
class HistoryLogicTest {

    private fun row(
        closingId: String,
        paidAt: String? = null,
        paymentStatus: String = "pending",
        contractType: String = "VARIABLE",
        billingMode: String? = "HOURLY_FROM_FIRST_VISIT",
        totalMinutes: Long? = 450,
        calculatedTotalCents: Long? = 219_000,
        clientName: String = "Mercado Bom Dia",
        month: String = "2026-12",
        parts: List<HistoryPartDto> = emptyList(),
    ) = HistoryRowDto(
        contractId = "ct-1",
        clientId = "cl-1",
        clientName = clientName,
        clientCnpj = "11222333000181",
        contractType = contractType,
        billingMode = billingMode,
        month = month,
        closingId = closingId,
        state = if (paymentStatus == "paid") "PAID" else "BILLED",
        calculatedTotalCents = calculatedTotalCents,
        totalMinutes = totalMinutes,
        paymentStatus = paymentStatus,
        paidAt = paidAt,
        internalPdfAvailable = true,
        parts = parts,
    )

    @Test
    fun `blank filters produce an empty query`() {
        assertTrue(HistoryLogic.queryMap(HistoryFilters()).isEmpty())
        assertEquals("all", HistoryLogic.cacheKey(HistoryFilters()))
    }

    @Test
    fun `the query carries only the set filters, the client text trimmed`() {
        val filters = HistoryFilters(
            client = "  mercado ",
            clientId = "cl-1",
            contractId = "ct-1",
            year = "2026",
            month = "12",
            contractType = "VARIABLE",
            paymentStatus = "paid",
        )
        assertEquals(
            mapOf(
                "client" to "mercado",
                "clientId" to "cl-1",
                "contractId" to "ct-1",
                "year" to "2026",
                "month" to "12",
                "contractType" to "VARIABLE",
                "paymentStatus" to "paid",
            ),
            HistoryLogic.queryMap(filters),
        )
    }

    @Test
    fun `a malformed year is named and a good one passes`() {
        assertNull(HistoryLogic.yearError(""))
        assertNull(HistoryLogic.yearError("2026"))
        assertEquals(HistoryLogic.INVALID_YEAR_MESSAGE, HistoryLogic.yearError("26"))
        assertEquals(HistoryLogic.INVALID_YEAR_MESSAGE, HistoryLogic.yearError("202"))
        assertEquals(HistoryLogic.INVALID_YEAR_MESSAGE, HistoryLogic.yearError("0000"))
        assertEquals(HistoryLogic.INVALID_YEAR_MESSAGE, HistoryLogic.yearError("abcd"))
    }

    @Test
    fun `inside one month, paid rows come first by payment date, unpaid keep the server order`() {
        val rows = listOf(
            row("a", paidAt = "2026-12-10T10:00:00Z", paymentStatus = "paid"),
            row("b"),
            row("c", paidAt = "2026-12-15T10:00:00Z", paymentStatus = "paid"),
            row("d"),
            row("e", paidAt = "2026-12-15T10:00:00Z", paymentStatus = "paid"),
        )
        val ordered = HistoryLogic.sortByCompetenceDesc(rows)
        assertEquals(listOf("c", "e", "a", "b", "d"), ordered.map { it.closingId })
    }

    @Test
    fun `the most recent month comes first, even pending and however late an older month was paid`() {
        val rows = listOf(
            row("aug", month = "2026-08", paidAt = "2026-12-15T10:00:00Z", paymentStatus = "paid"),
            row("dec", month = "2026-12"),
            row("oct", month = "2026-10", paidAt = "2026-12-05T10:00:00Z", paymentStatus = "paid"),
        )
        val ordered = HistoryLogic.sortByCompetenceDesc(rows)
        assertEquals(listOf("dec", "oct", "aug"), ordered.map { it.closingId })
    }

    @Test
    fun `the type label follows the web contract label`() {
        assertEquals("Mensal fixo", HistoryLogic.typeLabel(row("x", contractType = "FIXED_MONTHLY", billingMode = "HOURLY_FROM_FIRST_VISIT")))
        assertEquals("Abono", HistoryLogic.typeLabel(row("x", billingMode = "RETAINER_WITH_INCLUDED_VISITS")))
        assertEquals("Por hora", HistoryLogic.typeLabel(row("x")))
        assertEquals("Variável", HistoryLogic.typeLabel(row("x", billingMode = null)))
    }

    @Test
    fun `hours and dates read as the web prints them`() {
        assertEquals("07h30", HistoryLogic.hoursLabel(450))
        assertEquals("00h05", HistoryLogic.hoursLabel(5))
        assertEquals("07/12/2026", HistoryLogic.dateBr("2026-12-07T22:32:00Z"))
        assertEquals("—", HistoryLogic.dateBr(null))
        assertEquals("12/2026", HistoryLogic.monthShort("2026-12"))
    }

    @Test
    fun `the whatsapp summary is the web text`() {
        assertEquals(
            "Fechamento 12/2026 · Mercado Bom Dia\nTotal 07h30 · R$ 2.190,00",
            HistoryLogic.whatsAppSummary(row("x")),
        )
        assertEquals(
            "Fechamento 12/2026 · Mercado Bom Dia\nTotal — · —",
            HistoryLogic.whatsAppSummary(row("x", totalMinutes = null, calculatedTotalCents = null)),
        )
    }

    @Test
    fun whatsAppSummaryItemizesEachPartWithTheDayOfItsVisit() {
        val summary = HistoryLogic.whatsAppSummary(
            row(
                "x",
                parts = listOf(
                    HistoryPartDto("Correia", 8_550, "2026-12-03"),
                    HistoryPartDto("Resistência", 15_000, "2026-12-10"),
                    HistoryPartDto("Peça antiga", 100, null),
                ),
            ),
        )
        assertEquals(
            "Fechamento 12/2026 · Mercado Bom Dia\n" +
                "Total 07h30 · R$ 2.190,00\n" +
                "Peça Correia — R$ 85,50 (visita de 03/12)\n" +
                "Peça Resistência — R$ 150,00 (visita de 10/12)\n" +
                "Peça Peça antiga — R$ 1,00",
            summary,
        )
    }

    @Test
    fun whatsAppSummaryWithoutPartsKeepsItsTwoLines() {
        assertEquals(
            "Fechamento 12/2026 · Mercado Bom Dia\nTotal 07h30 · R$ 2.190,00",
            HistoryLogic.whatsAppSummary(row("x")),
        )
    }
}
