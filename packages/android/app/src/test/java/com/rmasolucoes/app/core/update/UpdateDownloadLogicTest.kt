package com.rmasolucoes.app.core.update

import com.rmasolucoes.app.core.network.LatestReleaseDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Increment 7: the update download state machine, the progress arithmetic
 * and the SHA-256 gate that decides whether a downloaded APK may ever be
 * offered for installation.
 */
class UpdateDownloadLogicTest {

    private fun release(code: Int, name: String = "0.2.0") = LatestReleaseDto(
        versionName = name,
        versionCode = code,
        downloadUrl = "/api/app/download-apk",
        sha256 = "a".repeat(64),
        notes = "Melhorias no painel.",
    )

    private fun record(code: Int, phase: UpdatePhase, name: String = "0.2.0") =
        UpdateDownloadRecord(
            versionCode = code,
            versionName = name,
            notes = "Melhorias no painel.",
            sha256 = "a".repeat(64),
            sizeBytes = 1_000L,
            phase = phase,
            fileName = "central-noturna-$name.apk",
        )

    private fun resolve(
        installed: Int = 1,
        release: LatestReleaseDto? = null,
        record: UpdateDownloadRecord? = null,
        workRunning: Boolean = false,
        workPercent: Int? = null,
        dismissedVersionCode: Int? = null,
        dismissedAtEpochMs: Long? = null,
        nowEpochMs: Long = 10_000_000L,
    ): UpdateStatus = UpdateDownloadLogic.resolveStatus(
        installedVersionCode = installed,
        release = release,
        record = record,
        workRunning = workRunning,
        workPercent = workPercent,
        dismissedVersionCode = dismissedVersionCode,
        dismissedAtEpochMs = dismissedAtEpochMs,
        nowEpochMs = nowEpochMs,
    )

    // -- Progress --------------------------------------------------------

    @Test
    fun progressPercentIsWholeAndClamped() {
        assertEquals(0, UpdateDownloadLogic.progressPercent(0, 1_000))
        assertEquals(25, UpdateDownloadLogic.progressPercent(250, 1_000))
        assertEquals(100, UpdateDownloadLogic.progressPercent(1_000, 1_000))
        assertEquals(100, UpdateDownloadLogic.progressPercent(2_000, 1_000))
        assertNull(UpdateDownloadLogic.progressPercent(10, null))
        assertNull(UpdateDownloadLogic.progressPercent(10, 0))
    }

    // -- The SHA-256 gate --------------------------------------------------

    @Test
    fun sha256HexMatchesTheKnownVector() {
        assertEquals(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            sha256Hex("abc".toByteArray()),
        )
    }

    @Test
    fun hashMatchesOnlyOnExactAnnouncement() {
        val announced = "a".repeat(64)
        assertTrue(UpdateDownloadLogic.hashMatches(announced, announced))
        assertTrue(UpdateDownloadLogic.hashMatches(announced.uppercase(), announced))
        assertFalse(UpdateDownloadLogic.hashMatches("b".repeat(64), announced))
        assertFalse(UpdateDownloadLogic.hashMatches(null, announced))
        assertFalse(UpdateDownloadLogic.hashMatches(announced, null))
        assertFalse(UpdateDownloadLogic.hashMatches("not-a-hash", announced))
        assertFalse(UpdateDownloadLogic.hashMatches(announced, ""))
    }

    // -- State machine -----------------------------------------------------

    @Test
    fun nothingAnnouncedMeansNone() {
        assertEquals(UpdateStatus.None, resolve())
        assertEquals(UpdateStatus.None, resolve(release = LatestReleaseDto()))
    }

    @Test
    fun newerAnnouncementIsAvailableUntilDismissedForAWeek() {
        val announced = release(2)
        assertTrue(resolve(release = announced) is UpdateStatus.Available)
        val dismissedAt = 10_000_000L
        assertEquals(
            UpdateStatus.None,
            resolve(
                release = announced,
                dismissedVersionCode = 2,
                dismissedAtEpochMs = dismissedAt,
                nowEpochMs = dismissedAt + UpdateCheck.REMINDER_INTERVAL_MS - 1,
            ),
        )
        assertTrue(
            resolve(
                release = announced,
                dismissedVersionCode = 2,
                dismissedAtEpochMs = dismissedAt,
                nowEpochMs = dismissedAt + UpdateCheck.REMINDER_INTERVAL_MS,
            ) is UpdateStatus.Available,
        )
    }

    @Test
    fun readyRecordWinsAndSurvivesLosingTheAnnouncement() {
        val ready = record(2, UpdatePhase.READY)
        val status = resolve(record = ready)
        assertTrue(status is UpdateStatus.Ready)
        assertEquals(2, (status as UpdateStatus.Ready).offer.versionCode)
        // Dismissal never hides a verified download waiting to install.
        assertTrue(
            resolve(
                record = ready,
                dismissedVersionCode = 2,
                dismissedAtEpochMs = 10_000_000L,
                nowEpochMs = 10_000_001L,
            ) is UpdateStatus.Ready,
        )
    }

    @Test
    fun failedRecordsSurfaceTheirReason() {
        val hash = resolve(record = record(2, UpdatePhase.FAILED_HASH))
        assertTrue(hash is UpdateStatus.Failed)
        assertEquals(UpdateFailure.HASH_MISMATCH, (hash as UpdateStatus.Failed).failure)

        val download = resolve(record = record(2, UpdatePhase.FAILED_DOWNLOAD))
        assertTrue(download is UpdateStatus.Failed)
        assertEquals(UpdateFailure.DOWNLOAD, (download as UpdateStatus.Failed).failure)
    }

    @Test
    fun downloadingNeedsRunningWorkOtherwiseItIsACleanRetry() {
        val downloading = record(2, UpdatePhase.DOWNLOADING)
        val running = resolve(record = downloading, workRunning = true, workPercent = 42)
        assertTrue(running is UpdateStatus.Downloading)
        assertEquals(42, (running as UpdateStatus.Downloading).percent)

        val interrupted = resolve(record = downloading, workRunning = false)
        assertTrue(interrupted is UpdateStatus.Failed)
        assertEquals(UpdateFailure.DOWNLOAD, (interrupted as UpdateStatus.Failed).failure)
    }

    @Test
    fun recordOfAnInstalledOrOlderVersionIsIgnored() {
        assertEquals(UpdateStatus.None, resolve(installed = 2, record = record(2, UpdatePhase.READY)))
        assertEquals(UpdateStatus.None, resolve(installed = 3, record = record(2, UpdatePhase.READY)))
    }

    @Test
    fun evenNewerAnnouncementRestartsTheCycleOverAnOldRecord() {
        val status = resolve(
            record = record(2, UpdatePhase.READY),
            release = release(3, name = "0.3.0"),
        )
        assertTrue(status is UpdateStatus.Available)
        assertEquals(3, (status as UpdateStatus.Available).offer.versionCode)
    }

    // -- Audit H-06: announced notes arrive HTML-entity-encoded -----------

    @Test
    fun releaseNotesDecodeHtmlEntities() {
        assertEquals(
            "Melhorias:\n- Painel mais rápido & estável",
            ReleaseNotesText.decode("Melhorias:&#10;- Painel mais rápido &amp; estável"),
        )
        assertEquals("Acentuação: çãõ", ReleaseNotesText.decode("Acentua&#231;&#227;o: &#231;&#227;&#245;"))
        assertEquals("Hex ç vira ç", ReleaseNotesText.decode("Hex &#xE7; vira &#xE7;"))
        // Plain text passes through untouched.
        assertEquals("Sem entidades.", ReleaseNotesText.decode("Sem entidades."))
    }

    @Test
    fun offersCarryDecodedNotes() {
        val status = resolve(release = release(code = 2).copy(notes = "Linha 1&#10;Linha 2"))
        val available = status as UpdateStatus.Available
        assertEquals("Linha 1\nLinha 2", available.offer.notes)
    }
}
