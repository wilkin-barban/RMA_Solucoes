package com.rmasolucoes.app.data.holidays

import com.rmasolucoes.app.data.cache.saveCacheBestEffort

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.HolidayApiException
import com.rmasolucoes.app.core.network.HolidayCreateDto
import com.rmasolucoes.app.core.network.HolidayDto
import com.rmasolucoes.app.core.network.HolidayEnabledDto
import com.rmasolucoes.app.core.network.HolidayUpdateDto
import com.rmasolucoes.app.core.network.HolidaysGateway
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.data.session.SessionManager
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

/** The persisted holidays read-cache (decision 2A), behind an interface for JVM tests. */
interface HolidaysCacheStore {
    suspend fun save(holidays: List<HolidayDto>, savedAtEpochMs: Long)
    suspend fun load(): Pair<List<HolidayDto>, Long>?
    suspend fun clear()
}

/** A holidays read: the server's rows, or the offline snapshot marked with its time. */
data class HolidaysLoad(
    val holidays: List<HolidayDto>,
    val cachedAtEpochMs: Long? = null,
)

/**
 * Parâmetros — Feriados (Fase 2, increment 5): the server's global
 * holiday calendar with the read cache of decision 2A, and the four
 * writes the web panel has — create (an upsert on the date), edit of
 * name/scope, the enabled toggle and the definitive delete.
 *
 * The offline rule matches the rest of the app: reads fall back to the
 * last good snapshot (marked with its time), writes are never queued —
 * without a connection they fail with the network message and nothing
 * is persisted locally. After every accepted write the snapshot is
 * re-read from the server, so the list the operator sees (and a later
 * offline read) is the server's truth, never a local guess.
 *
 * The edit and the toggle echo the revision that was read: another
 * operator's newer write makes the server refuse with
 * `holiday_version_conflict` and nothing is overwritten — the refusal
 * reaches the screen with the server's own instruction to refresh and
 * review the current values.
 */
@Singleton
class HolidaysRepository @Inject constructor(
    private val gateway: HolidaysGateway,
    private val sessionManager: SessionManager,
    private val cache: HolidaysCacheStore,
) {

    /** Clock, replaceable in tests. Not injected: Hilt cannot provide it. */
    internal var now: () -> Instant = { Instant.now() }

    suspend fun load(): HolidaysLoad {
        try {
            val holidays = gateway.holidays(sessionManager.validAccessToken())
            saveCacheBestEffort("HolidaysCache") { cache.save(holidays, now().toEpochMilli()) }
            return HolidaysLoad(holidays)
        } catch (error: NetworkException) {
            return cachedOrThrow(error)
        } catch (error: HolidayApiException) {
            if (error.httpStatus >= 500) return cachedOrThrow(error)
            throw error
        } catch (error: ApiException) {
            if (error.httpStatus >= 500) return cachedOrThrow(error)
            throw error
        }
    }

    /** Creates the date — or updates its name/scope when it already exists. */
    suspend fun create(input: HolidayCreateDto): HolidayDto {
        val created = gateway.create(sessionManager.validAccessToken(), input)
        refreshSnapshot()
        return created
    }

    /** Edits name and scope, guarded by the revision the operator read. */
    suspend fun update(original: HolidayDto, name: String, scope: String): HolidayDto {
        val updated = gateway.update(
            sessionManager.validAccessToken(),
            original.date,
            HolidayUpdateDto(name = name, scope = scope, version = original.version),
        )
        refreshSnapshot()
        return updated
    }

    /** Activates or deactivates, guarded by the revision the operator read. */
    suspend fun setEnabled(holiday: HolidayDto, enabled: Boolean): HolidayDto {
        val updated = gateway.setEnabled(
            sessionManager.validAccessToken(),
            holiday.date,
            HolidayEnabledDto(enabled = enabled, version = holiday.version),
        )
        refreshSnapshot()
        return updated
    }

    /** Deletes the date for good; there is no holiday trash on the server. */
    suspend fun delete(holiday: HolidayDto) {
        gateway.delete(sessionManager.validAccessToken(), holiday.date)
        refreshSnapshot()
    }

    private suspend fun refreshSnapshot() {
        runCatching { load() }
    }

    private suspend fun cachedOrThrow(original: Exception): HolidaysLoad {
        val snapshot = cache.load() ?: throw original
        return HolidaysLoad(snapshot.first, cachedAtEpochMs = snapshot.second)
    }
}
