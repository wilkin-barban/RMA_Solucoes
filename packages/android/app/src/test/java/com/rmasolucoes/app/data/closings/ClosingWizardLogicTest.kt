package com.rmasolucoes.app.data.closings

import com.rmasolucoes.app.core.network.ClosingDetailDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The closing wizard's next action (organization remediation,
 * 21/12/2026): the web ClosingWizard's reading — create the draft,
 * advance the one transition, register the payment, or nothing — and
 * its billing block while the external invoice is below the assessed
 * total.
 */
class ClosingWizardLogicTest {

    private fun detail(
        state: String,
        invoiceTotalCents: Long? = null,
        differenceCents: Long? = null,
    ) = ClosingDetailDto(
        id = "fech-1",
        contractId = "ct-1",
        month = "2026-12",
        state = state,
        invoiceNumber = if (invoiceTotalCents != null) "NF-100" else null,
        invoiceTotalCents = invoiceTotalCents,
        differenceCents = differenceCents,
        payments = emptyList(),
        previousPaymentId = null,
        paymentHistoryStatus = "ok",
        pendingPaymentId = null,
        pendingPayment = null,
    )

    @Test
    fun `no closing means create the draft`() {
        assertEquals(
            ClosingLogic.WizardNextAction.CREATE_DRAFT,
            ClosingLogic.wizardNextAction(null),
        )
    }

    @Test
    fun `draft and sent advance the transition`() {
        assertEquals(
            ClosingLogic.WizardNextAction.TRANSITION,
            ClosingLogic.wizardNextAction(detail("DRAFT")),
        )
        assertEquals(
            ClosingLogic.WizardNextAction.TRANSITION,
            ClosingLogic.wizardNextAction(detail("SENT")),
        )
    }

    @Test
    fun `billed registers the payment and paid offers nothing`() {
        assertEquals(
            ClosingLogic.WizardNextAction.REGISTER_PAYMENT,
            ClosingLogic.wizardNextAction(detail("BILLED")),
        )
        assertEquals(
            ClosingLogic.WizardNextAction.NONE,
            ClosingLogic.wizardNextAction(detail("PAID")),
        )
    }

    @Test
    fun `billing is blocked for a sent closing whose invoice is below the total`() {
        assertTrue(ClosingWizardLogicHolder.blocked(detail("SENT", invoiceTotalCents = 100_000, differenceCents = -50_000)))
        assertFalse(ClosingWizardLogicHolder.blocked(detail("SENT", invoiceTotalCents = 150_000, differenceCents = 0)))
        assertFalse(ClosingWizardLogicHolder.blocked(detail("SENT", invoiceTotalCents = 200_000, differenceCents = 50_000)))
        assertFalse(ClosingWizardLogicHolder.blocked(detail("DRAFT", invoiceTotalCents = 100_000, differenceCents = -50_000)))
        assertFalse(ClosingWizardLogicHolder.blocked(null))
    }

    @Test
    fun `billing is also blocked for a sent closing with no invoice at all (H-02)`() {
        assertTrue(ClosingWizardLogicHolder.blocked(detail("SENT")))
        assertEquals(
            "Registre a fatura externa antes de marcar como faturado.",
            ClosingLogic.billingBlockReason(detail("SENT")),
        )
        assertEquals(
            "A fatura externa está abaixo do total apurado. Corrija a fatura para poder marcar como faturado.",
            ClosingLogic.billingBlockReason(detail("SENT", invoiceTotalCents = 100_000, differenceCents = -50_000)),
        )
        assertNull(ClosingLogic.billingBlockReason(detail("SENT", invoiceTotalCents = 150_000, differenceCents = 0)))
    }

    @Test
    fun `the wizard payment action closes without an invoice or below the total (H-03, H-05)`() {
        // Legacy BILLED without an invoice: step 3 shows the blocked text.
        assertTrue(ClosingLogic.wizardPaymentBlocked(detail("BILLED")))
        assertFalse(ClosingLogic.wizardPaymentBlocked(detail("BILLED", invoiceTotalCents = 150_000, differenceCents = 0)))
        assertFalse(ClosingLogic.wizardPaymentBlocked(detail("SENT")))
        // BILLED whose invoice fell below the total: no payment form.
        assertTrue(ClosingLogic.paymentBlocked(detail("BILLED", invoiceTotalCents = 100_000, differenceCents = -50_000)))
        assertFalse(ClosingLogic.canRegisterPayment(detail("BILLED", invoiceTotalCents = 100_000, differenceCents = -50_000)))
        assertFalse(ClosingLogic.canRegisterPayment(detail("BILLED")))
        assertTrue(ClosingLogic.canRegisterPayment(detail("BILLED", invoiceTotalCents = 150_000, differenceCents = 0)))
    }

    /** Small holder so the assertions read on one line each. */
    private object ClosingWizardLogicHolder {
        fun blocked(detail: ClosingDetailDto?): Boolean = ClosingLogic.wizardBillingBlocked(detail)
    }
}
