package com.rmasolucoes.app.data.closings

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.Json

/**
 * DataStore-backed read cache for Fechamento (decision 2A): one snapshot
 * per contract+month — the server's own answer stored verbatim with its
 * fetch time, read back only when the network fails, and never edited
 * locally. Writes always go to the server or fail honestly.
 */
class DataStoreClosingsCache(
    private val dataStore: DataStore<Preferences>,
    private val json: Json,
) : ClosingsCacheStore {

    override suspend fun save(key: String, data: ClosingMonthData, savedAtEpochMs: Long) {
        dataStore.edit { prefs ->
            prefs[snapshotKey(key)] = json.encodeToString(ClosingMonthData.serializer(), data)
            prefs[savedAtKey(key)] = savedAtEpochMs
        }
    }

    override suspend fun load(key: String): Pair<ClosingMonthData, Long>? {
        val prefs = dataStore.data.first()
        val raw = prefs[snapshotKey(key)] ?: return null
        val savedAt = prefs[savedAtKey(key)] ?: return null
        val data = runCatching { json.decodeFromString(ClosingMonthData.serializer(), raw) }.getOrNull()
            ?: return null
        return data to savedAt
    }

    override suspend fun clear() {
        dataStore.edit { prefs -> prefs.clear() }
    }

    private fun snapshotKey(key: String) = stringPreferencesKey("closings_snapshot_$key")
    private fun savedAtKey(key: String) = longPreferencesKey("closings_snapshot_at_$key")
}
