package com.rmasolucoes.app.data.dashboard

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.Json

/**
 * DataStore-backed read cache for the Dashboard snapshot (decision 2A). The
 * snapshot is the server's own answer, stored verbatim with the time it was
 * fetched; it is only ever read back when the network fails, and it is
 * cleared on sign-out from the Dashboard.
 */
class DataStoreDashboardCache(
    private val dataStore: DataStore<Preferences>,
    private val json: Json,
) : DashboardCacheStore {

    override suspend fun save(data: DashboardData, savedAtEpochMs: Long) {
        dataStore.edit { prefs ->
            prefs[KEY_SNAPSHOT] = json.encodeToString(DashboardData.serializer(), data)
            prefs[KEY_SAVED_AT] = savedAtEpochMs
        }
    }

    override suspend fun load(): Pair<DashboardData, Long>? {
        val prefs = dataStore.data.first()
        val raw = prefs[KEY_SNAPSHOT] ?: return null
        val savedAt = prefs[KEY_SAVED_AT] ?: return null
        val data = runCatching { json.decodeFromString(DashboardData.serializer(), raw) }.getOrNull()
            ?: return null
        return data to savedAt
    }

    override suspend fun clear() {
        dataStore.edit { prefs ->
            prefs.remove(KEY_SNAPSHOT)
            prefs.remove(KEY_SAVED_AT)
        }
    }

    private companion object {
        val KEY_SNAPSHOT = stringPreferencesKey("dashboard_snapshot")
        val KEY_SAVED_AT = longPreferencesKey("dashboard_snapshot_at")
    }
}
