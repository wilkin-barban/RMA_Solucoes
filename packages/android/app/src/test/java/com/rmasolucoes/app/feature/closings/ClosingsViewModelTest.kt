package com.rmasolucoes.app.feature.closings

import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ClosingDetailDto
import com.rmasolucoes.app.core.network.ClosingDto
import com.rmasolucoes.app.core.network.ClosingsGateway
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.ContractInputDto
import com.rmasolucoes.app.core.network.ContractsGateway
import com.rmasolucoes.app.core.network.ContractUpdateDto
import com.rmasolucoes.app.core.network.EquipmentInputDto
import com.rmasolucoes.app.core.network.EquipmentListItemDto
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.core.network.RateInputDto
import com.rmasolucoes.app.core.network.RateUpdateDto
import com.rmasolucoes.app.core.network.CreateClosingInputDto
import com.rmasolucoes.app.core.network.CreateClosingResultDto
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
import com.rmasolucoes.app.core.network.InvoiceInputDto
import com.rmasolucoes.app.core.network.InvoiceResultDto
import com.rmasolucoes.app.core.network.LatestReleaseDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.MonthSummaryDto
import com.rmasolucoes.app.core.network.PaymentInputDto
import com.rmasolucoes.app.core.network.PaymentResultDto
import com.rmasolucoes.app.core.network.RadarDto
import com.rmasolucoes.app.core.network.ReopenInputDto
import com.rmasolucoes.app.core.network.TransitionInputDto
import com.rmasolucoes.app.core.network.TransitionResultDto
import com.rmasolucoes.app.data.contracts.ContractsRepository
import com.rmasolucoes.app.data.closings.ClosingMonthData
import com.rmasolucoes.app.data.closings.ClosingsCacheStore
import com.rmasolucoes.app.data.closings.ClosingsRepository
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
import org.junit.Before
import org.junit.Test

/**
 * Fechamento screen behaviour around the client selector (audit H-01):
 * re-entering the screen re-reads the contexts from the server, so a
 * client created in Clientes during the same session appears in the
 * chips without restarting the app — the Histórico pattern.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ClosingsViewModelTest {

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
        var clientsList: List<ClientDto> = listOf(
            ClientDto("cl-1", "Mercado Bom Dia", "11222333000181"),
        )
        var contractsList: List<ContractDto> = listOf(
            ContractDto("ct-1", "cl-1", "HOURLY_FROM_FIRST_VISIT", "VARIABLE"),
        )

        var summaryGate: (suspend (String, String) -> Unit)? = null

        override suspend fun contracts(accessToken: String): List<ContractDto> = contractsList
        override suspend fun clients(accessToken: String): List<ClientDto> = clientsList
        override suspend fun monthSummary(accessToken: String, contractId: String, month: String): MonthSummaryDto {
            summaryGate?.invoke(contractId, month)
            return MonthSummaryDto(contractId = contractId, month = month)
        }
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

    private class FakeClosingsGateway : ClosingsGateway {
        override suspend fun closings(accessToken: String, contractId: String, month: String): List<ClosingDto> = emptyList()
        override suspend fun detail(accessToken: String, closingId: String): ClosingDetailDto =
            throw UnsupportedOperationException()
        override suspend fun create(accessToken: String, input: CreateClosingInputDto): CreateClosingResultDto =
            throw UnsupportedOperationException()
        override suspend fun transition(accessToken: String, closingId: String, input: TransitionInputDto): TransitionResultDto =
            throw UnsupportedOperationException()
        override suspend fun registerInvoice(accessToken: String, closingId: String, input: InvoiceInputDto): InvoiceResultDto =
            throw UnsupportedOperationException()
        override suspend fun registerPayment(accessToken: String, closingId: String, input: PaymentInputDto): PaymentResultDto =
            throw UnsupportedOperationException()
        override suspend fun reopen(accessToken: String, closingId: String, input: ReopenInputDto): TransitionResultDto =
            throw UnsupportedOperationException()
        override suspend fun pdfBytes(accessToken: String, closingId: String): ByteArray = "%PDF-1.4 fake".toByteArray()
    }

    private class FakeClosingsCache : ClosingsCacheStore {
        override suspend fun save(key: String, data: ClosingMonthData, savedAtEpochMs: Long) {}
        override suspend fun load(key: String): Pair<ClosingMonthData, Long>? = null
        override suspend fun clear() {}
    }

    private fun viewModel(dashboard: FakeDashboardGateway): ClosingsViewModel {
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
        val closings = ClosingsRepository(FakeClosingsGateway(), dashboard, entries, session, FakeClosingsCache())
        return ClosingsViewModel(closings, session)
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
    fun `a late month response from another client does not overwrite the selected month`() = runTest(dispatcher) {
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
        val gates = mutableMapOf<String, CompletableDeferred<Unit>>()
        // Simulate a response that still arrives after the earlier month load was cancelled:
        // the screen must reject it by its own client/contract/month selection key.
        dashboard.summaryGate = { contractId, _ ->
            val gate = gates.getOrPut(contractId) { CompletableDeferred() }
            try { gate.await() } catch (_: CancellationException) { /* stale server reply continues */ }
        }
        val vm = viewModel(dashboard)
        vm.load()
        advanceUntilIdle()
        assertEquals("ct-1", vm.uiState.value.selectedContractId)
        assertEquals(true, gates.containsKey("ct-1"))

        vm.selectClient("cl-2")
        advanceUntilIdle()
        assertEquals("ct-2", vm.uiState.value.selectedContractId)
        assertEquals(null, vm.uiState.value.monthData)

        gates.getValue("ct-1").complete(Unit)
        advanceUntilIdle()
        assertEquals("the late response from ct-1 must not fill the month of ct-2", null, vm.uiState.value.monthData)
        assertEquals(null, vm.uiState.value.errorMessage)

        gates.getValue("ct-2").complete(Unit)
        advanceUntilIdle()
        assertEquals("ct-2", vm.uiState.value.monthData?.contractId)
        assertEquals("Padaria Aurora", vm.uiState.value.monthData?.clientName)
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
    ): ClosingsViewModel {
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
        val closings = ClosingsRepository(FakeClosingsGateway(), dashboard, entries, session, FakeClosingsCache())
        return ClosingsViewModel(closings, session)
    }

    /** Steps the month stepper to an absolute month, from wherever it is. */
    private fun shiftTo(vm: ClosingsViewModel, target: String) {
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
        shiftTo(vm, "2026-12")
        advanceUntilIdle()
        assertEquals("2026-12", vm.uiState.value.month)
        vm.selectContract("ct-narrow")
        advanceUntilIdle()
        assertEquals("2026-12", vm.uiState.value.month)
    }

    @Test
    fun `an explicit month from History wins over the follow-the-contract rule`() = runTest(dispatcher) {
        val vm = viewModelWithRates(twoContractDashboard(), twoContractRates)
        vm.load()
        advanceUntilIdle()
        // «Abrir mês» on a closing outside the contract's vigencia: the
        // month the operator chose in History is the one that opens.
        vm.applyDeepLink("ct-narrow", "2026-05")
        advanceUntilIdle()
        assertEquals("ct-narrow", vm.uiState.value.selectedContractId)
        assertEquals("the explicit month of the closing is kept, outside the vigencia", "2026-05", vm.uiState.value.month)
    }
}
