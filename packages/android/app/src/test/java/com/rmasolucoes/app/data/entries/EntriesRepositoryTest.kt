package com.rmasolucoes.app.data.entries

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
import com.rmasolucoes.app.core.network.EntryApiException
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
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.RadarDto
import com.rmasolucoes.app.core.network.SummaryBreakdownDto
import com.rmasolucoes.app.core.network.SummaryPartDto
import com.rmasolucoes.app.core.network.SummaryTotalsDto
import com.rmasolucoes.app.data.contracts.ContractsRepository
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.time.Instant

class EntriesRepositoryTest {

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
        var summaryTotal: Long = 219_000
        var summaryOverride: MonthSummaryDto? = null

        private fun gate() { failure?.let { throw it } }

        override suspend fun contracts(accessToken: String): List<ContractDto> {
            gate()
            return listOf(ContractDto("ct-1", "cl-1", "HOURLY_FROM_FIRST_VISIT", "VARIABLE"))
        }

        override suspend fun clients(accessToken: String): List<ClientDto> {
            gate()
            return listOf(ClientDto("cl-1", "Mercado Bom Dia"))
        }

        override suspend fun monthSummary(accessToken: String, contractId: String, month: String): MonthSummaryDto {
            gate()
            return summaryOverride
                ?: MonthSummaryDto(contractId = contractId, month = month, totals = SummaryTotalsDto(summaryTotal))
        }

        override suspend fun radar(accessToken: String): RadarDto = RadarDto()
        override suspend fun inbox(accessToken: String, limit: Int, beforeId: String?): InboxPageDto = InboxPageDto()
        override suspend fun markInboxRead(accessToken: String, id: String): InboxItemDto =
            throw UnsupportedOperationException()
        override suspend fun markAllInboxRead(accessToken: String) {}
        override suspend fun latestRelease(): LatestReleaseDto = LatestReleaseDto()
    }

    private class FakeEntriesGateway : EntriesGateway {
        var failure: Exception? = null
        var calcFailures: Set<String> = emptySet()
        var entries: List<EntryDto> = emptyList()
        var amounts: Map<String, Long> = emptyMap()
        var nextCreateId: String = "e-new"
        var createAmountCents: Long = 88_000

        private fun gate() { failure?.let { throw it } }

        override suspend fun entries(accessToken: String, contractId: String, month: String): List<EntryDto> {
            gate()
            return entries
        }

        override suspend fun calculation(accessToken: String, entryId: String): EntryCalculationDto {
            gate()
            if (entryId in calcFailures) {
                throw EntryApiException(409, "missing_rate_schedule", null, "Não há vigência de tarifas para 2025-12-10.")
            }
            return EntryCalculationDto(amountCents = amounts[entryId] ?: 0)
        }

        override suspend fun preview(accessToken: String, input: EntryInputDto): EntryCalculationDto {
            gate()
            return EntryCalculationDto(amountCents = 88_000)
        }

        override suspend fun create(accessToken: String, input: EntryInputDto): EntrySaveResultDto {
            gate()
            return EntrySaveResultDto(
                id = nextCreateId, clientUuid = input.clientUuid, contractId = input.contractId,
                date = input.date, attendance = input.attendance, amountCents = createAmountCents,
            )
        }

        override suspend fun update(accessToken: String, entryId: String, input: EntryInputDto): EntrySaveResultDto =
            create(accessToken, input).copy(id = entryId)

        override suspend fun delete(accessToken: String, entryId: String) { gate() }

        override suspend fun equipments(accessToken: String, clientId: String): List<EquipmentDto> {
            gate()
            return listOf(EquipmentDto("eq-1", clientId, "Forno Turbo"))
        }

        override suspend fun entry(accessToken: String, entryId: String): EntryDto =
            throw UnsupportedOperationException()

        override suspend fun uploadAttachment(accessToken: String, entryId: String, bytes: ByteArray): EntryAttachmentDto =
            throw UnsupportedOperationException()

        override suspend fun attachmentBytes(accessToken: String, entryId: String, attachmentId: String): ByteArray =
            throw UnsupportedOperationException()

        override suspend fun deleteAttachment(accessToken: String, entryId: String, attachmentId: String) {
            gate()
        }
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

    private class FakeCache : EntriesCacheStore {
        val snapshots = mutableMapOf<String, Pair<EntriesMonthData, Long>>()
        var saveFailure: Exception? = null
        override suspend fun save(key: String, data: EntriesMonthData, savedAtEpochMs: Long) {
            saveFailure?.let { throw it }
            snapshots[key] = data to savedAtEpochMs
        }
        override suspend fun load(key: String): Pair<EntriesMonthData, Long>? = snapshots[key]
        override suspend fun clear() { snapshots.clear() }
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

    private class RepoFixture(val repo: EntriesRepository, val store: FakeStore)

    private fun repoFixture(
        entries: FakeEntriesGateway,
        dashboard: FakeDashboardGateway,
        cache: FakeCache,
    ): RepoFixture {
        val store = FakeStore().apply {
            saved = StoredSession(
                accessToken = "access", refreshToken = "refresh",
                accessExpiresAtEpochSec = Long.MAX_VALUE / 2,
                userId = "u1", userName = "Ronaldo Mendes", userEmail = "op@example.com",
                mfaEnabled = false, sessionExpiresAt = null,
            )
        }
        val session = SessionManager(FakeAuthGateway(), store, "Emulator")
        val repo = EntriesRepository(entries, dashboard, ContractsRepository(FakeContractsGateway(), session), session, cache)
        repo.now = { Instant.parse("2026-12-19T12:00:00Z") }
        return RepoFixture(repo, store)
    }

    private fun repository(
        entries: FakeEntriesGateway,
        dashboard: FakeDashboardGateway,
        cache: FakeCache,
    ): EntriesRepository = repoFixture(entries, dashboard, cache).repo

    private val contract = ContractDto("ct-1", "cl-1", "HOURLY_FROM_FIRST_VISIT", "VARIABLE")

    private fun entryRow(id: String, date: String = "2026-12-02") = EntryDto(
        id = id, clientUuid = "u-$id", contractId = "ct-1", date = date,
        attendance = "BILLED", start = "22:00", end = "02:00", equipmentIds = listOf("eq-1"),
    )

    @Test
    fun rowsCarryTheServerCalculationAndTheSummaryTotal() = runTest {
        val entries = FakeEntriesGateway().apply {
            this.entries = listOf(entryRow("e1"), entryRow("e2", "2026-12-03"))
            amounts = mapOf("e1" to 88_000, "e2" to 61_000)
        }
        val load = repository(entries, FakeDashboardGateway(), FakeCache())
            .loadMonth(contract, "Mercado Bom Dia", "2026-12")

        assertNull(load.cachedAtEpochMs)
        assertEquals(219_000L, load.data.totalCents) // the summary's total, not a local sum
        assertEquals(88_000L, load.data.items[0].amountCents)
        assertEquals(61_000L, load.data.items[1].amountCents)
        assertEquals("Forno Turbo", load.data.equipmentNames["eq-1"])
        assertEquals("Contrato por hora", load.data.contractLabel)
    }

    @Test
    fun theSummaryPartsReachTheMonthAndTheVisitThatCarriesThem() = runTest {
        // The V2 case: the 06/12 visit charges R$ 700,00 of time and
        // carries the R$ 99,90 part the month total already includes.
        val entries = FakeEntriesGateway().apply {
            this.entries = listOf(entryRow("e1"), entryRow("e2", "2026-12-03"), entryRow("e3", "2026-12-06"))
            amounts = mapOf("e1" to 88_000, "e2" to 61_000, "e3" to 70_000)
        }
        val dashboard = FakeDashboardGateway().apply {
            summaryOverride = MonthSummaryDto(
                contractId = "ct-1", month = "2026-12",
                totals = SummaryTotalsDto(228_990),
                partsTotalCents = 9_990,
                parts = listOf(
                    SummaryPartDto(id = "p1", entryId = "e3", name = "Sensor de temperatura", costCents = 6_000),
                    SummaryPartDto(id = "p2", entryId = "e3", name = "Cabo de rede", costCents = 3_990),
                    SummaryPartDto(id = "p3", entryId = null, name = "Sem visita", costCents = 0),
                ),
            )
        }
        val load = repository(entries, dashboard, FakeCache())
            .loadMonth(contract, "Cliente Tutorial 2 - Por Hora", "2026-12")

        assertEquals(228_990L, load.data.totalCents)
        assertEquals(9_990L, load.data.partsTotalCents)
        assertEquals(0L, load.data.items[0].partsCents)
        assertEquals(0L, load.data.items[1].partsCents)
        assertEquals(9_990L, load.data.items[2].partsCents) // both parts of the visit, summed
    }

    @Test
    fun theSummaryBreakdownFeesReachTheMonth() = runTest {
        val entries = FakeEntriesGateway().apply {
            this.entries = listOf(entryRow("e1"))
            amounts = mapOf("e1" to 30_000)
        }
        val dashboard = FakeDashboardGateway().apply {
            summaryOverride = MonthSummaryDto(
                contractId = "ct-1", month = "2026-12",
                totals = SummaryTotalsDto(130_000),
                breakdown = SummaryBreakdownDto(fixedFeeCents = 100_000),
            )
        }
        val load = repository(entries, dashboard, FakeCache())
            .loadMonth(contract, "Mercado Bom Dia", "2026-12")

        assertEquals(100_000L, load.data.fixedFeeCents)
        assertNull(load.data.retainerFeeCents)
        assertEquals(0L, load.data.partsTotalCents)
    }

    @Test
    fun aRowWhoseCalculationIsRefusedKeepsItsReasonForTheRetry() = runTest {
        val entries = FakeEntriesGateway().apply {
            this.entries = listOf(entryRow("e1"))
            calcFailures = setOf("e1")
        }
        val load = repository(entries, FakeDashboardGateway(), FakeCache())
            .loadMonth(contract, "Mercado Bom Dia", "2026-12")

        val item = load.data.items.single()
        assertNull(item.amountCents)
        assertTrue(item.calcError!!.contains("Não há vigência de tarifas para 2025-12-10"))
    }

    @Test
    fun theSavedAmountSeedsTheRowWhenItsRecalculationFails() = runTest {
        val entries = FakeEntriesGateway()
        val repo = repository(entries, FakeDashboardGateway(), FakeCache())
        val input = EntryInputDto(
            clientUuid = "u-new", contractId = "ct-1", date = "2026-12-05", attendance = "BILLED",
            start = "22:00", end = "02:00",
        )
        val saved = repo.create(input)
        assertEquals(88_000L, saved.amountCents)

        entries.entries = listOf(entryRow("e-new", "2026-12-05"))
        entries.calcFailures = setOf("e-new")
        val load = repo.loadMonth(contract, "Mercado Bom Dia", "2026-12")
        val item = load.data.items.single()
        assertEquals(88_000L, item.amountCents) // the write's own amount stays visible
        assertNotNull(item.calcError) // but never passed off as freshly verified
        assertTrue(item.calcError!!.contains("reconferir"))
    }

    @Test
    fun `a fresh server calculation retires the seeded amount`() = runTest {
        val entries = FakeEntriesGateway().apply { amounts = mapOf("e-new" to 120_000) }
        val repo = repository(entries, FakeDashboardGateway(), FakeCache())
        val input = EntryInputDto(
            clientUuid = "u-new", contractId = "ct-1", date = "2026-12-05", attendance = "BILLED",
            start = "22:00", end = "02:00",
        )
        repo.create(input)
        entries.entries = listOf(entryRow("e-new", "2026-12-05"))
        val fresh = repo.loadMonth(contract, "Mercado Bom Dia", "2026-12").data.items.single()
        assertEquals(120_000L, fresh.amountCents)

        entries.calcFailures = setOf("e-new")
        val stale = repo.loadMonth(contract, "Mercado Bom Dia", "2026-12").data.items.single()
        assertNull(stale.amountCents)
        assertNotNull(stale.calcError)
    }

    @Test
    fun `a seeded amount never crosses into another session`() = runTest {
        val entries = FakeEntriesGateway()
        val fixture = repoFixture(entries, FakeDashboardGateway(), FakeCache())
        val input = EntryInputDto(
            clientUuid = "u-new", contractId = "ct-1", date = "2026-12-05", attendance = "BILLED",
            start = "22:00", end = "02:00",
        )
        fixture.repo.create(input)
        fixture.store.saved = fixture.store.saved!!.copy(userId = "u2")
        entries.entries = listOf(entryRow("e-new", "2026-12-05"))
        entries.calcFailures = setOf("e-new")
        val item = fixture.repo.loadMonth(contract, "Mercado Bom Dia", "2026-12").data.items.single()
        assertNull(item.amountCents)
        assertNotNull(item.calcError)
    }

    @Test
    fun `the saved amount cache is bounded with oldest eviction`() = runTest {
        val entries = FakeEntriesGateway()
        val repo = repository(entries, FakeDashboardGateway(), FakeCache())
        for (i in 1..65) {
            entries.nextCreateId = "e$i"
            entries.createAmountCents = 1_000L + i
            repo.create(EntryInputDto(
                clientUuid = "u-$i", contractId = "ct-1", date = "2026-12-05",
                attendance = "BILLED", start = "22:00", end = "02:00",
            ))
        }
        entries.entries = listOf(entryRow("e1"), entryRow("e65"))
        entries.calcFailures = setOf("e1", "e65")
        val load = repo.loadMonth(contract, "Mercado Bom Dia", "2026-12")
        assertNull(load.data.items[0].amountCents)
        assertEquals(1_065L, load.data.items[1].amountCents)
    }

    @Test
    fun networkFailureServesTheCachedMonthMarkedWithItsTime() = runTest {
        val entries = FakeEntriesGateway().apply { this.entries = listOf(entryRow("e1")) }
        val dashboard = FakeDashboardGateway()
        val cache = FakeCache()
        val repo = repository(entries, dashboard, cache)
        repo.loadMonth(contract, "Mercado Bom Dia", "2026-12")

        entries.failure = NetworkException(IOException("offline"))
        val stale = repo.loadMonth(contract, "Mercado Bom Dia", "2026-12")
        assertTrue(stale.fromCache)
        assertEquals(Instant.parse("2026-12-19T12:00:00Z").toEpochMilli(), stale.cachedAtEpochMs)
        assertEquals(1, stale.data.items.size)
    }

    @Test
    fun anAuthFailureIsNeverMaskedByTheCache() = runTest {
        val entries = FakeEntriesGateway().apply { this.entries = listOf(entryRow("e1")) }
        val dashboard = FakeDashboardGateway()
        val cache = FakeCache()
        val repo = repository(entries, dashboard, cache)
        repo.loadMonth(contract, "Mercado Bom Dia", "2026-12")

        entries.failure = EntryApiException(401, "unauthorized", null, null)
        var thrown: Exception? = null
        try {
            repo.loadMonth(contract, "Mercado Bom Dia", "2026-12")
        } catch (error: Exception) {
            thrown = error
        }
        assertTrue(thrown is EntryApiException)
        assertEquals(401, (thrown as EntryApiException).httpStatus)
    }

    @Test
    fun `a cache save failure still serves the fresh month`() = runTest {
        val entries = FakeEntriesGateway().apply { this.entries = listOf(entryRow("e1")) }
        val cache = FakeCache().apply { saveFailure = RuntimeException("disk full") }
        val load = repository(entries, FakeDashboardGateway(), cache)
            .loadMonth(contract, "Mercado Bom Dia", "2026-12")
        assertNull(load.cachedAtEpochMs)
        assertEquals(1, load.data.items.size)
    }
}
