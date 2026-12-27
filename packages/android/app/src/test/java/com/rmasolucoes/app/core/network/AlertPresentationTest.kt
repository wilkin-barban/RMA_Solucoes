package com.rmasolucoes.app.core.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AlertPresentationTest {

    private val serverDetail =
        "Não há vigência de tarifas para 2025-12-01; cadastre uma vigência que cubra a data da visita e tente novamente."

    @Test
    fun previewMissingScheduleIsShortWithTheFullTextKeptAsDetail() {
        val alert = EntryAlerts.previewAlert("missing_rate_schedule", null, serverDetail, "BILLED")
        assertEquals("Sem vigência de tarifas", alert.title)
        assertTrue(alert.body.contains("01/12/2025"))
        assertTrue(alert.body.contains("não será salvo"))
        // The visible body is a summary; the server's whole sentence survives
        // verbatim behind «Ver detalhes».
        assertTrue(alert.body.length < 130)
        assertTrue(alert.detail!!.contains(serverDetail))
        assertTrue(alert.detail!!.contains("O lançamento não será salvo enquanto a data não tiver vigência."))
    }

    @Test
    fun saveMissingScheduleReplacesThePreviewReading() {
        val alert = EntryAlerts.saveAlert("missing_rate_schedule", null, serverDetail)
        assertEquals("Sem vigência de tarifas", alert.title)
        assertTrue(alert.body.startsWith("O lançamento não foi salvo"))
        assertTrue(alert.body.contains("01/12/2025"))
        assertTrue(alert.detail!!.startsWith("O lançamento não foi salvo. O cálculo não foi concluído."))
    }

    @Test
    fun formShowsOneAlertAndTheSaveWinsOverThePreview() {
        val preview = EntryAlerts.previewAlert("missing_rate_schedule", null, serverDetail, "BILLED")
        val save = EntryAlerts.saveAlert("missing_rate_schedule", null, serverDetail)
        // Same cause, same title: the form renders a single card, the save's.
        assertEquals(preview.title, save.title)
        assertEquals(save, AlertPresentation.formAlert(save, preview))
        assertEquals(preview, AlertPresentation.formAlert(null, preview))
        assertNull(AlertPresentation.formAlert(null, null))
    }

    @Test
    fun unbilledPreviewDoesNotClaimTheSaveIsBlocked() {
        val alert = EntryAlerts.previewAlert("missing_rate_schedule", null, serverDetail, "UNBILLED_SERVICE")
        assertTrue(!alert.body.contains("não será salvo"))
    }

    @Test
    fun otherCodesGetShortBodiesAndKeepTheCatalogueDetail() {
        val closed = EntryAlerts.alert("closed_month_immutable")
        assertEquals("Mês fechado", closed.title)
        assertEquals("Este mês está fechado e não permite alterar lançamentos.", closed.body)
        assertTrue(closed.detail!!.contains("Nenhuma alteração foi realizada"))

        val parts = EntryAlerts.alert("entry_has_parts")
        assertEquals("Há peças vinculadas", parts.title)
        assertTrue(parts.body.length < 100)
        assertTrue(parts.detail!!.contains("Abra Peças neste lançamento"))

        val attachments = EntryAlerts.alert("entry_has_attachments")
        assertEquals("Há anexos vinculados", attachments.title)
        assertTrue(attachments.body.length < 100)
        assertTrue(attachments.detail!!.contains("Abra Anexos neste lançamento"))

        val quota = EntryAlerts.alert(
            "quota_shift_requires_rate",
            "A visita de 10/12/2026 passaria a ser excedente e não há vigência que cubra essa data.",
            null,
        )
        assertEquals("Outra visita ficaria sem vigência", quota.title)
        assertTrue(quota.body.contains("10/12/2026"))

        val duplicate = EntryAlerts.alert(
            "duplicate_visit",
            "Já existe uma visita com a mesma data, o mesmo horário e o mesmo tipo: 14/09/2026, das 09:00 às 10:00.",
            null,
        )
        assertEquals("Visita repetida", duplicate.title)
        assertTrue(duplicate.body.contains("14/09/2026"))
    }

    @Test
    fun shortCatalogueMessagesNeedNoDetail() {
        val alert = EntryAlerts.alert("duplicate_equipment")
        assertEquals("Equipamento repetido", alert.title)
        assertNull(alert.detail)
    }

    @Test
    fun fromMessageSplitsLongTextAndRecognizesTheKnownShapes() {
        val long = EntryAlerts.alert("entry_has_parts")
        val fromRow = AlertPresentation.fromMessage(long.detail!!, title = "Erro no cálculo")
        assertTrue(fromRow.body.length <= 131)
        assertEquals(long.detail, fromRow.detail)

        val rowError = AlertPresentation.fromMessage(
            "O cálculo não foi concluído. Não há vigência de tarifas para 2025-12-10; cadastre uma vigência que cubra a data da visita e tente novamente.",
            title = "Erro no cálculo",
        )
        assertEquals("Sem vigência de tarifas", rowError.title)
        assertTrue(rowError.body.contains("10/12/2025"))

        val offline = AlertPresentation.fromMessage(AuthErrorMessages.NETWORK)
        assertEquals("Sem conexão", offline.title)
        assertNull(offline.detail)

        val unknown = AlertPresentation.fromMessage(AuthErrorMessages.UNKNOWN)
        assertEquals("Não foi possível concluir", unknown.title)
        assertNull(unknown.detail)

        val short = AlertPresentation.fromMessage("E-mail ou senha incorretos. Confira os dados e tente novamente.", title = "Não foi possível entrar")
        assertEquals("Não foi possível entrar", short.title)
        assertNull(short.detail)
    }
}
