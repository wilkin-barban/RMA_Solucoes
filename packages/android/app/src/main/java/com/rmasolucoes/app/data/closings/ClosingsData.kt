package com.rmasolucoes.app.data.closings

import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.ClosingDetailDto
import com.rmasolucoes.app.core.network.ClosingEventDto
import com.rmasolucoes.app.core.network.ClosingPaymentDto
import com.rmasolucoes.app.core.network.InvoiceInputDto
import com.rmasolucoes.app.core.network.PaymentInputDto
import com.rmasolucoes.app.core.network.SummaryPartDto
import com.rmasolucoes.app.data.entries.EntryFormLogic
import kotlinx.serialization.Serializable
import java.time.Instant
import java.time.LocalDate

/** One part of the month, as the server's summary lists it (name + its cost). */
@Serializable
data class SummaryPartItem(
    val id: String,
    val name: String,
    val costCents: Long,
    val entryId: String? = null,
    val equipmentId: String? = null,
) {
    companion object {
        fun from(dto: SummaryPartDto): SummaryPartItem =
            SummaryPartItem(dto.id, dto.name, dto.costCents, dto.entryId, dto.equipmentId)
    }
}

/**
 * The Fechamento month view. Every amount in it was calculated or frozen by
 * the server (the month summary and the closing detail); this layer only
 * carries them. It is serializable because it doubles as the read-cache
 * snapshot of decision 2A, keyed by contract and month.
 */
@Serializable
data class ClosingMonthData(
    val contractId: String,
    val clientId: String,
    val clientName: String,
    /** The client's CNPJ, for the payment guide and the payer prefill. */
    val clientCnpj: String? = null,
    val contractLabel: String,
    val fixedMonthly: Boolean,
    val month: String,
    /** The month's assessed total: the summary's, frozen once the closing leaves DRAFT. */
    val totalCents: Long,
    val normalMinutes: Int = 0,
    val extraMinutes: Int = 0,
    val specialMinutes: Int = 0,
    val totalMinutes: Int = 0,
    val partsTotalCents: Long = 0,
    val parts: List<SummaryPartItem> = emptyList(),
    /** The month's visits (id + day), so each part can be read under its own visit. */
    val visits: List<SummaryVisitRef> = emptyList(),
    val visitsCount: Int = 0,
    val includedVisits: Int = 0,
    val includedUsed: Int = 0,
    val excessVisits: Int = 0,
    val workedMinutes: Int = 0,
    val retainerFeeCents: Long? = null,
    val fixedFeeCents: Long? = null,
    /** The month's closing with its payments and events; null while none was generated. */
    val closing: ClosingDetailDto? = null,
)

/** One visit of the month summary: its identity and its day. */
@Serializable
data class SummaryVisitRef(
    val id: String,
    val date: String? = null,
)

/** The parts changed in one visit, grouped under that visit's day (null when unresolved). */
data class PartVisitGroup(
    val date: String?,
    val parts: List<SummaryPartItem>,
)

/** A month load: fresh from the server, or the cached snapshot. */
data class ClosingLoad(
    val data: ClosingMonthData,
    val cachedAtEpochMs: Long?,
) {
    val fromCache: Boolean get() = cachedAtEpochMs != null
}

/** The invoice form's editable state; money and dates stay in the operator's formats. */
data class InvoiceDraft(
    val number: String = "",
    val totalText: String = "",
    /** dd/mm/aaaa */
    val issuedBr: String = "",
    /** dd/mm/aaaa; blank means "the contract's payment term decides". */
    val dueBr: String = "",
)

/** The payment form's editable state, with the web's two history confirmations. */
data class PaymentDraft(
    val amountText: String = "",
    val payerCnpj: String = "",
    /** dd/mm/aaaa */
    val paidBr: String = "",
    val pixReference: String = "",
    val note: String = "",
    /** «Confirmo que revisei o histórico de pagamentos anteriores…» */
    val historyConfirmed: Boolean = false,
    /** The safe legacy pending payment was reviewed and confirmed. */
    val pendingConfirmed: Boolean = false,
)

/** What a fresh server read says about a payment whose answer never arrived. */
sealed interface PaymentVerification {
    /** The payment is on the server, with exactly the data that was sent. */
    data class Confirmed(val payment: ClosingPaymentDto) : PaymentVerification
    /** The PIX reference exists on the server, but with different data. */
    data class Conflict(val payment: ClosingPaymentDto) : PaymentVerification
    /** No payment with that reference: the read does not prove the attempt died. */
    data object Absent : PaymentVerification
}

/**
 * Pure Fechamento logic: the client mirror of the server's state machine
 * (the server still decides every write), the invoice difference reading of
 * the web panel, the operator's money/date/CNPJ formats, the event history
 * reading and the uncertain-payment verification. JVM-tested.
 */
object ClosingLogic {

    // --- State machine (routes/closings.js `nextState`) ----------------------

    fun stateLabel(state: String?): String = when (state) {
        "DRAFT" -> "Rascunho"
        "SENT" -> "Enviado"
        "BILLED" -> "Faturado"
        "PAID" -> "Pago"
        else -> "Sem fechamento"
    }

    /** The one forward step the server allows from [state]; PAID never goes through here. */
    fun nextTransitionTo(state: String?): String? = when (state) {
        "DRAFT" -> "SENT"
        "SENT" -> "BILLED"
        else -> null
    }

    fun transitionLabel(state: String?): String? = when (state) {
        "DRAFT" -> "Enviar para conferência"
        "SENT" -> "Marcar como faturado"
        else -> null
    }

    /** The invoice can be registered or corrected only once the closing is frozen. */
    fun invoiceEditable(state: String?): Boolean = state == "SENT" || state == "BILLED"

    /** Any state past DRAFT can go back to a live draft, with a reason (the web's rule). */
    fun canReopen(state: String?): Boolean = state != null && state != "DRAFT"

    /** History states in which the server accepts a payment at all. */
    fun historyUsable(status: String?): Boolean = status == "ok" || status == "pending_capture"

    fun canRegisterPayment(detail: ClosingDetailDto?): Boolean =
        detail != null && detail.state == "BILLED" && historyUsable(detail.paymentHistoryStatus) &&
            detail.invoiceNumber != null && !paymentBlocked(detail)

    /** Real recorded payments (the pending legacy preview is not one yet). */
    fun recordedPayments(detail: ClosingDetailDto): List<ClosingPaymentDto> =
        detail.payments.filter { it.id != detail.pendingPaymentId }

    fun needsHistoryConfirmation(detail: ClosingDetailDto): Boolean =
        recordedPayments(detail).isNotEmpty()

    fun needsPendingConfirmation(detail: ClosingDetailDto): Boolean =
        detail.pendingPayment != null

    // --- The invoice difference (the web's single panel) ---------------------

    enum class DifferenceKind { MATCHES, BELOW, ABOVE }

    fun differenceKind(detail: ClosingDetailDto?): DifferenceKind? {
        val difference = detail?.differenceCents ?: return null
        return when {
            difference == 0L -> DifferenceKind.MATCHES
            difference < 0 -> DifferenceKind.BELOW
            else -> DifferenceKind.ABOVE
        }
    }

    /** The assessed total recovered the web's way: invoice − difference, never recomputed. */
    fun assessedTotalCents(detail: ClosingDetailDto?): Long? {
        val invoice = detail?.invoiceTotalCents ?: return null
        val difference = detail.differenceCents ?: return null
        return invoice - difference
    }

    /** The web panel's difference text, verbatim in meaning and numbers. */
    fun differenceText(detail: ClosingDetailDto?): String? {
        val kind = differenceKind(detail) ?: return null
        val invoice = detail?.invoiceTotalCents ?: return null
        val assessed = assessedTotalCents(detail) ?: return null
        val difference = detail.differenceCents ?: return null
        return when (kind) {
            DifferenceKind.MATCHES ->
                "Total da fatura confere com o total apurado do mês."
            DifferenceKind.BELOW ->
                "Faltam ${BrFormat.brl(-difference)}: fatura externa ${BrFormat.brl(invoice)} · " +
                    "total apurado ${BrFormat.brl(assessed)}. Corrija ou reemita a fatura, ou reabra o " +
                    "fechamento para corrigir o cálculo: enquanto faltar valor, o fechamento não pode " +
                    "ser marcado como faturado nem pago."
            DifferenceKind.ABOVE ->
                "Diferença de ${BrFormat.brl(difference)} a maior: fatura externa ${BrFormat.brl(invoice)} · " +
                    "total apurado ${BrFormat.brl(assessed)}. A fatura externa é o documento oficial " +
                    "deste fechamento e o valor a cobrar."
        }
    }

    // --- The assisted closing's next action (the web's ClosingWizard) -------

    /** What the closing wizard's last step offers to do, mirroring the web. */
    enum class WizardNextAction { CREATE_DRAFT, TRANSITION, REGISTER_PAYMENT, NONE }

    /**
     * The one next action of a month's closing: with no closing, create
     * the draft; in DRAFT/SENT, advance the forward transition; once
     * BILLED, register the payment; once PAID (or in any other state),
     * there is nothing left to offer.
     */
    fun wizardNextAction(closing: ClosingDetailDto?): WizardNextAction = when {
        closing == null -> WizardNextAction.CREATE_DRAFT
        closing.state == "DRAFT" || closing.state == "SENT" -> WizardNextAction.TRANSITION
        closing.state == "BILLED" -> WizardNextAction.REGISTER_PAYMENT
        else -> WizardNextAction.NONE
    }

    /**
     * The billing block (closing-flow audit H-01/H-02, 22/12/2026): a
     * SENT closing cannot be marked as billed while it has no external
     * invoice at all, or while the invoice is below the assessed total
     * — the server answers 409 either way, so the UI closes the button
     * first and says why next to it. The web disables the same button
     * for the below-total case; the missing-invoice case is blocked
     * here too (the web still leaves that one open — noted in the PR).
     */
    fun billingBlocked(closing: ClosingDetailDto?): Boolean =
        closing?.state == "SENT" &&
            (closing.invoiceNumber == null || differenceKind(closing) == DifferenceKind.BELOW)

    /** The web wizard's billing block, kept as the wizard's spelling. */
    fun wizardBillingBlocked(closing: ClosingDetailDto?): Boolean = billingBlocked(closing)

    /** Why «Marcar como faturado» is closed, in the operator's words. */
    fun billingBlockReason(closing: ClosingDetailDto?): String? {
        if (!billingBlocked(closing)) return null
        return if (closing?.invoiceNumber == null) {
            "Registre a fatura externa antes de marcar como faturado."
        } else {
            "A fatura externa está abaixo do total apurado. Corrija a fatura para poder marcar como faturado."
        }
    }

    /**
     * The payment block (audit H-03): in BILLED the invoice can be
     * corrected below the assessed total, and the server then refuses
     * the payment — the web hides its payment form in that case, so
     * the app replaces the button with the web's own blocked text.
     */
    fun paymentBlocked(closing: ClosingDetailDto?): Boolean =
        closing?.state == "BILLED" && differenceKind(closing) == DifferenceKind.BELOW

    /** The web PaymentForm's blocked text, verbatim. */
    const val PAYMENT_BLOCKED_TEXT: String =
        "Pagamento bloqueado: a fatura externa está abaixo do total apurado e falta valor " +
            "a cobrar. Corrija ou reemita a fatura, ou reabra o fechamento para corrigir o " +
            "cálculo, antes de registrar o pagamento."

    /**
     * The wizard's payment block (audit H-05): a legacy BILLED closing
     * without an invoice reaches REGISTER_PAYMENT, but there is
     * nothing to pay against — step 3 shows the module's blocked text
     * instead of opening the form the server would refuse.
     */
    fun wizardPaymentBlocked(closing: ClosingDetailDto?): Boolean =
        closing?.state == "BILLED" && closing.invoiceNumber == null

    /** The module's blocked text for a BILLED closing without an invoice. */
    const val PAYMENT_NEEDS_INVOICE_TEXT: String =
        "Registre a fatura externa antes de marcar o fechamento como pago."

    // --- The invoice a reopen kept (audit H-04) ------------------------------

    /**
     * Reopening a closing keeps its registered invoice on the server
     * (it is evidence, and it will be compared again on the next
     * billing). While the closing is back in DRAFT, the invoice section
     * shows it instead of pretending there is none — and, exactly as
     * the web does (`invoiceDiverges`), warns when the live total no
     * longer matches the kept invoice.
     */
    fun draftInvoiceDivergenceText(detail: ClosingDetailDto?, liveTotalCents: Long): String? {
        if (detail?.state != "DRAFT") return null
        val invoiceTotal = detail.invoiceTotalCents ?: return null
        if (detail.invoiceNumber == null || invoiceTotal == liveTotalCents) return null
        return "O total atual (${BrFormat.brl(liveTotalCents)}) difere da fatura registrada " +
            "(${BrFormat.brl(invoiceTotal)}). Confira os valores antes de reenviar."
    }

    // --- Operator formats ------------------------------------------------------

    /**
     * Parses a money amount as the operator types it in pt-BR ("1.789,90",
     * "1789,90", "1789", "1.789") into integer cents; null when unreadable.
     */
    fun parseMoneyBr(text: String): Long? {
        val cleaned = text.trim().removePrefix("R$").trim().replace(" ", "")
        if (cleaned.isEmpty() || cleaned.any { it.isLetter() }) return null
        val cents: Long = when {
            "," in cleaned -> {
                val intPart = cleaned.substringBeforeLast(",").replace(".", "")
                val decPart = cleaned.substringAfterLast(",")
                if (decPart.length !in 1..2 || !decPart.all { it.isDigit() }) return null
                if (intPart.isNotEmpty() && !intPart.all { it.isDigit() }) return null
                val reais = if (intPart.isEmpty()) 0L else intPart.toLongOrNull() ?: return null
                reais * 100 + decPart.padEnd(2, '0').toLong()
            }
            "." in cleaned -> {
                val groups = cleaned.split(".")
                when {
                    // Thousands groups: "1.789" or "1.789.900".
                    groups.size > 1 && groups.first().length in 1..3 &&
                        groups.drop(1).all { it.length == 3 && it.all { c -> c.isDigit() } } &&
                        groups.first().all { it.isDigit() } ->
                        (groups.joinToString("").toLongOrNull() ?: return null) * 100
                    // A decimal dot: "1789.90".
                    groups.size == 2 && groups[0].all { it.isDigit() } &&
                        groups[1].length in 1..2 && groups[1].all { it.isDigit() } -> {
                        val reais = groups[0].toLongOrNull() ?: return null
                        reais * 100 + groups[1].padEnd(2, '0').toLong()
                    }
                    else -> return null
                }
            }
            else -> {
                if (!cleaned.all { it.isDigit() }) return null
                (cleaned.toLongOrNull() ?: return null) * 100
            }
        }
        return cents
    }

    /** Integer cents -> the field's pt-BR text ("1.789,90", without the R$). */
    fun formatMoneyBr(cents: Long): String {
        val absolute = kotlin.math.abs(cents)
        val grouped = (absolute / 100).toString().reversed().chunked(3).joinToString(".").reversed()
        val sign = if (cents < 0) "-" else ""
        return "$sign$grouped,${(absolute % 100).toString().padStart(2, '0')}"
    }

    /** The CNPJ's significant characters (the server normalizes the same way). */
    fun normalizeCnpj(text: String): String =
        text.filter { it.isLetterOrDigit() }.uppercase()

    /**
     * Shape and — for numeric CNPJs — check digits, the same validation the
     * server applies before it compares the payer with the client.
     */
    fun validCnpj(text: String): Boolean {
        val cnpj = normalizeCnpj(text)
        if (cnpj.length != 14) return false
        if (cnpj.all { it == cnpj[0] }) return false
        if (!cnpj.all { it.isDigit() }) return true // alphanumeric CNPJ: the server decides
        val digits = cnpj.map { it - '0' }
        // Weights descend 5..2 (then 6..2) and wrap from 2 back to 9.
        fun checkDigit(count: Int): Int {
            var sum = 0
            var weight = count - 7
            for (i in 0 until count) {
                sum += digits[i] * weight
                weight = if (weight == 2) 9 else weight - 1
            }
            val rest = sum % 11
            return if (rest < 2) 0 else 11 - rest
        }
        return checkDigit(12) == digits[12] && checkDigit(13) == digits[13]
    }

    /** "19/12/2026 às 14:32" for an ISO instant; a plain date stays a date. */
    fun dateTimeLabel(iso: String?): String {
        if (iso.isNullOrBlank()) return ""
        if (iso.length == 10) return EntryFormLogic.formatDateBr(iso)
        val instant = runCatching { Instant.parse(iso) }.getOrNull()
            ?: return EntryFormLogic.formatDateBr(iso.take(10))
        val zoned = instant.atZone(BrFormat.OPERATOR_ZONE)
        val date = "%02d/%02d/%04d".format(zoned.dayOfMonth, zoned.monthValue, zoned.year)
        val time = "%02d:%02d".format(zoned.hour, zoned.minute)
        return "$date às $time"
    }

    /** Today in the operator's timezone, as the forms' default date. */
    fun today(now: Instant = Instant.now()): LocalDate = now.atZone(BrFormat.OPERATOR_ZONE).toLocalDate()

    // --- Event history reading ---------------------------------------------------

    fun eventLabel(event: ClosingEventDto): String = when (event.action) {
        "CREATE" -> "Rascunho criado"
        "REOPEN" -> "Fechamento reaberto"
        "PAYMENT" -> "Pagamento registrado"
        "INVOICE_REGISTERED" -> "Fatura registrada"
        "INVOICE_CORRECTED" -> "Fatura corrigida"
        "TRANSITION" -> "Mudança de situação"
        else -> "Mudança de situação"
    }

    /** "Rascunho → Enviado · por Ronaldo · pelo app Android" (parts appear when known). */
    fun eventSubtitle(event: ClosingEventDto): String {
        val parts = mutableListOf<String>()
        if (event.action == "TRANSITION" && event.fromState != null && event.toState != null) {
            parts += "${stateLabel(event.fromState)} → ${stateLabel(event.toState)}"
        }
        event.actorName?.takeIf { it.isNotBlank() }?.let { parts += "por $it" }
        when (event.clientOrigin) {
            "android" -> parts += "pelo app Android"
            "web" -> parts += "pela web"
        }
        return parts.joinToString(" · ")
    }

    fun paymentSourceLabel(source: String): String = when (source) {
        "MANUAL" -> "Manual"
        "LEGACY_PAID" -> "Legado com baixa registrada"
        "LEGACY_AMBIGUOUS" -> "Legado com origem ambígua"
        else -> source
    }

    // --- Forms -------------------------------------------------------------------

    fun invoiceValidationError(draft: InvoiceDraft): String? {
        if (draft.number.isBlank()) return "Informe o número da fatura externa."
        if (parseMoneyBr(draft.totalText) == null) {
            return "Informe o total da fatura em reais, por exemplo 1.789,90."
        }
        if (EntryFormLogic.parseDateBr(draft.issuedBr) == null) {
            return "Informe a emissão da fatura no formato dia/mês/ano."
        }
        if (draft.dueBr.isNotBlank() && EntryFormLogic.parseDateBr(draft.dueBr) == null) {
            return "Informe o vencimento no formato dia/mês/ano, ou deixe em branco."
        }
        return null
    }

    fun invoiceInput(draft: InvoiceDraft): InvoiceInputDto? {
        if (invoiceValidationError(draft) != null) return null
        return InvoiceInputDto(
            number = draft.number.trim(),
            totalCents = parseMoneyBr(draft.totalText) ?: return null,
            issuedAt = EntryFormLogic.parseDateBr(draft.issuedBr) ?: return null,
            dueDate = draft.dueBr.takeIf { it.isNotBlank() }
                ?.let { EntryFormLogic.parseDateBr(it) },
        )
    }

    /**
     * The month's parts grouped under the day of the visit each was changed in, crossed by
     * entry id — the reading the web's Fechamento breakdown gives, so the Resumo do mês names
     * when each part entered the month instead of listing the parts loose. Groups follow the
     * visit order of the month; a part whose visit is not in the month (an older snapshot)
     * keeps a last, dateless group instead of being dropped or given an invented day.
     */
    fun partsByVisit(parts: List<SummaryPartItem>, visits: List<SummaryVisitRef>): List<PartVisitGroup> {
        val dateById = visits.mapNotNull { visit -> visit.date?.let { visit.id to it } }.toMap()
        val orderById = visits.withIndex().associate { (index, visit) -> visit.id to index }
        val grouped = parts.groupBy { part -> part.entryId?.let { dateById[it] } }
        return grouped.entries
            .sortedWith { left, right ->
                val a = left.key
                val b = right.key
                when {
                    a == null && b == null -> 0
                    a == null -> 1
                    b == null -> -1
                    else -> a.compareTo(b)
                }
            }
            .map { (date, groupParts) ->
                PartVisitGroup(
                    date = date,
                    parts = groupParts.sortedBy { part -> part.entryId?.let { orderById[it] } ?: Int.MAX_VALUE },
                )
            }
    }

    /**
     * True when the draft still says exactly what is registered on the
     * closing: the save button's no-change check, the same rule the web
     * applies. With no invoice registered there is nothing to match and
     * the form stays submittable as it always was; an unreadable total or
     * date counts as a change, so the button stays available and the
     * submit keeps reporting the format error; a blank due date only
     * matches a closing that has none.
     */
    fun invoiceDraftMatchesRegistered(draft: InvoiceDraft, closing: ClosingDetailDto): Boolean {
        closing.invoiceNumber ?: return false
        if (draft.number.trim() != closing.invoiceNumber) return false
        val total = parseMoneyBr(draft.totalText) ?: return false
        if (total != closing.invoiceTotalCents) return false
        val issued = EntryFormLogic.parseDateBr(draft.issuedBr) ?: return false
        if (issued != closing.invoiceIssuedAt?.take(10)) return false
        val due = if (draft.dueBr.isBlank()) null
            else EntryFormLogic.parseDateBr(draft.dueBr) ?: return false
        return due == closing.dueDate?.take(10)
    }

    fun paymentValidationError(draft: PaymentDraft, detail: ClosingDetailDto): String? {
        val amount = parseMoneyBr(draft.amountText)
            ?: return "Informe o valor recebido em reais, por exemplo 1.789,90."
        val invoiceTotal = detail.invoiceTotalCents
        if (invoiceTotal != null && amount != invoiceTotal) {
            return "O valor recebido precisa ser exatamente o total da fatura (${BrFormat.brl(invoiceTotal)})."
        }
        if (!validCnpj(draft.payerCnpj)) {
            return "Informe o CNPJ de quem pagou exatamente como no comprovante."
        }
        if (EntryFormLogic.parseDateBr(draft.paidBr) == null) {
            return "Informe a data de recebimento no formato dia/mês/ano."
        }
        if (draft.pixReference.isBlank()) return "Informe a referência PIX do comprovante."
        if (needsHistoryConfirmation(detail) && !draft.historyConfirmed) {
            return "Confirme que revisou o histórico de pagamentos anteriores antes de registrar."
        }
        if (needsPendingConfirmation(detail) && !draft.pendingConfirmed) {
            return "Confirme o pagamento legado pendente exibido no formulário antes de registrar."
        }
        return null
    }

    fun paymentInput(draft: PaymentDraft, detail: ClosingDetailDto): PaymentInputDto? {
        if (paymentValidationError(draft, detail) != null) return null
        return PaymentInputDto(
            amountCents = parseMoneyBr(draft.amountText) ?: return null,
            payerCnpj = normalizeCnpj(draft.payerCnpj),
            pixReference = draft.pixReference.trim(),
            note = draft.note.trim().ifBlank { null },
            paidAt = EntryFormLogic.parseDateBr(draft.paidBr),
            previousPaymentId = detail.previousPaymentId,
        )
    }

    // --- The uncertain payment (the web's discipline, never a silent retry) -------

    /**
     * Reads a fresh detail after a payment whose answer never arrived: the
     * payment is confirmed only when the same reference, amount and payer are
     * on the server; the same reference with other data is a conflict; its
     * absence proves nothing — the attempt may still be in flight.
     */
    fun verifyPayment(detail: ClosingDetailDto, input: PaymentInputDto): PaymentVerification {
        val reference = input.pixReference.trim().lowercase()
        val sameReference = detail.payments.filter {
            it.pixReference?.trim()?.lowercase() == reference
        }
        val exact = sameReference.firstOrNull {
            it.amountCents == input.amountCents &&
                it.payerCnpj?.let { cnpj -> normalizeCnpj(cnpj) } == normalizeCnpj(input.payerCnpj)
        }
        if (exact != null) return PaymentVerification.Confirmed(exact)
        val conflict = sameReference.firstOrNull()
        if (conflict != null) return PaymentVerification.Conflict(conflict)
        return PaymentVerification.Absent
    }
}
