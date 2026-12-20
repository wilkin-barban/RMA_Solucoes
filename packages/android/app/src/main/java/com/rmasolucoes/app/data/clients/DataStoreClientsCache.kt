package com.rmasolucoes.app.data.clients

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import com.rmasolucoes.app.core.network.ClientDto
import kotlinx.coroutines.flow.first
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json

/**
 * DataStore-backed read cache for the clients list (decision 2A). The
 * snapshot is the server's own answer, stored verbatim with the time it was
 * fetched; it is only ever read back when the network fails.
 */
class DataStoreClientsCache(
    private val dataStore: DataStore<Preferences>,
    private val json: Json,
) : ClientsCacheStore {

    override suspend fun save(clients: List<ClientDto>, savedAtEpochMs: Long) {
        dataStore.edit { prefs ->
            prefs[KEY_SNAPSHOT] = json.encodeToString(SERIALIZER, clients)
            prefs[KEY_SAVED_AT] = savedAtEpochMs
        }
    }

    override suspend fun load(): Pair<List<ClientDto>, Long>? {
        val prefs = dataStore.data.first()
        val raw = prefs[KEY_SNAPSHOT] ?: return null
        val savedAt = prefs[KEY_SAVED_AT] ?: return null
        val clients = runCatching { json.decodeFromString(SERIALIZER, raw) }.getOrNull()
            ?: return null
        return clients to savedAt
    }

    override suspend fun clear() {
        dataStore.edit { prefs ->
            prefs.remove(KEY_SNAPSHOT)
            prefs.remove(KEY_SAVED_AT)
        }
    }

    private companion object {
        val SERIALIZER = ListSerializer(ClientDto.serializer())
        val KEY_SNAPSHOT = stringPreferencesKey("clients_snapshot")
        val KEY_SAVED_AT = longPreferencesKey("clients_snapshot_at")
    }
}
