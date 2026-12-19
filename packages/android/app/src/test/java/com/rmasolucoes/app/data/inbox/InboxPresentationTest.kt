package com.rmasolucoes.app.data.inbox

import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.InboxItemDto
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate

class InboxPresentationTest {

    private fun item(
        id: String,
        createdAt: String,
        kind: String = "month_summary",
        closingId: String? = null,
        contractId: String? = null,
        month: String? = null,
    ) = InboxItemDto(
        id = id,
        kind = kind,
        level = "info",
        title = "Título $id",
        message = "Mensagem $id",
        closingId = closingId,
        contractId = contractId,
        month = month,
        createdAt = createdAt,
    )

    @Test
    fun `grouping labels today yesterday and older days in order`() {
        val today = LocalDate.of(2026, 12, 19)
        val items = listOf(
            item("1", "2026-12-19T13:00:00.000Z"),
            item("2", "2026-12-19T03:30:00.000Z"),
            item("3", "2026-12-18T20:00:00.000Z"),
            item("4", "2026-12-10T15:00:00.000Z"),
        )
        val sections = InboxGrouping.group(items, today, BrFormat.OPERATOR_ZONE)
        assertEquals(listOf("Hoje", "Ontem", "10 de dezembro"), sections.map { it.label })
        assertEquals(listOf("1", "2"), sections[0].items.map { it.id })
        assertEquals(listOf("3"), sections[1].items.map { it.id })
        assertEquals(listOf("4"), sections[2].items.map { it.id })
    }

    @Test
    fun `a closing notice opens its closing`() {
        val notice = item(
            "1", "2026-12-19T10:00:00.000Z",
            kind = "invoice_below_total", closingId = "c9", contractId = "ct1", month = "2026-12",
        )
        assertEquals(
            InboxDestination.Closing("ct1", "2026-12"),
            InboxDeepLink.resolve(notice),
        )
    }

    @Test
    fun `a rate schedule notice opens the entries of its month`() {
        val notice = item(
            "1", "2026-12-19T10:00:00.000Z",
            kind = "missing_rate_schedule", contractId = "ct1", month = "2026-12",
        )
        assertEquals(
            InboxDestination.Entries("ct1", "2026-12"),
            InboxDeepLink.resolve(notice),
        )
    }

    @Test
    fun `a new session notice opens Minha Conta`() {
        val notice = item("1", "2026-12-19T10:00:00.000Z", kind = "session_started")
        assertEquals(InboxDestination.Account, InboxDeepLink.resolve(notice))
    }

    @Test
    fun `a notice without a resolvable record stays in place`() {
        val notice = item("1", "2026-12-19T10:00:00.000Z", kind = "month_summary")
        assertEquals(InboxDestination.None, InboxDeepLink.resolve(notice))
    }

    @Test
    fun `paging merge appends only the ids not already visible`() {
        val first = listOf(item("1", "2026-12-19T10:00:00.000Z"), item("2", "2026-12-19T09:00:00.000Z"))
        val next = listOf(item("2", "2026-12-19T09:00:00.000Z"), item("3", "2026-12-19T08:00:00.000Z"))
        assertEquals(listOf("1", "2", "3"), InboxPaging.merge(first, next).map { it.id })
        assertEquals(first, InboxPaging.merge(first, emptyList()))
    }
}
