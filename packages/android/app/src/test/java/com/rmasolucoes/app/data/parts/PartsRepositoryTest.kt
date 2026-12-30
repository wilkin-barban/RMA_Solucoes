package com.rmasolucoes.app.data.parts

import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.PartApiException
import com.rmasolucoes.app.core.network.PartDto
import com.rmasolucoes.app.core.network.PartInputDto
import com.rmasolucoes.app.core.network.PartPhotoDto
import com.rmasolucoes.app.core.network.PartUpdateDto
import com.rmasolucoes.app.core.network.PartsGateway
import com.rmasolucoes.app.data.session.SessionCleanup
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.yield
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.Instant

class PartsRepositoryTest {

    private class FakeStore : SessionStore {
        var saved: StoredSession? = null
        override suspend fun load(): StoredSession? = saved
        override suspend fun save(session: StoredSession) { saved = session }
        override suspend fun clear() { saved = null }
        override suspend fun hasSession(): Boolean = saved != null
    }

    private class FakeAuthGateway : AuthGateway {
        override suspend fun login(email: String, password: String, deviceName: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun loginMfa(mfaToken: String, code: String, deviceName: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun loginRecovery(mfaToken: String, code: String, deviceName: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun refresh(refreshToken: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun logout(refreshToken: String) {}
        override suspend fun me(accessToken: String): MeDto =
            MeDto(id = "u1", name = "Ronaldo Mendes", email = "op@example.com", mfaEnabled = false)
    }

    private fun sessionManager(): SessionManager {
        val store = FakeStore().apply {
            saved = StoredSession(
                accessToken = "access", refreshToken = "refresh",
                accessExpiresAtEpochSec = Long.MAX_VALUE / 2,
                userId = "u1", userName = "Ronaldo Mendes", userEmail = "op@example.com",
                mfaEnabled = false, sessionExpiresAt = null,
            )
        }
        return SessionManager(FakeAuthGateway(), store, "Emulator")
    }

    private class FakePartsGateway : PartsGateway {
        var failure: Exception? = null
        var parts: List<PartDto> = emptyList()
        var photosByPart: Map<String, List<PartPhotoDto>> = emptyMap()
        val uploads = mutableListOf<Triple<String, String, String>>()
        var uploadFailure: Exception? = null
        var uploadGate: CompletableDeferred<Unit>? = null
        var uploadStarted: CompletableDeferred<Unit>? = null
        var uploadCalls: Int = 0

        private fun gate() { failure?.let { throw it } }

        override suspend fun parts(accessToken: String, entryId: String): List<PartDto> {
            gate()
            return parts
        }

        override suspend fun create(accessToken: String, input: PartInputDto): PartDto {
            gate()
            return PartDto(
                id = "p-new", entryId = input.entryId, clientId = "c-1",
                equipmentId = input.equipmentId, name = input.name,
                costCents = input.costCents, notes = input.notes,
            )
        }

        override suspend fun update(accessToken: String, partId: String, input: PartUpdateDto): PartDto {
            gate()
            return PartDto(
                id = partId, entryId = "e-1", clientId = "c-1",
                equipmentId = input.equipmentId, name = input.name,
                costCents = input.costCents, notes = input.notes,
                version = (input.version ?: 0) + 1,
            )
        }

        override suspend fun delete(accessToken: String, partId: String) { gate() }

        override suspend fun photos(accessToken: String, partId: String): List<PartPhotoDto> {
            gate()
            return photosByPart[partId] ?: emptyList()
        }

        override suspend fun uploadPhoto(
            accessToken: String,
            partId: String,
            kind: String,
            file: File,
        ): PartPhotoDto {
            uploadCalls += 1
            uploadGate?.let { gate ->
                uploadStarted?.complete(Unit)
                gate.await()
            }
            uploadFailure?.let { throw it }
            uploads += Triple(partId, kind, file.name)
            return PartPhotoDto(id = "ph-${uploads.size}", kind = kind, contentType = "image/jpeg", sizeBytes = file.length())
        }

        override suspend fun photoBytes(accessToken: String, partId: String, photoId: String): ByteArray =
            byteArrayOf(1, 2, 3)

        override suspend fun deletePhoto(accessToken: String, partId: String, photoId: String) { gate() }
    }

    private class FakeCache : PartsCacheStore {
        val snapshots = mutableMapOf<String, Pair<EntryPartsData, Long>>()
        var saveFailure: Exception? = null
        override suspend fun save(entryId: String, data: EntryPartsData, savedAtEpochMs: Long) {
            saveFailure?.let { throw it }
            snapshots[entryId] = data to savedAtEpochMs
        }
        override suspend fun load(entryId: String): Pair<EntryPartsData, Long>? = snapshots[entryId]
        override suspend fun clear() { snapshots.clear() }
    }

    private class FakeQueueStore : PhotoQueueStore {
        var queue: List<QueuedPhoto> = emptyList()
        override suspend fun load(): List<QueuedPhoto> = queue
        override suspend fun save(queue: List<QueuedPhoto>) { this.queue = queue }
    }

    private class FakeFiles : QueuedPhotoFiles {
        private val dir = java.nio.file.Files.createTempDirectory("photo-queue-test").toFile()
        val contents = mutableMapOf<String, ByteArray>()
        override fun fileFor(id: String): File = File(dir, "$id.jpg")
        override fun write(id: String, bytes: ByteArray): File {
            contents[id] = bytes
            return fileFor(id).apply { writeBytes(bytes) }
        }
        override fun delete(id: String) {
            contents.remove(id)
            fileFor(id).delete()
        }
    }

    private fun part(id: String = "p-1") = PartDto(
        id = id, entryId = "e-1", clientId = "c-1", equipmentId = "eq-1",
        name = "Sensor", costCents = 9990, photos = 1,
    )

    private fun repository(gateway: FakePartsGateway, cache: FakeCache = FakeCache()): PartsRepository {
        val repo = PartsRepository(gateway, sessionManager(), cache)
        repo.now = { Instant.ofEpochMilli(1_700_000_000_000) }
        return repo
    }

    @Test
    fun `loads the parts with their photos and caches the snapshot`() = runTest {
        val gateway = FakePartsGateway().apply {
            parts = listOf(part())
            photosByPart = mapOf(
                "p-1" to listOf(PartPhotoDto("ph-1", "BEFORE", "image/jpeg", 10)),
            )
        }
        val cache = FakeCache()
        val load = repository(gateway, cache).loadParts("e-1")
        assertFalse(load.fromCache)
        assertEquals(1, load.data.items.size)
        assertEquals("BEFORE", load.data.items.single().photos.single().kind)
        assertEquals(1_700_000_000_000, cache.snapshots["e-1"]!!.second)
    }

    @Test
    fun `a network failure serves the cached snapshot, marked with its time`() = runTest {
        val gateway = FakePartsGateway().apply { parts = listOf(part()) }
        val cache = FakeCache()
        val repo = repository(gateway, cache)
        repo.loadParts("e-1")
        gateway.failure = NetworkException()
        val load = repo.loadParts("e-1")
        assertTrue(load.fromCache)
        assertEquals(1_700_000_000_000, load.cachedAtEpochMs)
    }

    @Test
    fun `a business refusal is never masked by the cache`() = runTest {
        val gateway = FakePartsGateway().apply { parts = listOf(part()) }
        val cache = FakeCache()
        val repo = repository(gateway, cache)
        repo.loadParts("e-1")
        gateway.failure = PartApiException(409, "closing_closed", null)
        val error = runCatching { repo.loadParts("e-1") }.exceptionOrNull()
        assertTrue(error is PartApiException)
        assertEquals("closing_closed", (error as PartApiException).code)
    }

    @Test
    fun `writes go straight to the server with the read version pinned`() = runTest {
        val gateway = FakePartsGateway()
        val repo = repository(gateway)
        val created = repo.create(PartInputDto("e-1", "eq-1", "Sensor", 9990))
        assertEquals("p-new", created.id)
        val updated = repo.update("p-1", PartUpdateDto("eq-1", "Sensor", 9990, version = 4))
        assertEquals(5, updated.version)
    }

    // --- The upload queue drain ------------------------------------------------

    private fun manager(
        gateway: FakePartsGateway,
        store: FakeQueueStore = FakeQueueStore(),
        files: FakeFiles = FakeFiles(),
    ): PhotoUploadManager = PhotoUploadManager(gateway, dagger.Lazy { sessionManager() }, store, files)

    @Test
    fun `enqueue stores the file once and dedupes identical bytes`() = runTest {
        val files = FakeFiles()
        val manager = manager(FakePartsGateway(), files = files)
        val first = manager.enqueue("p-1", "BEFORE", byteArrayOf(1, 2, 3))
        val dupe = manager.enqueue("p-1", "BEFORE", byteArrayOf(1, 2, 3))
        assertEquals(first.id, dupe.id)
        assertEquals(1, files.contents.size)
        val otherSide = manager.enqueue("p-1", "AFTER", byteArrayOf(1, 2, 3))
        assertFalse(otherSide.id == first.id)
    }

    @Test
    fun `drain uploads the pending photos and empties the queue`() = runTest {
        val gateway = FakePartsGateway()
        val files = FakeFiles()
        val manager = manager(gateway, files = files)
        manager.enqueue("p-1", "BEFORE", byteArrayOf(1))
        manager.enqueue("p-1", "AFTER", byteArrayOf(2))
        val outcome = manager.drain()
        assertEquals(2, outcome.uploaded)
        assertFalse(outcome.stoppedEarly)
        assertEquals(2, gateway.uploads.size)
        assertTrue(manager.queue.value.isEmpty())
        assertTrue(files.contents.isEmpty())
    }

    @Test
    fun `an uncertain upload that did arrive completes as already there, never duplicated`() = runTest {
        val gateway = FakePartsGateway().apply {
            uploadFailure = PartApiException(409, "photo_duplicate", "Esta foto já está na coluna Antes.")
        }
        val manager = manager(gateway)
        manager.enqueue("p-1", "BEFORE", byteArrayOf(1))
        val outcome = manager.drain()
        assertEquals(0, outcome.uploaded)
        assertEquals(1, outcome.alreadyThere)
        assertTrue(manager.queue.value.isEmpty())
    }

    @Test
    fun `a network failure leaves the photo pending for the next drain`() = runTest {
        val gateway = FakePartsGateway().apply { uploadFailure = NetworkException() }
        val manager = manager(gateway)
        val record = manager.enqueue("p-1", "BEFORE", byteArrayOf(1))
        val outcome = manager.drain()
        assertTrue(outcome.stoppedEarly)
        assertEquals(QueuedPhotoState.PENDING, manager.queue.value.single().state)
        assertEquals(1, manager.queue.value.single().attempts)
        gateway.uploadFailure = null
        val second = manager.drain()
        assertEquals(1, second.uploaded)
        assertTrue(manager.queue.value.isEmpty())
        assertEquals(record.id, record.id)
    }

    @Test
    fun `a terminal refusal parks the photo in error with the server code`() = runTest {
        val gateway = FakePartsGateway().apply {
            uploadFailure = PartApiException(409, "photo_limit_reached", null, kind = "BEFORE")
        }
        val manager = manager(gateway)
        manager.enqueue("p-1", "BEFORE", byteArrayOf(1))
        val outcome = manager.drain()
        assertEquals(1, outcome.parkedInError)
        val parked = manager.queue.value.single()
        assertEquals(QueuedPhotoState.ERROR, parked.state)
        assertEquals("photo_limit_reached", parked.lastErrorCode)
        // And the operator's manual retry puts it back in line.
        manager.retry(parked.id)
        assertEquals(QueuedPhotoState.PENDING, manager.queue.value.single().state)
    }

    @Test
    fun `one parked photo does not block the ones behind it`() = runTest {
        val gateway = FakePartsGateway()
        val manager = manager(gateway)
        manager.enqueue("p-1", "BEFORE", byteArrayOf(1))
        manager.enqueue("p-1", "AFTER", byteArrayOf(2))
        gateway.uploadFailure = PartApiException(409, "closing_closed", null)
        val outcome = manager.drain()
        assertEquals(2, outcome.parkedInError)
        assertEquals(2, manager.queue.value.size)
    }

    @Test
    fun `logout clears the queue in memory and cancels the active drain before the next login`() = runTest {
        val gateway = FakePartsGateway()
        val files = FakeFiles()
        val store = FakeQueueStore()
        val sessionStore = FakeStore().apply {
            saved = StoredSession(
                accessToken = "access", refreshToken = "refresh",
                accessExpiresAtEpochSec = Long.MAX_VALUE / 2,
                userId = "u1", userName = "Ronaldo Mendes", userEmail = "op@example.com",
                mfaEnabled = false, sessionExpiresAt = null,
            )
        }
        lateinit var manager: PhotoUploadManager
        val cleanup = object : SessionCleanup {
            override suspend fun clearBusinessData() {
                manager.onSessionEnded()
                val queued = store.load()
                queued.forEach { files.delete(it.id) }
                store.save(emptyList())
            }
        }
        val session = SessionManager(FakeAuthGateway(), sessionStore, "Emulator", sessionCleanup = cleanup)
        manager = PhotoUploadManager(gateway, dagger.Lazy { session }, store, files)

        val previousUserPhoto = manager.enqueue("p-old", "BEFORE", byteArrayOf(1))
        gateway.uploadGate = CompletableDeferred()
        gateway.uploadStarted = CompletableDeferred()
        val drain = launch { runCatching { manager.drain() } }
        gateway.uploadStarted!!.await()

        session.logout()
        drain.join()

        assertTrue(manager.queue.value.isEmpty())
        assertTrue(store.queue.isEmpty())
        assertTrue(files.contents.isEmpty())
        assertTrue(gateway.uploads.isEmpty())

        val nextUserPhoto = manager.enqueue("p-new", "BEFORE", byteArrayOf(2))
        assertEquals(listOf(nextUserPhoto.id), manager.queue.value.map { it.id })
        assertFalse(manager.queue.value.any { it.partId == "p-old" })
        assertEquals(listOf(nextUserPhoto.id), store.queue.map { it.id })
        assertFalse(files.contents.containsKey(previousUserPhoto.id))
    }

    @Test
    fun `discarding a part's photos removes their records and files`() = runTest {
        val files = FakeFiles()
        val manager = manager(FakePartsGateway(), files = files)
        manager.enqueue("p-1", "BEFORE", byteArrayOf(1))
        manager.enqueue("p-2", "BEFORE", byteArrayOf(2))
        manager.discardPart("p-1")
        assertEquals(listOf("p-2"), manager.queue.value.map { it.partId })
        assertEquals(1, files.contents.size)
    }

    @Test
    fun `concurrent drains upload each pending photo only once`() = runTest {
        val gateway = FakePartsGateway()
        val files = FakeFiles()
        val manager = manager(gateway, files = files)
        manager.enqueue("p-1", "BEFORE", byteArrayOf(1))
        gateway.uploadGate = CompletableDeferred()
        gateway.uploadStarted = CompletableDeferred()
        val first = async { manager.drain() }
        gateway.uploadStarted!!.await()
        val second = async { manager.drain() }
        repeat(20) { yield() }
        val callsWhileFirstHeld = gateway.uploadCalls
        gateway.uploadGate!!.complete(Unit)
        val firstOutcome = first.await()
        val secondOutcome = second.await()

        assertEquals(1, callsWhileFirstHeld)
        assertEquals(1, gateway.uploads.size)
        assertEquals(1, firstOutcome.uploaded + secondOutcome.uploaded)
        assertTrue(manager.queue.value.isEmpty())
        assertTrue(files.contents.isEmpty())
    }

    @Test
    fun `a cache save failure still serves the fresh parts`() = runTest {
        val gateway = FakePartsGateway().apply { parts = listOf(part()) }
        val cache = FakeCache().apply { saveFailure = RuntimeException("disk full") }
        val load = repository(gateway, cache).loadParts("e-1")
        assertFalse(load.fromCache)
        assertEquals(1, load.data.items.size)
    }
}
