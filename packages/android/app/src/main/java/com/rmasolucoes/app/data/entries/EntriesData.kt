package com.rmasolucoes.app.data.entries

import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.EntryCalculationDto
import com.rmasolucoes.app.core.network.EntryDto
import com.rmasolucoes.app.core.network.EntryInputDto
import com.rmasolucoes.app.core.network.EntryMaterialDto
import kotlinx.serialization.Serializable
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

/**
 * The Lançamentos month view. Every amount in it was calculated by the
 * server (the per-entry calculation, and the month summary for the total);
 * this layer only carries them. It is serializable because it doubles as
 * the read-cache snapshot of decision 2A, keyed by contract and month.
 */
@Serializable
data class EntryListItem(
    val entry: EntryDto,
    /** The server's amount for this row; null while it could not be read. */
    val amountCents: Long? = null,
    /** Set when the server refused this row's calculation: its actionable pt-BR reason. */
    val calcError: String? = null,
    /** The row's calculation, kept for the faixa reading (Normal/Extra/Especial, incluída). */
    val calculation: EntryCalculationDto? = null,
    /** This visit's parts total from the month summary (0 when it carries none). */
    val partsCents: Long = 0,
)

@Serializable
data class EntriesMonthData(
    val contractId: String,
    val clientId: String,
    val clientName: String,
    val contractLabel: String,
    /** True when the contract is FIXED_MONTHLY (the form asks the charge treatment). */
    val fixedMonthly: Boolean,
    val month: String,
    val items: List<EntryListItem>,
    /** Equipment names of the client, for the row's machine reading. */
    val equipmentNames: Map<String, String> = emptyMap(),
    /** The month total from the server's summary — never a local sum. */
    val totalCents: Long,
    /** The month's parts total from the summary (already inside [totalCents]). */
    val partsTotalCents: Long = 0,
    /** The contract's monthly fee in the summary's breakdown (FIXED_MONTHLY). */
    val fixedFeeCents: Long? = null,
    /** The contract's retainer in the summary's breakdown (Abono). */
    val retainerFeeCents: Long? = null,
    /** The closing state of the month (DRAFT | SENT | BILLED | PAID); null when there is no closing. */
    val closingState: String? = null,
) {
    /** A month whose closing left DRAFT is immutable, exactly as on the web. */
    val monthClosed: Boolean get() = closingState != null && closingState != "DRAFT"
}

/** A month load: fresh from the server, or the cached snapshot. */
data class EntriesLoad(
    val data: EntriesMonthData,
    val cachedAtEpochMs: Long?,
) {
    val fromCache: Boolean get() = cachedAtEpochMs != null
}

/**
 * The hero's composition line: how the month total is made up, so the
 * cards' sum never has to be reconciled in the operator's head (a visit's
 * card is time only — its parts live in the month summary). Every number
 * comes from the server's summary; nothing is ever summed locally from
 * the visible cards. Pure and JVM-tested.
 *
 * Appearance rule (the approved study): the line only exists when there
 * is something to explain — parts in the month, or the contract's fee
 * (a fixed fee / retainer is in no card either). Segments print in the
 * order fee · visits · parts, each only when its value is positive;
 * "Visitas" is what remains of the total after fee and parts.
 */
object MonthComposition {

    data class Segment(val label: String, val cents: Long)

    fun segments(
        totalCents: Long,
        partsTotalCents: Long,
        fixedFeeCents: Long?,
        retainerFeeCents: Long?,
    ): List<Segment> {
        val feeLabel = when {
            fixedFeeCents != null -> "Mensalidade"
            retainerFeeCents != null -> "Abono"
            else -> null
        }
        val feeCents = fixedFeeCents ?: retainerFeeCents ?: 0
        if (partsTotalCents <= 0 && feeCents <= 0) return emptyList()
        val visitsCents = totalCents - partsTotalCents - feeCents
        return buildList {
            if (feeLabel != null && feeCents > 0) add(Segment(feeLabel, feeCents))
            if (visitsCents > 0) add(Segment("Visitas", visitsCents))
            if (partsTotalCents > 0) add(Segment("Peças", partsTotalCents))
        }
    }

    fun segments(data: EntriesMonthData): List<Segment> =
        segments(data.totalCents, data.partsTotalCents, data.fixedFeeCents, data.retainerFeeCents)

    /** "Visitas R$ 2.190,00 · Peças R$ 99,90", or null when there is no line to show. */
    fun line(data: EntriesMonthData): String? {
        val parts = segments(data)
        if (parts.isEmpty()) return null
        return parts.joinToString(" · ") { "${it.label} ${BrFormat.brl(it.cents)}" }
    }
}

/**
 * The entry form's editable state. Dates and times stay in the operator's
 * own formats (dd/mm/aaaa, HH:mm) and are converted by [EntryFormLogic];
 * materials are not edited here — the web form does not edit them either
 * (Peças is its own module): an edit round-trips the stored materials back
 * untouched so the update never drops them.
 */
data class EntryDraft(
    /** One idempotency key per draft (the web's rule): a retry never duplicates. */
    val clientUuid: String = UUID.randomUUID().toString(),
    val dateBr: String = "",
    val attendance: String = "BILLED",
    val start: String = "08:00",
    val end: String = "17:00",
    val lunch: Boolean = false,
    val dinner: Boolean = false,
    /** Explicit meal minutes as typed; blank means "the vigência's default". */
    val lunchMinutesText: String = "",
    val dinnerMinutesText: String = "",
    val holiday: Boolean = false,
    val chargeTreatment: String? = null,
    val note: String = "",
    val equipmentIds: List<String> = emptyList(),
    /** Stored materials of the entry being edited, carried back verbatim. */
    val preservedMaterials: List<EntryMaterialDto> = emptyList(),
)

/** Pure form logic for Lançamentos: formats, the >12 h gate and the payload. JVM-tested. */
object EntryFormLogic {

    const val LONG_VISIT_MINUTES: Int = 12 * 60

    private val TIME_REGEX = Regex("^([01]\\d|2[0-3]):[0-5]\\d$")
    private val DATE_BR_REGEX = Regex("^(\\d{2})/(\\d{2})/(\\d{4})$")

    fun isValidTime(text: String): Boolean = TIME_REGEX.matches(text.trim())

    /** "dd/mm/aaaa" -> ISO "yyyy-MM-dd", or null when it is not a real calendar date. */
    fun parseDateBr(text: String): String? {
        val match = DATE_BR_REGEX.matchEntire(text.trim()) ?: return null
        val (day, month, year) = match.destructured
        return runCatching { LocalDate.of(year.toInt(), month.toInt(), day.toInt()).toString() }.getOrNull()
    }

    /** ISO "yyyy-MM-dd" -> "dd/mm/aaaa". */
    fun formatDateBr(iso: String): String {
        val parts = iso.split("-")
        return if (parts.size == 3) "${parts[2]}/${parts[1]}/${parts[0]}" else iso
    }

    /** A re-masked field value and the cursor position that belongs to it. */
    data class MaskedText(val text: String, val cursor: Int)

    /**
     * Progressive dd/mm/aaaa masking that keeps the cursor honest
     * (audit H-04).
     *
     * The plain string field re-derives the text on every keystroke and
     * lets the framework guess the cursor; when a separator appears, the
     * guess can land before the last digit and the next keystrokes are
     * inserted out of order — digits permute («2130» became «21:03»). Here
     * the cursor is computed from the only thing that cannot permute: how
     * many digits stood before it in the text the operator produced.
     */
    fun maskDateWithCursor(rawText: String, rawCursor: Int): MaskedText =
        maskWithCursor(rawText, rawCursor, maxDigits = 8, separatorsAfter = setOf(2, 4), separator = '/')

    /** Progressive HH:MM masking, same rule as [maskDateWithCursor]. */
    fun maskTimeWithCursor(rawText: String, rawCursor: Int): MaskedText =
        maskWithCursor(rawText, rawCursor, maxDigits = 4, separatorsAfter = setOf(2), separator = ':')

    private fun maskWithCursor(
        rawText: String,
        rawCursor: Int,
        maxDigits: Int,
        separatorsAfter: Set<Int>,
        separator: Char,
    ): MaskedText {
        val clampedCursor = rawCursor.coerceIn(0, rawText.length)
        val digitsBeforeCursor = rawText.take(clampedCursor).count { it.isDigit() }
        val digits = rawText.filter { it.isDigit() }.take(maxDigits)
        val formatted = buildString {
            digits.forEachIndexed { index, char ->
                if (index in separatorsAfter) append(separator)
                append(char)
            }
        }
        var remaining = digitsBeforeCursor.coerceAtMost(digits.length)
        var position = 0
        while (position < formatted.length && remaining > 0) {
            if (formatted[position].isDigit()) remaining--
            position++
        }
        return MaskedText(formatted, position)
    }

    /** Gross window minutes, wrapping past midnight like the server (end <= start means next day). */
    fun grossMinutes(start: String, end: String): Int? {
        if (!isValidTime(start) || !isValidTime(end)) return null
        val startMin = start.trim().substring(0, 2).toInt() * 60 + start.trim().substring(3, 5).toInt()
        val endMin = end.trim().substring(0, 2).toInt() * 60 + end.trim().substring(3, 5).toInt()
        val raw = endMin - startMin
        return if (raw <= 0) raw + 1440 else raw
    }

    /**
     * The web's long-visit confirmation text, or null when no confirmation is
     * due: gross window over 12 h, and — on an edit — only when the window
     * actually changed (the web never re-asks about the visit as stored).
     */
    fun longVisitMessage(draft: EntryDraft, previous: EntryDto?): String? {
        if (draft.attendance == "ABSENCE") return null
        val iso = parseDateBr(draft.dateBr) ?: return null
        if (previous != null &&
            previous.date == iso &&
            (previous.start ?: "") == draft.start.trim() &&
            (previous.end ?: "") == draft.end.trim() &&
            previous.attendance == draft.attendance
        ) return null
        val duration = grossMinutes(draft.start, draft.end) ?: return null
        if (duration <= LONG_VISIT_MINUTES) return null
        // The server reads end <= start as «ends the next day» (an equal
        // start and end is a 24 h window), so the message must say exactly
        // that (audit H-08): never «do mesmo dia» for a window that wraps.
        val nextDay = draft.end.trim() <= draft.start.trim()
        val endDate = LocalDate.parse(iso).plusDays(if (nextDay) 1 else 0)
        val hours = "%d:%02d".format(duration / 60, duration % 60)
        return "Este atendimento dura $hours brutas: começa em ${formatDateBr(iso)} às ${draft.start.trim()} " +
            "e termina às ${draft.end.trim()} ${if (nextDay) "do dia seguinte (${formatDateBr(endDate.toString())})" else "do mesmo dia"}. " +
            "Confira a data e os horários. Salvar mesmo assim?"
    }

    /**
     * The web future-visit confirmation text (auditoria 2026-12, B5), or
     * null when no confirmation is due: the date must read after today,
     * and — on an edit — a visit that keeps its stored date never asks
     * (the guide January example is a stored future date the operator
     * must be able to re-save untouched). There is no attendance
     * carve-out: a future absence is the same typing slip. UI-only, like
     * on the web: the API keeps accepting any valid date. Today is read
     * in the operator zone, the server's own reference.
     */
    fun futureVisitMessage(
        draft: EntryDraft,
        previous: EntryDto?,
        today: LocalDate = LocalDate.now(BrFormat.OPERATOR_ZONE),
    ): String? {
        val iso = parseDateBr(draft.dateBr) ?: return null
        if (previous != null && previous.date == iso) return null
        val date = LocalDate.parse(iso)
        if (!date.isAfter(today)) return null
        return "A data deste atendimento está no futuro: " + formatDateBr(iso) +
            ", depois de hoje (" + formatDateBr(today.toString()) + "). " +
            "Lançamentos costumam registrar atendimentos já realizados; confira a data. " +
            "Salvar mesmo assim?"
    }

    /** The local zero preview of an absence: no window, no round trip (the web's rule). */
    fun absencePreview(): EntryCalculationDto = EntryCalculationDto()

    /** First field problem of the draft, in pt-BR, or null when the draft can be sent. */
    fun validationError(draft: EntryDraft, fixedMonthly: Boolean): String? {
        if (parseDateBr(draft.dateBr) == null) {
            return "Informe a data da visita no formato dia/mês/ano, por exemplo 02/12/2026."
        }
        if (draft.attendance != "ABSENCE") {
            val startBad = !isValidTime(draft.start)
            val endBad = !isValidTime(draft.end)
            if (startBad || endBad) {
                val which = when {
                    startBad && endBad -> "o início e o fim"
                    startBad -> "o início"
                    else -> "o fim"
                }
                return "Informe $which do atendimento em HH:MM, de 00:00 a 23:59."
            }
            // Equal start and end is an error from the start, in the
            // server's own words (auditoria Android 30/12/2026, H5): the
            // server refuses it with equal_start_end, so it must never
            // reach the long-visit confirmation as a «24 h» visit the
            // operator could «Salvar mesmo assim». A real night shift
            // (22:00–06:00) has different times and is untouched.
            if (draft.start.trim() == draft.end.trim()) {
                return "O início e o fim da visita são o mesmo horário (${draft.start.trim()})."
            }
        }
        treatmentError(draft, fixedMonthly)?.let { return it }
        if (draft.lunch && draft.lunchMinutesText.isNotBlank() && draft.lunchMinutesText.trim().toIntOrNull() == null) {
            return "Informe a duração do almoço em minutos, por exemplo 60."
        }
        if (draft.dinner && draft.dinnerMinutesText.isNotBlank() && draft.dinnerMinutesText.trim().toIntOrNull() == null) {
            return "Informe a duração da janta em minutos, por exemplo 60."
        }
        return null
    }

    /**
     * The charge-treatment error alone, so the form can also print it
     * beside its own control: the save alert sits by the button, far
     * below the «Tratamento da cobrança» chips (auditoria Android
     * 30/12/2026, H6).
     */
    fun treatmentError(draft: EntryDraft, fixedMonthly: Boolean): String? =
        if (fixedMonthly && draft.chargeTreatment.isNullOrBlank()) {
            "Selecione se o atendimento está incluído na mensalidade ou é extra."
        } else null

    /** Builds the strict server input; null when the draft is not sendable. */
    fun toInput(draft: EntryDraft, contractId: String, fixedMonthly: Boolean): EntryInputDto? {
        if (validationError(draft, fixedMonthly) != null) return null
        val iso = parseDateBr(draft.dateBr) ?: return null
        val absence = draft.attendance == "ABSENCE"
        return EntryInputDto(
            clientUuid = draft.clientUuid,
            contractId = contractId,
            date = iso,
            attendance = draft.attendance,
            start = if (absence) null else draft.start.trim(),
            end = if (absence) null else draft.end.trim(),
            lunch = !absence && draft.lunch,
            dinner = !absence && draft.dinner,
            lunchMinutes = if (!absence && draft.lunch) draft.lunchMinutesText.trim().toIntOrNull() else null,
            dinnerMinutes = if (!absence && draft.dinner) draft.dinnerMinutesText.trim().toIntOrNull() else null,
            holiday = draft.holiday,
            chargeTreatment = if (fixedMonthly) draft.chargeTreatment else null,
            note = draft.note.trim().ifBlank { null },
            equipmentIds = draft.equipmentIds,
            materials = draft.preservedMaterials,
        )
    }

    /** Loads a stored entry into the form (the web's `startEdit`, checkboxes included). */
    fun draftFrom(entry: EntryDto): EntryDraft = EntryDraft(
        clientUuid = entry.clientUuid,
        dateBr = formatDateBr(entry.date),
        attendance = entry.attendance,
        start = entry.start ?: "08:00",
        end = entry.end ?: "17:00",
        lunch = entry.lunch,
        dinner = entry.dinner,
        lunchMinutesText = entry.lunchMinutes?.toString() ?: "",
        dinnerMinutesText = entry.dinnerMinutes?.toString() ?: "",
        holiday = entry.holiday,
        chargeTreatment = entry.chargeTreatment,
        note = entry.note ?: "",
        equipmentIds = entry.equipmentIds,
        preservedMaterials = entry.materials,
    )

    /** A blank draft for a month: the operator's today when it falls inside it, its first day otherwise (web H4). */
    fun blankDraft(month: String, today: LocalDate = LocalDate.now(BrFormat.OPERATOR_ZONE)): EntryDraft {
        val yearMonth = YearMonth.parse(month)
        val date = if (YearMonth.from(today) == yearMonth) today else yearMonth.atDay(1)
        return EntryDraft(dateBr = formatDateBr(date.toString()))
    }

    fun shiftMonth(month: String, delta: Long): String =
        YearMonth.parse(month).plusMonths(delta).toString()

    /** "Ter, 2 de dez · 22:00–02:00" — the mockup B row heading. */
    fun rowHeading(entry: EntryDto): String {
        val date = runCatching { LocalDate.parse(entry.date) }.getOrNull()
        val dateLabel = date?.let {
            val weekday = listOf("seg", "ter", "qua", "qui", "sex", "sáb", "dom")[it.dayOfWeek.value - 1]
            val month = listOf("jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez")[it.monthValue - 1]
            "${weekday.replaceFirstChar { c -> c.uppercase() }}, ${it.dayOfMonth} de $month"
        } ?: formatDateBr(entry.date)
        val window = if (entry.start != null && entry.end != null) " · ${entry.start}–${entry.end}" else ""
        return dateLabel + window
    }

    /** The faixa a row reads: the dominant band of the server's calculation. */
    fun bandLabel(calculation: EntryCalculationDto?): String? {
        if (calculation == null) return null
        return when {
            calculation.specialMinutes > 0 -> "faixa Especial"
            calculation.extraMinutes > 0 -> "faixa Extra"
            else -> "faixa Normal"
        }
    }

    fun attendanceLabel(attendance: String): String = when (attendance) {
        "BILLED" -> "Cobrado"
        "ABSENCE" -> "Ausência"
        else -> "Sem cobrança"
    }

    fun closingStateLabel(state: String?): String? = when (state) {
        "DRAFT" -> "Rascunho"
        "SENT" -> "Enviado para conferência"
        "BILLED" -> "Faturado"
        "PAID" -> "Pago"
        else -> null
    }

    /** "2:30" style duration for the preview's band line. */
    fun durationLabel(minutes: Int): String = "${minutes / 60}:${(minutes % 60).toString().padStart(2, '0')}"
}
