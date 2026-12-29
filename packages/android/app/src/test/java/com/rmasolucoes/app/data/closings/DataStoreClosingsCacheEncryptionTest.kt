package com.rmasolucoes.app.data.closings

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import com.rmasolucoes.app.data.crypto.AesGcmSnapshotCipher
import com.rmasolucoes.app.data.crypto.SnapshotCipher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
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
 * Fase 7: the fechamento cache at rest. A real Preferences DataStore on a
 * temp file, the real AES-GCM cipher with a local key — what is asserted
 * here is what lands on disk, not a mock of it.
 */
class DataStoreClosingsCacheEncryptionTest {

    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
    }

    private lateinit var scope: CoroutineScope
    private lateinit var dataStore: DataStore<Preferences>
    private lateinit var cipher: SnapshotCipher
    private lateinit var cache: DataStoreClosingsCache

    private val monthA = ClosingMonthData(
        contractId = "ct1",
        clientId = "c1",
        clientName = "Mercado Boa Praça",
        contractLabel = "Mensal fixo",
        fixedMonthly = true,
        month = "2026-12",
        totalCents = 273_000L,
    )
    private val monthB = monthA.copy(month = "2027-01", totalCents = 88_500L)

    @Before
    fun setUp() {
        scope = CoroutineScope(Dispatchers.IO + Job())
        val dir = Files.createTempDirectory("closings-cache-test").toFile()
        val file = File(dir, "closings-${UUID.randomUUID()}.preferences_pb")
        dataStore = PreferenceDataStoreFactory.create(scope = scope) { file }
        val key = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
        cipher = AesGcmSnapshotCipher { key }
        cache = DataStoreClosingsCache(dataStore, json, cipher)
    }

    @After
    fun tearDown() {
        scope.cancel()
    }

    @Test
    fun `save and load round trip through the cipher`() = runBlocking {
        cache.save("ct1:2026-12", monthA, savedAtEpochMs = 1_700_000_000_000L)
        val loaded = cache.load("ct1:2026-12")
        assertEquals(monthA, loaded?.first)
        assertEquals(1_700_000_000_000L, loaded?.second)
    }

    @Test
    fun `the stored value is a cipher blob, not the closing amounts`() = runBlocking {
        cache.save("ct1:2026-12", monthA, savedAtEpochMs = 1L)
        val raw = dataStore.data.first()[stringPreferencesKey("closings_snapshot_ct1:2026-12")]
        assertTrue(raw!!.startsWith(AesGcmSnapshotCipher.PREFIX))
        assertFalse(raw.contains("Mercado Boa Praça"))
        assertFalse(raw.contains("273000"))
    }

    @Test
    fun `a legacy cleartext snapshot is invalidated and purged, other months survive`() = runBlocking {
        cache.save("ct1:2027-01", monthB, savedAtEpochMs = 9L)
        // What the pre-Fase 7 cache wrote for December: the JSON, verbatim.
        val legacyJson = json.encodeToString(ClosingMonthData.serializer(), monthA)
        dataStore.edit { prefs ->
            prefs[stringPreferencesKey("closings_snapshot_ct1:2026-12")] = legacyJson
            prefs[longPreferencesKey("closings_snapshot_at_ct1:2026-12")] = 7L
        }
        assertNull(cache.load("ct1:2026-12"))
        val after = dataStore.data.first()
        assertNull(after[stringPreferencesKey("closings_snapshot_ct1:2026-12")])
        // The purge is per snapshot: January's encrypted entry is untouched.
        assertEquals(monthB, cache.load("ct1:2027-01")?.first)
    }

    @Test
    fun `a snapshot under a lost key is dropped`() = runBlocking {
        cache.save("ct1:2026-12", monthA, savedAtEpochMs = 3L)
        val otherKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
        val orphaned = DataStoreClosingsCache(dataStore, json, AesGcmSnapshotCipher { otherKey })
        assertNull(orphaned.load("ct1:2026-12"))
    }

    @Test
    fun `clear still empties the cache`() = runBlocking {
        cache.save("ct1:2026-12", monthA, savedAtEpochMs = 5L)
        cache.clear()
        assertNull(cache.load("ct1:2026-12"))
    }
}
