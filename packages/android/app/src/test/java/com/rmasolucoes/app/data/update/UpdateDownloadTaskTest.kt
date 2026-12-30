package com.rmasolucoes.app.data.update

import com.rmasolucoes.app.core.update.UpdateDownloadRecord
import com.rmasolucoes.app.core.update.UpdateDownloadStore
import com.rmasolucoes.app.core.update.UpdatePhase
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.IOException
import java.nio.file.Files

class UpdateDownloadTaskTest {

    private class FakeStore(initial: UpdateDownloadRecord? = null) : UpdateDownloadStore {
        val state = MutableStateFlow(initial)
        override val record: Flow<UpdateDownloadRecord?> get() = state
        override suspend fun save(record: UpdateDownloadRecord) { state.value = record }
        override suspend fun saveIfAttempt(record: UpdateDownloadRecord): Boolean {
            val current = state.value ?: return false
            if (current.attemptId != record.attemptId || current.versionCode != record.versionCode) return false
            state.value = record
            return true
        }
        override suspend fun clear() { state.value = null }
        override val installAttemptedVersionCode: Flow<Int?> = MutableStateFlow(null)
        override suspend fun setInstallAttempted(versionCode: Int?) {}
    }

    private fun task(store: UpdateDownloadStore) = UpdateDownloadTask(UpdateDownloader(OkHttpClient()), store)
    private fun tempDir(): File = Files.createTempDirectory("update-download-test").toFile()
    private fun File.parts(): List<String> = listFiles().orEmpty().map { it.name }.filter { it.endsWith(".part") }
    private val sha = "a".repeat(64)

    @Test
    fun `cancelling the transfer rethrows cancellation without overwriting the download state`() = runTest {
        val dir = tempDir()
        val store = FakeStore()
        val downloader = task(store)
        val started = CompletableDeferred<Unit>()
        val job = launch {
            downloader.runIn(
                dir = dir,
                versionCode = 2,
                versionName = "1.2.9",
                notes = null,
                downloadUrl = "https://example.test/app.apk",
                expectedSha256 = sha,
                expectedSizeBytes = 100L,
            ) { _, target, _ ->
                target.writeText("partial")
                started.complete(Unit)
                awaitCancellation()
            }
        }
        started.await()
        job.cancelAndJoin()

        val record = store.state.value!!
        assertEquals(UpdatePhase.DOWNLOADING, record.phase)
        assertTrue("temporary part must be cleaned up", dir.parts().isEmpty())
        assertFalse(File(dir, updateApkFileName("1.2.9")).exists())
    }

    @Test
    fun `a transfer failure only records failed download for the current attempt`() = runTest {
        val dir = tempDir()
        val store = FakeStore()
        task(store).runIn(
            dir = dir,
            versionCode = 2,
            versionName = "1.2.9",
            notes = null,
            downloadUrl = "https://example.test/app.apk",
            expectedSha256 = sha,
            expectedSizeBytes = 100L,
        ) { _, _, _ -> throw IOException("offline") }

        val record = store.state.value!!
        assertEquals(UpdatePhase.FAILED_DOWNLOAD, record.phase)
        assertTrue(dir.parts().isEmpty())
    }

    @Test
    fun `an older attempt finishing after a newer one cannot overwrite its state or file`() = runTest {
        val dir = tempDir()
        val store = FakeStore()
        val downloader = task(store)
        val firstStarted = CompletableDeferred<Unit>()
        val releaseFirst = CompletableDeferred<Unit>()
        val targetNames = mutableListOf<String>()

        val first = launch {
            downloader.runIn(
                dir = dir,
                versionCode = 2,
                versionName = "1.2.9",
                notes = null,
                downloadUrl = "https://example.test/app.apk",
                expectedSha256 = sha,
                expectedSizeBytes = 100L,
            ) { _, target, _ ->
                targetNames += target.name
                target.writeText("old")
                firstStarted.complete(Unit)
                releaseFirst.await()
                sha
            }
        }
        firstStarted.await()

        val second = launch {
            downloader.runIn(
                dir = dir,
                versionCode = 2,
                versionName = "1.2.9",
                notes = null,
                downloadUrl = "https://example.test/app.apk",
                expectedSha256 = sha,
                expectedSizeBytes = 100L,
            ) { _, target, _ ->
                targetNames += target.name
                target.writeText("new")
                sha
            }
        }
        second.join()
        releaseFirst.complete(Unit)
        first.join()

        assertEquals(2, targetNames.size)
        assertNotEquals("each attempt owns its temporary file", targetNames[0], targetNames[1])
        assertFalse(targetNames.any { it == "central-noturna-1.2.9.apk.part" })
        val record = store.state.value!!
        assertEquals(UpdatePhase.READY, record.phase)
        assertEquals(record.attemptId, store.state.value!!.attemptId)
        assertEquals("new", File(dir, record.fileName).readText())
        assertTrue(dir.parts().isEmpty())
    }

    @Test
    fun `a traversal version name is rejected before any download or write`() = runTest {
        val dir = tempDir()
        val store = FakeStore()
        var downloaded = false

        assertThrows(IllegalArgumentException::class.java) {
            kotlinx.coroutines.runBlocking {
                task(store).runIn(
                    dir = dir,
                    versionCode = 2,
                    versionName = "../escaped",
                    notes = null,
                    downloadUrl = "https://example.test/app.apk",
                    expectedSha256 = sha,
                    expectedSizeBytes = 100L,
                ) { _, _, _ ->
                    downloaded = true
                    sha
                }
            }
        }

        assertFalse(downloaded)
        assertNull(store.state.value)
        assertFalse(File(dir.parentFile, "escaped").exists())
    }

    @Test
    fun `only plain file names resolve inside the update directory`() {
        val dir = tempDir()
        assertNull(updateApkFile(dir, "../outside.apk"))
        assertNull(updateApkFile(dir, "nested/inside.apk"))
        assertNull(updateApkFile(dir, "/tmp/absolute.apk"))
        assertEquals(
            File(dir, "central-noturna-1.2.9.apk").canonicalFile,
            updateApkFile(dir, "central-noturna-1.2.9.apk"),
        )
    }
}
