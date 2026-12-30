package com.rmasolucoes.app.core.update

import com.rmasolucoes.app.core.network.LatestReleaseDto
import java.security.MessageDigest

/**
 * The download half of the §12 non-blocking update system (Fase 1,
 * increment 7), as pure logic: the state machine the Dashboard card, the
 * notice centre and Minha Conta all read, the progress arithmetic and the
 * SHA-256 verification that decides whether a downloaded APK may ever be
 * offered for installation. Nothing here touches Android, the network or
 * the disk, so the whole flow is pinned by JVM tests.
 *
 * The rule that governs everything: a pending update never blocks work.
 * Every state is informational; the installed version keeps working in all
 * of them, and installation is always the operator's explicit tap.
 */
sealed interface UpdateStatus {

    /** No newer release is announced (or it was dismissed this week). */
    data object None : UpdateStatus

    /** A newer release is announced; its download has not finished yet. */
    data class Available(val offer: UpdateOffer) : UpdateStatus

    /** The announced APK is downloading in the background. */
    data class Downloading(val offer: UpdateOffer, val percent: Int?) : UpdateStatus

    /**
     * The APK is downloaded and its SHA-256 matched the announcement.
     * [installAttemptFailed] is set when the operator already went to the
     * system installer for this version and came back with the previous
     * version still installed (audit H-03): the card then says so honestly
     * instead of implying the update happened.
     */
    data class Ready(
        val offer: UpdateOffer,
        val installAttemptFailed: Boolean = false,
    ) : UpdateStatus

    /** The download or its verification failed; nothing is offered to install. */
    data class Failed(val offer: UpdateOffer, val failure: UpdateFailure) : UpdateStatus
}

/** The offer behind any non-empty status, for surfaces that show its data. */
val UpdateStatus.offer: UpdateOffer?
    get() = when (this) {
        is UpdateStatus.Available -> offer
        is UpdateStatus.Downloading -> offer
        is UpdateStatus.Ready -> offer
        is UpdateStatus.Failed -> offer
        UpdateStatus.None -> null
    }

/** Why an update is in [UpdateStatus.Failed]. */
enum class UpdateFailure {
    /** The transfer itself failed (network, server, short read). */
    DOWNLOAD,

    /** The downloaded bytes do not match the announced SHA-256: discarded. */
    HASH_MISMATCH,
}

/** Where the persisted download of one version currently stands. */
enum class UpdatePhase {
    DOWNLOADING,
    READY,
    FAILED_DOWNLOAD,
    FAILED_HASH,
}

/**
 * The persisted record of one version's download, kept across restarts so
 * a half-finished or ready update survives the app closing. The offer
 * fields are copied from the announcement so the state can be rebuilt
 * offline, without asking the server again.
 */
data class UpdateDownloadRecord(
    val versionCode: Int,
    val versionName: String,
    val notes: String?,
    val sha256: String?,
    val sizeBytes: Long?,
    val phase: UpdatePhase,
    val fileName: String,
    val attemptId: String? = null,
)

object UpdateDownloadLogic {

    /** Download progress as a whole percent, or null when the total is unknown. */
    fun progressPercent(downloadedBytes: Long, totalBytes: Long?): Int? {
        if (totalBytes == null || totalBytes <= 0L) return null
        if (downloadedBytes <= 0L) return 0
        val percent = (downloadedBytes * 100L) / totalBytes
        return percent.coerceIn(0L, 100L).toInt()
    }

    /**
     * The installation gate: the downloaded file may be offered only when
     * its SHA-256 is exactly the one the server announced. Anything else —
     * missing, malformed or different — is a mismatch, never a pass.
     */
    fun hashMatches(actualSha256Hex: String?, expectedSha256Hex: String?): Boolean {
        val actual = actualSha256Hex?.trim()?.lowercase() ?: return false
        val expected = expectedSha256Hex?.trim()?.lowercase() ?: return false
        if (!SHA256_HEX.matches(actual) || !SHA256_HEX.matches(expected)) return false
        return actual == expected
    }

    /** Rebuilds the offer a persisted record was created from. */
    fun offerFromRecord(record: UpdateDownloadRecord): UpdateOffer = UpdateOffer(
        versionName = record.versionName,
        versionCode = record.versionCode,
        notes = ReleaseNotesText.decode(record.notes),
        publishedAt = null,
        downloadUrl = null,
        sha256 = record.sha256,
        apkSizeBytes = record.sizeBytes,
        minSupportedVersionCode = null,
    )

    fun offerFromRelease(release: LatestReleaseDto): UpdateOffer = UpdateOffer(
        versionName = release.versionName!!,
        versionCode = release.versionCode!!,
        notes = ReleaseNotesText.decode(release.notes),
        publishedAt = release.publishedAt,
        downloadUrl = release.downloadUrl,
        sha256 = release.sha256,
        apkSizeBytes = release.apkSizeBytes,
        minSupportedVersionCode = release.minSupportedVersionCode,
    )

    /**
     * The single derivation every surface reads. Precedence: a persisted
     * download record for a version newer than the installed one wins over
     * a fresh announcement of the same version (its phase is the truth);
     * a fresh announcement of an even newer version restarts the cycle as
     * [UpdateStatus.Available]. Dismissal hides only the plain offer, and
     * only for the weekly reminder interval of [UpdateCheck] — a download
     * already under way or ready is a fact, not a nag, and stays visible.
     */
    fun resolveStatus(
        installedVersionCode: Int,
        release: LatestReleaseDto?,
        record: UpdateDownloadRecord?,
        workRunning: Boolean,
        workPercent: Int?,
        dismissedVersionCode: Int?,
        dismissedAtEpochMs: Long?,
        nowEpochMs: Long,
    ): UpdateStatus {
        val announced = UpdateCheck.announcedRelease(release)
        val recordIsNewer = record != null && record.versionCode > installedVersionCode
        val announcedIsNewer = announced != null && announced.versionCode!! > installedVersionCode

        if (recordIsNewer) {
            val recordOffer = offerFromRecord(record!!)
            val evenNewerAnnounced = announcedIsNewer && announced!!.versionCode!! > record.versionCode
            if (!evenNewerAnnounced) {
                return when (record.phase) {
                    UpdatePhase.READY -> UpdateStatus.Ready(recordOffer)
                    UpdatePhase.FAILED_HASH ->
                        UpdateStatus.Failed(recordOffer, UpdateFailure.HASH_MISMATCH)
                    UpdatePhase.FAILED_DOWNLOAD ->
                        UpdateStatus.Failed(recordOffer, UpdateFailure.DOWNLOAD)
                    UpdatePhase.DOWNLOADING ->
                        if (workRunning) {
                            UpdateStatus.Downloading(recordOffer, workPercent)
                        } else {
                            // The record says downloading but no work is
                            // running (the app died, the job was dropped):
                            // the transfer is treated as interrupted and
                            // offered as a clean retry, never as a hang.
                            UpdateStatus.Failed(recordOffer, UpdateFailure.DOWNLOAD)
                        }
                }
            }
        }

        if (announcedIsNewer) {
            val offer = offerFromRelease(announced!!)
            val dismissed = dismissedVersionCode == announced.versionCode &&
                dismissedAtEpochMs != null &&
                nowEpochMs - dismissedAtEpochMs < UpdateCheck.REMINDER_INTERVAL_MS
            return if (dismissed) UpdateStatus.None else UpdateStatus.Available(offer)
        }

        return UpdateStatus.None
    }

    private val SHA256_HEX = Regex("^[a-f0-9]{64}$")
}

/** Incremental SHA-256 over a streamed download, without holding it in memory. */
class Sha256Hasher {
    private val digest = MessageDigest.getInstance("SHA-256")

    fun update(bytes: ByteArray, offset: Int = 0, length: Int = bytes.size) {
        digest.update(bytes, offset, length)
    }

    fun hex(): String = digest.digest().joinToString("") { "%02x".format(it) }
}

/** SHA-256 of an in-memory buffer (tests and small payloads). */
fun sha256Hex(data: ByteArray): String {
    val hasher = Sha256Hasher()
    hasher.update(data)
    return hasher.hex()
}
