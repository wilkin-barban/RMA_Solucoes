package com.rmasolucoes.app.data.closings

import com.rmasolucoes.app.core.network.ClosingDetailDto
import com.rmasolucoes.app.data.entries.EntryFormLogic
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The no-change rule against the closing detail EXACTLY as the real API
 * returns it (captured from the disposable backend, 26/12/2026): plain ISO
 * dates, and the due date the server derived from the issue date plus the
 * contract's payment term because the operator left it blank.
 *
 * The draft is built with the same formatting ClosingsViewModel.openInvoiceForm
 * applies when it preloads «Corrigir fatura», so the whole chain — wire shape,
 * preload formatting, comparison — is covered, not just the comparison fed
 * with hand-written strings. (The live report that opened this regression
 * turned out to be a battery artifact: the UI dump was read on the button's
 * label node, whose `enabled` is always true; the button node itself rested
 * disabled, as these tests pin down at the logic level.)
 */
class ClosingInvoiceRealPayloadTest {

    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
    }

    private val realDetailJson = """
        {
          "id": "2877c206-5bdc-4f4c-80bc-070c45c7807d",
          "contractId": "contrato-mercado",
          "month": "2026-12",
          "state": "SENT",
          "invoiceNumber": "9001",
          "invoiceTotalCents": 164000,
          "invoiceIssuedAt": "2026-12-26",
          "dueDate": "2027-01-25",
          "differenceCents": 0,
          "matchesTotal": true,
          "payments": [],
          "events": []
        }
    """.trimIndent()

    private fun realClosing(): ClosingDetailDto = json.decodeFromString(realDetailJson)

    /** The draft exactly as openInvoiceForm preloads it from a registered invoice. */
    private fun preloadedDraft(closing: ClosingDetailDto): InvoiceDraft = InvoiceDraft(
        number = closing.invoiceNumber ?: "",
        totalText = closing.invoiceTotalCents?.let { ClosingLogic.formatMoneyBr(it) } ?: "",
        issuedBr = closing.invoiceIssuedAt?.let { EntryFormLogic.formatDateBr(it) } ?: "",
        dueBr = closing.dueDate?.let { EntryFormLogic.formatDateBr(it) } ?: "",
    )

    @Test
    fun realPayloadDecodesWithTheRegisteredInvoice() {
        val closing = realClosing()
        assertEquals("9001", closing.invoiceNumber)
        assertEquals(164000L, closing.invoiceTotalCents)
        assertEquals("2026-12-26", closing.invoiceIssuedAt)
        assertEquals("2027-01-25", closing.dueDate)
    }

    @Test
    fun preloadedDraftMatchesTheRealRegisteredInvoice() {
        val closing = realClosing()
        val draft = preloadedDraft(closing)
        assertEquals(
            InvoiceDraft(
                number = "9001",
                totalText = "1.640,00",
                issuedBr = "26/12/2026",
                dueBr = "25/01/2027",
            ),
            draft,
        )
        assertTrue(ClosingLogic.invoiceDraftMatchesRegistered(draft, closing))
    }

    @Test
    fun firstRealChangeBreaksTheMatchAndUndoingItRestoresIt() {
        val closing = realClosing()
        val draft = preloadedDraft(closing)
        assertFalse(ClosingLogic.invoiceDraftMatchesRegistered(draft.copy(number = "9002"), closing))
        assertFalse(ClosingLogic.invoiceDraftMatchesRegistered(draft.copy(totalText = "1.641,00"), closing))
        assertFalse(ClosingLogic.invoiceDraftMatchesRegistered(draft.copy(issuedBr = "27/12/2026"), closing))
        assertFalse(ClosingLogic.invoiceDraftMatchesRegistered(draft.copy(dueBr = "24/01/2027"), closing))
        // Undoing the edit returns to the preloaded draft, which matches again:
        // the button rests once more without any save in between.
        assertTrue(ClosingLogic.invoiceDraftMatchesRegistered(draft, closing))
    }
}
