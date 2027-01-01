package com.rmasolucoes.app.feature.entries

import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.ContractInputDto
import com.rmasolucoes.app.core.network.ContractsGateway
import com.rmasolucoes.app.core.network.ContractUpdateDto
import com.rmasolucoes.app.core.network.EquipmentInputDto
import com.rmasolucoes.app.core.network.EquipmentListItemDto
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.core.network.RateInputDto
import com.rmasolucoes.app.core.network.RateUpdateDto
import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.core.network.EntriesGateway
import com.rmasolucoes.app.core.network.EntryAttachmentDto
import com.rmasolucoes.app.core.network.EntryCalculationDto
import com.rmasolucoes.app.core.network.EntryDto
import com.rmasolucoes.app.core.network.EntryInputDto
import com.rmasolucoes.app.core.network.EntrySaveResultDto
import com.rmasolucoes.app.core.network.EquipmentDto
import com.rmasolucoes.app.core.network.InboxItemDto
import com.rmasolucoes.app.core.network.InboxPageDto
import com.rmasolucoes.app.core.network.LatestReleaseDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.MonthSummaryDto
import com.rmasolucoes.app.core.network.SummaryPartDto
import com.rmasolucoes.app.core.network.SummaryTotalsDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.RadarDto
import com.rmasolucoes.app.data.contracts.ContractsRepository
import com.rmasolucoes.app.data.entries.EntriesCacheStore
import com.rmasolucoes.app.data.entries.EntriesMonthData
import com.rmasolucoes.app.data.entries.EntriesRepository
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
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
 * Lançamentos screen behaviour around the client selector (audit H-01):
 * re-entering the screen re-reads the contexts from the server, so a
 * client created in Clientes during the same session appears in the
 * chips without restarting the app — the Histórico pattern.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class EntriesViewModelTest {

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

    private class FakeDashboardGateway : DashboardGateway {
        var failure: Exception? = null
        var clientsList: List<ClientDto> = listOf(
            ClientDto("cl-1", "Mercado Bom Dia", "11222333000181"),
        )
        var contractsList: List<ContractDto> = listOf(
            ContractDto("ct-1", "cl-1", "HOURLY_FROM_FIRST_VISIT", "VARIABLE"),
        )

        override suspend fun contracts(accessToken: String): List<ContractDto> {
            failure?.let { throw it }
            return contractsList
        }
        override suspend fun clients(accessToken: String): List<ClientDto> {
            failure?.let { throw it }
            return clientsList
        }
        var summaryOverride: MonthSummaryDto? = null
        override suspend fun monthSummary(accessToken: String, contractId: String, month: String): MonthSummaryDto =
            summaryOverride ?: MonthSummaryDto(contractId = contractId, month = month)
        override suspend fun radar(accessToken: String): RadarDto = RadarDto()
        override suspend fun inbox(accessToken: String, limit: Int, beforeId: String?): InboxPageDto = InboxPageDto()
        override suspend fun markInboxRead(accessToken: String, id: String): InboxItemDto =
            throw UnsupportedOperationException()
        override suspend fun markAllInboxRead(accessToken: String) {}
        override suspend fun latestRelease(): LatestReleaseDto = LatestReleaseDto()
    }

    private class FakeEntriesGateway : EntriesGateway {
        override suspend fun entries(accessToken: String, contractId: String, month: String): List<EntryDto> = emptyList()
        override suspend fun calculation(accessToken: String, entryId: String): EntryCalculationDto = EntryCalculationDto()
        override suspend fun preview(accessToken: String, input: EntryInputDto): EntryCalculationDto = EntryCalculationDto()
        override suspend fun create(accessToken: String, input: EntryInputDto): EntrySaveResultDto =
            throw UnsupportedOperationException()
        override suspend fun update(accessToken: String, entryId: String, input: EntryInputDto): EntrySaveResultDto =
            throw UnsupportedOperationException()
        override suspend fun delete(accessToken: String, entryId: String) {}
        override suspend fun equipments(accessToken: String, clientId: String): List<EquipmentDto> = emptyList()
        override suspend fun entry(accessToken: String, entryId: String): EntryDto =
            throw UnsupportedOperationException()
        override suspend fun uploadAttachment(accessToken: String, entryId: String, bytes: ByteArray): EntryAttachmentDto =
            throw UnsupportedOperationException()
        override suspend fun attachmentBytes(accessToken: String, entryId: String, attachmentId: String): ByteArray =
            throw UnsupportedOperationException()
        override suspend fun deleteAttachment(accessToken: String, entryId: String, attachmentId: String) {}
    }

    private class GatedEntriesGateway : EntriesGateway {
        val entriesGates = mutableMapOf<String, CompletableDeferred<Unit>>()
        val calculationGates = mutableMapOf<String, CompletableDeferred<Unit>>()
        var entriesByContract: Map<String, List<EntryDto>> = emptyMap()
        var blockRecalculation = false

        override suspend fun entries(accessToken: String, contractId: String, month: String): List<EntryDto> {
            val gate = entriesGates.getOrPut(contractId) { CompletableDeferred() }
            try { gate.await() } catch (_: CancellationException) { /* stale server reply continues */ }
            return entriesByContract[contractId].orEmpty()
        }
        override suspend fun calculation(accessToken: String, entryId: String): EntryCalculationDto {
            if (blockRecalculation) {
                val gate = calculationGates.getOrPut(entryId) { CompletableDeferred() }
                try { gate.await() } catch (_: CancellationException) { /* stale server reply continues */ }
            }
            return EntryCalculationDto(amountCents = 1000)
        }
        override suspend fun preview(accessToken: String, input: EntryInputDto): EntryCalculationDto = EntryCalculationDto()
        override suspend fun create(accessToken: String, input: EntryInputDto): EntrySaveResultDto =
            throw UnsupportedOperationException()
        override suspend fun update(accessToken: String, entryId: String, input: EntryInputDto): EntrySaveResultDto =
            throw UnsupportedOperationException()
        override suspend fun delete(accessToken: String, entryId: String) {}
        override suspend fun equipments(accessToken: String, clientId: String): List<EquipmentDto> = emptyList()
        override suspend fun entry(accessToken: String, entryId: String): EntryDto =
            throw UnsupportedOperationException()
        override suspend fun uploadAttachment(accessToken: String, entryId: String, bytes: ByteArray): EntryAttachmentDto =
            throw UnsupportedOperationException()
        override suspend fun attachmentBytes(accessToken: String, entryId: String, attachmentId: String): ByteArray =
            throw UnsupportedOperationException()
        override suspend fun deleteAttachment(accessToken: String, entryId: String, attachmentId: String) {}
    }

    /** A gateway that records saves instead of refusing them, for the save-flow gates. */
    private class SaveFlowGateway : EntriesGateway {
        var storedEntries: List<EntryDto> = emptyList()
        var created: EntryInputDto? = null
        var updatedId: String? = null
        var updatedInput: EntryInputDto? = null

        override suspend fun entries(accessToken: String, contractId: String, month: String): List<EntryDto> =
            storedEntries
        override suspend fun calculation(accessToken: String, entryId: String): EntryCalculationDto =
            EntryCalculationDto()
        override suspend fun preview(accessToken: String, input: EntryInputDto): EntryCalculationDto =
            EntryCalculationDto()
        override suspend fun create(accessToken: String, input: EntryInputDto): EntrySaveResultDto {
            created = input
            return result(input, "e-new")
        }
        override suspend fun update(accessToken: String, entryId: String, input: EntryInputDto): EntrySaveResultDto {
            updatedId = entryId
            updatedInput = input
            return result(input, entryId)
        }
        override suspend fun delete(accessToken: String, entryId: String) {}
        override suspend fun equipments(accessToken: String, clientId: String): List<EquipmentDto> = emptyList()
        override suspend fun entry(accessToken: String, entryId: String): EntryDto =
            throw UnsupportedOperationException()
        override suspend fun uploadAttachment(accessToken: String, entryId: String, bytes: ByteArray): EntryAttachmentDto =
            throw UnsupportedOperationException()
        override suspend fun attachmentBytes(accessToken: String, entryId: String, attachmentId: String): ByteArray =
            throw UnsupportedOperationException()
        override suspend fun deleteAttachment(accessToken: String, entryId: String, attachmentId: String) {}

        private fun result(input: EntryInputDto, id: String): EntrySaveResultDto = EntrySaveResultDto(
            id = id,
            clientUuid = input.clientUuid,
            contractId = input.contractId,
            date = input.date,
            attendance = input.attendance,
            start = input.start,
            end = input.end,
        )
    }


    /** Vigências for the contexts H3 reads (auditoria Android 30/12/2026): empty unless a test says otherwise. */
    private class FakeContractsGateway(
        var ratesByContract: Map<String, List<RateDto>> = emptyMap(),
    ) : ContractsGateway {
        override suspend fun contracts(accessToken: String, clientId: String): List<ContractDto> = emptyList()
        override suspend fun createContract(accessToken: String, input: ContractInputDto) = Unit
        override suspend fun updateContract(accessToken: String, contractId: String, input: ContractUpdateDto) = Unit
        override suspend fun deleteContract(accessToken: String, contractId: String) = Unit
        override suspend fun rates(accessToken: String, contractId: String): List<RateDto> =
            ratesByContract[contractId] ?: emptyList()
        override suspend fun createRate(accessToken: String, contractId: String, input: RateInputDto) = Unit
        override suspend fun updateRate(accessToken: String, contractId: String, rateId: String, input: RateUpdateDto) = Unit
        override suspend fun deleteRate(accessToken: String, contractId: String, rateId: String) = Unit
        override suspend fun equipments(accessToken: String, clientId: String): List<EquipmentListItemDto> = emptyList()
        override suspend fun createEquipment(accessToken: String, input: EquipmentInputDto) = Unit
        override suspend fun updateEquipment(accessToken: String, equipmentId: String, input: EquipmentInputDto) = Unit
        override suspend fun deleteEquipment(accessToken: String, equipmentId: String) = Unit
    }

    private class FakeEntriesCache : EntriesCacheStore {
        override suspend fun save(key: String, data: EntriesMonthData, savedAtEpochMs: Long) {}
        override suspend fun load(key: String): Pair<EntriesMonthData, Long>? = null
        override suspend fun clear() {}
    }

    private fun viewModel(dashboard: FakeDashboardGateway): EntriesViewModel {
        val store = FakeStore().apply {
            saved = StoredSession(
                accessToken = "access", refreshToken = "refresh",
                accessExpiresAtEpochSec = Long.MAX_VALUE / 2,
                userId = "u1", userName = "Ronaldo Mendes", userEmail = "op@example.com",
                mfaEnabled = false, sessionExpiresAt = null,
            )
        }
        val session = SessionManager(FakeAuthGateway(), store, "Emulator")
        val entries = EntriesRepository(FakeEntriesGateway(), dashboard, ContractsRepository(FakeContractsGateway(), session), session, FakeEntriesCache())
        return EntriesViewModel(entries, session)
    }

    private fun viewModel(entries: EntriesGateway, dashboard: FakeDashboardGateway): EntriesViewModel {
        val store = FakeStore().apply {
            saved = StoredSession(
                accessToken = "access", refreshToken = "refresh",
                accessExpiresAtEpochSec = Long.MAX_VALUE / 2,
                userId = "u1", userName = "Ronaldo Mendes", userEmail = "op@example.com",
                mfaEnabled = false, sessionExpiresAt = null,
            )
        }
        val session = SessionManager(FakeAuthGateway(), store, "Emulator")
        val repository = EntriesRepository(entries, dashboard, ContractsRepository(FakeContractsGateway(), session), session, FakeEntriesCache())
        return EntriesViewModel(repository, session)
    }

    @Test
    fun `a future-dated visit asks before anything is sent and cancelling sends nothing`() = runTest(dispatcher) {
        val gateway = SaveFlowGateway()
        val vm = viewModel(gateway, FakeDashboardGateway())
        vm.load()
        advanceUntilIdle()
        vm.startNew()
        val draft = vm.uiState.value.form!!.draft
        vm.updateDraft(draft.copy(dateBr = "05/01/2028"))
        advanceUntilIdle()
        vm.requestSave()
        advanceUntilIdle()
        val pending = vm.uiState.value.pendingFutureVisit
        assertNotNull(pending)
        assertTrue(pending!!.contains("está no futuro: 05/01/2028"))
        assertNull(gateway.created)
        vm.dismissFutureVisit()
        assertNull(vm.uiState.value.pendingFutureVisit)
        assertNull(gateway.created)
        assertNotNull(vm.uiState.value.form)
        // Asked again on the next attempt; confirming sends exactly that date.
        vm.requestSave()
        advanceUntilIdle()
        assertNotNull(vm.uiState.value.pendingFutureVisit)
        vm.confirmFutureVisitSave()
        advanceUntilIdle()
        assertEquals("2028-01-05", gateway.created?.date)
        assertNull(vm.uiState.value.form)
    }

    @Test
    fun `a long future visit passes both gates in the web order`() = runTest(dispatcher) {
        val gateway = SaveFlowGateway()
        val vm = viewModel(gateway, FakeDashboardGateway())
        vm.load()
        advanceUntilIdle()
        vm.startNew()
        val draft = vm.uiState.value.form!!.draft
        vm.updateDraft(draft.copy(dateBr = "05/01/2028", start = "08:00", end = "21:00"))
        advanceUntilIdle()
        vm.requestSave()
        advanceUntilIdle()
        assertNotNull(vm.uiState.value.pendingLongVisit)
        assertNull(vm.uiState.value.pendingFutureVisit)
        assertNull(gateway.created)
        vm.confirmLongVisitSave()
        advanceUntilIdle()
        assertNull(vm.uiState.value.pendingLongVisit)
        assertNotNull(vm.uiState.value.pendingFutureVisit)
        assertNull(gateway.created)
        vm.confirmFutureVisitSave()
        advanceUntilIdle()
        assertEquals("2028-01-05", gateway.created?.date)
    }

    @Test
    fun `editing a stored future visit without changing its date never asks`() = runTest(dispatcher) {
        val stored = EntryDto(
            id = "e1", clientUuid = "u1", contractId = "ct-1", date = "2028-01-05",
            attendance = "BILLED", start = "08:00", end = "17:00",
        )
        val gateway = SaveFlowGateway().apply { storedEntries = listOf(stored) }
        val vm = viewModel(gateway, FakeDashboardGateway())
        vm.load()
        advanceUntilIdle()
        val item = vm.uiState.value.monthData!!.items.first()
        vm.startEdit(item)
        vm.requestSave()
        advanceUntilIdle()
        assertNull(vm.uiState.value.pendingFutureVisit)
        assertNull(vm.uiState.value.pendingLongVisit)
        assertEquals("e1", gateway.updatedId)
        assertEquals("2028-01-05", gateway.updatedInput?.date)
    }

    @Test
    fun `re-entering shows a client created during the same session`() = runTest(dispatcher) {
        val dashboard = FakeDashboardGateway()
        val vm = viewModel(dashboard)
        vm.load()
        advanceUntilIdle()
        assertEquals(listOf("cl-1"), vm.uiState.value.contexts.map { it.client.id })
        assertEquals("cl-1", vm.uiState.value.selectedClientId)

        // The operator creates a second client in Clientes and comes back:
        // the selector must include it without restarting the app (H-01).
        dashboard.clientsList = dashboard.clientsList +
            ClientDto("cl-2", "Padaria Aurora", "99888777000155")
        dashboard.contractsList = dashboard.contractsList +
            ContractDto("ct-2", "cl-2", "HOURLY_FROM_FIRST_VISIT", "VARIABLE")
        vm.load()
        advanceUntilIdle()
        val state = vm.uiState.value
        assertEquals(listOf("cl-1", "cl-2"), state.contexts.map { it.client.id })
        // The selection the operator was working with is kept.
        assertEquals("cl-1", state.selectedClientId)
        assertEquals("ct-1", state.selectedContractId)
    }

    @Test
    fun `re-entering after the selected client vanished falls back to the remaining one`() = runTest(dispatcher) {
        val dashboard = FakeDashboardGateway().apply {
            clientsList = clientsList + ClientDto("cl-2", "Padaria Aurora", "99888777000155")
            contractsList = contractsList + ContractDto("ct-2", "cl-2", "HOURLY_FROM_FIRST_VISIT", "VARIABLE")
        }
        val vm = viewModel(dashboard)
        vm.load()
        advanceUntilIdle()
        vm.selectClient("cl-2")
        advanceUntilIdle()
        assertEquals("cl-2", vm.uiState.value.selectedClientId)

        // The selected client is sent to the Lixeira elsewhere; coming
        // back, the screen falls back to the remaining client.
        dashboard.clientsList = dashboard.clientsList.filterNot { it.id == "cl-2" }
        dashboard.contractsList = dashboard.contractsList.filterNot { it.clientId == "cl-2" }
        vm.load()
        advanceUntilIdle()
        val state = vm.uiState.value
        assertEquals(listOf("cl-1"), state.contexts.map { it.client.id })
        assertEquals("cl-1", state.selectedClientId)
        assertEquals("ct-1", state.selectedContractId)
    }

    @Test
    fun `a failed context re-read keeps the clients already on screen`() = runTest(dispatcher) {
        val dashboard = FakeDashboardGateway()
        val vm = viewModel(dashboard)
        vm.load()
        advanceUntilIdle()
        assertEquals(listOf("cl-1"), vm.uiState.value.contexts.map { it.client.id })

        dashboard.failure = NetworkException()
        vm.load()
        advanceUntilIdle()
        assertEquals(listOf("cl-1"), vm.uiState.value.contexts.map { it.client.id })
        assertEquals("cl-1", vm.uiState.value.selectedClientId)
    }

    @Test
    fun `a late entries response from another client does not overwrite the selected month`() = runTest(dispatcher) {
        val dashboard = FakeDashboardGateway().apply {
            clientsList = listOf(
                ClientDto("cl-1", "Mercado Bom Dia", "11222333000181"),
                ClientDto("cl-2", "Padaria Aurora", "99888777000155"),
            )
            contractsList = listOf(
                ContractDto("ct-1", "cl-1", "HOURLY_FROM_FIRST_VISIT", "VARIABLE"),
                ContractDto("ct-2", "cl-2", "HOURLY_FROM_FIRST_VISIT", "VARIABLE"),
            )
        }
        val gateway = GatedEntriesGateway().apply {
            entriesByContract = mapOf(
                "ct-1" to listOf(EntryDto("e1", "u1", "ct-1", "2026-09-02", "BILLED", "08:00", "09:00")),
                "ct-2" to listOf(EntryDto("e2", "u2", "ct-2", "2026-09-03", "BILLED", "10:00", "11:00")),
            )
        }
        val vm = viewModel(gateway, dashboard)
        vm.load()
        advanceUntilIdle()
        assertEquals("ct-1", vm.uiState.value.selectedContractId)
        assertTrue(gateway.entriesGates.containsKey("ct-1"))

        vm.selectClient("cl-2")
        advanceUntilIdle()
        assertEquals("ct-2", vm.uiState.value.selectedContractId)
        assertNull(vm.uiState.value.monthData)

        gateway.entriesGates.getValue("ct-1").complete(Unit)
        advanceUntilIdle()
        assertEquals("the late response from ct-1 must not fill the month of ct-2", null, vm.uiState.value.monthData)
        assertNull(vm.uiState.value.errorMessage)

        gateway.entriesGates.getValue("ct-2").complete(Unit)
        advanceUntilIdle()
        assertEquals("ct-2", vm.uiState.value.monthData?.contractId)
        assertEquals("Padaria Aurora", vm.uiState.value.monthData?.clientName)
        assertEquals(listOf("e2"), vm.uiState.value.monthData?.items?.map { it.entry.id })
    }

    @Test
    fun `a failed recalculation from the previous client does not surface on the new month`() = runTest(dispatcher) {
        val dashboard = FakeDashboardGateway().apply {
            clientsList = listOf(
                ClientDto("cl-1", "Mercado Bom Dia", "11222333000181"),
                ClientDto("cl-2", "Padaria Aurora", "99888777000155"),
            )
            contractsList = listOf(
                ContractDto("ct-1", "cl-1", "HOURLY_FROM_FIRST_VISIT", "VARIABLE"),
                ContractDto("ct-2", "cl-2", "HOURLY_FROM_FIRST_VISIT", "VARIABLE"),
            )
        }
        val gateway = GatedEntriesGateway().apply {
            entriesByContract = mapOf(
                "ct-1" to listOf(EntryDto("e1", "u1", "ct-1", "2026-09-02", "BILLED", "08:00", "09:00")),
                "ct-2" to listOf(EntryDto("e2", "u2", "ct-2", "2026-09-03", "BILLED", "10:00", "11:00")),
            )
        }
        val vm = viewModel(gateway, dashboard)
        vm.load()
        advanceUntilIdle()
        gateway.entriesGates.getValue("ct-1").complete(Unit)
        advanceUntilIdle()
        val oldItem = vm.uiState.value.monthData!!.items.first()
        gateway.blockRecalculation = true
        vm.retryCalculation(oldItem)
        advanceUntilIdle()
        assertTrue(gateway.calculationGates.containsKey("e1"))
        gateway.blockRecalculation = false

        vm.selectClient("cl-2")
        advanceUntilIdle()
        gateway.entriesGates.getValue("ct-2").complete(Unit)
        advanceUntilIdle()
        assertEquals("ct-2", vm.uiState.value.monthData?.contractId)

        gateway.calculationGates.getValue("e1").completeExceptionally(IllegalStateException("stale failure"))
        advanceUntilIdle()
        assertNull("a stale recalculation failure must not show on the new month", vm.uiState.value.actionError)
        assertEquals("ct-2", vm.uiState.value.monthData?.contractId)
        assertEquals(listOf("e2"), vm.uiState.value.monthData?.items?.map { it.entry.id })
    }

    @Test
    fun `retrying a calculation keeps the card's parts breakdown`() = runTest(dispatcher) {
        val dashboard = FakeDashboardGateway().apply {
            summaryOverride = MonthSummaryDto(
                contractId = "ct-1", month = "2026-12",
                totals = SummaryTotalsDto(1_000),
                partsTotalCents = 9_990,
                parts = listOf(SummaryPartDto(id = "p1", entryId = "e1", name = "Peça", costCents = 9_990)),
            )
        }
        val gateway = GatedEntriesGateway().apply {
            entriesByContract = mapOf(
                "ct-1" to listOf(EntryDto("e1", "u1", "ct-1", "2026-12-02", "BILLED", "08:00", "09:00")),
            )
        }
        val vm = viewModel(gateway, dashboard)
        vm.load()
        advanceUntilIdle()
        gateway.entriesGates.getValue("ct-1").complete(Unit)
        advanceUntilIdle()
        val before = vm.uiState.value.monthData!!.items.single()
        assertEquals(9_990L, before.partsCents)

        vm.retryCalculation(before)
        advanceUntilIdle()
        val after = vm.uiState.value.monthData!!.items.single()
        assertEquals(9_990L, after.partsCents)
        assertEquals(1_000L, after.amountCents)
    }
    // ── The month follows the contract (the web's rule, PR #170) ─────────

    private fun rateDto(contractId: String, from: String, to: String? = null) = RateDto(
        id = "r-$contractId-$from", contractId = contractId, effectiveFrom = from, effectiveTo = to,
        normalStart = "08:00", normalEnd = "18:00", extraEnd = "22:00",
        normalRateCents = 20000, extraRateCents = 28600, specialRateCents = 33000,
    )

    private fun viewModelWithRates(
        dashboard: FakeDashboardGateway,
        ratesByContract: Map<String, List<RateDto>>,
    ): EntriesViewModel {
        val store = FakeStore().apply {
            saved = StoredSession(
                accessToken = "access", refreshToken = "refresh",
                accessExpiresAtEpochSec = Long.MAX_VALUE / 2,
                userId = "u1", userName = "Ronaldo Mendes", userEmail = "op@example.com",
                mfaEnabled = false, sessionExpiresAt = null,
            )
        }
        val session = SessionManager(FakeAuthGateway(), store, "Emulator")
        val entries = EntriesRepository(
            FakeEntriesGateway(), dashboard,
            ContractsRepository(FakeContractsGateway(ratesByContract), session),
            session, FakeEntriesCache(),
        )
        return EntriesViewModel(entries, session)
    }

    /** Steps the month stepper to an absolute month, from wherever it is. */
    private fun shiftTo(vm: EntriesViewModel, target: String) {
        val delta = java.time.temporal.ChronoUnit.MONTHS.between(
            java.time.YearMonth.parse(vm.uiState.value.month), java.time.YearMonth.parse(target),
        )
        if (delta != 0L) vm.shiftMonth(delta)
    }

    private fun twoContractDashboard() = FakeDashboardGateway().apply {
        contractsList = listOf(
            ContractDto("ct-wide", "cl-1", "HOURLY_FROM_FIRST_VISIT", "VARIABLE"),
            ContractDto("ct-narrow", "cl-1", "HOURLY_FROM_FIRST_VISIT", "FIXED_MONTHLY"),
        )
    }

    private val twoContractRates = mapOf(
        "ct-wide" to listOf(rateDto("ct-wide", "2026-01-01", "2026-12-31")),
        "ct-narrow" to listOf(rateDto("ct-narrow", "2026-08-01", "2026-10-31")),
    )

    @Test
    fun `switching contract moves the month into the vigencia in both directions`() = runTest(dispatcher) {
        val vm = viewModelWithRates(twoContractDashboard(), twoContractRates)
        vm.load()
        advanceUntilIdle()
        vm.selectContract("ct-wide")
        advanceUntilIdle()
        shiftTo(vm, "2026-05")
        advanceUntilIdle()
        assertEquals("2026-05", vm.uiState.value.month)
        assertEquals("ct-wide", vm.uiState.value.selectedContractId)

        vm.selectContract("ct-narrow")
        advanceUntilIdle()
        assertEquals("a month before the vigencia moves to its first month", "2026-08", vm.uiState.value.month)

        vm.selectContract("ct-wide")
        advanceUntilIdle()
        assertEquals("a month already inside the wider contract is not moved", "2026-08", vm.uiState.value.month)

        shiftTo(vm, "2026-12")
        advanceUntilIdle()
        assertEquals("2026-12", vm.uiState.value.month)
        vm.selectContract("ct-narrow")
        advanceUntilIdle()
        assertEquals("a month past the end moves back to the last month", "2026-10", vm.uiState.value.month)
    }

    @Test
    fun `re-selecting the same contract never moves the month`() = runTest(dispatcher) {
        val vm = viewModelWithRates(twoContractDashboard(), twoContractRates)
        vm.load()
        advanceUntilIdle()
        vm.selectContract("ct-narrow")
        advanceUntilIdle()
        // The operator steps deliberately to a month outside the span:
        // that month is theirs, and a refresh on the same contract must
        // not drag it back.
        shiftTo(vm, "2026-12")
        advanceUntilIdle()
        assertEquals("2026-12", vm.uiState.value.month)
        vm.selectContract("ct-narrow")
        advanceUntilIdle()
        assertEquals("2026-12", vm.uiState.value.month)
    }

    @Test
    fun `a deep link's explicit month wins over the follow-the-contract rule`() = runTest(dispatcher) {
        val vm = viewModelWithRates(twoContractDashboard(), twoContractRates)
        vm.load()
        advanceUntilIdle()
        vm.applyDeepLink("ct-narrow", "2026-05")
        advanceUntilIdle()
        assertEquals("ct-narrow", vm.uiState.value.selectedContractId)
        assertEquals("the explicit month of the link is kept, outside the vigencia", "2026-05", vm.uiState.value.month)
    }

    @Test
    fun `switching client moves the month into the new client's contract span`() = runTest(dispatcher) {
        val dashboard = FakeDashboardGateway().apply {
            clientsList = listOf(
                ClientDto("cl-1", "Mercado Bom Dia", "11222333000181"),
                ClientDto("cl-2", "Mercado Santa Clara", "45678901000175"),
            )
            contractsList = listOf(
                ContractDto("ct-wide", "cl-1", "HOURLY_FROM_FIRST_VISIT", "VARIABLE"),
                ContractDto("ct-sc", "cl-2", "HOURLY_FROM_FIRST_VISIT", "FIXED_MONTHLY"),
            )
        }
        val rates = mapOf(
            "ct-wide" to listOf(rateDto("ct-wide", "2026-01-01", "2026-12-31")),
            "ct-sc" to listOf(rateDto("ct-sc", "2026-08-01", "2026-10-31")),
        )
        val vm = viewModelWithRates(dashboard, rates)
        vm.load()
        advanceUntilIdle()
        assertEquals("cl-1", vm.uiState.value.selectedClientId)
        shiftTo(vm, "2026-05")
        advanceUntilIdle()
        assertEquals("2026-05", vm.uiState.value.month)

        // The case Wilkin captured (01/01/2027): Santa Clara's contract
        // runs 08/2026-10/2026 and the screen sat on 05/2026, all zero.
        vm.selectClient("cl-2")
        advanceUntilIdle()
        assertEquals("ct-sc", vm.uiState.value.selectedContractId)
        assertEquals("2026-08", vm.uiState.value.month)
    }
}
