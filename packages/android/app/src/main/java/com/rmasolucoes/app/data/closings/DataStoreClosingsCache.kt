package com.rmasolucoes.app.data.closings

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import com.rmasolucoes.app.data.crypto.SnapshotCipher
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.Json

/**
 * DataStore-backed read cache for Fechamento (decision 2A): one snapshot
 * per contract+month — the server's own answer stored with its fetch
 * time, read back only when the network fails, and never edited locally.
 * Writes always go to the server or fail honestly.
 *
 * Since Fase 7 each snapshot string is stored encrypted at rest
 * ([SnapshotCipher], key in the Android Keystore): Preferences DataStore
 * itself is cleartext, and these snapshots carry the closing amounts. A
 * value that does not decrypt — a legacy cleartext snapshot from before
 * Fase 7, or a blob under a lost key — is purged and reported as
 * "no cache", so the repository resyncs from the server instead of ever
 * surfacing it.
 */
class DataStoreClosingsCache(
    private val dataStore: DataStore<Preferences>,
    private val json: Json,
    private val cipher: SnapshotCipher,
) : ClosingsCacheStore {

    override suspend fun save(key: String, data: ClosingMonthData, savedAtEpochMs: Long) {
        dataStore.edit { prefs ->
            prefs[snapshotKey(key)] = cipher.encrypt(json.encodeToString(ClosingMonthData.serializer(), data))
            prefs[savedAtKey(key)] = savedAtEpochMs
        }
    }

    override suspend fun load(key: String): Pair<ClosingMonthData, Long>? {
        val prefs = dataStore.data.first()
        val raw = prefs[snapshotKey(key)] ?: return null
        val savedAt = prefs[savedAtKey(key)] ?: return null
        val plain = cipher.decrypt(raw)
        if (plain == null) {
            // Legacy cleartext or an unreadable blob: remove it so the
            // cleartext does not linger on disk, and report no cache.
            dataStore.edit { prefs ->
                prefs.remove(snapshotKey(key))
                prefs.remove(savedAtKey(key))
            }
            return null
        }
        val data = runCatching { json.decodeFromString(ClosingMonthData.serializer(), plain) }.getOrNull()
            ?: return null
        return data to savedAt
    }

    override suspend fun clear() {
        dataStore.edit { prefs -> prefs.clear() }
    }

    private fun snapshotKey(key: String) = stringPreferencesKey("closings_snapshot_$key")
    private fun savedAtKey(key: String) = longPreferencesKey("closings_snapshot_at_$key")
}
