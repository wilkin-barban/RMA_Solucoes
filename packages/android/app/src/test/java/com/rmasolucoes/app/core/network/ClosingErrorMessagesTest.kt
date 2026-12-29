package com.rmasolucoes.app.core.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ClosingErrorMessagesTest {

    @Test
    fun theInvoiceBelowTotalQuotesTheServersNumbers() {
        val body = ClosingErrorBody(
            error = "invoice_below_calculated_total",
            invoiceTotalCents = 200_000,
            frozenTotalCents = 219_000,
            differenceCents = -19_000,
            missingCents = 19_000,
            message = "server text",
        )
        val text = ClosingErrorMessages.forError(body)
        assertTrue(text.startsWith("Faltam R$ 190,00: fatura externa R$ 2.000,00 · total apurado R$ 2.190,00."))
        assertTrue(text.contains("Nenhuma alteração foi feita"))

        val alert = ClosingAlerts.alert(ClosingApiException(409, body))
        assertEquals("Falta valor na fatura", alert.title)
        assertTrue(alert.body.contains("Faltam R$ 190,00"))
        assertEquals(text, alert.detail)
    }

    @Test
    fun thePaymentGatesReadWithTheirExpectedValues() {
        val mismatch = ClosingErrorMessages.forError(
            ClosingErrorBody(
                error = "payer_cnpj_mismatch",
                expectedCnpj = "11222333000181",
                providedCnpj = "99888777000155",
            ),
        )
        assertTrue(mismatch.contains("11.222.333/0001-81"))
        assertTrue(mismatch.contains("99.888.777/0001-55"))

        val amount = ClosingErrorMessages.forError(
            ClosingErrorBody(
                error = "payment_amount_mismatch",
                expectedCents = 219_000,
                providedCents = 200_000,
            ),
        )
        assertTrue(amount.contains("R$ 2.000,00"))
        assertTrue(amount.contains("R$ 2.190,00"))

        assertTrue(
            ClosingErrorMessages.forError(ClosingErrorBody(error = "pix_reference_reused"))
                .contains("já foi usada em outro pagamento"),
        )
        assertTrue(
            ClosingErrorMessages.forError(ClosingErrorBody(error = "closing_not_frozen"))
                .contains("Envie para conferência"),
        )
        assertTrue(
            ClosingErrorMessages.forError(
                ClosingErrorBody(error = "paid_closing_immutable", message = "A fatura de um fechamento pago não pode ser alterada. Reabra o fechamento para corrigir a fatura."),
            ).contains("Reabra o fechamento"),
        )
    }

    @Test
    fun alertsHaveShortTitlesPerGate() {
        fun title(code: String) = ClosingAlerts.alert(ClosingApiException(409, ClosingErrorBody(error = code))).title
        assertEquals("CNPJ do pagador diferente", title("payer_cnpj_mismatch"))
        assertEquals("Valor diferente da fatura", title("payment_amount_mismatch"))
        assertEquals("Referência PIX já usada", title("pix_reference_reused"))
        assertEquals("Confirme o histórico", title("repayment_confirmation_required"))
        assertEquals("Fechamento em rascunho", title("closing_not_frozen"))
        assertEquals("Fechamento já pago", title("paid_closing_immutable"))
        assertEquals("Ação não permitida agora", title("invalid_transition"))
    }

    @Test
    fun cnpjFormattingMasksFourteenCharacters() {
        assertEquals("11.222.333/0001-81", ClosingErrorMessages.formatCnpj("11222333000181"))
        assertEquals("11.222.333/0001-81", ClosingErrorMessages.formatCnpj("11.222.333/0001-81"))
        assertEquals("123", ClosingErrorMessages.formatCnpj("123"))
    }

    @Test
    fun thePixReferenceLabelNeverDuplicatesThePrefix() {
        // Santa Clara (29/12): a reference typed with its prefix painted «PIXPIX…».
        assertEquals("PIX20260801", ClosingErrorMessages.pixReferenceLabel("PIX20260801"))
        assertEquals("pix20260801", ClosingErrorMessages.pixReferenceLabel("pix20260801"))
        assertEquals("PIX 20260801", ClosingErrorMessages.pixReferenceLabel("20260801"))
        assertEquals("PIX ABC123", ClosingErrorMessages.pixReferenceLabel("  ABC123  "))
    }

    @Test
    fun gatesPointToTheAndroidRoutesNotTheWeb() {
        val term = ClosingErrorMessages.forError(ClosingErrorBody(error = "invalid_payment_term"))
        assertTrue(term.contains("Clientes › Contrato › Editar"))
        assertTrue(!term.contains("na web"))
        val cnpj = ClosingAlerts.alert(
            ClosingApiException(409, ClosingErrorBody(error = "client_cnpj_required")),
        )
        assertTrue(cnpj.body.contains("Clientes › Editar cliente"))
        assertTrue(!cnpj.body.contains("na web"))
    }
}
