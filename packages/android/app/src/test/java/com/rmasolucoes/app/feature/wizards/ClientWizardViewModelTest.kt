package com.rmasolucoes.app.feature.wizards

import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ClientInputDto
import com.rmasolucoes.app.core.network.ClientUpdateDto
import com.rmasolucoes.app.core.network.ClientsGateway
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.ContractInputDto
import com.rmasolucoes.app.core.network.ContractsGateway
import com.rmasolucoes.app.core.network.ContractUpdateDto
import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.core.network.EquipmentInputDto
import com.rmasolucoes.app.core.network.EquipmentListItemDto
import com.rmasolucoes.app.core.network.InboxItemDto
import com.rmasolucoes.app.core.network.InboxPageDto
import com.rmasolucoes.app.core.network.LatestReleaseDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.MonthSummaryDto
import com.rmasolucoes.app.core.network.RadarDto
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.core.network.RateInputDto
import com.rmasolucoes.app.core.network.RateUpdateDto
import com.rmasolucoes.app.data.clients.ClientsCacheStore
import com.rmasolucoes.app.data.clients.ClientsRepository
import com.rmasolucoes.app.data.contracts.ContractsRepository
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
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class ClientWizardViewModelTest {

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
        var serverClients: List<ClientDto> = emptyList()
        var nextId: String = "c-new"
        override suspend fun clients(accessToken: String): List<ClientDto> = serverClients
        override suspend fun create(accessToken: String, input: ClientInputDto): ClientDto {
            val created = ClientDto(nextId, input.name, input.cnpj)
            serverClients = serverClients + created
            return created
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

    private class FakeContractsGateway : ContractsGateway {
        override suspend fun contracts(accessToken: String, clientId: String): List<ContractDto> = emptyList()
        override suspend fun createContract(accessToken: String, input: ContractInputDto) {}
        override suspend fun updateContract(accessToken: String, contractId: String, input: ContractUpdateDto) {}
        override suspend fun deleteContract(accessToken: String, contractId: String) {}
        override suspend fun rates(accessToken: String, contractId: String): List<RateDto> = emptyList()
        override suspend fun createRate(accessToken: String, contractId: String, input: RateInputDto) {}
        override suspend fun updateRate(accessToken: String, contractId: String, rateId: String, input: RateUpdateDto) {}
        override suspend fun deleteRate(accessToken: String, contractId: String, rateId: String) {}
        override suspend fun equipments(accessToken: String, clientId: String): List<EquipmentListItemDto> = emptyList()
        override suspend fun createEquipment(accessToken: String, input: EquipmentInputDto) {}
        override suspend fun updateEquipment(accessToken: String, equipmentId: String, input: EquipmentInputDto) {}
        override suspend fun deleteEquipment(accessToken: String, equipmentId: String) {}
    }

    private class FakeDashboardGateway : DashboardGateway {
        override suspend fun contracts(accessToken: String): List<ContractDto> = emptyList()
        override suspend fun clients(accessToken: String): List<ClientDto> = emptyList()
        override suspend fun monthSummary(accessToken: String, contractId: String, month: String): MonthSummaryDto =
            MonthSummaryDto(contractId = contractId, month = month)
        override suspend fun radar(accessToken: String): RadarDto = RadarDto()
        override suspend fun inbox(accessToken: String, limit: Int, beforeId: String?): InboxPageDto = InboxPageDto()
        override suspend fun markInboxRead(accessToken: String, id: String): InboxItemDto =
            throw UnsupportedOperationException()
        override suspend fun markAllInboxRead(accessToken: String) {}
        override suspend fun latestRelease(): LatestReleaseDto = LatestReleaseDto()
    }

    private class FakeDashboardCache : DashboardCacheStore {
        override suspend fun save(data: DashboardData, savedAtEpochMs: Long) {}
        override suspend fun load(): Pair<DashboardData, Long>? = null
        override suspend fun clear() {}
    }

    @Test
    fun `the created client banner follows a rename and hides after deletion`() = runTest(dispatcher) {
        val store = FakeStore().apply {
            saved = StoredSession(
                accessToken = "access", refreshToken = "refresh",
                accessExpiresAtEpochSec = Long.MAX_VALUE / 2,
                userId = "u1", userName = "Operador", userEmail = "op@example.com",
                mfaEnabled = false, sessionExpiresAt = null,
            )
        }
        val session = SessionManager(FakeAuthGateway(), store, "Emulator")
        val clientsGateway = FakeClientsGateway()
        val clientsRepository = ClientsRepository(clientsGateway, session, FakeClientsCache())
        val vm = ClientWizardViewModel(
            clientsRepository,
            ContractsRepository(FakeContractsGateway(), session),
            DashboardRepository(FakeDashboardGateway(), session, FakeDashboardCache()),
        )
        vm.onNameChange("Cliente")
        vm.onCnpjChange("12.345.678/0001-95")
        vm.advance()
        advanceUntilIdle()
        assertEquals("c-new", vm.uiState.value.createdClientId)
        assertEquals("Cliente", vm.uiState.value.createdClientName)

        clientsRepository.update("c-new", "Cliente Renomeado", null)
        advanceUntilIdle()
        assertEquals("Cliente Renomeado", vm.uiState.value.createdClientName)

        clientsRepository.delete("c-new")
        advanceUntilIdle()
        assertNull(vm.uiState.value.createdClientName)
    }
}
