package com.rmasolucoes.app.data.entries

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
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AttachmentsRepositoryTest {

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
        var failure: Exception? = null
        var stored: List<EntryAttachmentDto> = emptyList()
        val uploads = mutableListOf<ByteArray>()
        val deletes = mutableListOf<String>()
        var bytesResult: ByteArray = byteArrayOf(7, 7, 7)

        private fun gate() { failure?.let { throw it } }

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
            gate()
            return EntryDto(
                id = entryId, clientUuid = "c-1", contractId = "ct-1",
                date = "2026-12-10", attendance = "BILLED", attachments = stored,
            )
        }

        override suspend fun uploadAttachment(accessToken: String, entryId: String, bytes: ByteArray): EntryAttachmentDto {
            gate()
            uploads += bytes
            return EntryAttachmentDto("att-new", "anexo.jpg", "image/jpeg")
        }

        override suspend fun attachmentBytes(accessToken: String, entryId: String, attachmentId: String): ByteArray {
            gate()
            return bytesResult
        }

        override suspend fun deleteAttachment(accessToken: String, entryId: String, attachmentId: String) {
            gate()
            deletes += attachmentId
        }
    }

    private fun repository(gateway: FakeEntriesGateway): AttachmentsRepository =
        AttachmentsRepository(gateway, sessionManager())

    private fun attachment(id: String) = EntryAttachmentDto(id, "$id.jpg", "image/jpeg")

    @Test
    fun `the list comes from the single entry read`() = runTest {
        val gateway = FakeEntriesGateway().apply { stored = listOf(attachment("a-1"), attachment("a-2")) }
        val attachments = repository(gateway).attachments("e-1")
        assertEquals(listOf("a-1", "a-2"), attachments.map { it.id })
    }

    @Test
    fun `upload delegates the bytes and returns the created row`() = runTest {
        val gateway = FakeEntriesGateway()
        val created = repository(gateway).upload("e-1", byteArrayOf(1, 2, 3))
        assertEquals("att-new", created.id)
        assertEquals(1, gateway.uploads.size)
        assertTrue(gateway.uploads.single().contentEquals(byteArrayOf(1, 2, 3)))
    }

    @Test
    fun `delete and bytes delegate to the gateway`() = runTest {
        val gateway = FakeEntriesGateway()
        val repository = repository(gateway)
        repository.delete("e-1", "a-1")
        assertEquals(listOf("a-1"), gateway.deletes)
        assertTrue(repository.bytes("e-1", "a-1").contentEquals(byteArrayOf(7, 7, 7)))
    }

    @Test
    fun `a closing_closed refusal propagates with its code and its clear reason`() = runTest {
        val gateway = FakeEntriesGateway().apply {
            failure = EntryApiException(409, "closing_closed", null, null)
        }
        val error = try {
            repository(gateway).upload("e-1", byteArrayOf(1))
            null
        } catch (caught: EntryApiException) {
            caught
        }
        assertEquals("closing_closed", error?.code)
        assertTrue(error!!.userMessage.contains("não está em rascunho"))
        assertTrue(error.userMessage.contains("Reabra o fechamento"))
    }
}
