package com.rmasolucoes.app.data.holidays

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import com.rmasolucoes.app.core.network.HolidayDto
import kotlinx.coroutines.flow.first
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json

/**
 * DataStore-backed read cache for Parâmetros — Feriados (decision 2A):
 * the last good calendar read, stored verbatim with the time it was
 * fetched, served only when the server cannot be reached, and marked
 * with that time.
 */
class DataStoreHolidaysCache(
    private val dataStore: DataStore<Preferences>,
    private val json: Json,
) : HolidaysCacheStore {

    override suspend fun save(holidays: List<HolidayDto>, savedAtEpochMs: Long) {
        dataStore.edit { prefs ->
            prefs[KEY_SNAPSHOT] = json.encodeToString(SERIALIZER, holidays)
            prefs[KEY_TIME] = savedAtEpochMs
        }
    }

    override suspend fun load(): Pair<List<HolidayDto>, Long>? {
        val prefs = dataStore.data.first()
        val raw = prefs[KEY_SNAPSHOT] ?: return null
        val savedAt = prefs[KEY_TIME] ?: return null
        val holidays = runCatching {
            json.decodeFromString(SERIALIZER, raw)
        }.getOrNull() ?: return null
        return holidays to savedAt
    }

    override suspend fun clear() {
        dataStore.edit { prefs ->
            prefs.remove(KEY_SNAPSHOT)
            prefs.remove(KEY_TIME)
        }
    }

    private companion object {
        val SERIALIZER = ListSerializer(HolidayDto.serializer())
        val KEY_SNAPSHOT = stringPreferencesKey("holidays_snapshot")
        val KEY_TIME = longPreferencesKey("holidays_snapshot_time")
    }
}
