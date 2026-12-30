package com.rmasolucoes.app.data.trash

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuditEventDto
import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.PurgeResultDto
import com.rmasolucoes.app.core.network.TrashApiException
import com.rmasolucoes.app.core.network.TrashClientDto
import com.rmasolucoes.app.core.network.TrashContractDto
import com.rmasolucoes.app.core.network.TrashDto
import com.rmasolucoes.app.core.network.TrashGateway
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.time.Instant

/**
 * Lixeira repository (Fase 2, increment 4): server-first reads with the
 * offline snapshot of decision 2A behind them, an audit failure that
 * degrades alone, and writes that re-read the server's truth into the
 * snapshot instead of guessing it locally.
 */
class TrashRepositoryTest {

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

    private class FakeTrashGateway : TrashGateway {
        var trashResult: TrashDto = TrashDto()
        var auditEvents: List<AuditEventDto> = emptyList()
        var trashFailure: Exception? = null
        var auditFailure: Exception? = null
        var purgeFailure: Exception? = null
        var lastPurgeKind: String? = null
        val restoredClients = mutableListOf<String>()
        val restoredContracts = mutableListOf<String>()

        override suspend fun trash(accessToken: String): TrashDto {
            trashFailure?.let { throw it }
            return trashResult
        }

        override suspend fun audit(accessToken: String, limit: Int, offset: Int): List<AuditEventDto> {
            auditFailure?.let { throw it }
            return auditEvents.drop(offset).take(limit)
        }

        override suspend fun restoreClient(accessToken: String, id: String): ClientDto {
            restoredClients += id
            val client = trashResult.clients.first { it.id == id }
            trashResult = trashResult.copy(clients = trashResult.clients.filterNot { it.id == id })
            return ClientDto(client.id, client.name, null)
        }

        override suspend fun restoreContract(accessToken: String, id: String): ContractDto {
            restoredContracts += id
            val contract = trashResult.contracts.first { it.id == id }
            trashResult = trashResult.copy(contracts = trashResult.contracts.filterNot { it.id == id })
            return ContractDto(contract.id, contract.clientId, contract.billingMode, "VARIABLE")
        }

        override suspend fun purge(accessToken: String, kind: String): PurgeResultDto {
            purgeFailure?.let { throw it }
            lastPurgeKind = kind
            val removedClients = if (kind == "contracts") 0 else trashResult.clients.size
            val removedContracts = if (kind == "clients") 0 else trashResult.contracts.size
            trashResult = TrashDto(
                clients = if (kind == "contracts") trashResult.clients else emptyList(),
                contracts = if (kind == "clients") trashResult.contracts else emptyList(),
            )
            return PurgeResultDto(
                removed = com.rmasolucoes.app.core.network.PurgeRemovedDto(removedClients, removedContracts),
                backup = "pre-purge-test.db",
            )
        }
    }

    private class FakeCache : TrashCacheStore {
        var snapshot: Pair<TrashSnapshot, Long>? = null
        var saveFailure: Exception? = null
        override suspend fun save(snapshot: TrashSnapshot, savedAtEpochMs: Long) {
            saveFailure?.let { throw it }
            this.snapshot = snapshot to savedAtEpochMs
        }
        override suspend fun load(): Pair<TrashSnapshot, Long>? = snapshot
        override suspend fun clear() { snapshot = null }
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

    private fun repository(gateway: FakeTrashGateway, cache: FakeCache): TrashRepository {
        val repo = TrashRepository(gateway, sessionManager(), cache)
        repo.now = { Instant.parse("2026-12-20T12:00:00Z") }
        return repo
    }

    private fun sampleTrash() = TrashDto(
        clients = listOf(
            TrashClientDto("cl-1", "Padaria Aurora", "2026-12-19T13:00:00Z", "Ronaldo Mendes"),
        ),
        contracts = listOf(
            TrashContractDto(
                "ct-1", "cl-2", "Mercado Bom Dia", "RETAINER_WITH_INCLUDED_VISITS",
                deletedAt = "2026-12-19T14:00:00Z", deletedByName = null, clientTrashed = false,
            ),
        ),
    )

    @Test
    fun `load serves the server trash and audit and snapshots them`() = runTest {
        val gateway = FakeTrashGateway().apply {
            trashResult = sampleTrash()
            auditEvents = listOf(
                AuditEventDto("a-1", "client", "cl-1", "client.trashed", "Ronaldo Mendes", "2026-12-19T13:00:00Z"),
            )
        }
        val cache = FakeCache()
        val load = repository(gateway, cache).load()

        assertEquals(1, load.trash.clients.size)
        assertEquals(1, load.trash.contracts.size)
        assertEquals(1, load.audit.size)
        assertTrue(load.auditAvailable)
        assertFalse(load.auditHasMore)
        assertNull(load.cachedAtEpochMs)
        assertEquals(load.trash, cache.snapshot?.first?.trash)
        assertEquals(Instant.parse("2026-12-20T12:00:00Z").toEpochMilli(), cache.snapshot?.second)
    }

    @Test
    fun `a full audit page marks that there may be more`() = runTest {
        val gateway = FakeTrashGateway().apply {
            auditEvents = (1..TrashLogic.AUDIT_PAGE_SIZE).map {
                AuditEventDto("a-$it", "client", "cl-1", "client.trashed", null, null)
            }
        }
        val load = repository(gateway, FakeCache()).load()
        assertTrue(load.auditHasMore)
        val next = repository(gateway, FakeCache()).loadMoreAudit(TrashLogic.AUDIT_PAGE_SIZE)
        assertTrue(next.isEmpty())
    }

    @Test
    fun `offline load serves the snapshot marked with its time`() = runTest {
        val gateway = FakeTrashGateway().apply { trashResult = sampleTrash() }
        val cache = FakeCache()
        val repo = repository(gateway, cache)
        repo.load()
        gateway.trashFailure = NetworkException()

        val load = repo.load()
        assertEquals(1, load.trash.clients.size)
        assertEquals(Instant.parse("2026-12-20T12:00:00Z").toEpochMilli(), load.cachedAtEpochMs)
    }

    @Test
    fun `an auth failure is never masked by the snapshot`() = runTest {
        val gateway = FakeTrashGateway().apply { trashResult = sampleTrash() }
        val cache = FakeCache()
        val repo = repository(gateway, cache)
        repo.load()
        gateway.trashFailure = ApiException(401, "unauthorized")

        try {
            repo.load()
            fail("the 401 must surface")
        } catch (error: ApiException) {
            assertEquals(401, error.httpStatus)
        }
    }

    @Test
    fun `a failed audit read degrades alone and never hides the trash`() = runTest {
        val gateway = FakeTrashGateway().apply {
            trashResult = sampleTrash()
            auditFailure = NetworkException()
        }
        val load = repository(gateway, FakeCache()).load()
        assertEquals(1, load.trash.clients.size)
        assertTrue(load.audit.isEmpty())
        assertFalse(load.auditAvailable)
    }

    @Test
    fun `restore re-reads the server truth into the snapshot`() = runTest {
        val gateway = FakeTrashGateway().apply { trashResult = sampleTrash() }
        val cache = FakeCache()
        val repo = repository(gateway, cache)

        repo.restoreClient("cl-1")
        assertEquals(listOf("cl-1"), gateway.restoredClients)
        assertTrue(cache.snapshot?.first?.trash?.clients?.isEmpty() == true)

        repo.restoreContract("ct-1")
        assertEquals(listOf("ct-1"), gateway.restoredContracts)
        assertTrue(cache.snapshot?.first?.trash?.contracts?.isEmpty() == true)
    }

    @Test
    fun `purge returns the server result and refreshes the snapshot`() = runTest {
        val gateway = FakeTrashGateway().apply { trashResult = sampleTrash() }
        val cache = FakeCache()
        val repo = repository(gateway, cache)

        val result = repo.purge("clients")
        assertEquals("clients", gateway.lastPurgeKind)
        assertEquals(1, result.removed.clients)
        assertEquals("pre-purge-test.db", result.backup)
        assertTrue(cache.snapshot?.first?.trash?.clients?.isEmpty() == true)
    }

    @Test
    fun `a refused purge surfaces with its stable code`() = runTest {
        val gateway = FakeTrashGateway().apply {
            trashResult = sampleTrash()
            purgeFailure = TrashApiException(409, "purge_blocked", null)
        }
        try {
            repository(gateway, FakeCache()).purge("clients")
            fail("the refusal must surface")
        } catch (error: TrashApiException) {
            assertEquals("purge_blocked", error.code)
        }
    }

    @Test
    fun `a cache save failure still serves the fresh trash`() = runTest {
        val gateway = FakeTrashGateway().apply { trashResult = sampleTrash() }
        val cache = FakeCache().apply { saveFailure = RuntimeException("disk full") }
        val load = repository(gateway, cache).load()
        assertNull(load.cachedAtEpochMs)
        assertEquals(1, load.trash.clients.size)
    }
}
