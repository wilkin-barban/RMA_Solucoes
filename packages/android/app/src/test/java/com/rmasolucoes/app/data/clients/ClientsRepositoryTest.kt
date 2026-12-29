package com.rmasolucoes.app.data.clients

import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.ClientApiException
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ClientInputDto
import com.rmasolucoes.app.core.network.ClientUpdateDto
import com.rmasolucoes.app.core.network.ClientsGateway
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.time.Instant

/**
 * Clientes repository (Fase 2, increment 1): server-first reads with the
 * offline snapshot behind them, and writes that re-read the snapshot from
 * the server — the list never shows a local guess after a save.
 */
class ClientsRepositoryTest {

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

    private class FakeClientsGateway : ClientsGateway {
        var failure: Exception? = null
        var serverClients: List<ClientDto> = listOf(
            ClientDto("c1", "Mercado Bom Dia", "12345678000195"),
            ClientDto("c2", "Padaria Aurora", null),
        )
        var createdWith: ClientInputDto? = null
        var updatedWith: Pair<String, ClientUpdateDto>? = null
        var deletedId: String? = null
        var listCalls: Int = 0

        override suspend fun clients(accessToken: String): List<ClientDto> {
            failure?.let { throw it }
            listCalls++
            return serverClients
        }

        override suspend fun create(accessToken: String, input: ClientInputDto): ClientDto {
            failure?.let { throw it }
            createdWith = input
            val created = ClientDto("c3", input.name, input.cnpj)
            serverClients = serverClients + created
            return created
        }

        override suspend fun update(accessToken: String, id: String, input: ClientUpdateDto): ClientDto {
            failure?.let { throw it }
            updatedWith = id to input
            val current = serverClients.first { it.id == id }
            val updated = current.copy(name = input.name, cnpj = input.cnpj ?: current.cnpj)
            serverClients = serverClients.map { if (it.id == id) updated else it }
            return updated
        }

        override suspend fun delete(accessToken: String, id: String) {
            failure?.let { throw it }
            deletedId = id
            serverClients = serverClients.filterNot { it.id == id }
        }

        override suspend fun checkCnpj(accessToken: String, cnpj: String) {
            failure?.let { throw it }
        }
    }

    private class FakeCache : ClientsCacheStore {
        var snapshot: Pair<List<ClientDto>, Long>? = null
        var failOnSave: Boolean = false
        override suspend fun save(clients: List<ClientDto>, savedAtEpochMs: Long) {
            if (failOnSave) throw IllegalStateException("keystore unavailable")
            snapshot = clients to savedAtEpochMs
        }
        override suspend fun load(): Pair<List<ClientDto>, Long>? = snapshot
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

    private fun repository(gateway: FakeClientsGateway, cache: FakeCache): ClientsRepository {
        val repo = ClientsRepository(gateway, sessionManager(), cache)
        repo.now = { Instant.parse("2026-12-19T12:00:00Z") }
        return repo
    }

    @Test
    fun `load serves the server list and snapshots it`() = runTest {
        val gateway = FakeClientsGateway()
        val cache = FakeCache()
        val load = repository(gateway, cache).load()
        assertEquals(2, load.clients.size)
        assertNull(load.cachedAtEpochMs)
        assertEquals(2, cache.snapshot?.first?.size)
    }

    @Test
    fun `a cache save failure never discards a valid server response`() = runTest {
        val gateway = FakeClientsGateway()
        val cache = FakeCache().apply { failOnSave = true }
        val load = repository(gateway, cache).load()
        assertEquals(2, load.clients.size)
        assertNull(load.cachedAtEpochMs)
        assertNull(cache.snapshot)
    }

    @Test
    fun `load falls back to the snapshot when the network fails`() = runTest {
        val gateway = FakeClientsGateway()
        val cache = FakeCache()
        val repo = repository(gateway, cache)
        repo.load()
        gateway.failure = NetworkException()
        val load = repo.load()
        assertEquals(2, load.clients.size)
        assertEquals(Instant.parse("2026-12-19T12:00:00Z").toEpochMilli(), load.cachedAtEpochMs)
    }

    @Test
    fun `load without a snapshot rethrows the network failure`() = runTest {
        val gateway = FakeClientsGateway().apply { failure = NetworkException() }
        try {
            repository(gateway, FakeCache()).load()
            fail("expected NetworkException")
        } catch (expected: NetworkException) {
        }
    }

    @Test
    fun `a client error is never masked by the snapshot`() = runTest {
        val gateway = FakeClientsGateway()
        val cache = FakeCache()
        val repo = repository(gateway, cache)
        repo.load()
        gateway.failure = ClientApiException(404, "not_found", null)
        try {
            repo.load()
            fail("expected ClientApiException")
        } catch (expected: ClientApiException) {
            assertEquals("not_found", expected.code)
        }
    }

    @Test
    fun `create sends the input and refreshes the snapshot from the server`() = runTest {
        val gateway = FakeClientsGateway()
        val cache = FakeCache()
        val repo = repository(gateway, cache)
        val created = repo.create("Casa Nova", "99888777000100")
        assertEquals(ClientInputDto("Casa Nova", "99888777000100"), gateway.createdWith)
        assertEquals("c3", created.id)
        assertEquals(3, cache.snapshot?.first?.size)
        assertTrue(cache.snapshot!!.first.any { it.name == "Casa Nova" })
    }

    @Test
    fun `update with a null cnpj keeps the stored one`() = runTest {
        val gateway = FakeClientsGateway()
        val repo = repository(gateway, FakeCache())
        val updated = repo.update("c1", "Mercado Bom Dia Novo", null)
        assertEquals("12345678000195", updated.cnpj)
        assertEquals(ClientUpdateDto("Mercado Bom Dia Novo", null), gateway.updatedWith?.second)
    }

    @Test
    fun `delete removes the client and refreshes the snapshot`() = runTest {
        val gateway = FakeClientsGateway()
        val cache = FakeCache()
        val repo = repository(gateway, cache)
        repo.delete("c2")
        assertEquals("c2", gateway.deletedId)
        assertEquals(1, cache.snapshot?.first?.size)
    }

    @Test
    fun `a refused write propagates with its code and message`() = runTest {
        val gateway = FakeClientsGateway().apply {
            failure = ClientApiException(409, "cnpj_already_used", "Este CNPJ já está cadastrado para o cliente Padaria Aurora")
        }
        try {
            repository(gateway, FakeCache()).create("Outra", "12345678000195")
            fail("expected ClientApiException")
        } catch (expected: ClientApiException) {
            assertEquals("cnpj_already_used", expected.code)
            assertTrue(expected.userMessage.contains("Padaria Aurora"))
        }
    }
}
