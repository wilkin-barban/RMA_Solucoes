package com.rmasolucoes.app.data.entries

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.Json

/**
 * DataStore-backed read cache for Lançamentos (decision 2A): one snapshot
 * per contract+month — the server's own answer stored verbatim with its
 * fetch time, read back only when the network fails, and never edited
 * locally. Writes always go to the server or fail honestly.
 */
class DataStoreEntriesCache(
    private val dataStore: DataStore<Preferences>,
    private val json: Json,
) : EntriesCacheStore {

    override suspend fun save(key: String, data: EntriesMonthData, savedAtEpochMs: Long) {
        dataStore.edit { prefs ->
            prefs[snapshotKey(key)] = json.encodeToString(EntriesMonthData.serializer(), data)
            prefs[savedAtKey(key)] = savedAtEpochMs
        }
    }

    override suspend fun load(key: String): Pair<EntriesMonthData, Long>? {
        val prefs = dataStore.data.first()
        val raw = prefs[snapshotKey(key)] ?: return null
        val savedAt = prefs[savedAtKey(key)] ?: return null
        val data = runCatching { json.decodeFromString(EntriesMonthData.serializer(), raw) }.getOrNull()
            ?: return null
        return data to savedAt
    }

    override suspend fun clear() {
        dataStore.edit { prefs -> prefs.clear() }
    }

    private fun snapshotKey(key: String) = stringPreferencesKey("entries_snapshot_$key")
    private fun savedAtKey(key: String) = longPreferencesKey("entries_snapshot_at_$key")
}
