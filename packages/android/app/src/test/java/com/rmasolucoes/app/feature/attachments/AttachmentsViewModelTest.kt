package com.rmasolucoes.app.feature.attachments

import androidx.lifecycle.SavedStateHandle
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.EntriesGateway
import com.rmasolucoes.app.core.network.EntryApiException
import com.rmasolucoes.app.core.network.EntryAttachmentDto
import com.rmasolucoes.app.core.network.EntryCalculationDto
import com.rmasolucoes.app.core.network.EntryDto
import com.rmasolucoes.app.core.network.EntryInputDto
import com.rmasolucoes.app.core.network.EntrySaveResultDto
import com.rmasolucoes.app.core.network.EquipmentDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.data.entries.AttachmentsRepository
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.IOException

/**
 * Anexos screen behaviour (auditoria Android 2026-12, Fase 6): the list is
 * the server's, an upload lands and is re-read, a delete removes, and the
 * month-freeze refusal (`closing_closed`) reaches the operator as its own
 * reason — never as a generic failure — on both writes.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class AttachmentsViewModelTest {

    private val dispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    private class FakeStore : SessionStore {
        var saved: StoredSession? = null
        override suspend fun load(): StoredSession? = saved
        override suspend fun save(session: StoredSession) { saved = session }
        override suspend fun clear() { saved = null }
        override suspend fun hasSession(): Boolean = saved != null
    }

    private class FakeAuthGateway : AuthGateway {
        override suspend fun login(email: String, password: String, deviceName: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun loginMfa(mfaToken: String, code: String, deviceName: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun loginRecovery(mfaToken: String, code: String, deviceName: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun refresh(refreshToken: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun logout(refreshToken: String) {}
        override suspend fun me(accessToken: String): MeDto =
            MeDto(id = "u1", name = "Ronaldo Mendes", email = "op@example.com", mfaEnabled = false)
    }

    private fun sessionManager(): SessionManager {
        val store = FakeStore().apply {
            saved = StoredSession(
                accessToken = "access", refreshToken = "refresh",
                accessExpiresAtEpochSec = Long.MAX_VALUE / 2,
                userId = "u1", userName = "Ronaldo Mendes", userEmail = "op@example.com",
                mfaEnabled = false, sessionExpiresAt = null,
            )
        }
        return SessionManager(FakeAuthGateway(), store, "Emulator")
    }

    private class FakeEntriesGateway : EntriesGateway {
        var stored: MutableList<EntryAttachmentDto> = mutableListOf()
        var loadFailure: Exception? = null
        var uploadFailure: Exception? = null
        var deleteFailure: Exception? = null
        val uploads = mutableListOf<ByteArray>()

        override suspend fun entries(accessToken: String, contractId: String, month: String): List<EntryDto> =
            throw UnsupportedOperationException()

        override suspend fun calculation(accessToken: String, entryId: String): EntryCalculationDto =
            throw UnsupportedOperationException()

        override suspend fun preview(accessToken: String, input: EntryInputDto): EntryCalculationDto =
            throw UnsupportedOperationException()

        override suspend fun create(accessToken: String, input: EntryInputDto): EntrySaveResultDto =
            throw UnsupportedOperationException()

        override suspend fun update(accessToken: String, entryId: String, input: EntryInputDto): EntrySaveResultDto =
            throw UnsupportedOperationException()

        override suspend fun delete(accessToken: String, entryId: String) =
            throw UnsupportedOperationException()

        override suspend fun equipments(accessToken: String, clientId: String): List<EquipmentDto> =
            throw UnsupportedOperationException()

        override suspend fun entry(accessToken: String, entryId: String): EntryDto {
            loadFailure?.let { throw it }
            return EntryDto(
                id = entryId, clientUuid = "c-1", contractId = "ct-1",
                date = "2026-12-10", attendance = "BILLED", attachments = stored.toList(),
            )
        }

        override suspend fun uploadAttachment(accessToken: String, entryId: String, bytes: ByteArray): EntryAttachmentDto {
            uploadFailure?.let { throw it }
            uploads += bytes
            val created = EntryAttachmentDto("att-${stored.size + 1}", "anexo.jpg", "image/jpeg")
            stored += created
            return created
        }

        override suspend fun attachmentBytes(accessToken: String, entryId: String, attachmentId: String): ByteArray =
            byteArrayOf(5, 5)

        override suspend fun deleteAttachment(accessToken: String, entryId: String, attachmentId: String) {
            deleteFailure?.let { throw it }
            stored.removeAll { it.id == attachmentId }
        }
    }

    private fun viewModel(
        gateway: FakeEntriesGateway,
        monthClosed: Boolean = false,
        readOnly: Boolean = false,
    ): AttachmentsViewModel {
        val repository = AttachmentsRepository(gateway, sessionManager())
        return AttachmentsViewModel(
            repository,
            SavedStateHandle(
                mapOf(
                    "entryId" to "e-1",
                    "entryDate" to "2026-12-10",
                    "monthClosed" to monthClosed,
                    "readOnly" to readOnly,
                ),
            ),
        )
    }

    private fun attachment(id: String) = EntryAttachmentDto(id, "$id.jpg", "image/jpeg")

    @Test
    fun `load shows the server attachments`() = runTest(dispatcher) {
        val gateway = FakeEntriesGateway().apply { stored = mutableListOf(attachment("a-1"), attachment("a-2")) }
        val vm = viewModel(gateway)
        vm.load()
        advanceUntilIdle()
        val state = vm.uiState.value
        assertFalse(state.isLoading)
        assertNull(state.errorMessage)
        assertEquals(listOf("a-1", "a-2"), state.attachments.map { it.id })
    }

    @Test
    fun `a network failure on load shows the network message`() = runTest(dispatcher) {
        val gateway = FakeEntriesGateway().apply { loadFailure = NetworkException(IOException("offline")) }
        val vm = viewModel(gateway)
        vm.load()
        advanceUntilIdle()
        assertEquals(AuthErrorMessages.NETWORK, vm.uiState.value.errorMessage)
    }

    @Test
    fun `an upload lands, is re-read and is noticed`() = runTest(dispatcher) {
        val gateway = FakeEntriesGateway().apply { stored = mutableListOf(attachment("a-1")) }
        val vm = viewModel(gateway)
        vm.load()
        advanceUntilIdle()
        vm.onPhotoReady(byteArrayOf(1, 2, 3))
        advanceUntilIdle()
        val state = vm.uiState.value
        assertFalse(state.isUploading)
        assertEquals("Anexo adicionado.", state.notice)
        assertEquals(listOf("a-1", "att-2"), state.attachments.map { it.id })
        assertTrue(gateway.uploads.single().contentEquals(byteArrayOf(1, 2, 3)))
    }

    @Test
    fun `an upload refused by the closed month surfaces the closing reason`() = runTest(dispatcher) {
        val gateway = FakeEntriesGateway().apply {
            stored = mutableListOf(attachment("a-1"))
            uploadFailure = EntryApiException(409, "closing_closed", null, null)
        }
        val vm = viewModel(gateway)
        vm.load()
        advanceUntilIdle()
        vm.onPhotoReady(byteArrayOf(1))
        advanceUntilIdle()
        val state = vm.uiState.value
        assertFalse(state.isUploading)
        assertNull(state.notice)
        assertEquals(
            "O mês não está em rascunho. Reabra o fechamento para adicionar ou excluir anexos deste lançamento.",
            state.actionError,
        )
        assertEquals(listOf("a-1"), state.attachments.map { it.id })
    }

    @Test
    fun `a delete removes the attachment and is noticed`() = runTest(dispatcher) {
        val gateway = FakeEntriesGateway().apply { stored = mutableListOf(attachment("a-1"), attachment("a-2")) }
        val vm = viewModel(gateway)
        vm.load()
        advanceUntilIdle()
        vm.requestDelete(attachment("a-1"))
        assertEquals("a-1", vm.uiState.value.pendingDelete?.id)
        vm.confirmDelete()
        advanceUntilIdle()
        val state = vm.uiState.value
        assertEquals("Anexo excluído.", state.notice)
        assertEquals(listOf("a-2"), state.attachments.map { it.id })
    }

    @Test
    fun `a delete refused by the closed month surfaces the closing reason and keeps the file`() = runTest(dispatcher) {
        val gateway = FakeEntriesGateway().apply {
            stored = mutableListOf(attachment("a-1"))
            deleteFailure = EntryApiException(409, "closing_closed", null, null)
        }
        val vm = viewModel(gateway)
        vm.load()
        advanceUntilIdle()
        vm.requestDelete(attachment("a-1"))
        vm.confirmDelete()
        advanceUntilIdle()
        val state = vm.uiState.value
        assertNull(state.notice)
        assertTrue(state.actionError!!.contains("não está em rascunho"))
        assertEquals(listOf("a-1"), state.attachments.map { it.id })
    }

    @Test
    fun `a closed month or a read-only opening offers no write`() = runTest(dispatcher) {
        val gateway = FakeEntriesGateway().apply { stored = mutableListOf(attachment("a-1")) }
        val closed = viewModel(gateway, monthClosed = true)
        assertFalse(closed.writable())
        closed.onPhotoReady(byteArrayOf(1))
        closed.requestDelete(attachment("a-1"))
        advanceUntilIdle()
        assertTrue(gateway.uploads.isEmpty())
        assertNull(closed.uiState.value.pendingDelete)

        val readOnly = viewModel(gateway, readOnly = true)
        assertFalse(readOnly.writable())
    }
}
