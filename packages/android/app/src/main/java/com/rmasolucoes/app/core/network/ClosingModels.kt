package com.rmasolucoes.app.core.network

import kotlinx.serialization.Serializable

/**
 * Wire models for Fechamento (Fase 1, increment 5), mirroring the real
 * backend answers verified against `packages/backend/src/routes/closings.js`.
 * Money always arrives as integer cents the server calculated or froze; the
 * app never recomputes a month. The list/detail shapes are `mapClosing` /
 * `mapPayment` of that route, and the detail adds the payment history state
 * and the `closing_events` history (with the Fase 0.2 `clientOrigin`).
 */

@Serializable
data class ClosingDto(
    val id: String,
    val contractId: String,
    val month: String,
    /** DRAFT | SENT | BILLED | PAID */
    val state: String,
    val lockedAt: String? = null,
    val reopenedReason: String? = null,
    val invoiceNumber: String? = null,
    val invoiceTotalCents: Long? = null,
    val invoiceIssuedAt: String? = null,
    val dueDate: String? = null,
    /** invoiceTotalCents − frozen total; null while either side is missing. */
    val differenceCents: Long? = null,
    val matchesTotal: Boolean? = null,
    /** The current payment denormalization: only meaningful while PAID. */
    val paidAt: String? = null,
    val payerCnpj: String? = null,
    val pixReference: String? = null,
    val paidAmountCents: Long? = null,
)

@Serializable
data class ClosingPaymentDto(
    val id: String,
    val closingId: String,
    /** MANUAL | LEGACY_PAID | LEGACY_AMBIGUOUS */
    val source: String = "MANUAL",
    val amountCents: Long? = null,
    val payerCnpj: String? = null,
    val pixReference: String? = null,
    val paidAt: String? = null,
    val paidBy: String? = null,
    val note: String? = null,
    val invoiceNumber: String? = null,
    val invoiceTotalCents: Long? = null,
    val frozenTotalCents: Long? = null,
    val createdAt: String? = null,
)

@Serializable
data class ClosingEventDto(
    /** CREATE | TRANSITION | INVOICE_REGISTERED | INVOICE_CORRECTED | PAYMENT | REOPEN */
    val action: String,
    val fromState: String? = null,
    val toState: String? = null,
    val reason: String? = null,
    val createdAt: String,
    val actorId: String? = null,
    val actorName: String? = null,
    /** Fase 0.2: web | android, when the event recorded it. */
    val clientOrigin: String? = null,
)

/** `GET /api/closings/:id`: the closing plus its payments and event history. */
@Serializable
data class ClosingDetailDto(
    val id: String,
    val contractId: String,
    val month: String,
    val state: String,
    val lockedAt: String? = null,
    val reopenedReason: String? = null,
    val invoiceNumber: String? = null,
    val invoiceTotalCents: Long? = null,
    val invoiceIssuedAt: String? = null,
    val dueDate: String? = null,
    val differenceCents: Long? = null,
    val matchesTotal: Boolean? = null,
    val paidAt: String? = null,
    val payerCnpj: String? = null,
    val pixReference: String? = null,
    val paidAmountCents: Long? = null,
    val payments: List<ClosingPaymentDto> = emptyList(),
    /** The id the next payment must name as its predecessor (server rule). */
    val previousPaymentId: String? = null,
    /** ok | pending_capture | reservation_conflict */
    val paymentHistoryStatus: String = "ok",
    val pendingPaymentId: String? = null,
    /** The safe legacy payment preview, present only on pending_capture. */
    val pendingPayment: ClosingPaymentDto? = null,
    val events: List<ClosingEventDto> = emptyList(),
) {
    /** The detail read as the plain closing (list shape), for display code. */
    fun asClosing(): ClosingDto = ClosingDto(
        id = id, contractId = contractId, month = month, state = state,
        lockedAt = lockedAt, reopenedReason = reopenedReason,
        invoiceNumber = invoiceNumber, invoiceTotalCents = invoiceTotalCents,
        invoiceIssuedAt = invoiceIssuedAt, dueDate = dueDate,
        differenceCents = differenceCents, matchesTotal = matchesTotal,
        paidAt = paidAt, payerCnpj = payerCnpj, pixReference = pixReference,
        paidAmountCents = paidAmountCents,
    )
}

@Serializable
data class CreateClosingInputDto(
    val contractId: String,
    val month: String,
)

@Serializable
data class CreateClosingResultDto(
    val id: String,
    val contractId: String,
    val month: String,
    val state: String,
)

@Serializable
data class TransitionInputDto(
    /** SENT | BILLED — PAID only ever happens through the payment endpoint. */
    val to: String,
    val reason: String? = null,
)

@Serializable
data class TransitionResultDto(
    val id: String,
    val state: String,
)

@Serializable
data class InvoiceInputDto(
    val number: String,
    val totalCents: Long,
    /** ISO date "yyyy-MM-dd". */
    val issuedAt: String,
    val dueDate: String? = null,
)

@Serializable
data class InvoiceResultDto(
    val invoiceNumber: String,
    val invoiceTotalCents: Long,
    val invoiceIssuedAt: String,
    val dueDate: String? = null,
    val differenceCents: Long? = null,
    val matchesTotal: Boolean? = null,
)

@Serializable
data class PaymentInputDto(
    val amountCents: Long,
    val payerCnpj: String,
    val pixReference: String,
    val note: String? = null,
    /** ISO date "yyyy-MM-dd"; the server stamps the current time of day. */
    val paidAt: String? = null,
    /** Must equal the detail's previousPaymentId, or the server asks for a confirmation. */
    val previousPaymentId: String? = null,
)

@Serializable
data class PaymentResultDto(
    val id: String,
    val state: String,
    val payment: ClosingPaymentDto,
)

@Serializable
data class ReopenInputDto(
    val reason: String,
)

/**
 * The closing error body: the stable `error` code, the server's own pt-BR
 * `message`, and the structured extras the gates answer with (the amounts of
 * the invoice gate, the expected payment values, the history predecessor) —
 * the catalogue quotes them exactly like the web panel does.
 */
@Serializable
data class ClosingErrorBody(
    val error: String? = null,
    val message: String? = null,
    val detail: String? = null,
    val from: String? = null,
    val to: String? = null,
    val missingCents: Long? = null,
    val invoiceTotalCents: Long? = null,
    val frozenTotalCents: Long? = null,
    val differenceCents: Long? = null,
    val expectedCents: Long? = null,
    val providedCents: Long? = null,
    val expectedCnpj: String? = null,
    val providedCnpj: String? = null,
    val previousPaymentId: String? = null,
    val paymentEndpoint: String? = null,
)
