package com.rmasolucoes.app.data.trash

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.Json

/**
 * DataStore-backed read cache for the Lixeira (decision 2A): the last
 * good trash read — the trash lists and the audit's first page, stored
 * verbatim with the time they were fetched — served only when the
 * server cannot be reached, and marked with that time.
 */
class DataStoreTrashCache(
    private val dataStore: DataStore<Preferences>,
    private val json: Json,
) : TrashCacheStore {

    override suspend fun save(snapshot: TrashSnapshot, savedAtEpochMs: Long) {
        dataStore.edit { prefs ->
            prefs[KEY_SNAPSHOT] = json.encodeToString(TrashSnapshot.serializer(), snapshot)
            prefs[KEY_TIME] = savedAtEpochMs
        }
    }

    override suspend fun load(): Pair<TrashSnapshot, Long>? {
        val prefs = dataStore.data.first()
        val raw = prefs[KEY_SNAPSHOT] ?: return null
        val savedAt = prefs[KEY_TIME] ?: return null
        val snapshot = runCatching {
            json.decodeFromString(TrashSnapshot.serializer(), raw)
        }.getOrNull() ?: return null
        return snapshot to savedAt
    }

    override suspend fun clear() {
        dataStore.edit { prefs ->
            prefs.remove(KEY_SNAPSHOT)
            prefs.remove(KEY_TIME)
        }
    }

    private companion object {
        val KEY_SNAPSHOT = stringPreferencesKey("trash_snapshot")
        val KEY_TIME = longPreferencesKey("trash_snapshot_time")
    }
}
