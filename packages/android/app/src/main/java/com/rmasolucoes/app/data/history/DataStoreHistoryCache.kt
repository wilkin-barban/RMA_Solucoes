package com.rmasolucoes.app.data.history

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import com.rmasolucoes.app.core.network.HistoryRowDto
import kotlinx.coroutines.flow.first
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json

/**
 * DataStore-backed read cache for the Histórico (decision 2A). Each
 * filter set keeps its own snapshot — the server's answer, already in
 * the web's payment-date order, stored verbatim with the time it was
 * fetched — and a snapshot is only ever read back for the same filters
 * that produced it.
 */
class DataStoreHistoryCache(
    private val dataStore: DataStore<Preferences>,
    private val json: Json,
) : HistoryCacheStore {

    override suspend fun save(key: String, rows: List<HistoryRowDto>, savedAtEpochMs: Long) {
        dataStore.edit { prefs ->
            val snapshots = readSnapshots(prefs).toMutableMap()
            snapshots[key] = json.encodeToString(ROW_LIST, rows)
            prefs[KEY_SNAPSHOTS] = json.encodeToString(SNAPSHOT_MAP, snapshots)
            val times = readTimes(prefs).toMutableMap()
            times[key] = savedAtEpochMs
            prefs[KEY_TIMES] = json.encodeToString(TIME_MAP, times)
        }
    }

    override suspend fun load(key: String): Pair<List<HistoryRowDto>, Long>? {
        val prefs = dataStore.data.first()
        val raw = readSnapshots(prefs)[key] ?: return null
        val savedAt = readTimes(prefs)[key] ?: return null
        val rows = runCatching { json.decodeFromString(ROW_LIST, raw) }.getOrNull()
            ?: return null
        return rows to savedAt
    }

    override suspend fun clear() {
        dataStore.edit { prefs ->
            prefs.remove(KEY_SNAPSHOTS)
            prefs.remove(KEY_TIMES)
        }
    }

    private fun readSnapshots(prefs: Preferences): Map<String, String> =
        prefs[KEY_SNAPSHOTS]?.let {
            runCatching { json.decodeFromString(SNAPSHOT_MAP, it) }.getOrNull()
        } ?: emptyMap()

    private fun readTimes(prefs: Preferences): Map<String, Long> =
        prefs[KEY_TIMES]?.let {
            runCatching { json.decodeFromString(TIME_MAP, it) }.getOrNull()
        } ?: emptyMap()

    private companion object {
        val ROW_LIST = ListSerializer(HistoryRowDto.serializer())
        val SNAPSHOT_MAP = MapSerializer(String.serializer(), String.serializer())
        val TIME_MAP = MapSerializer(String.serializer(), Long.serializer())
        val KEY_SNAPSHOTS = stringPreferencesKey("history_snapshots")
        val KEY_TIMES = stringPreferencesKey("history_snapshot_times")
    }
}
