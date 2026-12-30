package com.rmasolucoes.app.core.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class EntryErrorMessagesTest {

    @Test
    fun missingScheduleQuotesTheServerDetail() {
        val message = EntryErrorMessages.forError(
            "missing_rate_schedule", null,
            "Não há vigência de tarifas para 2025-12-10; cadastre uma vigência que cubra a data da visita e tente novamente.",
        )
        assertEquals(
            "O cálculo não foi concluído. Não há vigência de tarifas para 2025-12-10; cadastre uma vigência que cubra a data da visita e tente novamente.",
            message,
        )
    }

    @Test
    fun previewNamesTheBlockOnlyForChargedVisits() {
        val charged = EntryErrorMessages.forPreview("missing_rate_schedule", null, null, "BILLED")
        assertTrue(charged.endsWith("O lançamento não será salvo enquanto a data não tiver vigência."))
        val unbilled = EntryErrorMessages.forPreview("missing_rate_schedule", null, null, "UNBILLED_SERVICE")
        assertTrue(!unbilled.contains("não será salvo"))
    }

    @Test
    fun saveStatesThatNothingWasSaved() {
        val message = EntryErrorMessages.forSave("missing_rate_schedule", null, null)
        assertTrue(message.startsWith("O lançamento não foi salvo. O cálculo não foi concluído"))
        val other = EntryErrorMessages.forSave("closed_month_immutable", null, null)
        assertTrue(!other.startsWith("O lançamento não foi salvo."))
        assertTrue(other.contains("mês está fechado"))
    }

    @Test
    fun deleteBlockerAndQuotaShiftReadActionably() {
        assertTrue(EntryErrorMessages.forError("entry_has_parts").contains("peças vinculadas"))
        assertTrue(EntryErrorMessages.forError("entry_has_attachments").contains("anexos vinculados"))
        val quota = EntryErrorMessages.forError(
            "quota_shift_requires_rate",
            "A visita de 10/12/2026 passaria a ser excedente e não há vigência que cubra essa data.",
            null,
        )
        assertTrue(quota.contains("10/12/2026"))
    }

    @Test
    fun duplicateVisitQuotesTheServerMessageAndNamesTheVisit() {
        val message = EntryErrorMessages.forError(
            "duplicate_visit",
            "Já existe uma visita com a mesma data, o mesmo horário e o mesmo tipo: 14/09/2026, das 09:00 às 10:00.",
            null,
        )
        assertTrue(message.contains("14/09/2026"))
        assertTrue(message.contains("09:00"))
        val fallback = EntryErrorMessages.forError("duplicate_visit")
        assertTrue(fallback.contains("mesma data, o mesmo horário e o mesmo tipo"))
    }

    @Test
    fun attachmentRefusalsReadAsTheirOwnReasons() {
        // The month freeze on attachment writes (backend PR #127): the
        // operator reads the reopen instruction, never a generic failure.
        val closed = EntryErrorMessages.forError("closing_closed")
        assertEquals(
            "O mês não está em rascunho. Reabra o fechamento para adicionar ou excluir anexos deste lançamento.",
            closed,
        )
        assertTrue(
            EntryErrorMessages.forError("unsupported_media_type")
                .contains("imagem JPEG ou PNG"),
        )
        assertTrue(
            EntryErrorMessages.forError("file_required")
                .contains("Nenhum arquivo foi enviado"),
        )
    }

    @Test
    fun unknownCodesFallBackToTheSharedCatalogue() {
        assertEquals(AuthErrorMessages.UNKNOWN, EntryErrorMessages.forError("something_new"))
        assertEquals(
            "Confira os campos informados e tente novamente.",
            EntryErrorMessages.forError("invalid_request"),
        )
    }

    @Test
    fun fallbacksPointToTheAndroidVigenciasRoute() {
        val missing = EntryErrorMessages.forError("missing_rate_schedule")
        assertTrue(missing.contains("Clientes › Contrato › Vigências"))
        assertTrue(!missing.contains("Parâmetros"))
        val quota = EntryErrorMessages.forError("quota_shift_requires_rate")
        assertTrue(quota.contains("Clientes › Contrato › Vigências"))
        assertTrue(!quota.contains("Parâmetros"))
        assertTrue(!quota.contains("Histórico de tarifas"))
    }

    @Test
    fun crossClientContractMoveAndUnlinkedEquipmentReadActionably() {
        assertTrue(EntryErrorMessages.forError("contract_client_mismatch").contains("outro cliente"))
        assertTrue(EntryErrorMessages.forError("equipment_not_linked").contains("vinculado a este lançamento"))
    }
}
