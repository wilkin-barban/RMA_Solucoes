package com.rmasolucoes.app.data.update

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.rmasolucoes.app.core.update.UpdateCheck
import com.rmasolucoes.app.core.update.UpdateDownloadLogic
import com.rmasolucoes.app.core.update.UpdateDownloadRecord
import com.rmasolucoes.app.core.update.UpdateDownloadStore
import com.rmasolucoes.app.core.update.UpdatePhase
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.util.UUID
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton

/** Directory (inside the app's private files) where update APKs live. */
fun updateApkDir(context: Context): File = File(context.filesDir, "updates")

/** The versioned file name a downloaded APK gets once it is verified. */
fun updateApkFileName(versionName: String): String {
    require(UpdateCheck.isValidVersionName(versionName)) { "Invalid update version name" }
    return "central-noturna-$versionName.apk"
}

/** Resolves [fileName] only when it names a direct child of [dir]. */
internal fun updateApkFile(dir: File, fileName: String): File? {
    if (fileName.isEmpty() || fileName == "." || fileName == ".." ||
        fileName.contains('/') || fileName.contains('\\')
    ) return null
    return runCatching {
        val base = dir.canonicalFile
        val candidate = File(dir, fileName).canonicalFile
        candidate.takeIf { it.parentFile == base }
    }.getOrNull()
}

/**
 * Runs one update transfer to its end (Fase 1, increment 7): streams the
 * APK to a `.part` file, verifies its SHA-256 against the announcement
 * and only then promotes it to its final name and marks the record
 * [UpdatePhase.READY]. A hash mismatch deletes the bytes and records
 * [UpdatePhase.FAILED_HASH] — the file is never offered for installation.
 * A transfer failure records [UpdatePhase.FAILED_DOWNLOAD], from which
 * the operator retries with one tap; the work itself always succeeds,
 * because the outcome is a state, not a job failure.
 */
@Singleton
class UpdateDownloadTask @Inject constructor(
    private val downloader: UpdateDownloader,
    private val store: UpdateDownloadStore,
) {
    private val attemptMutex = Mutex()

    suspend fun run(
        context: Context,
        versionCode: Int,
        versionName: String,
        notes: String?,
        downloadUrl: String,
        expectedSha256: String?,
        expectedSizeBytes: Long?,
        onProgress: (Int) -> Unit,
    ) = runIn(
        dir = updateApkDir(context),
        versionCode = versionCode,
        versionName = versionName,
        notes = notes,
        downloadUrl = downloadUrl,
        expectedSha256 = expectedSha256,
        expectedSizeBytes = expectedSizeBytes,
        onProgress = onProgress,
    )

    internal suspend fun runIn(
        dir: File,
        versionCode: Int,
        versionName: String,
        notes: String?,
        downloadUrl: String,
        expectedSha256: String?,
        expectedSizeBytes: Long?,
        onProgress: (Int) -> Unit = {},
        download: suspend (String, File, (Long, Long?) -> Unit) -> String = downloader::download,
    ) {
        val finalName = updateApkFileName(versionName)
        val finalFile = updateApkFile(dir, finalName)
            ?: throw IllegalArgumentException("Invalid update file path")
        val attemptId = UUID.randomUUID().toString()
        // Each attempt owns its temporary file, so a cancelled or superseded worker can never
        // delete or rename bytes another attempt is still writing.
        val partFile = File(dir, "$finalName.$attemptId.part")
        val baseRecord = UpdateDownloadRecord(
            versionCode = versionCode,
            versionName = versionName,
            notes = notes,
            sha256 = expectedSha256,
            sizeBytes = expectedSizeBytes,
            phase = UpdatePhase.DOWNLOADING,
            fileName = finalName,
            attemptId = attemptId,
        )
        attemptMutex.withLock { store.save(baseRecord) }
        try {
            val actualSha256 = try {
                download(downloadUrl, partFile) { downloaded, total ->
                    UpdateDownloadLogic.progressPercent(downloaded, total)?.let(onProgress)
                }
            } catch (error: CancellationException) {
                // Cancellation is not a transfer outcome: leave the record alone and keep the
                // newer attempt's state untouched.
                throw error
            } catch (error: Exception) {
                attemptMutex.withLock {
                    store.saveIfAttempt(baseRecord.copy(phase = UpdatePhase.FAILED_DOWNLOAD))
                }
                return
            }
            attemptMutex.withLock {
                val current = store.record.first()
                if (current?.attemptId != attemptId || current.versionCode != versionCode) return@withLock
                if (!UpdateDownloadLogic.hashMatches(actualSha256, expectedSha256)) {
                    // Not the file the server announced: the bytes are discarded
                    // and logged, and no surface will ever offer to install them.
                    android.util.Log.w(TAG, "Update APK discarded: SHA-256 mismatch for $versionName")
                    finalFile.delete()
                    store.saveIfAttempt(baseRecord.copy(phase = UpdatePhase.FAILED_HASH))
                    return@withLock
                }
                dir.mkdirs()
                if (finalFile.exists()) finalFile.delete()
                if (!partFile.renameTo(finalFile)) {
                    partFile.copyTo(finalFile, overwrite = true)
                    partFile.delete()
                }
                store.saveIfAttempt(baseRecord.copy(phase = UpdatePhase.READY))
            }
        } finally {
            if (partFile.exists()) partFile.delete()
        }
    }

    /** Drops a recorded download and its file (retry from scratch, cleanup). */
    suspend fun discard(context: Context) {
        val record = store.record.first() ?: return
        val dir = updateApkDir(context)
        updateApkFile(dir, record.fileName)?.delete()
        dir.listFiles()?.filter { file ->
            file.name == "${record.fileName}.part" ||
                (file.name.startsWith("${record.fileName}.") && file.name.endsWith(".part"))
        }?.forEach { it.delete() }
        store.clear()
    }

    private companion object {
        const val TAG = "AppUpdateDownload"
    }
}

/**
 * The WorkManager shell of the update download: connectivity required,
 * exponential backoff, and progress published as work progress so the
 * Dashboard card and Minha Conta can show a discreet percent while the
 * operator keeps working in the app.
 */
class UpdateDownloadWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {

    @EntryPoint
    @InstallIn(SingletonComponent::class)
    interface UpdateDownloadEntryPoint {
        fun updateDownloadTask(): UpdateDownloadTask
    }

    override suspend fun doWork(): Result {
        val versionCode = inputData.getInt(KEY_VERSION_CODE, -1)
        val versionName = inputData.getString(KEY_VERSION_NAME)
        val downloadUrl = inputData.getString(KEY_DOWNLOAD_URL)
        if (versionCode <= 0 || versionName == null || !UpdateCheck.isValidVersionName(versionName) || downloadUrl.isNullOrBlank()) {
            return Result.failure()
        }
        val task = EntryPointAccessors.fromApplication(
            applicationContext,
            UpdateDownloadEntryPoint::class.java,
        ).updateDownloadTask()
        task.run(
            context = applicationContext,
            versionCode = versionCode,
            versionName = versionName,
            notes = inputData.getString(KEY_NOTES),
            downloadUrl = downloadUrl,
            expectedSha256 = inputData.getString(KEY_SHA256),
            expectedSizeBytes = inputData.getLong(KEY_SIZE_BYTES, -1L).takeIf { it > 0 },
        ) { percent ->
            // Progress is only a courtesy for the visible card (the final
            // state is the record), so the async variant is enough here.
            setProgressAsync(workDataOf(KEY_PROGRESS to percent))
        }
        return Result.success()
    }

    companion object {
        const val WORK_NAME = "app-update-download"
        const val KEY_VERSION_CODE = "versionCode"
        const val KEY_VERSION_NAME = "versionName"
        const val KEY_NOTES = "notes"
        const val KEY_DOWNLOAD_URL = "downloadUrl"
        const val KEY_SHA256 = "sha256"
        const val KEY_SIZE_BYTES = "sizeBytes"
        const val KEY_PROGRESS = "progressPercent"
    }
}

/** Enqueues (or replaces) the background download of one announced version. */
object UpdateDownloadScheduler {

    fun enqueue(
        context: Context,
        versionCode: Int,
        versionName: String,
        notes: String?,
        downloadUrl: String,
        sha256: String?,
        sizeBytes: Long?,
    ) {
        val data = Data.Builder()
            .putInt(UpdateDownloadWorker.KEY_VERSION_CODE, versionCode)
            .putString(UpdateDownloadWorker.KEY_VERSION_NAME, versionName)
            .putString(UpdateDownloadWorker.KEY_NOTES, notes)
            .putString(UpdateDownloadWorker.KEY_DOWNLOAD_URL, downloadUrl)
            .putString(UpdateDownloadWorker.KEY_SHA256, sha256)
            .putLong(UpdateDownloadWorker.KEY_SIZE_BYTES, sizeBytes ?: -1L)
            .build()
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val request = OneTimeWorkRequestBuilder<UpdateDownloadWorker>()
            .setInputData(data)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 1, TimeUnit.MINUTES)
            .build()
        WorkManager.getInstance(context)
            .enqueueUniqueWork(
                UpdateDownloadWorker.WORK_NAME,
                ExistingWorkPolicy.REPLACE,
                request,
            )
    }
}
