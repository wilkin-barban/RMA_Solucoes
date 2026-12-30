package com.rmasolucoes.app.data.history

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.ContractInputDto
import com.rmasolucoes.app.core.network.ContractUpdateDto
import com.rmasolucoes.app.core.network.ContractsGateway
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
import com.rmasolucoes.app.core.network.LatestReleaseDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.MonthSummaryDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.RadarDto
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.core.network.RateInputDto
import com.rmasolucoes.app.core.network.RateUpdateDto
import com.rmasolucoes.app.data.contracts.ContractsRepository
import com.rmasolucoes.app.data.entries.EntriesCacheStore
import com.rmasolucoes.app.data.entries.EntriesMonthData
import com.rmasolucoes.app.data.entries.EntriesRepository
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.fail
import org.junit.Test
import java.time.Instant

/**
 * Histórico repository (Fase 2, increment 3): server-first reads in the
 * web's order, with the offline snapshot of decision 2A behind them —
 * keyed by the filter set, so one filter's answer is never served as
 * another's.
 */
class HistoryRepositoryTest {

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
        var lastQuery: Map<String, String>? = null

        override suspend fun history(accessToken: String, query: Map<String, String>): List<HistoryRowDto> {
            failure?.let { throw it }
            lastQuery = query
            return rows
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

    private class FakeCache : HistoryCacheStore {
        val snapshots = mutableMapOf<String, Pair<List<HistoryRowDto>, Long>>()
        var saveFailure: Exception? = null
        override suspend fun save(key: String, rows: List<HistoryRowDto>, savedAtEpochMs: Long) {
            saveFailure?.let { throw it }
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

    private fun row(closingId: String, paidAt: String? = null) = HistoryRowDto(
        contractId = "ct-1", clientId = "cl-1", clientName = "Mercado Bom Dia",
        contractType = "VARIABLE", billingMode = "HOURLY_FROM_FIRST_VISIT",
        month = "2026-12", closingId = closingId, state = if (paidAt != null) "PAID" else "BILLED",
        paymentStatus = if (paidAt != null) "paid" else "pending", paidAt = paidAt,
    )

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

    private fun repository(gateway: FakeHistoryGateway, cache: FakeCache): HistoryRepository {
        val session = sessionManager()
        val entries = EntriesRepository(FakeEntriesGateway(), FakeDashboardGateway(), ContractsRepository(FakeContractsGateway(), session), session, FakeEntriesCache())
        val contracts = ContractsRepository(FakeContractsGateway(), session)
        val repo = HistoryRepository(gateway, entries, contracts, session, cache)
        repo.now = { Instant.parse("2026-12-20T12:00:00Z") }
        return repo
    }

    @Test
    fun `load serves the server rows in the web order and snapshots them`() = runTest {
        val gateway = FakeHistoryGateway().apply {
            rows = listOf(row("old", paidAt = "2026-12-10T10:00:00Z"), row("new", paidAt = "2026-12-15T10:00:00Z"), row("open"))
        }
        val cache = FakeCache()
        val load = repository(gateway, cache).load(HistoryFilters())
        assertEquals(listOf("new", "old", "open"), load.rows.map { it.closingId })
        assertNull(load.cachedAtEpochMs)
        assertEquals(3, cache.snapshots["all"]?.first?.size)
    }

    @Test
    fun `load sends the filters as the api query`() = runTest {
        val gateway = FakeHistoryGateway()
        repository(gateway, FakeCache()).load(
            HistoryFilters(client = " mercado ", year = "2026", month = "12", paymentStatus = "paid"),
        )
        assertEquals(
            mapOf("client" to "mercado", "year" to "2026", "month" to "12", "paymentStatus" to "paid"),
            gateway.lastQuery,
        )
    }

    @Test
    fun `a network failure serves the snapshot of the same filters`() = runTest {
        val gateway = FakeHistoryGateway().apply { rows = listOf(row("a", paidAt = "2026-12-10T10:00:00Z")) }
        val cache = FakeCache()
        val repo = repository(gateway, cache)
        repo.load(HistoryFilters(paymentStatus = "paid"))
        gateway.failure = NetworkException()
        val load = repo.load(HistoryFilters(paymentStatus = "paid"))
        assertEquals(1, load.rows.size)
        assertEquals(Instant.parse("2026-12-20T12:00:00Z").toEpochMilli(), load.cachedAtEpochMs)
    }

    @Test
    fun `a snapshot of other filters is never served as this answer`() = runTest {
        val gateway = FakeHistoryGateway().apply { rows = listOf(row("a")) }
        val repo = repository(gateway, FakeCache())
        repo.load(HistoryFilters())
        gateway.failure = NetworkException()
        try {
            repo.load(HistoryFilters(paymentStatus = "paid"))
            fail("expected NetworkException")
        } catch (expected: NetworkException) {
        }
    }

    @Test
    fun `a client error is never masked by the snapshot`() = runTest {
        val gateway = FakeHistoryGateway().apply { rows = listOf(row("a")) }
        val repo = repository(gateway, FakeCache())
        repo.load(HistoryFilters())
        gateway.failure = ApiException(400, "invalid_request")
        try {
            repo.load(HistoryFilters())
            fail("expected ApiException")
        } catch (expected: ApiException) {
            assertEquals(400, expected.httpStatus)
        }
    }

    @Test
    fun `contexts expose the clients and contracts of the filter`() = runTest {
        val contexts = repository(FakeHistoryGateway(), FakeCache()).contexts()
        assertEquals(1, contexts.size)
        assertEquals("Mercado Bom Dia", contexts.single().client.name)
        assertEquals(listOf("ct-1"), contexts.single().contracts.map { it.id })
    }

    @Test
    fun `a cache save failure still serves the fresh history rows`() = runTest {
        val gateway = FakeHistoryGateway().apply { rows = listOf(row("new", paidAt = "2026-12-15T10:00:00Z")) }
        val cache = FakeCache().apply { saveFailure = RuntimeException("disk full") }
        val load = repository(gateway, cache).load(HistoryFilters())
        assertNull(load.cachedAtEpochMs)
        assertEquals(listOf("new"), load.rows.map { it.closingId })
    }
}
