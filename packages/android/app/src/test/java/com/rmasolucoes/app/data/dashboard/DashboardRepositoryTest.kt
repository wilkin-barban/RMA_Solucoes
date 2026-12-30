package com.rmasolucoes.app.data.dashboard

import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.core.network.InboxItemDto
import com.rmasolucoes.app.core.network.InboxPageDto
import com.rmasolucoes.app.core.network.LatestReleaseDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.MonthSummaryDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.RadarDto
import com.rmasolucoes.app.core.network.RadarItemDto
import com.rmasolucoes.app.core.network.SummaryBreakdownDto
import com.rmasolucoes.app.core.network.SummaryEntryRefDto
import com.rmasolucoes.app.core.network.SummaryTotalsDto
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.time.Instant

class DashboardRepositoryTest {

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
        var summaries: Map<String, MonthSummaryDto> = emptyMap()

        private fun gate() { failure?.let { throw it } }

        override suspend fun contracts(accessToken: String): List<ContractDto> {
            gate()
            return listOf(
                ContractDto("ct-hourly", "cl-mercado", "HOURLY_FROM_FIRST_VISIT", "VARIABLE"),
                ContractDto("ct-retainer", "cl-padaria", "RETAINER_WITH_INCLUDED_VISITS", "VARIABLE", includedVisits = 4),
                ContractDto("ct-inactive", "cl-mercado", "HOURLY_FROM_FIRST_VISIT", "VARIABLE", active = false),
            )
        }

        override suspend fun clients(accessToken: String): List<ClientDto> {
            gate()
            return listOf(ClientDto("cl-mercado", "Mercado Bom Dia"), ClientDto("cl-padaria", "Padaria Aurora"))
        }

        override suspend fun monthSummary(accessToken: String, contractId: String, month: String): MonthSummaryDto {
            gate()
            return summaries.getValue(contractId)
        }

        override suspend fun radar(accessToken: String): RadarDto {
            gate()
            return RadarDto(
                items = listOf(RadarItemDto("invoice_below_total", "cl-mercado", "ct-hourly", "2026-12")),
                total = 5,
            )
        }

        override suspend fun inbox(accessToken: String, limit: Int, beforeId: String?): InboxPageDto {
            gate()
            return InboxPageDto(items = emptyList(), unreadCount = 3)
        }

        override suspend fun markInboxRead(accessToken: String, id: String): InboxItemDto =
            throw UnsupportedOperationException()
        override suspend fun markAllInboxRead(accessToken: String) {}
        override suspend fun latestRelease(): LatestReleaseDto = LatestReleaseDto()
    }

    private class FakeCache : DashboardCacheStore {
        var snapshot: Pair<DashboardData, Long>? = null
        var saveFailure: Exception? = null
        override suspend fun save(data: DashboardData, savedAtEpochMs: Long) {
            saveFailure?.let { throw it }
            snapshot = data to savedAtEpochMs
        }
        override suspend fun load(): Pair<DashboardData, Long>? = snapshot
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

    private fun repository(gateway: FakeDashboardGateway, cache: FakeCache): DashboardRepository {
        val repo = DashboardRepository(gateway, sessionManager(), cache)
        repo.now = { Instant.parse("2026-12-18T23:47:00Z") } // 20:47 in Sao Paulo
        return repo
    }

    private fun summary(contractId: String, cents: Long, entries: Int, breakdown: SummaryBreakdownDto? = null) =
        MonthSummaryDto(
            contractId = contractId, month = "2026-12",
            totals = SummaryTotalsDto(amountCents = cents),
            entries = List(entries) { SummaryEntryRefDto("e-$contractId-$it") },
            breakdown = breakdown,
        )

    @Test
    fun aggregatesServerTotalsPerClientAndMonth() = runTest {
        val gateway = FakeDashboardGateway().apply {
            summaries = mapOf(
                "ct-hourly" to summary("ct-hourly", 219_000, 7),
                "ct-retainer" to summary(
                    "ct-retainer", 178_990, 4,
                    SummaryBreakdownDto("RETAINER_WITH_INCLUDED_VISITS", includedVisits = 4, includedUsed = 3),
                ),
            )
        }
        val cache = FakeCache()
        val load = repository(gateway, cache).load()

        assertNull(load.cachedAtEpochMs)
        assertEquals(219_000L + 178_990L, load.data.totalCents)
        assertEquals(11, load.data.visitsCount)
        assertEquals(2, load.data.activeClients)
        assertEquals(3, load.data.unreadCount)
        assertEquals(5, load.data.radarTotal)
        assertEquals("Mercado Bom Dia", load.data.radarItems.single().clientName)
        val mercado = load.data.clients.first { it.clientId == "cl-mercado" }
        assertEquals("Contrato por hora", mercado.contractLabel)
        assertEquals(219_000L, mercado.totalCents)
        val padaria = load.data.clients.first { it.clientId == "cl-padaria" }
        assertEquals("Abono", padaria.contractLabel)
        assertEquals("3 de 4 visitas incluídas usadas", padaria.detail)
        assertTrue(cache.snapshot != null)
    }

    @Test
    fun networkFailureServesTheCachedSnapshotMarkedWithItsTime() = runTest {
        val gateway = FakeDashboardGateway().apply {
            summaries = mapOf(
                "ct-hourly" to summary("ct-hourly", 100, 1),
                "ct-retainer" to summary("ct-retainer", 200, 2),
            )
        }
        val cache = FakeCache()
        val repo = repository(gateway, cache)
        repo.load()

        gateway.failure = NetworkException(IOException("offline"))
        val stale = repo.load()
        assertTrue(stale.fromCache)
        assertEquals(300L, stale.data.totalCents)
        assertEquals(Instant.parse("2026-12-18T23:47:00Z").toEpochMilli(), stale.cachedAtEpochMs)
    }

    @Test
    fun networkFailureWithoutCachePropagates() = runTest {
        val gateway = FakeDashboardGateway().apply {
            failure = NetworkException(IOException("offline"))
        }
        var thrown: Exception? = null
        try {
            repository(gateway, FakeCache()).load()
        } catch (error: Exception) {
            thrown = error
        }
        assertTrue(thrown is NetworkException)
    }

    @Test
    fun `a cache save failure still serves the fresh dashboard`() = runTest {
        val gateway = FakeDashboardGateway().apply {
            summaries = mapOf(
                "ct-hourly" to summary("ct-hourly", 100, 1),
                "ct-retainer" to summary("ct-retainer", 200, 2),
            )
        }
        val cache = FakeCache().apply { saveFailure = RuntimeException("disk full") }
        val load = repository(gateway, cache).load()
        assertNull(load.cachedAtEpochMs)
        assertEquals(300L, load.data.totalCents)
    }
}
