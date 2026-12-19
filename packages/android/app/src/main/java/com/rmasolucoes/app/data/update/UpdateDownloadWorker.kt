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
import com.rmasolucoes.app.core.update.UpdateDownloadLogic
import com.rmasolucoes.app.core.update.UpdateDownloadRecord
import com.rmasolucoes.app.core.update.UpdateDownloadStore
import com.rmasolucoes.app.core.update.UpdatePhase
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import kotlinx.coroutines.flow.first
import java.io.File
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton

/** Directory (inside the app's private files) where update APKs live. */
fun updateApkDir(context: Context): File = File(context.filesDir, "updates")

/** The versioned file name a downloaded APK gets once it is verified. */
fun updateApkFileName(versionName: String): String = "central-noturna-$versionName.apk"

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

    suspend fun run(
        context: Context,
        versionCode: Int,
        versionName: String,
        notes: String?,
        downloadUrl: String,
        expectedSha256: String?,
        expectedSizeBytes: Long?,
        onProgress: (Int) -> Unit,
    ) {
        val dir = updateApkDir(context)
        val finalName = updateApkFileName(versionName)
        val finalFile = File(dir, finalName)
        val partFile = File(dir, "$finalName.part")
        val baseRecord = UpdateDownloadRecord(
            versionCode = versionCode,
            versionName = versionName,
            notes = notes,
            sha256 = expectedSha256,
            sizeBytes = expectedSizeBytes,
            phase = UpdatePhase.DOWNLOADING,
            fileName = finalName,
        )
        store.save(baseRecord)
        val actualSha256 = try {
            downloader.download(downloadUrl, partFile) { downloaded, total ->
                UpdateDownloadLogic.progressPercent(downloaded, total)?.let(onProgress)
            }
        } catch (error: Exception) {
            partFile.delete()
            store.save(baseRecord.copy(phase = UpdatePhase.FAILED_DOWNLOAD))
            return
        }
        if (!UpdateDownloadLogic.hashMatches(actualSha256, expectedSha256)) {
            // Not the file the server announced: the bytes are discarded
            // and logged, and no surface will ever offer to install them.
            android.util.Log.w(TAG, "Update APK discarded: SHA-256 mismatch for $versionName")
            partFile.delete()
            finalFile.delete()
            store.save(baseRecord.copy(phase = UpdatePhase.FAILED_HASH))
            return
        }
        dir.mkdirs()
        if (finalFile.exists()) finalFile.delete()
        if (!partFile.renameTo(finalFile)) {
            partFile.copyTo(finalFile, overwrite = true)
            partFile.delete()
        }
        store.save(baseRecord.copy(phase = UpdatePhase.READY))
    }

    /** Drops a recorded download and its file (retry from scratch, cleanup). */
    suspend fun discard(context: Context) {
        val record = store.record.first() ?: return
        val dir = updateApkDir(context)
        File(dir, record.fileName).delete()
        File(dir, "${record.fileName}.part").delete()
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
        if (versionCode <= 0 || versionName.isNullOrBlank() || downloadUrl.isNullOrBlank()) {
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
