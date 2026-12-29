package com.rmasolucoes.app.data.crypto

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Encrypts one cache snapshot for storage at rest (Fase 7). The contract is
 * deliberately asymmetric: [encrypt] produces a self-describing blob, and
 * [decrypt] returns `null` — never throws — for anything that is not a
 * well-formed blob under the current key: a legacy cleartext value, a
 * corrupt or tampered blob, or a blob written under another key. Callers
 * treat `null` as "no cache" and resync from the server.
 */
interface SnapshotCipher {

    /** Encrypts [plain] into a versioned blob safe to persist as a string. */
    fun encrypt(plain: String): String

    /** The plaintext of [blob], or `null` when it cannot be trusted. */
    fun decrypt(blob: String): String?
}

/**
 * AES-256-GCM over the snapshot string: a random 12-byte IV per operation,
 * prepended to the ciphertext, Base64-encoded and marked with the `v1.`
 * prefix so a legacy cleartext value is recognised on sight. The key comes
 * from [keyProvider] on every call, so the production provider can answer
 * with the Android Keystore while JVM tests answer with a local key.
 *
 * `java.util.Base64` (not `android.util.Base64`) keeps this class usable in
 * plain JVM tests; minSdk 26 guarantees it on device. The parameters match
 * [com.rmasolucoes.app.data.session.EncryptedSessionStore], which keeps its
 * own implementation on purpose (audited code, different key and purpose).
 */
class AesGcmSnapshotCipher(
    private val keyProvider: () -> SecretKey,
) : SnapshotCipher {

    override fun encrypt(plain: String): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, keyProvider())
        val payload = cipher.iv + cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
        return PREFIX + Base64.getEncoder().encodeToString(payload)
    }

    override fun decrypt(blob: String): String? {
        if (!blob.startsWith(PREFIX)) return null
        return runCatching {
            val payload = Base64.getDecoder().decode(blob.substring(PREFIX.length))
            val iv = payload.copyOfRange(0, GCM_IV_BYTES)
            val cipherText = payload.copyOfRange(GCM_IV_BYTES, payload.size)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, keyProvider(), GCMParameterSpec(GCM_TAG_BITS, iv))
            String(cipher.doFinal(cipherText), Charsets.UTF_8)
        }.getOrNull()
    }

    companion object {
        /** Version marker of the blob format: `v1.<base64(iv + ciphertext)>`. */
        const val PREFIX = "v1."

        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val GCM_IV_BYTES = 12
        private const val GCM_TAG_BITS = 128
    }
}

/**
 * The production cache key: created once in the Android Keystore and kept
 * there, bound to this device. It deliberately does NOT require user
 * authentication per use — Fase 7 is transparent at-rest encryption of the
 * read caches, not an authorisation factor (that is the device key of the
 * password recovery, a different key with a different job).
 */
object KeystoreCacheKey {

    fun getOrCreate(): SecretKey {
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

    private const val ANDROID_KEYSTORE = "AndroidKeyStore"
    private const val KEY_ALIAS = "central-noturna-cache-key"
}
