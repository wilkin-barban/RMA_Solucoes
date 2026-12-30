package com.rmasolucoes.app.data.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import androidx.work.WorkInfo
import androidx.work.WorkManager
import com.rmasolucoes.app.BuildConfig
import com.rmasolucoes.app.core.network.LatestReleaseDto
import com.rmasolucoes.app.core.update.UpdateChecker
import com.rmasolucoes.app.core.update.UpdateDismissalStore
import com.rmasolucoes.app.core.update.UpdateDownloadLogic
import com.rmasolucoes.app.core.update.UpdateDownloadRecord
import com.rmasolucoes.app.core.update.UpdateStatus
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton

/**
 * The single owner of the §12 update flow (Fase 1, increment 7). The
 * Dashboard card, the notice centre and Minha Conta all read [status];
 * nobody keeps a second copy of the truth.
 *
 * Behaviour, per §12 and the plan's point 10:
 * - Checking is silent: on app open and from the background poll. A failed
 *   check changes nothing — without network the app simply does not know.
 * - When a newer version is announced, its APK downloads in the
 *   background right away (WorkManager, connectivity required), with a
 *   discreet percent on the card. The operator keeps working throughout.
 * - The downloaded APK is installable only after its SHA-256 matches the
 *   announcement; a mismatch is discarded and recorded, never offered.
 * - Installing is always the operator's explicit tap, out to the system
 *   installer. Nothing installs itself, and `minSupportedVersionCode`
 *   stays informational only: it blocks nobody, today it travels empty.
 */
@Singleton
class AppUpdateManager @Inject constructor(
    @ApplicationContext private val context: Context,
    private val updateChecker: UpdateChecker,
    private val downloadStore: com.rmasolucoes.app.core.update.UpdateDownloadStore,
    private val dismissalStore: UpdateDismissalStore,
    private val downloadTask: UpdateDownloadTask,
    private val installedVersion: com.rmasolucoes.app.core.update.InstalledVersionProvider,
) {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    private val _status = MutableStateFlow<UpdateStatus>(UpdateStatus.None)
    val status: StateFlow<UpdateStatus> = _status.asStateFlow()

    @Volatile
    private var lastRelease: LatestReleaseDto? = null

    @Volatile
    private var record: UpdateDownloadRecord? = null

    @Volatile
    private var workRunning: Boolean = false

    @Volatile
    private var workPercent: Int? = null

    @Volatile
    private var autoDownloadStartedFor: Int? = null

    /**
     * The versionCode the operator last went to the system installer for
     * (audit H-03), mirrored from the persisted store: the excursion to
     * the installer can kill this process, and the honest state must be
     * rebuilt on return regardless. When a recompute finds that version
     * still not installed, the Ready card says the install did not
     * complete instead of implying success.
     */
    @Volatile
    private var installAttemptedFor: Int? = null

    init {
        scope.launch {
            downloadStore.record.collect { latest ->
                record = latest
                recompute()
            }
        }
        scope.launch {
            downloadStore.installAttemptedVersionCode.collect { attempted ->
                installAttemptedFor = attempted
                recompute()
            }
        }
        scope.launch {
            WorkManager.getInstance(context)
                .getWorkInfosForUniqueWorkFlow(UpdateDownloadWorker.WORK_NAME)
                .collect { infos ->
                    val current = infos.lastOrNull()
                    workRunning = current?.state == WorkInfo.State.RUNNING ||
                        current?.state == WorkInfo.State.ENQUEUED
                    workPercent = current
                        ?.takeIf { it.state == WorkInfo.State.RUNNING }
                        ?.progress
                        ?.getInt(UpdateDownloadWorker.KEY_PROGRESS, -1)
                        ?.takeIf { it >= 0 }
                    recompute()
                }
        }
    }

    /**
     * One silent check against the announcement endpoint, then the state
     * is re-derived. When the result is a plain offer for a version whose
     * download has not started, the background download starts here —
     * that is the §12 design: deciding is about installing, not about
     * fetching the file.
     */
    suspend fun refresh() {
        updateChecker.fetchRelease()?.let { lastRelease = it }
        recompute()
        val current = _status.value
        if (current is UpdateStatus.Available &&
            autoDownloadStartedFor != current.offer.versionCode
        ) {
            autoDownloadStartedFor = current.offer.versionCode
            enqueueDownload(current.offer)
        }
    }

    /** The background poll's half of the check (same flow, no UI involved). */
    suspend fun backgroundCheck() = refresh()

    /** «Agora não»: hides the offer for this version for up to a week. */
    suspend fun dismiss() {
        val offer = when (val current = _status.value) {
            is UpdateStatus.Available -> current.offer
            is UpdateStatus.Downloading -> current.offer
            is UpdateStatus.Ready -> current.offer
            is UpdateStatus.Failed -> current.offer
            UpdateStatus.None -> null
        } ?: return
        updateChecker.dismiss(offer.versionCode)
        recompute()
    }

    /**
     * Clean retry after a failed download or a discarded hash mismatch:
     * the record is dropped and a fresh check runs, which re-announces
     * and re-downloads if the version is still the latest.
     */
    suspend fun retry() {
        downloadTask.discard(context)
        autoDownloadStartedFor = null
        installAttemptedFor = null
        downloadStore.setInstallAttempted(null)
        refresh()
    }

    /**
     * The operator tapped «Instalar» and is being handed to the system
     * installer for the ready version. Remembered so the next recompute
     * can tell a completed install (the package really changed) from a
     * return with the old version still in place (audit H-03).
     */
    fun noteInstallLaunched() {
        val attempted = record
            ?.takeIf { it.phase == com.rmasolucoes.app.core.update.UpdatePhase.READY }
            ?.versionCode
        installAttemptedFor = attempted
        scope.launch { downloadStore.setInstallAttempted(attempted) }
    }

    private fun enqueueDownload(offer: com.rmasolucoes.app.core.update.UpdateOffer) {
        val path = offer.downloadUrl?.takeIf { it.isNotBlank() } ?: "/api/app/download-apk"
        val absolute = if (path.startsWith("http")) {
            path
        } else {
            BuildConfig.API_BASE_URL.trimEnd('/') + "/" + path.trimStart('/')
        }
        UpdateDownloadScheduler.enqueue(
            context = context,
            versionCode = offer.versionCode,
            versionName = offer.versionName,
            notes = offer.notes,
            downloadUrl = absolute,
            sha256 = offer.sha256,
            sizeBytes = offer.apkSizeBytes,
        )
    }

    private suspend fun recompute() {
        // The installed version is read from the package manager on every
        // recompute (audit H-03/H-10): a build-time constant of the
        // still-running process cannot know whether the system installer
        // really replaced the package while the operator was away.
        val installedCode = installedVersion.versionCode()
        val resolved = UpdateDownloadLogic.resolveStatus(
            installedVersionCode = installedCode,
            release = lastRelease,
            record = record,
            workRunning = workRunning,
            workPercent = workPercent,
            dismissedVersionCode = dismissalStore.dismissedVersionCode(),
            dismissedAtEpochMs = dismissalStore.dismissedAtEpochMs(),
            nowEpochMs = System.currentTimeMillis(),
        )
        val attempted = installAttemptedFor
        _status.value = when {
            attempted != null && installedCode >= attempted -> {
                // The install did land: the attempt is history.
                installAttemptedFor = null
                scope.launch { downloadStore.setInstallAttempted(null) }
                resolved
            }
            resolved is UpdateStatus.Ready && attempted == resolved.offer.versionCode ->
                resolved.copy(installAttemptFailed = true)
            else -> resolved
        }
    }

    // -- Installation: always an explicit tap, out to the system. --------

    /** The verified APK on disk, when the state is ready to install. */
    fun readyApkFile(): File? {
        val current = record ?: return null
        if (current.phase != com.rmasolucoes.app.core.update.UpdatePhase.READY) return null
        val file = updateApkFile(updateApkDir(context), current.fileName) ?: return null
        return file.takeIf { it.exists() && it.length() > 0 }
    }

    /** Whether Android already lets this app hand APKs to the installer. */
    fun canRequestPackageInstalls(): Boolean =
        context.packageManager.canRequestPackageInstalls()

    /** Intent for the system installer over the verified APK, if any. */
    fun installIntent(): Intent? {
        val file = readyApkFile() ?: return null
        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            file,
        )
        return Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }

    /** Intent for the system setting that grants installs from this app. */
    fun unknownSourcesIntent(): Intent =
        Intent(
            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            Uri.parse("package:${context.packageName}"),
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
}
