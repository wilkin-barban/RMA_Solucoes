package com.rmasolucoes.app.data.holidays

import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.HolidayApiException
import com.rmasolucoes.app.core.network.HolidayCreateDto
import com.rmasolucoes.app.core.network.HolidayDto
import com.rmasolucoes.app.core.network.HolidayEnabledDto
import com.rmasolucoes.app.core.network.HolidayUpdateDto
import com.rmasolucoes.app.core.network.HolidaysGateway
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

/**
 * Feriados repository (Fase 2, increment 5): server-first reads with
 * the offline snapshot of decision 2A behind them, writes that echo
 * the revision that was read (a conflict surfaces, it is never masked
 * by the cache), and a snapshot re-read after every accepted write.
 */
class HolidaysRepositoryTest {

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

    private class FakeGateway : HolidaysGateway {
        var rows: List<HolidayDto> = emptyList()
        var failure: Exception? = null
        var lastUpdate: HolidayUpdateDto? = null
        var lastToggle: HolidayEnabledDto? = null
        val deletedDates = mutableListOf<String>()

        override suspend fun holidays(accessToken: String): List<HolidayDto> {
            failure?.let { throw it }
            return rows
        }

        override suspend fun create(accessToken: String, input: HolidayCreateDto): HolidayDto {
            failure?.let { throw it }
            val existing = rows.firstOrNull { it.date == input.date }
            val row = HolidayDto(
                date = input.date,
                name = input.name,
                scope = input.scope,
                enabled = existing?.enabled ?: true,
                version = (existing?.version ?: 0) + 10,
            )
            rows = (rows.filterNot { it.date == input.date } + row).sortedBy { it.date }
            return row
        }

        override suspend fun update(accessToken: String, date: String, input: HolidayUpdateDto): HolidayDto {
            failure?.let { throw it }
            lastUpdate = input
            val current = rows.first { it.date == date }
            if (input.version != current.version) {
                throw HolidayApiException(409, "holiday_version_conflict", null)
            }
            val updated = current.copy(name = input.name, scope = input.scope, version = current.version + 10)
            rows = rows.map { if (it.date == date) updated else it }
            return updated
        }

        override suspend fun setEnabled(accessToken: String, date: String, input: HolidayEnabledDto): HolidayDto {
            failure?.let { throw it }
            lastToggle = input
            val current = rows.first { it.date == date }
            if (input.version != current.version) {
                throw HolidayApiException(409, "holiday_version_conflict", null)
            }
            val updated = current.copy(enabled = input.enabled, version = current.version + 10)
            rows = rows.map { if (it.date == date) updated else it }
            return updated
        }

        override suspend fun delete(accessToken: String, date: String) {
            failure?.let { throw it }
            deletedDates += date
            rows = rows.filterNot { it.date == date }
        }
    }

    private class FakeCache : HolidaysCacheStore {
        var snapshot: Pair<List<HolidayDto>, Long>? = null
        var saveFailure: Exception? = null
        override suspend fun save(holidays: List<HolidayDto>, savedAtEpochMs: Long) {
            saveFailure?.let { throw it }
            snapshot = holidays to savedAtEpochMs
        }
        override suspend fun load(): Pair<List<HolidayDto>, Long>? = snapshot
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

    private fun repository(gateway: FakeGateway, cache: FakeCache): HolidaysRepository =
        HolidaysRepository(gateway, sessionManager(), cache)

    private val natal = HolidayDto("2026-12-25", "Natal", "national", enabled = true, version = 5)

    @Test
    fun `a live read returns the server rows and saves the snapshot`() = runTest {
        val gateway = FakeGateway().apply { rows = listOf(natal) }
        val cache = FakeCache()
        val load = repository(gateway, cache).load()
        assertEquals(listOf(natal), load.holidays)
        assertNull(load.cachedAtEpochMs)
        assertEquals(listOf(natal), cache.snapshot?.first)
    }

    @Test
    fun `a network failure serves the snapshot with its time`() = runTest {
        val gateway = FakeGateway().apply { failure = NetworkException() }
        val cache = FakeCache().apply { snapshot = listOf(natal) to 1234L }
        val load = repository(gateway, cache).load()
        assertEquals(listOf(natal), load.holidays)
        assertEquals(1234L, load.cachedAtEpochMs)
    }

    @Test
    fun `a network failure without snapshot surfaces`() = runTest {
        val gateway = FakeGateway().apply { failure = NetworkException() }
        try {
            repository(gateway, FakeCache()).load()
            fail("expected NetworkException")
        } catch (expected: NetworkException) {
            assertTrue(expected.userMessage.contains("Sem conexão"))
        }
    }

    @Test
    fun `the edit echoes the revision that was read`() = runTest {
        val gateway = FakeGateway().apply { rows = listOf(natal) }
        val updated = repository(gateway, FakeCache()).update(natal, "Natal (editado)", "state")
        assertEquals(5, gateway.lastUpdate?.version)
        assertEquals("Natal (editado)", updated.name)
        assertEquals(15, updated.version)
    }

    @Test
    fun `a stale edit surfaces the conflict and writes nothing`() = runTest {
        val gateway = FakeGateway().apply { rows = listOf(natal.copy(version = 9)) }
        try {
            repository(gateway, FakeCache()).update(natal, "Natal (editado)", "state")
            fail("expected the conflict")
        } catch (expected: HolidayApiException) {
            assertEquals("holiday_version_conflict", expected.code)
            assertTrue(expected.userMessage.contains("outro operador"))
        }
        assertEquals("Natal", gateway.rows.first().name)
    }

    @Test
    fun `the toggle echoes the revision and flips the flag`() = runTest {
        val gateway = FakeGateway().apply { rows = listOf(natal) }
        val updated = repository(gateway, FakeCache()).setEnabled(natal, false)
        assertEquals(5, gateway.lastToggle?.version)
        assertEquals(false, updated.enabled)
    }

    @Test
    fun `a delete removes the date and refreshes the snapshot`() = runTest {
        val gateway = FakeGateway().apply { rows = listOf(natal) }
        val cache = FakeCache()
        repository(gateway, cache).delete(natal)
        assertEquals(listOf("2026-12-25"), gateway.deletedDates)
        assertEquals(emptyList<HolidayDto>(), cache.snapshot?.first)
    }

    @Test
    fun `a cache save failure still serves the fresh holidays`() = runTest {
        val gateway = FakeGateway().apply { rows = listOf(natal) }
        val cache = FakeCache().apply { saveFailure = RuntimeException("disk full") }
        val load = repository(gateway, cache).load()
        assertNull(load.cachedAtEpochMs)
        assertEquals(listOf(natal), load.holidays)
    }
}
