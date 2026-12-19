package com.rmasolucoes.app.data.parts

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.first
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import java.io.File

/** The persisted parts read-cache (decision 2A), behind an interface for JVM tests. */
interface PartsCacheStore {
    suspend fun save(entryId: String, data: EntryPartsData, savedAtEpochMs: Long)
    suspend fun load(entryId: String): Pair<EntryPartsData, Long>?
    suspend fun clear()
}

/**
 * DataStore-backed read cache for Peças: one snapshot per entry — the
 * server's own answer stored verbatim with its fetch time, read back only
 * when the network fails, and never edited locally.
 */
class DataStorePartsCache(
    private val dataStore: DataStore<Preferences>,
    private val json: Json,
) : PartsCacheStore {

    override suspend fun save(entryId: String, data: EntryPartsData, savedAtEpochMs: Long) {
        dataStore.edit { prefs ->
            prefs[snapshotKey(entryId)] = json.encodeToString(EntryPartsData.serializer(), data)
            prefs[savedAtKey(entryId)] = savedAtEpochMs
        }
    }

    override suspend fun load(entryId: String): Pair<EntryPartsData, Long>? {
        val prefs = dataStore.data.first()
        val raw = prefs[snapshotKey(entryId)] ?: return null
        val savedAt = prefs[savedAtKey(entryId)] ?: return null
        val data = runCatching { json.decodeFromString(EntryPartsData.serializer(), raw) }.getOrNull()
            ?: return null
        return data to savedAt
    }

    override suspend fun clear() {
        dataStore.edit { prefs -> prefs.clear() }
    }

    private fun snapshotKey(entryId: String) = stringPreferencesKey("parts_snapshot_$entryId")
    private fun savedAtKey(entryId: String) = longPreferencesKey("parts_snapshot_at_$entryId")
}

/** The persisted upload queue, behind an interface for JVM tests. */
interface PhotoQueueStore {
    suspend fun load(): List<QueuedPhoto>
    suspend fun save(queue: List<QueuedPhoto>)
}

/** DataStore-backed queue records; the photo files themselves live in [QueuedPhotoFiles]. */
class DataStorePhotoQueueStore(
    private val dataStore: DataStore<Preferences>,
    private val json: Json,
) : PhotoQueueStore {

    override suspend fun load(): List<QueuedPhoto> {
        val raw = dataStore.data.first()[QUEUE_KEY] ?: return emptyList()
        return runCatching {
            json.decodeFromString(ListSerializer(QueuedPhoto.serializer()), raw)
        }.getOrDefault(emptyList())
    }

    override suspend fun save(queue: List<QueuedPhoto>) {
        dataStore.edit { prefs ->
            prefs[QUEUE_KEY] = json.encodeToString(ListSerializer(QueuedPhoto.serializer()), queue)
        }
    }

    private companion object {
        val QUEUE_KEY = stringPreferencesKey("photo_queue")
    }
}

/** The compressed photo files waiting in the queue, behind an interface for JVM tests. */
interface QueuedPhotoFiles {
    /** The file of one queue record, whether or not it exists yet. */
    fun fileFor(id: String): File

    /** Writes the compressed bytes of a new queue record; returns the stored file. */
    fun write(id: String, bytes: ByteArray): File

    fun delete(id: String)
}

/** App-private storage: `filesDir/photo_queue/<id>.jpg`. Never shared, never backed up. */
class LocalQueuedPhotoFiles(private val directory: File) : QueuedPhotoFiles {

    override fun fileFor(id: String): File = File(directory, "$id.jpg")

    override fun write(id: String, bytes: ByteArray): File {
        directory.mkdirs()
        val file = fileFor(id)
        file.writeBytes(bytes)
        return file
    }

    override fun delete(id: String) {
        runCatching { fileFor(id).delete() }
    }
}
