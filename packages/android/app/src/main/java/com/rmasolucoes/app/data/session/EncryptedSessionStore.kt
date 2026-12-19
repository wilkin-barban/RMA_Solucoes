package com.rmasolucoes.app.data.session

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.Json
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Persists the session as one AES-GCM ciphertext in DataStore. The key lives
 * in the Android Keystore and never leaves it; the plaintext (which contains
 * the refresh token) exists only in memory while the app runs.
 *
 * The key deliberately does NOT require user authentication per use: the
 * biometric prompt is the app-level gate for re-entry (decision 5A), and the
 * ciphertext is what protects the token at rest.
 */
class EncryptedSessionStore(
    private val dataStore: DataStore<Preferences>,
    private val json: Json,
) : SessionStore {

    override suspend fun load(): StoredSession? {
        val blob = dataStore.data.first()[KEY_SESSION_BLOB] ?: return null
        return runCatching { json.decodeFromString<StoredSession>(decrypt(blob)) }.getOrNull()
    }

    override suspend fun save(session: StoredSession) {
        val blob = encrypt(json.encodeToString(StoredSession.serializer(), session))
        dataStore.edit { it[KEY_SESSION_BLOB] = blob }
    }

    override suspend fun clear() {
        dataStore.edit { it.remove(KEY_SESSION_BLOB) }
    }

    override suspend fun hasSession(): Boolean =
        dataStore.data.first()[KEY_SESSION_BLOB] != null

    private fun encrypt(plain: String): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, secretKey())
        val payload = cipher.iv + cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(payload, Base64.NO_WRAP)
    }

    private fun decrypt(blob: String): String {
        val payload = Base64.decode(blob, Base64.NO_WRAP)
        val iv = payload.copyOfRange(0, GCM_IV_BYTES)
        val cipherText = payload.copyOfRange(GCM_IV_BYTES, payload.size)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(GCM_TAG_BITS, iv))
        return String(cipher.doFinal(cipherText), Charsets.UTF_8)
    }

    private fun secretKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        (keyStore.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        generator.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build(),
        )
        return generator.generateKey()
    }

    private companion object {
        const val ANDROID_KEYSTORE = "AndroidKeyStore"
        const val KEY_ALIAS = "central-noturna-session-key"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val GCM_IV_BYTES = 12
        const val GCM_TAG_BITS = 128
        val KEY_SESSION_BLOB = stringPreferencesKey("session_blob_v1")
    }
}
