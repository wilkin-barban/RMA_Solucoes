package com.rmasolucoes.app.core.format

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale

/**
 * pt-BR presentation helpers for the Dashboard. Pure and JVM-testable: the
 * operator's timezone is America/Sao_Paulo (the server's own reference), and
 * money is only ever formatted here — never computed.
 */
object BrFormat {

    val OPERATOR_ZONE: ZoneId = ZoneId.of("America/Sao_Paulo")

    private val PT_BR: Locale = Locale.forLanguageTag("pt-BR")

    private val MONTHS = listOf(
        "janeiro", "fevereiro", "março", "abril", "maio", "junho",
        "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
    )

    /** Integer cents from the server -> "R$ 2.190,00". */
    fun brl(cents: Long): String {
        val sign = if (cents < 0) "-" else ""
        val absolute = kotlin.math.abs(cents)
        val reais = absolute / 100
        val rest = (absolute % 100).toInt()
        val grouped = reais.toString().reversed().chunked(3).joinToString(".").reversed()
        return "${sign}R$ $grouped,${rest.toString().padStart(2, '0')}"
    }

    /** Whole reais print without cents ("R$ 2.190"), the web's `brlShort`; anything else reads full. */
    fun brlShort(cents: Long): String =
        if (cents % 100L == 0L) {
            val sign = if (cents < 0) "-" else ""
            val reais = kotlin.math.abs(cents) / 100
            val grouped = reais.toString().reversed().chunked(3).joinToString(".").reversed()
            "${sign}R$ $grouped"
        } else {
            brl(cents)
        }

    /** "2026-12" (the API month key) -> "dezembro". */
    fun monthName(monthKey: String): String {
        val index = monthKey.substring(5, 7).toIntOrNull()?.minus(1) ?: return monthKey
        return MONTHS.getOrElse(index) { monthKey }
    }

    /** "2026-12" -> "dezembro de 2026". */
    fun monthLabel(monthKey: String): String {
        val year = monthKey.take(4)
        return "${monthName(monthKey)} de $year"
    }

    /** The current API month key ("yyyy-MM") in the operator's timezone. */
    fun currentMonthKey(now: Instant = Instant.now(), zone: ZoneId = OPERATOR_ZONE): String {
        val date = now.atZone(zone).toLocalDate()
        return "%04d-%02d".format(date.year, date.monthValue)
    }

    /** "Sexta-feira, 18 de dezembro" for the Dashboard header. */
    fun headerDate(now: Instant = Instant.now(), zone: ZoneId = OPERATOR_ZONE): String {
        val date: LocalDate = now.atZone(zone).toLocalDate()
        val weekday = date.dayOfWeek.getDisplayName(TextStyle.FULL, PT_BR)
        return "${weekday.replaceFirstChar { it.uppercase(PT_BR) }}, ${date.dayOfMonth} de ${MONTHS[date.monthValue - 1]}"
    }

    /** Time-of-day greeting in pt-BR: Bom dia / Boa tarde / Boa noite. */
    fun greeting(now: Instant = Instant.now(), zone: ZoneId = OPERATOR_ZONE): String {
        val hour = now.atZone(zone).hour
        return when {
            hour in 5..11 -> "Bom dia"
            hour in 12..17 -> "Boa tarde"
            else -> "Boa noite"
        }
    }

    /** "21:47" wall-clock label for the cache banner. */
    fun timeLabel(epochMs: Long, zone: ZoneId = OPERATOR_ZONE): String {
        val time = Instant.ofEpochMilli(epochMs).atZone(zone).toLocalTime()
        return "%02d:%02d".format(time.hour, time.minute)
    }

    private val CACHED_AT_FORMATTER: DateTimeFormatter =
        DateTimeFormatter.ofPattern("dd/MM 'às' HH:mm")

    /** "26/12 às 21:47" label of a cached snapshot, in the operator's timezone. */
    fun cachedAtLabel(epochMs: Long, zone: ZoneId = OPERATOR_ZONE): String =
        CACHED_AT_FORMATTER.withZone(zone).format(Instant.ofEpochMilli(epochMs))

    /** First name only, for the greeting ("Ronaldo" from "Ronaldo Mendes"). */
    fun firstName(fullName: String): String =
        fullName.trim().split(Regex("\\s+")).firstOrNull().orEmpty()
}
