package com.rmasolucoes.app.core.update

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

/**
 * Where the persisted [UpdateDownloadRecord] lives, so a download that
 * finished (or failed) while the app was closed is still the state the
 * operator finds when he comes back.
 */
interface UpdateDownloadStore {
    val record: Flow<UpdateDownloadRecord?>
    suspend fun save(record: UpdateDownloadRecord)

    /**
     * Replaces the current record only when it still belongs to the same attempt and version.
     * A worker that was replaced or cancelled must never overwrite the state of a newer attempt.
     */
    suspend fun saveIfAttempt(record: UpdateDownloadRecord): Boolean
    suspend fun clear()

    /**
     * The version the operator last went to the system installer for
     * (audit H-03), persisted: the excursion can kill the process, and the
     * honest «the install did not complete» state must survive that.
     */
    val installAttemptedVersionCode: Flow<Int?>
    suspend fun setInstallAttempted(versionCode: Int?)
}

class DataStoreUpdateDownloadStore(
    private val dataStore: DataStore<Preferences>,
) : UpdateDownloadStore {

    override val record: Flow<UpdateDownloadRecord?> = dataStore.data.map { prefs ->
        val versionCode = prefs[KEY_VERSION_CODE] ?: return@map null
        val versionName = prefs[KEY_VERSION_NAME] ?: return@map null
        val fileName = prefs[KEY_FILE_NAME] ?: return@map null
        val phase = prefs[KEY_PHASE]?.let { stored ->
            runCatching { UpdatePhase.valueOf(stored) }.getOrNull()
        } ?: return@map null
        UpdateDownloadRecord(
            versionCode = versionCode,
            versionName = versionName,
            notes = prefs[KEY_NOTES],
            sha256 = prefs[KEY_SHA256],
            sizeBytes = prefs[KEY_SIZE_BYTES],
            phase = phase,
            fileName = fileName,
            attemptId = prefs[KEY_ATTEMPT_ID],
        )
    }

    override suspend fun save(record: UpdateDownloadRecord) {
        dataStore.edit { prefs ->
            prefs[KEY_VERSION_CODE] = record.versionCode
            prefs[KEY_VERSION_NAME] = record.versionName
            record.notes?.let { prefs[KEY_NOTES] = it } ?: prefs.remove(KEY_NOTES)
            record.sha256?.let { prefs[KEY_SHA256] = it } ?: prefs.remove(KEY_SHA256)
            record.sizeBytes?.let { prefs[KEY_SIZE_BYTES] = it } ?: prefs.remove(KEY_SIZE_BYTES)
            prefs[KEY_PHASE] = record.phase.name
            prefs[KEY_FILE_NAME] = record.fileName
            record.attemptId?.let { prefs[KEY_ATTEMPT_ID] = it } ?: prefs.remove(KEY_ATTEMPT_ID)
        }
    }

    override suspend fun saveIfAttempt(record: UpdateDownloadRecord): Boolean {
        var saved = false
        dataStore.edit { prefs ->
            val attempt = record.attemptId
            if (attempt != null && prefs[KEY_ATTEMPT_ID] == attempt && prefs[KEY_VERSION_CODE] == record.versionCode) {
                prefs[KEY_VERSION_CODE] = record.versionCode
                prefs[KEY_VERSION_NAME] = record.versionName
                record.notes?.let { prefs[KEY_NOTES] = it } ?: prefs.remove(KEY_NOTES)
                record.sha256?.let { prefs[KEY_SHA256] = it } ?: prefs.remove(KEY_SHA256)
                record.sizeBytes?.let { prefs[KEY_SIZE_BYTES] = it } ?: prefs.remove(KEY_SIZE_BYTES)
                prefs[KEY_PHASE] = record.phase.name
                prefs[KEY_FILE_NAME] = record.fileName
                prefs[KEY_ATTEMPT_ID] = attempt
                saved = true
            }
        }
        return saved
    }

    override val installAttemptedVersionCode: Flow<Int?> =
        dataStore.data.map { prefs -> prefs[KEY_INSTALL_ATTEMPTED] }

    override suspend fun setInstallAttempted(versionCode: Int?) {
        dataStore.edit { prefs ->
            if (versionCode == null) prefs.remove(KEY_INSTALL_ATTEMPTED)
            else prefs[KEY_INSTALL_ATTEMPTED] = versionCode
        }
    }

    override suspend fun clear() {
        dataStore.edit { prefs ->
            prefs.remove(KEY_INSTALL_ATTEMPTED)
            prefs.remove(KEY_VERSION_CODE)
            prefs.remove(KEY_VERSION_NAME)
            prefs.remove(KEY_NOTES)
            prefs.remove(KEY_SHA256)
            prefs.remove(KEY_SIZE_BYTES)
            prefs.remove(KEY_PHASE)
            prefs.remove(KEY_FILE_NAME)
            prefs.remove(KEY_ATTEMPT_ID)
        }
    }

    private companion object {
        val KEY_VERSION_CODE = intPreferencesKey("update_download_version_code")
        val KEY_VERSION_NAME = stringPreferencesKey("update_download_version_name")
        val KEY_NOTES = stringPreferencesKey("update_download_notes")
        val KEY_SHA256 = stringPreferencesKey("update_download_sha256")
        val KEY_SIZE_BYTES = longPreferencesKey("update_download_size_bytes")
        val KEY_PHASE = stringPreferencesKey("update_download_phase")
        val KEY_FILE_NAME = stringPreferencesKey("update_download_file_name")
        val KEY_ATTEMPT_ID = stringPreferencesKey("update_download_attempt_id")
        val KEY_INSTALL_ATTEMPTED = intPreferencesKey("update_install_attempted_version_code")
    }
}
