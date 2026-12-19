package com.rmasolucoes.app.core.update

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.core.network.LatestReleaseDto
import kotlinx.coroutines.flow.first
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

/** Where the "Agora não" of the update card is remembered. */
interface UpdateDismissalStore {
    suspend fun dismissedVersionCode(): Int?
    suspend fun dismissedAtEpochMs(): Long?
    suspend fun dismiss(versionCode: Int, atEpochMs: Long)
}

class DataStoreUpdateDismissal(
    private val dataStore: DataStore<Preferences>,
) : UpdateDismissalStore {

    override suspend fun dismissedVersionCode(): Int? =
        dataStore.data.first()[KEY_VERSION]

    override suspend fun dismissedAtEpochMs(): Long? =
        dataStore.data.first()[KEY_AT]

    override suspend fun dismiss(versionCode: Int, atEpochMs: Long) {
        dataStore.edit { prefs ->
            prefs[KEY_VERSION] = versionCode
            prefs[KEY_AT] = atEpochMs
        }
    }

    private companion object {
        val KEY_VERSION = intPreferencesKey("dismissed_update_version")
        val KEY_AT = longPreferencesKey("dismissed_update_at")
    }
}

/** What the Dashboard card shows when an update is on offer. */
data class UpdateOffer(
    val versionName: String,
    val versionCode: Int,
    val notes: String?,
    val publishedAt: String?,
    /** Where the APK is downloaded from (a path on the API base, Fase 0.4). */
    val downloadUrl: String? = null,
    /** The announced SHA-256 the download must match before installing. */
    val sha256: String? = null,
    val apkSizeBytes: Long? = null,
    /** Informational only (§12): read and shown, never a block. */
    val minSupportedVersionCode: Int? = null,
)

/**
 * Asks the public latest-release endpoint (Fase 0.4) and applies the §12
 * rule. A failed check is silence, never an error on the Dashboard: without
 * network the app simply does not know there is a new version, and works
 * exactly the same.
 */
@Singleton
class UpdateChecker @Inject constructor(
    private val gateway: DashboardGateway,
    private val dismissalStore: UpdateDismissalStore,
) {

    internal var now: () -> Instant = { Instant.now() }

    /** The raw announcement, or null when the check itself failed. */
    suspend fun fetchRelease(): LatestReleaseDto? = try {
        gateway.latestRelease()
    } catch (error: Exception) {
        null
    }

    suspend fun currentOffer(installedVersionCode: Int): UpdateOffer? {
        val release: LatestReleaseDto = try {
            gateway.latestRelease()
        } catch (error: Exception) {
            return null
        }
        val show = UpdateCheck.shouldShowCard(
            installedVersionCode = installedVersionCode,
            release = release,
            dismissedVersionCode = dismissalStore.dismissedVersionCode(),
            dismissedAtEpochMs = dismissalStore.dismissedAtEpochMs(),
            nowEpochMs = now().toEpochMilli(),
        )
        if (!show) return null
        val announced = UpdateCheck.announcedRelease(release) ?: return null
        return UpdateOffer(
            versionName = announced.versionName!!,
            versionCode = announced.versionCode!!,
            notes = announced.notes,
            publishedAt = announced.publishedAt,
            downloadUrl = announced.downloadUrl,
            sha256 = announced.sha256,
            apkSizeBytes = announced.apkSizeBytes,
            minSupportedVersionCode = announced.minSupportedVersionCode,
        )
    }

    suspend fun dismiss(versionCode: Int) {
        dismissalStore.dismiss(versionCode, now().toEpochMilli())
    }
}
