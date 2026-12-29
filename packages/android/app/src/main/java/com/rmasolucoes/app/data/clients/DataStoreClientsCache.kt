package com.rmasolucoes.app.data.clients

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.data.crypto.SnapshotCipher
import kotlinx.coroutines.flow.first
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json

/**
 * DataStore-backed read cache for the clients list (decision 2A). The
 * snapshot is the server's own answer, stored with the time it was
 * fetched; it is only ever read back when the network fails.
 *
 * Since Fase 7 the snapshot string is stored encrypted at rest
 * ([SnapshotCipher], key in the Android Keystore): Preferences DataStore
 * itself is cleartext, and this cache holds the operator's whole client
 * book. A value that does not decrypt — a legacy cleartext snapshot from
 * before Fase 7, or a blob under a lost key — is purged and reported as
 * "no cache", so the repository resyncs from the server instead of ever
 * surfacing it.
 */
class DataStoreClientsCache(
    private val dataStore: DataStore<Preferences>,
    private val json: Json,
    private val cipher: SnapshotCipher,
) : ClientsCacheStore {

    override suspend fun save(clients: List<ClientDto>, savedAtEpochMs: Long) {
        dataStore.edit { prefs ->
            prefs[KEY_SNAPSHOT] = cipher.encrypt(json.encodeToString(SERIALIZER, clients))
            prefs[KEY_SAVED_AT] = savedAtEpochMs
        }
    }

    override suspend fun load(): Pair<List<ClientDto>, Long>? {
        val prefs = dataStore.data.first()
        val raw = prefs[KEY_SNAPSHOT] ?: return null
        val savedAt = prefs[KEY_SAVED_AT] ?: return null
        val plain = cipher.decrypt(raw)
        if (plain == null) {
            // Legacy cleartext or an unreadable blob: remove it so the
            // cleartext does not linger on disk, and report no cache.
            clear()
            return null
        }
        val clients = runCatching { json.decodeFromString(SERIALIZER, plain) }.getOrNull()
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
