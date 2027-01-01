package com.rmasolucoes.app.data.contracts

import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.ContractInputDto
import com.rmasolucoes.app.core.network.ContractUpdateDto
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.core.network.RateInputDto
import com.rmasolucoes.app.core.network.RateUpdateDto
import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.core.format.BrFormat

/**
 * The Contratos form's pure logic (Fase 2, increment 2): a faithful port
 * of the web panel's `packages/web/src/modules/parameters/forms.js`
 * (`blankContract`, `validateContractDraft`, `contractPayload`) and of
 * `contractLabel.js`, so the app shapes every contract exactly like the
 * web does — above all the fixed-monthly rule: a Mensal fixo contract
 * always travels with the hourly billing shape and its own
 * monthlyFeeCents, never inheriting a retainer mode left over from
 * another selection (the web's historical bug, fixed there in PR #45).
 *
 * Money fields use a cursor-owning mask ([maskMoneyWithCursor], the
 * H-04 rule): the digits ARE the cents and shift as the operator types,
 * so "150000" reads "1.500,00" and no edit can permute digits the way
 * the old reformatting masks did.
 */
object ContractFormLogic {

    const val TYPE_VARIABLE: String = "VARIABLE"
    const val TYPE_FIXED: String = "FIXED_MONTHLY"
    const val MODE_HOURLY: String = "HOURLY_FROM_FIRST_VISIT"
    const val MODE_RETAINER: String = "RETAINER_WITH_INCLUDED_VISITS"

    /** At most nine digits: R$ 9.999.999,99 — far above any real fee or rate. */
    const val MAX_MONEY_DIGITS: Int = 9

    // ── Money mask (cursor-owning, H-04) ─────────────────────────────────

    /**
     * Cash-register money input: the raw digits are the value in cents.
     * The cursor lands after the same digit it followed in the incoming
     * text, so deletions and insertions never reshuffle the amount (the
     * audit's H-04 permuted "2130" into "21:03"; this shape makes that
     * class of bug impossible: separators are derived, never stored).
     *
     * The two digit streams align on the RIGHT: the formatted text pads
     * the value with leading zeros ("0,01" for a single typed "1"), so
     * the digit the cursor follows sits further right in the formatted
     * text than its raw count suggests, shifted by the padding. Without
     * the shift, the first keystroke in an empty field left the cursor
     * after the padding zero and the next digit typed became the most
     * significant one — "12000" turned into "2.000,01" under Gboard
     * (candidata 1.2.9, re-verificación del PR #164: the wiring fix alone
     * did not cure it; this mapping was the remaining cause). Fields
     * that always start at "0,00" with the cursor at the end never hit
     * it, which is why the contract fields looked immune.
     */
    fun maskMoneyWithCursor(rawText: String, rawCursor: Int): TextFieldValue {
        val digitsBeforeCursor = rawText.take(rawCursor.coerceIn(0, rawText.length)).count(Char::isDigit)
        val rawDigitCount = rawText.count(Char::isDigit)
        val digits = rawText.filter(Char::isDigit).take(MAX_MONEY_DIGITS)
        if (digits.isEmpty()) return TextFieldValue("", TextRange.Zero)
        val text = centsToMoneyText(digits.toLong())
        val formattedDigitCount = text.count(Char::isDigit)
        val targetDigits = (digitsBeforeCursor + (formattedDigitCount - rawDigitCount))
            .coerceIn(0, formattedDigitCount)
        var seen = 0
        var position = 0
        while (position < text.length && seen < targetDigits) {
            if (text[position].isDigit()) seen++
            position++
        }
        return TextFieldValue(text, TextRange(position))
    }

    /** "1.500,00" from 150000 cents; "0,00" from zero. No currency symbol (the label carries it). */
    fun centsToMoneyText(cents: Long): String {
        val reais = cents / 100
        val rest = (cents % 100).toInt()
        val grouped = reais.toString().reversed().chunked(3).joinToString(".").reversed()
        return "$grouped,${rest.toString().padStart(2, '0')}"
    }

    /** The masked text's value in cents, or null when the field is empty. Digits are cents. */
    fun moneyTextToCents(text: String): Long? {
        val digits = text.filter(Char::isDigit)
        if (digits.isEmpty()) return null
        return digits.toLongOrNull()
    }

    // ── Contract draft: validation (the web's validateContractDraft) ────

    data class ContractFieldErrors(
        val monthlyFee: String? = null,
        val retainer: String? = null,
        val includedVisits: String? = null,
        val paymentTermDays: String? = null,
    ) {
        val hasErrors: Boolean
            get() = monthlyFee != null || retainer != null || includedVisits != null || paymentTermDays != null

        /** The first error, in the web's own check order, for a form-level summary. */
        val first: String?
            get() = monthlyFee ?: includedVisits ?: retainer ?: paymentTermDays
    }

    /**
     * The web's rules, field by field: a fixed contract needs a readable
     * mensalidade (and a positive one when creating — editing keeps the
     * web's relaxed rule so a type conversion reaches the server); a
     * retainer contract needs a whole non-negative visit quota and a
     * readable abono (positive when creating); the payment term is
     * always a whole non-negative number of days.
     */
    fun validateContract(
        contractType: String,
        billingMode: String,
        includedVisitsText: String,
        retainerText: String,
        monthlyFeeText: String,
        paymentTermDaysText: String,
        creating: Boolean,
    ): ContractFieldErrors {
        var monthlyFeeError: String? = null
        var retainerError: String? = null
        var includedVisitsError: String? = null
        if (contractType == TYPE_FIXED) {
            val fee = moneyTextToCents(monthlyFeeText)
            if (fee == null) {
                monthlyFeeError = "Informe a mensalidade em reais, por exemplo 1.500,00."
            } else if (creating && fee <= 0) {
                monthlyFeeError = "Informe uma mensalidade maior que zero para o contrato mensal fixo."
            }
        }
        if (contractType == TYPE_VARIABLE && billingMode == MODE_RETAINER) {
            val visits = includedVisitsText.trim().toIntOrNull()
            if (visits == null || visits < 0) {
                includedVisitsError = "Informe as visitas incluídas como um número inteiro não negativo, por exemplo 1."
            }
            val fee = moneyTextToCents(retainerText)
            if (fee == null) {
                retainerError = "Informe o abono mensal em reais, por exemplo 600,00."
            } else if (creating && fee <= 0) {
                retainerError = "Informe um abono mensal maior que zero para o contrato com visitas incluídas."
            }
        }
        val term = paymentTermDaysText.trim().toIntOrNull()
        val termError = if (term == null || term < 0) {
            "Informe o prazo de pagamento em dias como um número inteiro não negativo, por exemplo 30."
        } else {
            null
        }
        return ContractFieldErrors(monthlyFeeError, retainerError, includedVisitsError, termError)
    }

    // ── Contract draft: payloads (the web's contractPayload) ────────────

    /**
     * The create payload. The shaping is the whole point: fixed rides
     * the hourly shape with monthlyFeeCents; retainer carries its quota
     * and fee; hourly zeroes both — a modality never leaks into another.
     */
    fun createInput(
        clientId: String,
        contractType: String,
        billingMode: String,
        includedVisitsText: String,
        retainerText: String,
        monthlyFeeText: String,
        paymentTermDaysText: String,
    ): ContractInputDto {
        val term = paymentTermDaysText.trim().toIntOrNull() ?: 30
        return when {
            contractType == TYPE_FIXED -> ContractInputDto(
                clientId = clientId,
                billingMode = MODE_HOURLY,
                includedVisits = 0,
                retainerFeeCents = 0,
                contractType = TYPE_FIXED,
                monthlyFeeCents = moneyTextToCents(monthlyFeeText) ?: 0,
                paymentTermDays = term,
            )
            billingMode == MODE_RETAINER -> ContractInputDto(
                clientId = clientId,
                billingMode = MODE_RETAINER,
                includedVisits = includedVisitsText.trim().toIntOrNull() ?: 0,
                retainerFeeCents = moneyTextToCents(retainerText) ?: 0,
                contractType = TYPE_VARIABLE,
                monthlyFeeCents = null,
                paymentTermDays = term,
            )
            else -> ContractInputDto(
                clientId = clientId,
                billingMode = MODE_HOURLY,
                includedVisits = 0,
                retainerFeeCents = 0,
                contractType = TYPE_VARIABLE,
                monthlyFeeCents = null,
                paymentTermDays = term,
            )
        }
    }

    /** The update payload: the same shaping, without the client (it rides in the path). */
    fun updateInput(
        contractType: String,
        billingMode: String,
        includedVisitsText: String,
        retainerText: String,
        monthlyFeeText: String,
        paymentTermDaysText: String,
    ): ContractUpdateDto {
        val term = paymentTermDaysText.trim().toIntOrNull() ?: 30
        return when {
            contractType == TYPE_FIXED -> ContractUpdateDto(
                billingMode = MODE_HOURLY,
                includedVisits = 0,
                retainerFeeCents = 0,
                contractType = TYPE_FIXED,
                monthlyFeeCents = moneyTextToCents(monthlyFeeText) ?: 0,
                paymentTermDays = term,
            )
            billingMode == MODE_RETAINER -> ContractUpdateDto(
                billingMode = MODE_RETAINER,
                includedVisits = includedVisitsText.trim().toIntOrNull() ?: 0,
                retainerFeeCents = moneyTextToCents(retainerText) ?: 0,
                contractType = TYPE_VARIABLE,
                monthlyFeeCents = null,
                paymentTermDays = term,
            )
            else -> ContractUpdateDto(
                billingMode = MODE_HOURLY,
                includedVisits = 0,
                retainerFeeCents = 0,
                contractType = TYPE_VARIABLE,
                monthlyFeeCents = null,
                paymentTermDays = term,
            )
        }
    }

    // ── Labels (the web's contractLabel.js and ContractPanel terms) ─────

    fun contractTypeLabel(contract: ContractDto): String = when {
        contract.contractType == TYPE_FIXED -> "Mensal fixo"
        contract.billingMode == MODE_RETAINER -> "Abono"
        contract.billingMode == MODE_HOURLY -> "Por hora"
        else -> "Variável"
    }

    /**
     * The vigência span as the operator reads it — the web's `contractPeriod`: a closed
     * interval «08/2026–10/2026», a single month «11/2026», or an open «desde 12/2026».
     * Null when there is no vigência to read.
     */
    fun contractPeriod(rates: List<RateDto>): String? {
        val list = rates.filter { it.effectiveFrom.isNotBlank() }.sortedBy { it.effectiveFrom }
        if (list.isEmpty()) return null
        val start = monthYearBr(list.first().effectiveFrom)
        if (list.any { it.effectiveTo.isNullOrBlank() }) return "desde $start"
        val end = monthYearBr(list.mapNotNull { it.effectiveTo }.maxOrNull() ?: return null)
        return if (end == start) start else "$start–$end"
    }

    /**
     * One label for a contract, the same in every view and in the web (Santa Clara review,
     * 29/12/2026): modality · vigência span · monthly fee when the modality has one —
     * «Mensal fixo · 08/2026–10/2026 · R$ 1.500,00/mês», «Por hora · 11/2026». Two contracts
     * of the same client and modality are told apart by their vigência, never by an opaque
     * identifier. Without any vigência the label falls back to the creation month.
     */
    fun contractLabel(contract: ContractDto, rates: List<RateDto>): String {
        val base = if (contract.billingMode == MODE_RETAINER && contract.contractType != TYPE_FIXED) {
            if (contract.includedVisits > 0) "Abono ${contract.includedVisits} visitas" else "Abono"
        } else {
            contractTypeLabel(contract)
        }
        val reference = contractPeriod(rates) ?: when {
            !contract.createdAt.isNullOrBlank() -> "criado em ${monthYearBr(contract.createdAt)}"
            else -> "sem vigência"
        }
        val feeCents = when {
            contract.contractType == TYPE_FIXED -> contract.monthlyFeeCents
            contract.billingMode == MODE_RETAINER -> contract.retainerFeeCents
            else -> 0L
        }
        val fee = if (feeCents > 0) "${BrFormat.brl(feeCents)}/mês" else null
        return listOf(base, reference, fee).filterNotNull().joinToString(" · ")
    }

    /**
     * D3 (Santa Clara review, 29/12/2026): the contract state derived from its vigências —
     * the web's `contractStatus`. «Encerrado» when every vigência ended before [today],
     * «Vigente» otherwise; null without vigências, when nothing can be derived.
     */
    fun contractStatus(rates: List<RateDto>, today: java.time.LocalDate): String? {
        val list = rates.filter { it.effectiveFrom.isNotBlank() }
        if (list.isEmpty()) return null
        if (list.any { it.effectiveTo.isNullOrBlank() }) return "Vigente"
        val lastEnd = list.mapNotNull { it.effectiveTo }.maxOrNull() ?: return null
        return if (lastEnd < today.toString()) "Encerrado" else "Vigente"
    }

    /**
     * The contract a selector opens on for [monthKey] («2026-12») — the
     * auditoria Android of 30/12/2026 (H3): the one whose vigência covers
     * the month, so an encerrado is never the default while a vigente
     * exists; else the most recently applicable one (its vigência started
     * latest on or before the month's end); else the one whose vigência
     * starts soonest; else the list's first. Ties keep the incoming order
     * (contexts arrive active-first).
     */
    fun defaultContractForMonth(
        contracts: List<ContractDto>,
        ratesByContract: Map<String, List<RateDto>>,
        monthKey: String,
    ): ContractDto? {
        if (contracts.isEmpty()) return null
        val monthStart = "$monthKey-01"
        val monthEnd = java.time.LocalDate.parse(monthStart).plusMonths(1).minusDays(1).toString()
        fun ratesOf(contract: ContractDto) = ratesByContract[contract.id] ?: emptyList()
        fun coversMonth(rate: RateDto) =
            rate.effectiveFrom.isNotBlank() && rate.effectiveFrom <= monthEnd &&
                (rate.effectiveTo.isNullOrBlank() || rate.effectiveTo >= monthStart)
        val covering = contracts.filter { contract -> ratesOf(contract).any(::coversMonth) }
        if (covering.isNotEmpty()) {
            return covering.maxByOrNull { contract ->
                ratesOf(contract).filter(::coversMonth).maxOf { it.effectiveFrom }
            }
        }
        val started = contracts.filter { contract ->
            ratesOf(contract).any { it.effectiveFrom.isNotBlank() && it.effectiveFrom <= monthEnd }
        }
        if (started.isNotEmpty()) {
            return started.maxByOrNull { contract ->
                ratesOf(contract).filter { it.effectiveFrom.isNotBlank() && it.effectiveFrom <= monthEnd }
                    .maxOf { it.effectiveFrom }
            }
        }
        val withRates = contracts.filter { contract ->
            ratesOf(contract).any { it.effectiveFrom.isNotBlank() }
        }
        if (withRates.isNotEmpty()) {
            return withRates.minByOrNull { contract ->
                ratesOf(contract).filter { it.effectiveFrom.isNotBlank() }.minOf { it.effectiveFrom }
            }
        }
        return contracts.first()
    }

    // ── The month follows the contract (the web's contractMonths.js, PR #170) ──

    /** A «2026-08» month key, the shape every month in the app already travels in. */
    private val MONTH_KEY = Regex("""^\d{4}-(0[1-9]|1[0-2])$""")

    /** The «yyyy-MM» of an ISO date or datetime, or "" when it does not read as one. */
    private fun monthOf(value: String?): String {
        val key = (value ?: "").take(7)
        return if (MONTH_KEY.matches(key)) key else ""
    }

    /**
     * The contract's whole vigência span as month keys: the earliest
     * vigência start and, when every vigência is closed, the latest
     * vigência end. A contract with any open vigência has no end ("").
     */
    data class ContractMonthRange(val start: String, val end: String)

    /**
     * The span of [rates] — a faithful port of the web's
     * `contractMonthRange` (`contractMonths.js`, PR #170). Null when no
     * vigência carries a usable start (rates missing or failed to load):
     * without a span there is nothing to reconcile against, and the
     * caller's month is left alone — the same fallback the contract
     * label takes.
     */
    fun contractMonthRange(rates: List<RateDto>): ContractMonthRange? {
        var start = ""
        var end = ""
        var open = false
        for (rate in rates) {
            val from = monthOf(rate.effectiveFrom)
            if (from.isEmpty()) continue
            if (start.isEmpty() || from < start) start = from
            val to = monthOf(rate.effectiveTo)
            if (to.isEmpty()) {
                open = true
            } else if (to > end) {
                end = to
            }
        }
        if (start.isEmpty()) return null
        return ContractMonthRange(start, if (open) "" else end)
    }

    /**
     * The month the scope should show for a contract — the web's
     * `monthForContract`, with the same semantics: the selected month
     * when it already falls inside the contract's vigência span, or the
     * nearest month inside the span when it falls outside (before the
     * first vigência → its first month; past a closed span → its last
     * month). An open contract only pulls a month forward, never back.
     * Without a usable span — or without a valid month — the month is
     * returned untouched.
     */
    fun monthForContract(month: String, rates: List<RateDto>): String {
        if (!MONTH_KEY.matches(month)) return month
        val range = contractMonthRange(rates) ?: return month
        if (month < range.start) return range.start
        if (range.end.isNotEmpty() && month > range.end) return range.end
        return month
    }

    /** The terms line under a contract, as the web's ContractPanel prints it. */
    fun contractTermsLine(contract: ContractDto): String = when {
        contract.contractType == TYPE_FIXED ->
            "Mensalidade: ${BrFormat.brl(contract.monthlyFeeCents)} · Prazo: ${contract.paymentTermDays} dias"
        contract.billingMode == MODE_RETAINER ->
            "Visitas incluídas: ${contract.includedVisits} · Abono mensal: ${BrFormat.brl(contract.retainerFeeCents)}"
        else -> "Cobrança direta de todas as horas trabalhadas"
    }

    /** "MM/AAAA" from an ISO date or datetime, like the web's monthYear. */
    fun monthYearBr(value: String): String {
        val parts = value.take(7).split("-")
        return if (parts.size == 2) "${parts[1]}/${parts[0]}" else value
    }

    // ── Equipamentos ─────────────────────────────────────────────────────

    /** The web's equipment categories, in its own order. */
    val EQUIPMENT_CATEGORIES: List<Pair<String, String>> = listOf(
        "flow" to "Linha / Flow",
        "fria" to "Refrigeração",
        "other" to "Outros",
    )

    /** A stored category outside the known three is shown raw, like the web does. */
    fun equipmentCategoryLabel(category: String?): String =
        EQUIPMENT_CATEGORIES.firstOrNull { it.first == category }?.second ?: (category ?: "Outros")
}

/**
 * The Vigência form's pure logic: a port of the web's `validateRate`
 * (`packages/web/src/api.js`) plus the wizard's own checks (the end date
 * and the pauses), and the payload shaping of `ratePayload`. The
 * server's structural rules — overlap, same start, chaining, gaps,
 * closed months, the un-deletable only vigência — are NOT re-decided
 * here: they arrive as 409s and are quoted verbatim by
 * [com.rmasolucoes.app.core.network.ContractErrorMessages].
 */
object RateFormLogic {

    /**
     * The first problem with the draft, in the web's sentences, or null
     * when the draft may go to the server. Dates arrive as BR text
     * (dd/mm/aaaa) from the masked fields; money as masked text.
     */
    fun validateRate(
        effectiveFromBr: String,
        effectiveToBr: String,
        hasEndDate: Boolean,
        normalStart: String,
        normalEnd: String,
        extraEnd: String,
        normalText: String,
        extraText: String,
        specialText: String,
        lunchMinutesText: String,
        dinnerMinutesText: String,
    ): String? {
        val fromIso = EntryFormLogic.parseDateBr(effectiveFromBr)
            ?: return "Informe uma data válida para a vigência."
        if (hasEndDate) {
            val toIso = EntryFormLogic.parseDateBr(effectiveToBr)
                ?: return "Informe uma data válida para a vigência."
            if (toIso < fromIso) return "A data final deve ser posterior ao início da vigência."
        }
        val bandsValid = EntryFormLogic.isValidTime(normalStart) &&
            EntryFormLogic.isValidTime(normalEnd) &&
            EntryFormLogic.isValidTime(extraEnd) &&
            normalStart < normalEnd && normalEnd < extraEnd
        if (!bandsValid) return "As faixas devem seguir a ordem: início normal, fim normal e fim extra."
        val rates = listOf(normalText, extraText, specialText).map { ContractFormLogic.moneyTextToCents(it) }
        if (rates.any { it == null }) return "Informe valores válidos e não negativos para todas as tarifas."
        if (!minutesValid(lunchMinutesText) || !minutesValid(dinnerMinutesText)) {
            return "Informe minutos válidos para as pausas."
        }
        return null
    }

    private fun minutesValid(text: String): Boolean {
        if (text.isBlank()) return true
        val value = text.trim().toIntOrNull() ?: return false
        return value in 0..1440
    }

    private fun minutesOrDefault(text: String): Int =
        text.trim().toIntOrNull() ?: 60

    fun createInput(
        effectiveFromBr: String,
        effectiveToBr: String,
        hasEndDate: Boolean,
        normalStart: String,
        normalEnd: String,
        extraEnd: String,
        normalText: String,
        extraText: String,
        specialText: String,
        lunchMinutesText: String,
        dinnerMinutesText: String,
    ): RateInputDto = RateInputDto(
        effectiveFrom = EntryFormLogic.parseDateBr(effectiveFromBr) ?: effectiveFromBr,
        effectiveTo = if (hasEndDate) EntryFormLogic.parseDateBr(effectiveToBr) else null,
        normalStart = normalStart,
        normalEnd = normalEnd,
        extraEnd = extraEnd,
        normalRateCents = ContractFormLogic.moneyTextToCents(normalText) ?: 0,
        extraRateCents = ContractFormLogic.moneyTextToCents(extraText) ?: 0,
        specialRateCents = ContractFormLogic.moneyTextToCents(specialText) ?: 0,
        lunchMinutes = minutesOrDefault(lunchMinutesText),
        dinnerMinutes = minutesOrDefault(dinnerMinutesText),
    )

    fun updateInput(
        effectiveFromBr: String,
        effectiveToBr: String,
        hasEndDate: Boolean,
        normalStart: String,
        normalEnd: String,
        extraEnd: String,
        normalText: String,
        extraText: String,
        specialText: String,
        lunchMinutesText: String,
        dinnerMinutesText: String,
    ): RateUpdateDto = RateUpdateDto(
        effectiveFrom = EntryFormLogic.parseDateBr(effectiveFromBr) ?: effectiveFromBr,
        effectiveTo = if (hasEndDate) EntryFormLogic.parseDateBr(effectiveToBr) else null,
        normalStart = normalStart,
        normalEnd = normalEnd,
        extraEnd = extraEnd,
        normalRateCents = ContractFormLogic.moneyTextToCents(normalText) ?: 0,
        extraRateCents = ContractFormLogic.moneyTextToCents(extraText) ?: 0,
        specialRateCents = ContractFormLogic.moneyTextToCents(specialText) ?: 0,
        lunchMinutes = minutesOrDefault(lunchMinutesText),
        dinnerMinutes = minutesOrDefault(dinnerMinutesText),
    )

    /** «01/12/2026 a 15/12/2026» or «desde 16/12/2026 · sem data final». */
    fun periodLabel(rate: RateDto): String {
        val from = EntryFormLogic.formatDateBr(rate.effectiveFrom)
        return if (rate.effectiveTo != null) {
            "$from a ${EntryFormLogic.formatDateBr(rate.effectiveTo)}"
        } else {
            "desde $from · sem data final"
        }
    }

    /** The bands line of a vigência card, rates and clock limits together. */
    fun bandsLine(rate: RateDto): String =
        "Normal ${BrFormat.brl(rate.normalRateCents)}/h · ${rate.normalStart}–${rate.normalEnd} · " +
            "Extra ${BrFormat.brl(rate.extraRateCents)}/h até ${rate.extraEnd} · " +
            "Especial ${BrFormat.brl(rate.specialRateCents)}/h"

    /** The pauses line of a vigência card. */
    fun pausesLine(rate: RateDto): String =
        "Pausas: almoço ${rate.lunchMinutes} min · janta ${rate.dinnerMinutes} min"

    // ── Which vigência is in force (organization remediation, 21/12/2026) ──

    /**
     * The vigência covering [isoDate] (an ISO date): started on or before
     * it and not yet ended on it. When several cover the day — the server
     * forbids overlaps, so this is only belt and braces — the latest
     * start wins, which is also the one the server prices with.
     */
    fun rateCoveringDate(rates: List<RateDto>, isoDate: String): RateDto? =
        rates.filter { rate ->
            rate.effectiveFrom <= isoDate && (rate.effectiveTo == null || rate.effectiveTo >= isoDate)
        }.maxByOrNull { it.effectiveFrom }

    /**
     * The vigência in force for a whole month (a «2026-12» key): the one
     * covering any day of it — a vigência that starts mid-month is the
     * month's current one, so the check runs against the month's last
     * day with the end still reaching the month's first day. Null when
     * no vigência touches the month at all.
     */
    fun rateCoveringMonth(rates: List<RateDto>, monthKey: String): RateDto? {
        val monthStart = "$monthKey-01"
        val monthEnd = java.time.LocalDate.parse(monthStart).plusMonths(1).minusDays(1).toString()
        return rates.filter { rate ->
            rate.effectiveFrom <= monthEnd && (rate.effectiveTo == null || rate.effectiveTo >= monthStart)
        }.maxByOrNull { it.effectiveFrom }
    }

    /**
     * The contract card's vigência line, worded by the vigência's real
     * state on [todayIso] (auditoria Android 30/12/2026, H6): «Vigência
     * atual desde…» only while one is actually in force — an encerrada
     * reads «Última vigência: X a Y» and a future one «Vigência a partir
     * de…». Null when the contract has no vigência at all.
     */
    fun currentRateLine(rates: List<RateDto>, todayIso: String): String? {
        val valid = rates.filter { it.effectiveFrom.isNotBlank() }
        if (valid.isEmpty()) return null
        rateCoveringDate(valid, todayIso)?.let { covering ->
            return "Vigência atual desde ${EntryFormLogic.formatDateBr(covering.effectiveFrom)}"
        }
        val past = valid.filter { it.effectiveFrom <= todayIso }.maxByOrNull { it.effectiveFrom }
        if (past != null) {
            val end = past.effectiveTo
            return if (end != null) {
                "Última vigência: ${EntryFormLogic.formatDateBr(past.effectiveFrom)} a ${EntryFormLogic.formatDateBr(end)}"
            } else {
                "Vigência atual desde ${EntryFormLogic.formatDateBr(past.effectiveFrom)}"
            }
        }
        val next = valid.minByOrNull { it.effectiveFrom } ?: return null
        return "Vigência a partir de ${EntryFormLogic.formatDateBr(next.effectiveFrom)}"
    }
}
