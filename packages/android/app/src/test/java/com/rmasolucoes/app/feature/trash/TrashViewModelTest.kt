package com.rmasolucoes.app.feature.trash

import com.rmasolucoes.app.core.network.AuditEventDto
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
import com.rmasolucoes.app.core.network.PurgeRemovedDto
import com.rmasolucoes.app.core.network.PurgeResultDto
import com.rmasolucoes.app.core.network.RadarDto
import com.rmasolucoes.app.core.network.TrashApiException
import com.rmasolucoes.app.core.network.TrashClientDto
import com.rmasolucoes.app.core.network.TrashContractDto
import com.rmasolucoes.app.core.network.TrashDto
import com.rmasolucoes.app.core.network.TrashGateway
import com.rmasolucoes.app.data.clients.ClientsCacheStore
import com.rmasolucoes.app.data.clients.ClientsRepository
import com.rmasolucoes.app.data.dashboard.DashboardCacheStore
import com.rmasolucoes.app.data.dashboard.DashboardData
import com.rmasolucoes.app.data.dashboard.DashboardRepository
import com.rmasolucoes.app.data.history.HistoryCacheStore
import com.rmasolucoes.app.core.network.HistoryRowDto
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
import com.rmasolucoes.app.data.trash.TrashCacheStore
import com.rmasolucoes.app.data.trash.TrashLogic
import com.rmasolucoes.app.data.trash.TrashRepository
import com.rmasolucoes.app.data.trash.TrashSnapshot
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * Lixeira view model (Fase 2, increment 4): the restore order refusals
 * read with the web's sentences, and the purge's strong confirmation is
 * a rule the view model enforces — without the ticked row, the
 * definitive call never happens.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class TrashViewModelTest {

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

    private class FakeTrashGateway : TrashGateway {
        var trashResult: TrashDto = TrashDto()
        var auditEvents: List<AuditEventDto> = emptyList()
        var restoreContractFailure: Exception? = null
        var purgeFailure: Exception? = null
        var purgeCalls = 0

        override suspend fun trash(accessToken: String): TrashDto = trashResult

        override suspend fun audit(accessToken: String, limit: Int, offset: Int): List<AuditEventDto> =
            auditEvents.drop(offset).take(limit)

        override suspend fun restoreClient(accessToken: String, id: String): ClientDto {
            val client = trashResult.clients.first { it.id == id }
            trashResult = trashResult.copy(clients = trashResult.clients.filterNot { it.id == id })
            return ClientDto(client.id, client.name, null)
        }

        override suspend fun restoreContract(accessToken: String, id: String): ContractDto {
            restoreContractFailure?.let { throw it }
            val contract = trashResult.contracts.first { it.id == id }
            trashResult = trashResult.copy(contracts = trashResult.contracts.filterNot { it.id == id })
            return ContractDto(contract.id, contract.clientId, contract.billingMode, "VARIABLE")
        }

        override suspend fun purge(accessToken: String, kind: String): PurgeResultDto {
            purgeFailure?.let { throw it }
            purgeCalls++
            val removedClients = if (kind == "contracts") 0 else trashResult.clients.size
            val removedContracts = if (kind == "clients") 0 else trashResult.contracts.size
            trashResult = TrashDto(
                clients = if (kind == "contracts") trashResult.clients else emptyList(),
                contracts = if (kind == "clients") trashResult.contracts else emptyList(),
            )
            return PurgeResultDto(PurgeRemovedDto(removedClients, removedContracts), "backup.db")
        }
    }

    private class FakeTrashCache : TrashCacheStore {
        var snapshot: Pair<TrashSnapshot, Long>? = null
        override suspend fun save(snapshot: TrashSnapshot, savedAtEpochMs: Long) {
            this.snapshot = snapshot to savedAtEpochMs
        }
        override suspend fun load(): Pair<TrashSnapshot, Long>? = snapshot
        override suspend fun clear() { snapshot = null }
    }

    private class FakeClientsGateway : ClientsGateway {
        override suspend fun clients(accessToken: String): List<ClientDto> = emptyList()
        override suspend fun create(accessToken: String, input: ClientInputDto): ClientDto =
            throw UnsupportedOperationException()
        override suspend fun update(accessToken: String, id: String, input: ClientUpdateDto): ClientDto =
            throw UnsupportedOperationException()
        override suspend fun delete(accessToken: String, id: String) {}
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

    private class FakeHistoryCache : HistoryCacheStore {
        var clearCalls = 0
        override suspend fun save(key: String, rows: List<HistoryRowDto>, savedAtEpochMs: Long) {}
        override suspend fun load(key: String): Pair<List<HistoryRowDto>, Long>? = null
        override suspend fun clear() { clearCalls++ }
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

    private class Fixture(
        val gateway: FakeTrashGateway,
        val historyCache: FakeHistoryCache,
        val viewModel: TrashViewModel,
    )

    private fun fixture(configure: FakeTrashGateway.() -> Unit = {}): Fixture {
        val gateway = FakeTrashGateway().apply(configure)
        val session = sessionManager()
        val historyCache = FakeHistoryCache()
        val viewModel = TrashViewModel(
            TrashRepository(gateway, session, FakeTrashCache()),
            ClientsRepository(FakeClientsGateway(), session, FakeClientsCache()),
            DashboardRepository(FakeDashboardGateway(), session, FakeDashboardCache()),
            historyCache,
        )
        return Fixture(gateway, historyCache, viewModel)
    }

    private fun sampleTrash() = TrashDto(
        clients = listOf(TrashClientDto("cl-1", "Padaria Aurora")),
        contracts = listOf(
            TrashContractDto("ct-1", "cl-1", "Padaria Aurora", "HOURLY_FROM_FIRST_VISIT", clientTrashed = true),
        ),
    )

    @Test
    fun `the first load shows the trash and the audit`() = runTest(dispatcher) {
        val f = fixture { trashResult = sampleTrash() }
        advanceUntilIdle()
        val state = f.viewModel.uiState.value
        assertEquals(1, state.trash?.clients?.size)
        assertEquals(1, state.trash?.contracts?.size)
        assertNull(state.errorMessage)
        assertTrue(state.isWritable)
    }

    @Test
    fun `restoring the client first unblocks its contract`() = runTest(dispatcher) {
        val f = fixture { trashResult = sampleTrash() }
        advanceUntilIdle()

        f.viewModel.requestRestore(TrashRestoreRequest(TrashLogic.KIND_CLIENTS, "cl-1", "Padaria Aurora"))
        f.viewModel.confirmRestore()
        advanceUntilIdle()

        val state = f.viewModel.uiState.value
        assertEquals("Cliente restaurado.", state.notice)
        assertTrue(state.trash?.clients?.isEmpty() == true)
        assertEquals(1, state.trash?.contracts?.size)
    }

    @Test
    fun `a contract restore refused by the client in the trash reads the web sentence`() = runTest(dispatcher) {
        val f = fixture {
            trashResult = sampleTrash()
            restoreContractFailure = TrashApiException(409, "client_trashed", null)
        }
        advanceUntilIdle()

        f.viewModel.requestRestore(TrashRestoreRequest(TrashLogic.KIND_CONTRACTS, "ct-1", "Padaria Aurora"))
        f.viewModel.confirmRestore()
        advanceUntilIdle()

        val alert = f.viewModel.uiState.value.actionError
        assertNotNull(alert)
        assertTrue(alert!!.body.contains("Restaure o cliente primeiro"))
        // Nothing was restored: the contract is still listed.
        assertEquals(1, f.viewModel.uiState.value.trash?.contracts?.size)
    }

    @Test
    fun `the purge never runs without the ticked confirmation row`() = runTest(dispatcher) {
        val f = fixture { trashResult = sampleTrash() }
        advanceUntilIdle()

        f.viewModel.requestPurge(TrashLogic.KIND_ALL)
        f.viewModel.confirmPurge()
        advanceUntilIdle()
        assertEquals(0, f.gateway.purgeCalls)

        f.viewModel.setPurgeConfirmed(true)
        f.viewModel.confirmPurge()
        advanceUntilIdle()
        assertEquals(1, f.gateway.purgeCalls)
        val state = f.viewModel.uiState.value
        assertEquals(
            "Exclusão definitiva concluída: 1 cliente e 1 contrato removidos.",
            state.notice,
        )
        assertTrue(state.trash?.clients?.isEmpty() == true)
        // The purge may have deleted closings: the Histórico snapshots go.
        assertEquals(1, f.historyCache.clearCalls)
    }

    @Test
    fun `a blocked purge explains itself and removes nothing`() = runTest(dispatcher) {
        val f = fixture {
            trashResult = sampleTrash()
            purgeFailure = TrashApiException(409, "purge_blocked", null)
        }
        advanceUntilIdle()

        f.viewModel.requestPurge(TrashLogic.KIND_CLIENTS)
        f.viewModel.setPurgeConfirmed(true)
        f.viewModel.confirmPurge()
        advanceUntilIdle()

        val state = f.viewModel.uiState.value
        assertNotNull(state.actionError)
        assertTrue(state.actionError!!.body.contains("contratos em uso"))
        assertEquals(1, state.trash?.clients?.size)
    }

    @Test
    fun `an empty section cannot open the purge confirmation`() = runTest(dispatcher) {
        val f = fixture { trashResult = TrashDto() }
        advanceUntilIdle()
        f.viewModel.requestPurge(TrashLogic.KIND_CLIENTS)
        assertNull(f.viewModel.uiState.value.purgeKind)
    }

    @Test
    fun `load more audit appends the next page`() = runTest(dispatcher) {
        val events = (1..(TrashLogic.AUDIT_PAGE_SIZE + 2)).map {
            AuditEventDto("a-$it", "client", "cl-1", "client.trashed", null, null)
        }
        val f = fixture { auditEvents = events }
        advanceUntilIdle()
        assertEquals(TrashLogic.AUDIT_PAGE_SIZE, f.viewModel.uiState.value.audit.size)
        assertTrue(f.viewModel.uiState.value.auditHasMore)

        f.viewModel.loadMoreAudit()
        advanceUntilIdle()
        val state = f.viewModel.uiState.value
        assertEquals(TrashLogic.AUDIT_PAGE_SIZE + 2, state.audit.size)
        assertEquals(false, state.auditHasMore)
    }
}
