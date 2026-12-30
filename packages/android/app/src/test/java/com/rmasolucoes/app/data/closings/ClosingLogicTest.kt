package com.rmasolucoes.app.data.closings

import com.rmasolucoes.app.core.network.ClosingDetailDto
import com.rmasolucoes.app.core.network.ClosingEventDto
import com.rmasolucoes.app.core.network.ClosingPaymentDto
import com.rmasolucoes.app.core.network.PaymentInputDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ClosingLogicTest {

    private fun detail(
        state: String = "BILLED",
        invoiceTotalCents: Long? = 219_000,
        differenceCents: Long? = 0,
        payments: List<ClosingPaymentDto> = emptyList(),
        previousPaymentId: String? = null,
        paymentHistoryStatus: String = "ok",
        pendingPayment: ClosingPaymentDto? = null,
        pendingPaymentId: String? = null,
    ) = ClosingDetailDto(
        id = "fech-1",
        contractId = "ct-1",
        month = "2026-12",
        state = state,
        invoiceNumber = if (invoiceTotalCents != null) "NF-100" else null,
        invoiceTotalCents = invoiceTotalCents,
        differenceCents = differenceCents,
        payments = payments,
        previousPaymentId = previousPaymentId,
        paymentHistoryStatus = paymentHistoryStatus,
        pendingPaymentId = pendingPaymentId,
        pendingPayment = pendingPayment,
    )

    private fun payment(
        id: String = "pay-1",
        amount: Long = 219_000,
        pix: String = "PIX-ABC-123",
        cnpj: String = "11222333000181",
    ) = ClosingPaymentDto(
        id = id, closingId = "fech-1", source = "MANUAL",
        amountCents = amount, payerCnpj = cnpj, pixReference = pix,
        paidAt = "2026-12-19T12:00:00.000Z",
    )

    // --- The state machine mirrors the server's --------------------------------

    @Test
    fun transitionsFollowTheServerMachine() {
        assertEquals("SENT", ClosingLogic.nextTransitionTo("DRAFT"))
        assertEquals("BILLED", ClosingLogic.nextTransitionTo("SENT"))
        // PAID is never a transition: only the payment endpoint reaches it.
        assertNull(ClosingLogic.nextTransitionTo("BILLED"))
        assertNull(ClosingLogic.nextTransitionTo("PAID"))
        assertNull(ClosingLogic.nextTransitionTo(null))
        assertEquals("Enviar para conferência", ClosingLogic.transitionLabel("DRAFT"))
        assertEquals("Marcar como faturado", ClosingLogic.transitionLabel("SENT"))
        assertEquals("Rascunho", ClosingLogic.stateLabel("DRAFT"))
        assertEquals("Pago", ClosingLogic.stateLabel("PAID"))
        assertEquals("Sem fechamento", ClosingLogic.stateLabel(null))
    }

    @Test
    fun invoiceAndReopenFollowTheStates() {
        assertFalse(ClosingLogic.invoiceEditable("DRAFT"))
        assertTrue(ClosingLogic.invoiceEditable("SENT"))
        assertTrue(ClosingLogic.invoiceEditable("BILLED"))
        assertFalse(ClosingLogic.invoiceEditable("PAID"))
        assertFalse(ClosingLogic.canReopen("DRAFT"))
        assertTrue(ClosingLogic.canReopen("SENT"))
        assertTrue(ClosingLogic.canReopen("PAID"))
        assertFalse(ClosingLogic.canReopen(null))
    }

    @Test
    fun paymentNeedsBilledAndAUsableHistory() {
        assertTrue(ClosingLogic.canRegisterPayment(detail()))
        assertFalse(ClosingLogic.canRegisterPayment(detail(state = "SENT")))
        assertFalse(ClosingLogic.canRegisterPayment(detail(paymentHistoryStatus = "reservation_conflict")))
        assertTrue(ClosingLogic.canRegisterPayment(detail(paymentHistoryStatus = "pending_capture")))
        assertFalse(ClosingLogic.canRegisterPayment(null))
    }

    // --- The closing-flow audit gates (H-01 to H-05, 22/12/2026) ------------------

    // --- The invoice form's no-change check (the web's piece 1 rule) -----------

    private fun registeredClosing() = detail(invoiceTotalCents = 219_000).copy(
        invoiceIssuedAt = "2026-12-10",
        dueDate = "2027-01-09",
    )

    private fun registeredDraft() = InvoiceDraft(
        number = "NF-100",
        totalText = "2.190,00",
        issuedBr = "10/12/2026",
        dueBr = "09/01/2027",
    )

    @Test
    fun invoiceDraftMatchesOnlyTheRegisteredInvoice() {
        val closing = registeredClosing()
        assertTrue(ClosingLogic.invoiceDraftMatchesRegistered(registeredDraft(), closing))
        // The number is compared trimmed; the total by value — the field's
        // text is the canonical masked form, so the prefill of the
        // registered total (formatMoneyBr) matches it exactly.
        assertTrue(
            ClosingLogic.invoiceDraftMatchesRegistered(
                registeredDraft().copy(
                    number = "  NF-100 ",
                    totalText = ClosingLogic.formatMoneyBr(219_000),
                ),
                closing,
            ),
        )
        // A below-total invoice registered as evidence matches too: it was
        // saved while unregistered, and afterwards the button rests.
        val below = detail(invoiceTotalCents = 200_000).copy(invoiceIssuedAt = "2026-12-10")
        assertTrue(
            ClosingLogic.invoiceDraftMatchesRegistered(
                InvoiceDraft(number = "NF-100", totalText = "2.000,00", issuedBr = "10/12/2026"),
                below,
            ),
        )
    }

    @Test
    fun invoiceDraftStopsMatchingAtTheFirstRealChange() {
        val closing = registeredClosing()
        val draft = registeredDraft()
        assertFalse(ClosingLogic.invoiceDraftMatchesRegistered(draft.copy(number = "NF-101"), closing))
        assertFalse(ClosingLogic.invoiceDraftMatchesRegistered(draft.copy(totalText = "2.191,00"), closing))
        assertFalse(ClosingLogic.invoiceDraftMatchesRegistered(draft.copy(issuedBr = "11/12/2026"), closing))
        assertFalse(ClosingLogic.invoiceDraftMatchesRegistered(draft.copy(dueBr = "10/01/2027"), closing))
        assertFalse(ClosingLogic.invoiceDraftMatchesRegistered(draft.copy(dueBr = ""), closing))
    }

    @Test
    fun invoiceDraftNeverMatchesWithoutARegisteredInvoice() {
        // First registration: nothing to match, the form stays submittable.
        val closing = detail(invoiceTotalCents = null)
        assertFalse(ClosingLogic.invoiceDraftMatchesRegistered(registeredDraft(), closing))
        assertFalse(ClosingLogic.invoiceDraftMatchesRegistered(InvoiceDraft(), closing))
    }

    @Test
    fun invoiceDraftUnreadableFieldsCountAsAChange() {
        val closing = registeredClosing()
        val draft = registeredDraft()
        assertFalse(ClosingLogic.invoiceDraftMatchesRegistered(draft.copy(totalText = "abc"), closing))
        assertFalse(ClosingLogic.invoiceDraftMatchesRegistered(draft.copy(issuedBr = "32/13/2026"), closing))
        assertFalse(ClosingLogic.invoiceDraftMatchesRegistered(draft.copy(dueBr = "99/99/9999"), closing))
    }

    @Test
    fun invoiceDraftBlankDueDateMatchesOnlyAClosingWithoutOne() {
        val noDue = registeredClosing().copy(dueDate = null)
        assertTrue(
            ClosingLogic.invoiceDraftMatchesRegistered(
                registeredDraft().copy(dueBr = ""),
                noDue,
            ),
        )
        assertFalse(
            ClosingLogic.invoiceDraftMatchesRegistered(
                registeredDraft(),
                noDue,
            ),
        )
    }

    @Test
    fun billingClosesInSentWithoutInvoiceOrBelowTheTotal() {
        // H-02: no invoice registered yet.
        assertTrue(ClosingLogic.billingBlocked(detail(state = "SENT", invoiceTotalCents = null, differenceCents = null)))
        // H-01: invoice below the assessed total.
        assertTrue(ClosingLogic.billingBlocked(detail(state = "SENT", invoiceTotalCents = 200_000, differenceCents = -19_000)))
        // Invoice covering the total: the button stays open.
        assertFalse(ClosingLogic.billingBlocked(detail(state = "SENT")))
        assertFalse(ClosingLogic.billingBlocked(detail(state = "SENT", invoiceTotalCents = 240_000, differenceCents = 21_000)))
        // The gate is SENT-only.
        assertFalse(ClosingLogic.billingBlocked(detail(state = "DRAFT", invoiceTotalCents = null, differenceCents = null)))
        assertFalse(ClosingLogic.billingBlocked(null))
    }

    @Test
    fun paymentClosesInBilledWhenTheInvoiceFellBelowTheTotal() {
        // H-03: the invoice was corrected downwards while BILLED.
        val below = detail(invoiceTotalCents = 200_000, differenceCents = -19_000)
        assertTrue(ClosingLogic.paymentBlocked(below))
        assertFalse(ClosingLogic.canRegisterPayment(below))
        assertTrue(ClosingLogic.PAYMENT_BLOCKED_TEXT.startsWith("Pagamento bloqueado: a fatura externa está abaixo do total apurado"))
        // H-05's other half: a BILLED without any invoice cannot be paid either.
        assertFalse(ClosingLogic.canRegisterPayment(detail(invoiceTotalCents = null, differenceCents = null)))
        // Covering invoice: payment stays open.
        assertFalse(ClosingLogic.paymentBlocked(detail()))
        assertTrue(ClosingLogic.canRegisterPayment(detail()))
    }

    @Test
    fun reopenedDraftKeepsItsInvoiceAndWarnsOnDivergence() {
        // H-04: the kept invoice, read against the live total.
        val kept = detail(state = "DRAFT", invoiceTotalCents = 219_000, differenceCents = null)
        assertEquals(
            "O total atual (R$ 2.000,00) difere da fatura registrada (R$ 2.190,00). " +
                "Confira os valores antes de reenviar.",
            ClosingLogic.draftInvoiceDivergenceText(kept, liveTotalCents = 200_000),
        )
        // Same total: the invoice is shown, without the warning.
        assertNull(ClosingLogic.draftInvoiceDivergenceText(kept, liveTotalCents = 219_000))
        // No kept invoice, or not a draft: nothing to warn about.
        assertNull(
            ClosingLogic.draftInvoiceDivergenceText(
                detail(state = "DRAFT", invoiceTotalCents = null, differenceCents = null),
                liveTotalCents = 200_000,
            ),
        )
        assertNull(ClosingLogic.draftInvoiceDivergenceText(detail(state = "SENT"), liveTotalCents = 200_000))
        assertNull(ClosingLogic.draftInvoiceDivergenceText(null, liveTotalCents = 200_000))
    }

    // --- The invoice difference ---------------------------------------------------

    @Test
    fun differenceReadsLikeTheWebPanel() {
        val matches = detail(invoiceTotalCents = 219_000, differenceCents = 0)
        assertEquals(ClosingLogic.DifferenceKind.MATCHES, ClosingLogic.differenceKind(matches))
        assertEquals(
            "Total da fatura confere com o total apurado do mês.",
            ClosingLogic.differenceText(matches),
        )

        val below = detail(invoiceTotalCents = 200_000, differenceCents = -19_000)
        assertEquals(ClosingLogic.DifferenceKind.BELOW, ClosingLogic.differenceKind(below))
        assertEquals(219_000L, ClosingLogic.assessedTotalCents(below))
        val belowText = ClosingLogic.differenceText(below)!!
        assertTrue(belowText.startsWith("Faltam R$ 190,00: fatura externa R$ 2.000,00 · total apurado R$ 2.190,00."))
        assertTrue(belowText.contains("não pode ser marcado como faturado nem pago"))

        val above = detail(invoiceTotalCents = 250_000, differenceCents = 31_000)
        assertEquals(ClosingLogic.DifferenceKind.ABOVE, ClosingLogic.differenceKind(above))
        assertTrue(ClosingLogic.differenceText(above)!!.contains("documento oficial"))

        assertNull(ClosingLogic.differenceKind(detail(invoiceTotalCents = null, differenceCents = null)))
        assertNull(ClosingLogic.differenceText(detail(invoiceTotalCents = null, differenceCents = null)))
    }

    // --- Operator formats ------------------------------------------------------------

    @Test
    fun moneyParsesTheMaskedTextDigitsAsCents() {
        // The app's one money mask (auditoria Android 30/12/2026, H1 sweep):
        // the field's text is the masked form and its digits ARE the cents,
        // exactly like the contract and part fields — typing 178990 lands as
        // "1.789,90" and reads back as R$ 1.789,90, never a hundred times it.
        assertEquals(178_990L, ClosingLogic.parseMoneyBr("1.789,90"))
        assertEquals(0L, ClosingLogic.parseMoneyBr("0,00"))
        assertEquals(5L, ClosingLogic.parseMoneyBr("0,05"))
        assertNull(ClosingLogic.parseMoneyBr(""))
        assertNull(ClosingLogic.parseMoneyBr("abc"))
        assertEquals("1.789,90", ClosingLogic.formatMoneyBr(178_990))
        assertEquals("2.190,00", ClosingLogic.formatMoneyBr(219_000))
        assertEquals("0,05", ClosingLogic.formatMoneyBr(5))
        assertEquals("0,00", ClosingLogic.formatMoneyBr(0))
    }

    @Test
    fun cnpjValidationMatchesTheServerRule() {
        assertTrue(ClosingLogic.validCnpj("11.222.333/0001-81"))
        assertTrue(ClosingLogic.validCnpj("11222333000181"))
        assertFalse(ClosingLogic.validCnpj("11.222.333/0001-82"))
        assertFalse(ClosingLogic.validCnpj("11.111.111/1111-11"))
        assertFalse(ClosingLogic.validCnpj("123"))
        assertEquals("11222333000181", ClosingLogic.normalizeCnpj("11.222.333/0001-81"))
    }

    // --- Forms -------------------------------------------------------------------------

    @Test
    fun invoiceFormValidatesAndBuildsTheServerInput() {
        val draft = InvoiceDraft(number = " NF-100 ", totalText = "2.190,00", issuedBr = "19/12/2026", dueBr = "")
        assertNull(ClosingLogic.invoiceValidationError(draft))
        val input = ClosingLogic.invoiceInput(draft)!!
        assertEquals("NF-100", input.number)
        assertEquals(219_000L, input.totalCents)
        assertEquals("2026-12-19", input.issuedAt)
        assertNull(input.dueDate)

        assertTrue(ClosingLogic.invoiceValidationError(draft.copy(number = " "))!!.contains("número"))
        assertTrue(ClosingLogic.invoiceValidationError(draft.copy(totalText = "x"))!!.contains("total"))
        assertTrue(ClosingLogic.invoiceValidationError(draft.copy(issuedBr = "31/02/2026"))!!.contains("emissão"))
    }

    @Test
    fun paymentFormEnforcesTheExactInvoiceTotalAndTheConfirmations() {
        val closing = detail()
        val draft = PaymentDraft(
            amountText = "2.190,00",
            payerCnpj = "11.222.333/0001-81",
            paidBr = "19/12/2026",
            pixReference = " PIX-ABC-123 ",
        )
        assertNull(ClosingLogic.paymentValidationError(draft, closing))
        val input = ClosingLogic.paymentInput(draft, closing)!!
        assertEquals(219_000L, input.amountCents)
        assertEquals("11222333000181", input.payerCnpj)
        assertEquals("PIX-ABC-123", input.pixReference)
        assertEquals("2026-12-19", input.paidAt)
        assertNull(input.previousPaymentId)

        // The amount must be exactly the invoice total.
        assertTrue(
            ClosingLogic.paymentValidationError(draft.copy(amountText = "2.000,00"), closing)!!
                .contains("exatamente o total da fatura"),
        )
        // A wrong payer CNPJ never leaves the form.
        assertTrue(
            ClosingLogic.paymentValidationError(draft.copy(payerCnpj = "11.222.333/0001-82"), closing)!!
                .contains("CNPJ"),
        )

        // With a payment history, the review confirmation is required and the
        // predecessor id travels with the new payment.
        val withHistory = detail(
            payments = listOf(payment(id = "pay-0", amount = 100_000)),
            previousPaymentId = "pay-0",
        )
        assertTrue(
            ClosingLogic.paymentValidationError(draft, withHistory)!!.contains("histórico"),
        )
        val confirmed = ClosingLogic.paymentInput(draft.copy(historyConfirmed = true), withHistory)!!
        assertEquals("pay-0", confirmed.previousPaymentId)

        // A safe legacy pending payment asks for its own confirmation.
        val pending = payment(id = "pay-pending")
        val withPending = detail(pendingPayment = pending, pendingPaymentId = "pay-pending")
        assertTrue(
            ClosingLogic.paymentValidationError(draft, withPending)!!.contains("legado pendente"),
        )
        assertNull(ClosingLogic.paymentValidationError(draft.copy(pendingConfirmed = true), withPending))
    }

    // --- N-01: the confirmation rows toggle from their label -----------------------------

    @Test
    fun confirmationTogglesGateThePaymentBothWays() {
        // The confirmation rows (box AND label, one toggleable row) drive the
        // draft by copying it with the flipped flag — the exact write the row's
        // onValueChange performs. Toggling on must open the gate and toggling
        // back off must close it again, for both payment confirmations.
        val draft = PaymentDraft(
            amountText = "2.190,00",
            payerCnpj = "11.222.333/0001-81",
            paidBr = "19/12/2026",
            pixReference = "PIX-ABC-123",
        )
        val withHistory = detail(
            payments = listOf(payment(id = "pay-0", amount = 100_000)),
            previousPaymentId = "pay-0",
        )
        val historyOn = draft.copy(historyConfirmed = !draft.historyConfirmed)
        assertNull(ClosingLogic.paymentValidationError(historyOn, withHistory))
        val historyOff = historyOn.copy(historyConfirmed = !historyOn.historyConfirmed)
        assertTrue(
            ClosingLogic.paymentValidationError(historyOff, withHistory)!!.contains("histórico"),
        )

        val pending = payment(id = "pay-pending")
        val withPending = detail(pendingPayment = pending, pendingPaymentId = "pay-pending")
        val pendingOn = draft.copy(pendingConfirmed = !draft.pendingConfirmed)
        assertNull(ClosingLogic.paymentValidationError(pendingOn, withPending))
        val pendingOff = pendingOn.copy(pendingConfirmed = !pendingOn.pendingConfirmed)
        assertTrue(
            ClosingLogic.paymentValidationError(pendingOff, withPending)!!.contains("legado pendente"),
        )
    }

    // --- The uncertain payment -----------------------------------------------------------

    @Test
    fun verificationConfirmsOnlyTheExactPayment() {
        val input = PaymentInputDto(
            amountCents = 219_000, payerCnpj = "11222333000181", pixReference = "PIX-ABC-123",
        )
        val confirmed = ClosingLogic.verifyPayment(detail(payments = listOf(payment())), input)
        assertTrue(confirmed is PaymentVerification.Confirmed)

        // Same reference, another amount: a conflict, never a confirmation.
        val conflict = ClosingLogic.verifyPayment(
            detail(payments = listOf(payment(amount = 200_000))),
            input,
        )
        assertTrue(conflict is PaymentVerification.Conflict)

        // Nothing with that reference: the read proves nothing.
        val absent = ClosingLogic.verifyPayment(detail(payments = emptyList()), input)
        assertEquals(PaymentVerification.Absent, absent)
    }

    // --- Event history ---------------------------------------------------------------------

    @Test
    fun eventsReadInPtBrWithOrigin() {
        val transition = ClosingEventDto(
            action = "TRANSITION", fromState = "DRAFT", toState = "SENT",
            createdAt = "2026-12-19T15:04:05.000Z", actorName = "Ronaldo", clientOrigin = "android",
        )
        assertEquals("Mudança de situação", ClosingLogic.eventLabel(transition))
        assertEquals(
            "Rascunho → Enviado · por Ronaldo · pelo app Android",
            ClosingLogic.eventSubtitle(transition),
        )
        assertEquals("19/12/2026 às 12:04", ClosingLogic.dateTimeLabel(transition.createdAt))

        val reopen = ClosingEventDto(
            action = "REOPEN", fromState = "PAID", toState = "DRAFT",
            reason = "Fatura emitida com o valor errado", createdAt = "2026-12-19",
        )
        assertEquals("Fechamento reaberto", ClosingLogic.eventLabel(reopen))
        assertEquals("19/12/2026", ClosingLogic.dateTimeLabel(reopen.createdAt))
        assertEquals("Fatura registrada", ClosingLogic.eventLabel(
            ClosingEventDto(action = "INVOICE_REGISTERED", createdAt = "2026-12-19"),
        ))
        assertEquals("Manual", ClosingLogic.paymentSourceLabel("MANUAL"))
        assertEquals("Legado com baixa registrada", ClosingLogic.paymentSourceLabel("LEGACY_PAID"))
    }

    @Test
    fun partsGroupUnderTheDayOfTheirVisit() {
        val visits = listOf(
            SummaryVisitRef("e1", "2026-12-02"),
            SummaryVisitRef("e2", "2026-12-09"),
        )
        val parts = listOf(
            SummaryPartItem("p1", "Correia", 8_550, entryId = "e2"),
            SummaryPartItem("p2", "Resistência do forno", 12_000, entryId = "e1"),
            SummaryPartItem("p3", "Peça antiga", 100, entryId = "visita-sumida"),
        )
        val groups = ClosingLogic.partsByVisit(parts, visits)
        // Groups follow the month's visit days; the unresolved part keeps a last, dateless group.
        assertEquals(listOf("2026-12-02", "2026-12-09", null), groups.map { it.date })
        assertEquals(listOf("Resistência do forno"), groups[0].parts.map { it.name })
        assertEquals(listOf("Correia"), groups[1].parts.map { it.name })
        assertEquals(listOf("Peça antiga"), groups[2].parts.map { it.name })
    }

    @Test
    fun partsByVisitKeepsEveryPartAndHandlesEmptyMonths() {
        assertTrue(ClosingLogic.partsByVisit(emptyList(), emptyList()).isEmpty())
        val orphan = listOf(SummaryPartItem("p1", "Correia", 8_550, entryId = "e1"))
        val groups = ClosingLogic.partsByVisit(orphan, emptyList())
        assertEquals(1, groups.size)
        assertNull(groups[0].date)
        assertEquals(orphan, groups[0].parts)
    }
}
