package com.rmasolucoes.app.data.clients

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.data.crypto.AesGcmSnapshotCipher
import com.rmasolucoes.app.data.crypto.SnapshotCipher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.File
import java.nio.file.Files
import java.util.UUID
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Fase 7: the clients cache at rest. A real Preferences DataStore on a
 * temp file, the real AES-GCM cipher with a local key — what is asserted
 * here is what lands on disk, not a mock of it.
 */
class DataStoreClientsCacheEncryptionTest {

    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
    }

    private lateinit var scope: CoroutineScope
    private lateinit var dataStore: DataStore<Preferences>
    private lateinit var key: SecretKey
    private lateinit var cipher: SnapshotCipher
    private lateinit var cache: DataStoreClientsCache

    private val clients = listOf(
        ClientDto(id = "c1", name = "Mercado Boa Praça", cnpj = "12.345.678/0001-90"),
        ClientDto(id = "c2", name = "Padaria Aurora"),
    )

    @Before
    fun setUp() {
        scope = CoroutineScope(Dispatchers.IO + Job())
        val dir = Files.createTempDirectory("clients-cache-test").toFile()
        val file = File(dir, "clients-${UUID.randomUUID()}.preferences_pb")
        dataStore = PreferenceDataStoreFactory.create(scope = scope) { file }
        key = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
        cipher = AesGcmSnapshotCipher { key }
        cache = DataStoreClientsCache(dataStore, json, cipher)
    }

    @After
    fun tearDown() {
        scope.cancel()
    }

    @Test
    fun `save and load round trip through the cipher`() = runBlocking {
        cache.save(clients, savedAtEpochMs = 1_700_000_000_000L)
        val loaded = cache.load()
        assertEquals(clients, loaded?.first)
        assertEquals(1_700_000_000_000L, loaded?.second)
    }

    @Test
    fun `the stored value is a cipher blob, not the client book`() = runBlocking {
        cache.save(clients, savedAtEpochMs = 1L)
        val raw = dataStore.data.first()[stringPreferencesKey("clients_snapshot")]
        assertTrue(raw!!.startsWith(AesGcmSnapshotCipher.PREFIX))
        assertFalse(raw.contains("Mercado Boa Praça"))
        assertFalse(raw.contains("12.345.678"))
    }

    @Test
    fun `a legacy cleartext snapshot is invalidated and purged`() = runBlocking {
        // What the pre-Fase 7 cache wrote: the JSON, verbatim.
        val legacyJson = json.encodeToString(ListSerializer(ClientDto.serializer()), clients)
        dataStore.edit { prefs ->
            prefs[stringPreferencesKey("clients_snapshot")] = legacyJson
            prefs[longPreferencesKey("clients_snapshot_at")] = 7L
        }
        assertNull(cache.load())
        // Purged: the cleartext does not linger on disk after the update.
        val after = dataStore.data.first()
        assertNull(after[stringPreferencesKey("clients_snapshot")])
    }

    @Test
    fun `a snapshot under a lost key is dropped, then resyncs`() = runBlocking {
        cache.save(clients, savedAtEpochMs = 3L)
        val otherKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
        val orphaned = DataStoreClientsCache(dataStore, json, AesGcmSnapshotCipher { otherKey })
        assertNull(orphaned.load())
        // The store still works afterwards: a fresh save under the new key
        // is the resync the repository performs when the network answers.
        orphaned.save(clients, savedAtEpochMs = 4L)
        assertEquals(clients, orphaned.load()?.first)
    }

    @Test
    fun `clear still empties the cache`() = runBlocking {
        cache.save(clients, savedAtEpochMs = 5L)
        cache.clear()
        assertNull(cache.load())
        assertNull(dataStore.data.first()[stringPreferencesKey("clients_snapshot")])
    }
}
