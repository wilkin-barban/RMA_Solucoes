package com.rmasolucoes.app.ui.components

import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.ContractAlerts
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Pins the emergent-errors remediation (25/12/2026): the dialog reads the
 * exact same [AlertContent] as the card — same title, same body, and the
 * server detail offered under the same rule ([AlertContent.visibleDetail]
 * is the one function both presentations call). If a future change makes
 * the window read anything else, this test is the tripwire.
 */
class AppAlertDialogTest {

    @Test
    fun `the one button is Entendi, like the Historico share error`() {
        assertEquals("Entendi", AppAlertDialogSpec.CONFIRM_LABEL)
    }

    @Test
    fun `the detail toggle speaks like the card`() {
        assertEquals("Ver detalhes", AppAlertDialogSpec.SHOW_DETAIL_LABEL)
        assertEquals("Ocultar detalhes", AppAlertDialogSpec.HIDE_DETAIL_LABEL)
    }

    @Test
    fun `the icon sits in a 40 dp circle with a 22 dp glyph, as in the mockup`() {
        assertEquals(40.dp, AppAlertDialogSpec.iconContainerSize)
        assertEquals(22.dp, AppAlertDialogSpec.iconSize)
    }

    @Test
    fun `no detail means no toggle`() {
        assertNull(AlertContent(title = "Título", body = "Corpo.").visibleDetail())
    }

    @Test
    fun `a blank detail is not offered`() {
        assertNull(AlertContent(title = "Título", body = "Corpo.", detail = "   ").visibleDetail())
    }

    @Test
    fun `a detail that only repeats the body is not offered`() {
        val alert = AlertContent(title = "Título", body = "Corpo.", detail = "Corpo.")
        assertNull(alert.visibleDetail())
    }

    @Test
    fun `a detail that adds over the body is offered verbatim`() {
        val alert = AlertContent(
            title = "Título",
            body = "Corpo curto.",
            detail = "Texto completo do servidor, com o motivo exato.",
        )
        assertEquals("Texto completo do servidor, com o motivo exato.", alert.visibleDetail())
    }

    @Test
    fun `the vigencia refusal of the approved mockup reads the same in the window`() {
        val serverMessage = "duplicate_effective_from: já existe vigência em 2026-12-01"
        val alert = ContractAlerts.alert("duplicate_effective_from", serverMessage)
        assertEquals("A vigência não foi salva", alert.title)
        assertEquals(
            "A vigência não foi salva porque já existe outra com esta data de início. " +
                "Escolha outra data ou edite a vigência existente.",
            alert.body,
        )
        assertEquals(serverMessage, alert.visibleDetail())
    }

    @Test
    fun `an offline refusal carries no detail to offer`() {
        assertNull(ContractAlerts.offline().visibleDetail())
    }

    @Test
    fun `the Conta saved notice reads the same in the window`() {
        // The transient notice of Conta and Parâmetros became a window
        // too, by Wilkin's call (25/12/2026). It is built exactly as
        // the card built it — «Pronto» over the ViewModel's own words —
        // so the window reads the same text the card read.
        val alert = AlertPresentation.fromMessage("Seus dados foram atualizados.", title = "Pronto")
        assertEquals("Pronto", alert.title)
        assertEquals("Seus dados foram atualizados.", alert.body)
        assertNull(alert.visibleDetail())
    }

    @Test
    fun `a two sentence notice keeps both sentences in the body`() {
        // Conta's recovery-codes notice: short enough to read whole in
        // the window's body, with nothing parked behind «Ver detalhes».
        val full = "Códigos de recuperação confirmados. Os códigos anteriores não valem mais."
        val alert = AlertPresentation.fromMessage(full, title = "Pronto")
        assertEquals("Pronto", alert.title)
        assertEquals(full, alert.body)
        assertNull(alert.visibleDetail())
    }

    @Test
    fun `the Parametros saved notice reads the same in the window`() {
        val alert = AlertPresentation.fromMessage("Feriado registrado.", title = "Pronto")
        assertEquals("Pronto", alert.title)
        assertEquals("Feriado registrado.", alert.body)
        assertNull(alert.visibleDetail())
    }
}
