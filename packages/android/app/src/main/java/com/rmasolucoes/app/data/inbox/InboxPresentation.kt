package com.rmasolucoes.app.data.inbox

import com.rmasolucoes.app.core.network.InboxItemDto
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** One day section of the notice centre: a pt-BR label and its notices. */
data class InboxSection(
    val label: String,
    val items: List<InboxItemDto>,
)

/**
 * Day grouping for the centre, pure so it is JVM-testable: the mailbox
 * arrives newest-first and the sections keep that order — «Hoje», «Ontem»,
 * then one section per earlier day with its full date.
 */
object InboxGrouping {

    private val DAY_FORMAT: DateTimeFormatter =
        DateTimeFormatter.ofPattern("d 'de' MMMM", Locale("pt", "BR"))

    fun group(
        items: List<InboxItemDto>,
        today: LocalDate,
        zone: ZoneId,
    ): List<InboxSection> {
        val sections = mutableListOf<InboxSection>()
        var currentLabel: String? = null
        var currentItems = mutableListOf<InboxItemDto>()
        fun flush() {
            if (currentLabel != null && currentItems.isNotEmpty()) {
                sections += InboxSection(currentLabel!!, currentItems.toList())
            }
            currentItems = mutableListOf()
        }
        for (item in items) {
            val day = runCatching {
                Instant.parse(item.createdAt).atZone(zone).toLocalDate()
            }.getOrNull()
            val label = when (day) {
                today -> "Hoje"
                today.minusDays(1) -> "Ontem"
                null -> "Anteriores"
                else -> DAY_FORMAT.format(day)
            }
            if (label != currentLabel) {
                flush()
                currentLabel = label
            }
            currentItems += item
        }
        flush()
        return sections
    }
}

/** Where tapping a notice takes the operator: the exact record, never the home page. */
sealed interface InboxDestination {
    data class Closing(val contractId: String, val month: String) : InboxDestination
    data class Entries(val contractId: String, val month: String) : InboxDestination
    data object Account : InboxDestination
    data object None : InboxDestination
}

/**
 * Deep links of the centre (Fase 1, increment 6), resolved from the fields
 * the mailbox itself carries (Fase 0.3: closingId / contractId / clientId /
 * month). A notice whose record the app cannot open yet resolves to
 * [InboxDestination.None] and simply expands in place — it never pretends
 * to navigate somewhere it cannot.
 */
object InboxDeepLink {

    private val CLOSING_KINDS = setOf(
        "invoice_below_total",
        "closing_billed",
        "payment_registered",
        "closing_sent_aging",
        "missing_closing",
        "month_summary",
        "overdue_payment",
        "payment_due_soon",
    )

    private val ENTRY_KINDS = setOf(
        "missing_rate_schedule",
        "rate_schedule_created",
    )

    fun resolve(item: InboxItemDto): InboxDestination {
        if (item.kind == "session_started") return InboxDestination.Account
        val contractId = item.contractId
        val month = item.month
        if (contractId == null || month == null) return InboxDestination.None
        return when {
            item.closingId != null || item.kind in CLOSING_KINDS ->
                InboxDestination.Closing(contractId, month)
            item.kind in ENTRY_KINDS ->
                InboxDestination.Entries(contractId, month)
            else -> InboxDestination.None
        }
    }
}
