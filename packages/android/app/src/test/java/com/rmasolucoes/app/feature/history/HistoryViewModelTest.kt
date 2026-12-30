package com.rmasolucoes.app.feature.history

import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ClosingDetailDto
import com.rmasolucoes.app.core.network.ClosingDto
import com.rmasolucoes.app.core.network.ClosingsGateway
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.ContractInputDto
import com.rmasolucoes.app.core.network.ContractUpdateDto
import com.rmasolucoes.app.core.network.ContractsGateway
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
import com.rmasolucoes.app.core.network.EquipmentInputDto
import com.rmasolucoes.app.core.network.EquipmentListItemDto
import com.rmasolucoes.app.core.network.HistoryGateway
import com.rmasolucoes.app.core.network.HistoryRowDto
import com.rmasolucoes.app.core.network.InboxItemDto
import com.rmasolucoes.app.core.network.InboxPageDto
import com.rmasolucoes.app.core.network.InvoiceInputDto
import com.rmasolucoes.app.core.network.InvoiceResultDto
import com.rmasolucoes.app.core.network.LatestReleaseDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.MonthSummaryDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.PaymentInputDto
import com.rmasolucoes.app.core.network.PaymentResultDto
import com.rmasolucoes.app.core.network.RadarDto
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.core.network.RateInputDto
import com.rmasolucoes.app.core.network.RateUpdateDto
import com.rmasolucoes.app.core.network.ReopenInputDto
import com.rmasolucoes.app.core.network.TransitionInputDto
import com.rmasolucoes.app.core.network.TransitionResultDto
import com.rmasolucoes.app.data.closings.ClosingMonthData
import com.rmasolucoes.app.data.closings.ClosingsCacheStore
import com.rmasolucoes.app.data.closings.ClosingsRepository
import com.rmasolucoes.app.data.contracts.ContractsRepository
import com.rmasolucoes.app.data.entries.EntriesCacheStore
import com.rmasolucoes.app.data.entries.EntriesMonthData
import com.rmasolucoes.app.data.entries.EntriesRepository
import com.rmasolucoes.app.data.history.HistoryCacheStore
import com.rmasolucoes.app.data.history.HistoryRepository
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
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
 * Histórico screen behaviour (Fase 2, increment 3): the filters reach the
 * server as the web's query, a malformed year never leaves the phone,
 * «Histórico do cliente» resets the form around the one client, and the
 * share actions carry the server's PDF and the web's summary text.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class HistoryViewModelTest {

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

    private class FakeHistoryGateway : HistoryGateway {
        var failure: Exception? = null
        var rows: List<HistoryRowDto> = emptyList()
        val queries = mutableListOf<Map<String, String>>()
        val gates = mutableMapOf<String, CompletableDeferred<Unit>>()
        val rowsByStatus = mutableMapOf<String, List<HistoryRowDto>>()

        override suspend fun history(accessToken: String, query: Map<String, String>): List<HistoryRowDto> {
            failure?.let { throw it }
            queries += query
            val status = query["paymentStatus"].orEmpty()
            gates[status]?.await()
            return rowsByStatus[status] ?: rows
        }
    }

    private class FakeDashboardGateway : DashboardGateway {
        override suspend fun contracts(accessToken: String): List<ContractDto> =
            listOf(ContractDto("ct-1", "cl-1", "HOURLY_FROM_FIRST_VISIT", "VARIABLE"))
        override suspend fun clients(accessToken: String): List<ClientDto> =
            listOf(ClientDto("cl-1", "Mercado Bom Dia", "11222333000181"))
        override suspend fun monthSummary(accessToken: String, contractId: String, month: String): MonthSummaryDto =
            throw UnsupportedOperationException()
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

    private class FakeEntriesCache : EntriesCacheStore {
        override suspend fun save(key: String, data: EntriesMonthData, savedAtEpochMs: Long) {}
        override suspend fun load(key: String): Pair<EntriesMonthData, Long>? = null
        override suspend fun clear() {}
    }

    private class FakeHistoryCache : HistoryCacheStore {
        val snapshots = mutableMapOf<String, Pair<List<HistoryRowDto>, Long>>()
        override suspend fun save(key: String, rows: List<HistoryRowDto>, savedAtEpochMs: Long) {
            snapshots[key] = rows to savedAtEpochMs
        }
        override suspend fun load(key: String): Pair<List<HistoryRowDto>, Long>? = snapshots[key]
        override suspend fun clear() { snapshots.clear() }
    }

    /** Only the vigências matter here: the repository forwards them for the contract labels. */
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

    private class FakeClosingsGateway : ClosingsGateway {
        var failure: Exception? = null
        var pdf: ByteArray = "%PDF-1.4 fake".toByteArray()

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
        override suspend fun pdfBytes(accessToken: String, closingId: String): ByteArray {
            failure?.let { throw it }
            return pdf
        }
    }

    private class FakeClosingsCache : ClosingsCacheStore {
        override suspend fun save(key: String, data: ClosingMonthData, savedAtEpochMs: Long) {}
        override suspend fun load(key: String): Pair<ClosingMonthData, Long>? = null
        override suspend fun clear() {}
    }

    private fun row(closingId: String, paidAt: String? = null) = HistoryRowDto(
        contractId = "ct-1", clientId = "cl-1", clientName = "Mercado Bom Dia",
        clientCnpj = "11222333000181", contractType = "VARIABLE",
        billingMode = "HOURLY_FROM_FIRST_VISIT", month = "2026-12",
        closingId = closingId, state = if (paidAt != null) "PAID" else "BILLED",
        calculatedTotalCents = 219_000, totalMinutes = 450,
        paymentStatus = if (paidAt != null) "paid" else "pending", paidAt = paidAt,
        internalPdfAvailable = true,
    )

    private fun viewModel(
        history: FakeHistoryGateway,
        closings: FakeClosingsGateway = FakeClosingsGateway(),
    ): HistoryViewModel {
        val store = FakeStore().apply {
            saved = StoredSession(
                accessToken = "access", refreshToken = "refresh",
                accessExpiresAtEpochSec = Long.MAX_VALUE / 2,
                userId = "u1", userName = "Ronaldo Mendes", userEmail = "op@example.com",
                mfaEnabled = false, sessionExpiresAt = null,
            )
        }
        val session = SessionManager(FakeAuthGateway(), store, "Emulator")
        val dashboard = FakeDashboardGateway()
        val entries = EntriesRepository(FakeEntriesGateway(), dashboard, ContractsRepository(FakeContractsGateway(), session), session, FakeEntriesCache())
        val historyRepo = HistoryRepository(history, entries, ContractsRepository(FakeContractsGateway(), session), session, FakeHistoryCache())
        val closingsRepo = ClosingsRepository(closings, dashboard, entries, session, FakeClosingsCache())
        return HistoryViewModel(historyRepo, closingsRepo)
    }

    @Test
    fun `a failed reload clears the previous rows like the web`() = runTest(dispatcher) {
        val gateway = FakeHistoryGateway().apply { rows = listOf(row("a", paidAt = "2026-12-15T10:00:00Z")) }
        val vm = viewModel(gateway)
        advanceUntilIdle()
        assertEquals(1, vm.uiState.value.rows.size)
        gateway.failure = NetworkException()
        vm.onPaymentStatusChange("pending")
        advanceUntilIdle()
        val state = vm.uiState.value
        assertEquals(emptyList<HistoryRowDto>(), state.rows)
        assertNotNull(state.errorMessage)
    }

    @Test
    fun `load after a server side change shows the fresh rows`() = runTest(dispatcher) {
        val gateway = FakeHistoryGateway().apply { rows = listOf(row("a")) }
        val vm = viewModel(gateway)
        advanceUntilIdle()
        assertEquals(listOf("a"), vm.uiState.value.rows.map { it.closingId })
        // The closing is paid in Fechamento; coming back, the screen
        // reloads on entry and must not keep the stale pending row.
        gateway.rows = listOf(row("a", paidAt = "2026-12-20T13:23:44Z"))
        vm.load()
        advanceUntilIdle()
        val state = vm.uiState.value
        assertEquals("paid", state.rows.single().paymentStatus)
        assertEquals("2026-12-20T13:23:44Z", state.rows.single().paidAt)
    }

    @Test
    fun `the first load shows the archive rows`() = runTest(dispatcher) {
        val gateway = FakeHistoryGateway().apply { rows = listOf(row("a", paidAt = "2026-12-15T10:00:00Z")) }
        val vm = viewModel(gateway)
        advanceUntilIdle()
        val state = vm.uiState.value
        assertEquals(false, state.isLoading)
        assertEquals(listOf("a"), state.rows.map { it.closingId })
        assertNull(state.errorMessage)
        assertEquals(1, state.contexts.size)
    }

    @Test
    fun `a filter change reloads with the web query`() = runTest(dispatcher) {
        val gateway = FakeHistoryGateway()
        val vm = viewModel(gateway)
        advanceUntilIdle()
        vm.onPaymentStatusChange("paid")
        advanceUntilIdle()
        assertEquals(mapOf("paymentStatus" to "paid"), gateway.queries.last())
        vm.onMonthChange("12")
        advanceUntilIdle()
        assertEquals(mapOf("paymentStatus" to "paid", "month" to "12"), gateway.queries.last())
    }

    @Test
    fun `a malformed year is named and never reaches the server`() = runTest(dispatcher) {
        val gateway = FakeHistoryGateway()
        val vm = viewModel(gateway)
        advanceUntilIdle()
        val callsBefore = gateway.queries.size
        vm.onYearChange("26")
        advanceUntilIdle()
        assertEquals("Informe um ano com quatro dígitos.", vm.uiState.value.yearError)
        assertEquals(callsBefore, gateway.queries.size)
        vm.onYearChange("2026")
        advanceUntilIdle()
        assertNull(vm.uiState.value.yearError)
        assertEquals("2026", gateway.queries.last()["year"])
    }

    @Test
    fun `filter by client resets the form around the one client`() = runTest(dispatcher) {
        val gateway = FakeHistoryGateway().apply { rows = listOf(row("a")) }
        val vm = viewModel(gateway)
        advanceUntilIdle()
        vm.onPaymentStatusChange("paid")
        advanceUntilIdle()
        vm.filterByClient(vm.uiState.value.rows.single())
        advanceUntilIdle()
        val state = vm.uiState.value
        assertEquals("cl-1", state.filters.clientId)
        assertEquals("", state.filters.paymentStatus)
        assertEquals("Mercado Bom Dia", state.clientFilterLabel)
        assertEquals(mapOf("clientId" to "cl-1"), gateway.queries.last())
    }

    @Test
    fun `an empty answer is an honest empty state, not an error`() = runTest(dispatcher) {
        val gateway = FakeHistoryGateway().apply { rows = emptyList() }
        val vm = viewModel(gateway)
        advanceUntilIdle()
        vm.onPaymentStatusChange("paid")
        advanceUntilIdle()
        val state = vm.uiState.value
        assertTrue(state.rows.isEmpty())
        assertNull(state.errorMessage)
    }

    @Test
    fun `a load failure surfaces its message`() = runTest(dispatcher) {
        val gateway = FakeHistoryGateway().apply { failure = NetworkException() }
        val vm = viewModel(gateway)
        advanceUntilIdle()
        assertNotNull(vm.uiState.value.errorMessage)
    }

    @Test
    fun `the pdf action carries the server bytes to the share sheet`() = runTest(dispatcher) {
        val gateway = FakeHistoryGateway().apply { rows = listOf(row("a")) }
        val vm = viewModel(gateway)
        advanceUntilIdle()
        vm.downloadPdf(vm.uiState.value.rows.single())
        advanceUntilIdle()
        val share = vm.uiState.value.pdfToShare
        assertNotNull(share)
        assertEquals("2026-12", share!!.month)
        assertTrue(String(share.bytes).startsWith("%PDF-"))
    }

    @Test
    fun `a failed pdf download explains itself once`() = runTest(dispatcher) {
        val gateway = FakeHistoryGateway().apply { rows = listOf(row("a")) }
        val closings = FakeClosingsGateway().apply { failure = NetworkException() }
        val vm = viewModel(gateway, closings)
        advanceUntilIdle()
        vm.downloadPdf(vm.uiState.value.rows.single())
        advanceUntilIdle()
        assertNull(vm.uiState.value.pdfToShare)
        assertNotNull(vm.uiState.value.shareError)
    }

    @Test
    fun `the summary action carries the web text`() = runTest(dispatcher) {
        val gateway = FakeHistoryGateway().apply { rows = listOf(row("a")) }
        val vm = viewModel(gateway)
        advanceUntilIdle()
        vm.shareSummary(vm.uiState.value.rows.single())
        assertEquals(
            "Fechamento 12/2026 · Mercado Bom Dia\nTotal 07h30 · R$ 2.190,00",
            vm.uiState.value.summaryToShare,
        )
    }

    @Test
    fun `a filter change shows loading, drops stale rows and a late answer cannot win`() = runTest(dispatcher) {
        val gateway = FakeHistoryGateway().apply { rows = listOf(row("old")) }
        val vm = viewModel(gateway)
        advanceUntilIdle()
        assertEquals(listOf("old"), vm.uiState.value.rows.map { it.closingId })

        val paidGate = CompletableDeferred<Unit>()
        val pendingGate = CompletableDeferred<Unit>()
        gateway.gates["paid"] = paidGate
        gateway.gates["pending"] = pendingGate
        gateway.rowsByStatus["paid"] = listOf(row("paid"))
        gateway.rowsByStatus["pending"] = listOf(row("pending"))

        vm.onPaymentStatusChange("paid")
        assertTrue(vm.uiState.value.isLoading)
        assertTrue(vm.uiState.value.rows.isEmpty())
        advanceUntilIdle()

        vm.onPaymentStatusChange("pending")
        assertTrue(vm.uiState.value.isLoading)
        assertTrue(vm.uiState.value.rows.isEmpty())
        advanceUntilIdle()

        pendingGate.complete(Unit)
        advanceUntilIdle()
        assertEquals(listOf("pending"), vm.uiState.value.rows.map { it.closingId })
        assertEquals(false, vm.uiState.value.isLoading)

        paidGate.complete(Unit)
        advanceUntilIdle()
        assertEquals(listOf("pending"), vm.uiState.value.rows.map { it.closingId })
        assertEquals(false, vm.uiState.value.isLoading)
    }
}
