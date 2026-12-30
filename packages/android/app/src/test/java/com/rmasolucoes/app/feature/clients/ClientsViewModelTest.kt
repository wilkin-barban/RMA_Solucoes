package com.rmasolucoes.app.feature.clients

import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ClientInputDto
import com.rmasolucoes.app.core.network.ClientUpdateDto
import com.rmasolucoes.app.core.network.ClientsGateway
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.core.network.InboxItemDto
import com.rmasolucoes.app.core.network.InboxPageDto
import com.rmasolucoes.app.core.network.LatestReleaseDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.MonthSummaryDto
import com.rmasolucoes.app.core.network.RadarDto
import com.rmasolucoes.app.data.clients.ClientsCacheStore
import com.rmasolucoes.app.data.clients.ClientsRepository
import com.rmasolucoes.app.data.dashboard.DashboardCacheStore
import com.rmasolucoes.app.data.dashboard.DashboardData
import com.rmasolucoes.app.data.dashboard.DashboardRepository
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
import org.junit.Assert.assertTrue
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test

/**
 * The Clientes form's live behaviour (Fase 2, increment 1): the CNPJ is
 * answered while the operator types — the web wizard's message, under the
 * field — and an invalid number never reaches the server on save.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ClientsViewModelTest {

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
            MeDto(id = "u1", name = "Operador", email = "op@example.com", mfaEnabled = false)
    }

    private class FakeClientsGateway : ClientsGateway {
        var serverClients: List<ClientDto> = listOf(ClientDto("c1", "Casa Croissant", "12345678000195"))
        var createdWith: ClientInputDto? = null

        override suspend fun clients(accessToken: String): List<ClientDto> = serverClients

        override suspend fun create(accessToken: String, input: ClientInputDto): ClientDto {
            createdWith = input
            return ClientDto("c2", input.name, input.cnpj)
        }

        override suspend fun update(accessToken: String, id: String, input: ClientUpdateDto): ClientDto {
            val updated = ClientDto(id, input.name, input.cnpj)
            serverClients = serverClients.map { if (it.id == id) updated else it }
            return updated
        }

        override suspend fun delete(accessToken: String, id: String) {
            serverClients = serverClients.filterNot { it.id == id }
        }
        override suspend fun checkCnpj(accessToken: String, cnpj: String) {}
    }

    private class FakeClientsCache : ClientsCacheStore {
        override suspend fun save(clients: List<ClientDto>, savedAtEpochMs: Long) {}
        override suspend fun load(): Pair<List<ClientDto>, Long>? = null
        override suspend fun clear() {}
    }

    private class FakeDashboardGateway : DashboardGateway {
        override suspend fun contracts(accessToken: String): List<ContractDto> = emptyList()
        override suspend fun clients(accessToken: String): List<ClientDto> = emptyList()
        override suspend fun monthSummary(accessToken: String, contractId: String, month: String): MonthSummaryDto =
            throw UnsupportedOperationException()
        override suspend fun radar(accessToken: String): RadarDto = RadarDto(items = emptyList(), total = 0)
        override suspend fun inbox(accessToken: String, limit: Int, beforeId: String?): InboxPageDto = InboxPageDto()
        override suspend fun markInboxRead(accessToken: String, id: String): InboxItemDto =
            InboxItemDto(id = id, kind = "k", level = "info", title = "t", message = "m", createdAt = "2026-12-19T00:00:00Z")
        override suspend fun markAllInboxRead(accessToken: String) {}
        override suspend fun latestRelease(): LatestReleaseDto = LatestReleaseDto()
    }

    private class FakeDashboardCache : DashboardCacheStore {
        override suspend fun save(data: DashboardData, savedAtEpochMs: Long) {}
        override suspend fun load(): Pair<DashboardData, Long>? = null
        override suspend fun clear() {}
    }

    private fun fixture(gateway: FakeClientsGateway): Pair<ClientsViewModel, ClientsRepository> {
        val store = FakeStore().apply {
            saved = StoredSession(
                accessToken = "access", refreshToken = "refresh",
                accessExpiresAtEpochSec = Long.MAX_VALUE / 2,
                userId = "u1", userName = "Operador", userEmail = "op@example.com",
                mfaEnabled = false, sessionExpiresAt = null,
            )
        }
        val session = SessionManager(FakeAuthGateway(), store, "Emulator")
        val repository = ClientsRepository(gateway, session, FakeClientsCache())
        return ClientsViewModel(
            repository,
            DashboardRepository(FakeDashboardGateway(), session, FakeDashboardCache()),
        ) to repository
    }

    private fun viewModel(gateway: FakeClientsGateway): ClientsViewModel = fixture(gateway).first

    @Test
    fun `typing an invalid CNPJ shows the wizard message right away`() = runTest {
        val vm = viewModel(FakeClientsGateway())
        advanceUntilIdle()
        vm.openCreate()
        vm.updateForm(cnpj = "11.222.333/4444-55")
        assertEquals("Informe um CNPJ válido: 12 posições com dígitos ou letras (ex.: 12.ABC.345/01DE-35) e os 2 dígitos verificadores numéricos corretos.", vm.uiState.value.form?.cnpjError)
    }

    @Test
    fun `typing a valid CNPJ clears the answer, and empty stays silent`() = runTest {
        val vm = viewModel(FakeClientsGateway())
        advanceUntilIdle()
        vm.openCreate()
        vm.updateForm(cnpj = "11.222.333/4444-55")
        assertNotNull(vm.uiState.value.form?.cnpjError)
        vm.updateForm(cnpj = "12.345.678/0001-95")
        assertNull(vm.uiState.value.form?.cnpjError)
        vm.updateForm(cnpj = "")
        assertNull(vm.uiState.value.form?.cnpjError)
    }

    @Test
    fun `the stored CNPJ re-shown in an edit is never an error`() = runTest {
        val vm = viewModel(FakeClientsGateway())
        advanceUntilIdle()
        vm.openEdit(ClientDto("c1", "Casa Croissant", "12345678000195"))
        vm.updateForm(cnpj = "12.345.678/0001-95")
        assertNull(vm.uiState.value.form?.cnpjError)
        vm.updateForm(cnpj = "11.222.333/4444-55")
        assertEquals("Informe um CNPJ válido: 12 posições com dígitos ou letras (ex.: 12.ABC.345/01DE-35) e os 2 dígitos verificadores numéricos corretos.", vm.uiState.value.form?.cnpjError)
    }

    @Test
    fun `save with an invalid CNPJ never reaches the server`() = runTest {
        val gateway = FakeClientsGateway()
        val vm = viewModel(gateway)
        advanceUntilIdle()
        vm.openCreate()
        vm.updateForm(name = "Teste")
        vm.updateForm(cnpj = "11.222.333/4444-55")
        vm.save()
        advanceUntilIdle()
        assertNull(gateway.createdWith)
        assertNotNull(vm.uiState.value.form)
        assertEquals("Informe um CNPJ válido: 12 posições com dígitos ou letras (ex.: 12.ABC.345/01DE-35) e os 2 dígitos verificadores numéricos corretos.", vm.uiState.value.form?.cnpjError)
    }

    @Test
    fun `save with a valid CNPJ creates the client and closes the form`() = runTest {
        val gateway = FakeClientsGateway()
        val vm = viewModel(gateway)
        advanceUntilIdle()
        vm.openCreate()
        vm.updateForm(name = "Padaria do Bairro")
        vm.updateForm(cnpj = "99.888.777/0001-00")
        vm.save()
        advanceUntilIdle()
        assertEquals(ClientInputDto("Padaria do Bairro", "99888777000100"), gateway.createdWith)
        assertNull(vm.uiState.value.form)
    }

    @Test
    fun `the client list refreshes when the repository reports a rename or delete`() = runTest {
        val gateway = FakeClientsGateway()
        val (vm, repository) = fixture(gateway)
        advanceUntilIdle()
        assertEquals("Casa Croissant", vm.uiState.value.clients.single().name)

        gateway.serverClients = listOf(ClientDto("c1", "Casa Renomeada", "12345678000195"))
        repository.update("c1", "Casa Renomeada", null)
        advanceUntilIdle()
        assertEquals("Casa Renomeada", vm.uiState.value.clients.single().name)

        gateway.serverClients = emptyList()
        repository.delete("c1")
        advanceUntilIdle()
        assertTrue(vm.uiState.value.clients.isEmpty())
    }
}
