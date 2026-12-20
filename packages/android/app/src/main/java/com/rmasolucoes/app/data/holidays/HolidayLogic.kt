package com.rmasolucoes.app.data.holidays

import com.rmasolucoes.app.core.network.HolidayDto
import java.time.DateTimeException
import java.time.LocalDate
import java.time.format.DateTimeFormatter

/**
 * Pure Parâmetros — Feriados logic (Fase 2, increment 5): the web
 * panel's own rules, ported from `HolidaysPanel.jsx` and the holidays
 * routes — the scope labels (the web names the state «Paraná» and the
 * city «Curitiba», the workspaces the calendar serves), the immutable
 * date, the create form's validation in the operator's words, and the
 * year grouping the screen reads by. Nothing here writes anything: it
 * only decides what the screen may offer and how it reads.
 */
object HolidayLogic {

    /** The scopes the server accepts, with the web panel's labels. */
    val SCOPES: List<Pair<String, String>> = listOf(
        "national" to "Nacional",
        "state" to "Paraná",
        "municipal" to "Curitiba",
    )

    fun scopeLabel(scope: String): String =
        SCOPES.firstOrNull { it.first == scope }?.second ?: scope

    private val BR_DATE: DateTimeFormatter = DateTimeFormatter.ofPattern("dd/MM/yyyy")

    /** «2027-01-01» -> «01/01/2027»; unparseable values pass through untouched. */
    fun dateLabel(isoDate: String): String =
        parseIso(isoDate)?.format(BR_DATE) ?: isoDate

    /** A strict ISO calendar date, or null when the text is not a real date. */
    fun parseIso(text: String): LocalDate? =
        try {
            LocalDate.parse(text.trim())
        } catch (error: DateTimeException) {
            null
        }

    /** The year a row belongs to, for the screen's year filter. */
    fun yearOf(isoDate: String): Int? = parseIso(isoDate)?.year

    /** The years present in the list, newest first — the filter's options. */
    fun years(holidays: List<HolidayDto>): List<Int> =
        holidays.mapNotNull { yearOf(it.date) }.distinct().sortedDescending()

    /** The rows of one year (null = every year), keeping the server's date order. */
    fun filterByYear(holidays: List<HolidayDto>, year: Int?): List<HolidayDto> =
        if (year == null) holidays else holidays.filter { yearOf(it.date) == year }

    /**
     * The create form's problems, in the operator's words, before the
     * server is asked: a real calendar date and a name are both required
     * (the server's schema: name 1..200 with a non-space character). The
     * form field speaks dd/mm/aaaa like every other date in the app and
     * the caller converts it first: [isoDate] is that conversion, null
     * when the typed text is not a real calendar date.
     * Returns the first problem, or null when the form may be sent.
     */
    fun createProblem(isoDate: String?, dateInformed: Boolean, name: String): String? = when {
        !dateInformed -> "Informe a data do feriado."
        isoDate == null -> "Informe uma data válida no formato dd/mm/aaaa."
        name.isBlank() -> "Informe o nome do feriado."
        name.trim().length > 200 -> "O nome do feriado pode ter no máximo 200 caracteres."
        else -> null
    }

    /** The edit form's problem: the name is the only free text (scope is a choice). */
    fun editProblem(name: String): String? = when {
        name.isBlank() -> "Informe o nome do feriado."
        name.trim().length > 200 -> "O nome do feriado pode ter no máximo 200 caracteres."
        else -> null
    }

    /**
     * True when saving the create form would land on a date that already
     * exists: the server's POST is an upsert, so the form says beforehand
     * that the existing row will be updated instead of duplicated — the
     * web panel's own note («Uma data já cadastrada é atualizada ao
     * registrar novamente»).
     */
    fun isExistingDate(holidays: List<HolidayDto>, isoDate: String?): Boolean {
        val date = isoDate?.let { parseIso(it) } ?: return false
        return holidays.any { it.date == date.toString() }
    }

    /** The delete question, with the date and name the operator is about to lose. */
    fun deleteConfirmText(holiday: HolidayDto): String =
        "Excluir o feriado ${holiday.name} de ${dateLabel(holiday.date)}? " +
            "A exclusão é definitiva e a data volta a contar como dia comum nos cálculos."

    /** The one-line outcome after a save, told apart for the upsert case. */
    fun savedNotice(wasExistingDate: Boolean): String =
        if (wasExistingDate) "Feriado atualizado." else "Feriado registrado."
}
