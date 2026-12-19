package com.rmasolucoes.app.data.parts

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import java.util.concurrent.TimeUnit

/**
 * The background half of the photo queue: when connectivity returns,
 * WorkManager wakes this job and the queue drains without the operator
 * opening anything. The same [PhotoUploadManager] drains in the foreground
 * when a photo is added or the app opens — the worker is the safety net,
 * not a second implementation.
 */
class PhotoUploadWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {

    @EntryPoint
    @InstallIn(SingletonComponent::class)
    interface PhotoUploadEntryPoint {
        fun photoUploadManager(): PhotoUploadManager
    }

    override suspend fun doWork(): Result {
        val manager = EntryPointAccessors.fromApplication(
            applicationContext,
            PhotoUploadEntryPoint::class.java,
        ).photoUploadManager()
        val outcome = runCatching { manager.drain() }.getOrNull()
            ?: return Result.retry()
        // Stopped early means the connection (or the session) is not really
        // back: let WorkManager retry with backoff instead of giving up.
        return if (outcome.stoppedEarly) Result.retry() else Result.success()
    }
}

/** Schedules the queue drain for when the network is available. */
object PhotoUploadScheduler {

    private const val WORK_NAME = "photo-upload-queue"

    fun schedule(context: Context) {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val request = OneTimeWorkRequestBuilder<PhotoUploadWorker>()
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 1, TimeUnit.MINUTES)
            .build()
        WorkManager.getInstance(context)
            .enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.APPEND_OR_REPLACE, request)
    }
}
