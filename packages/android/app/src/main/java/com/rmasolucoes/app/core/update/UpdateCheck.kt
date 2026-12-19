package com.rmasolucoes.app.core.update

import com.rmasolucoes.app.core.network.LatestReleaseDto

/**
 * The non-blocking update rule of plan §12, as pure logic: a newer published
 * version offers a dismissible card on the Dashboard; dismissing hides it for
 * at most a week (the gentle weekly reminder), and nothing — including the
 * `minSupportedVersionCode` field, which the server publishes empty — ever
 * blocks the installed version from working.
 */
object UpdateCheck {

    /** One week: the most often a dismissed update may be offered again. */
    const val REMINDER_INTERVAL_MS: Long = 7L * 24 * 60 * 60 * 1000

    /** A release only exists when the server actually announced one. */
    fun announcedRelease(release: LatestReleaseDto?): LatestReleaseDto? =
        release?.takeIf { it.versionCode != null && !it.versionName.isNullOrBlank() }

    /** True when the announced release is strictly newer than the installed build. */
    fun isNewer(installedVersionCode: Int, release: LatestReleaseDto?): Boolean {
        val announced = announcedRelease(release) ?: return false
        return announced.versionCode!! > installedVersionCode
    }

    /**
     * Whether the Dashboard card shows now: a newer release exists and it was
     * not dismissed (for this same version) inside the reminder interval.
     */
    fun shouldShowCard(
        installedVersionCode: Int,
        release: LatestReleaseDto?,
        dismissedVersionCode: Int?,
        dismissedAtEpochMs: Long?,
        nowEpochMs: Long,
    ): Boolean {
        if (!isNewer(installedVersionCode, release)) return false
        val announced = announcedRelease(release)!!
        if (dismissedVersionCode == announced.versionCode && dismissedAtEpochMs != null) {
            if (nowEpochMs - dismissedAtEpochMs < REMINDER_INTERVAL_MS) return false
        }
        return true
    }
}
