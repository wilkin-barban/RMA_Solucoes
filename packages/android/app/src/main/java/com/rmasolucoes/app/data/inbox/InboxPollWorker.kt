package com.rmasolucoes.app.data.inbox

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import java.util.concurrent.TimeUnit

/**
 * The background half of the notice centre (plan §4): every ~15 minutes
 * with connectivity, WorkManager wakes this job and one poll runs — the
 * same [InboxPoller] the foreground uses when the app opens, never a
 * second implementation. No session saved on the device means no work:
 * the job succeeds quietly and the next sign-in re-arms the cycle.
 */
class InboxPollWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {

    @EntryPoint
    @InstallIn(SingletonComponent::class)
    interface InboxPollEntryPoint {
        fun inboxPollRunner(): InboxPollRunner
    }

    override suspend fun doWork(): Result {
        val runner = EntryPointAccessors.fromApplication(
            applicationContext,
            InboxPollEntryPoint::class.java,
        ).inboxPollRunner()
        runner.pollIfPossible()
        return Result.success()
    }
}

/** Schedules the periodic mailbox poll; safe to call on every app start. */
object InboxPollScheduler {

    private const val WORK_NAME = "inbox-poll"

    fun schedule(context: Context) {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val request = PeriodicWorkRequestBuilder<InboxPollWorker>(15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 5, TimeUnit.MINUTES)
            .build()
        WorkManager.getInstance(context)
            .enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, request)
    }
}
