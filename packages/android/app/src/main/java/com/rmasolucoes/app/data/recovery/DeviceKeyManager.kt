package com.rmasolucoes.app.data.recovery

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.first
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature

/**
 * La clave de dispositivo de la vía A de recuperación de senha: un par
 * EC P-256 generado dentro del Android Keystore, cuya privada NUNCA sale
 * de ahí y cuyo uso exige autenticación biométrica fuerte por uso
 * (BiometricPrompt con CryptoObject envolviendo el [Signature]).
 *
 * El alias es estable por usuario: una cuenta, una clave de recuperación
 * en este celular. Si la biometría registrada cambia, la clave queda
 * invalidada por el propio Keystore (`setInvalidatedByBiometricEnrollment`)
 * y hay que autorizar el celular de nuevo — es el comportamiento buscado:
 * una huella nueva no hereda la autorización de la anterior.
 */
interface DeviceKeyManager {

    /** ¿Existe en el Keystore el par de este usuario en este celular? */
    fun hasKey(userId: String): Boolean

    /**
     * Genera un par nuevo (sustituye cualquier par anterior del alias) y
     * devuelve la clave pública como X.509 SubjectPublicKeyInfo (DER) en
     * base64 estándar, que es lo que registra `POST /device-keys`.
     */
    fun createKeyPair(userId: String): String

    /** Borra el par del Keystore (al revocar la autorización). */
    fun deleteKey(userId: String)

    /**
     * Un [Signature] SHA256withECDSA ya inicializado con la privada, listo
     * para envolver en el CryptoObject del BiometricPrompt; null si no hay
     * par (o si el Keystore lo invalidó, p. ej. por un cambio de biometría).
     */
    fun newSignature(userId: String): Signature?
}

class AndroidDeviceKeyManager : DeviceKeyManager {

    override fun hasKey(userId: String): Boolean =
        runCatching { keyStore().containsAlias(alias(userId)) }.getOrDefault(false)

    override fun createKeyPair(userId: String): String {
        val alias = alias(userId)
        val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            alias,
            KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY,
        )
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true)
            .apply {
                // Autenticación por uso: en API 30+ se declara con
                // parámetros (0 segundos = cada uso, solo biometría
                // fuerte); antes, el requerido por uso es el
                // comportamiento por defecto de una clave con
                // autenticación requerida sin duración de validez.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    setUserAuthenticationParameters(
                        0,
                        KeyProperties.AUTH_BIOMETRIC_STRONG,
                    )
                }
            }
            .build()
        generator.initialize(spec)
        val pair = generator.generateKeyPair()
        return Base64.encodeToString(pair.public.encoded, Base64.NO_WRAP)
    }

    override fun deleteKey(userId: String) {
        runCatching {
            val store = keyStore()
            if (store.containsAlias(alias(userId))) store.deleteEntry(alias(userId))
        }
    }

    override fun newSignature(userId: String): Signature? = runCatching {
        val privateKey = keyStore().getKey(alias(userId), null) as? PrivateKey ?: return null
        Signature.getInstance(SIGNATURE_ALGORITHM).apply { initSign(privateKey) }
    }.getOrNull()

    private fun keyStore(): KeyStore =
        KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }

    companion object {
        const val ANDROID_KEYSTORE: String = "AndroidKeyStore"
        const val SIGNATURE_ALGORITHM: String = "SHA256withECDSA"

        /** Alias estable por usuario en este dispositivo. */
        fun alias(userId: String): String = "rma_device_reset_$userId"
    }
}

/**
 * Qué clave (id del servidor) registró ESTE celular para cada usuario. El
 * id no es secreto — es el `keyId` de los endpoints — y guardarlo junto a
 * la sesión permite saber, cruzándolo con `GET /device-keys`, si este
 * celular sigue autorizado sin tocar el Keystore.
 */
interface DeviceKeyIdStore {
    suspend fun registeredKeyId(userId: String): String?
    suspend fun saveKeyId(userId: String, keyId: String)
    suspend fun clearKeyId(userId: String)
}

class DataStoreDeviceKeyIdStore(
    private val dataStore: DataStore<Preferences>,
) : DeviceKeyIdStore {

    override suspend fun registeredKeyId(userId: String): String? =
        dataStore.data.first()[key(userId)]

    override suspend fun saveKeyId(userId: String, keyId: String) {
        dataStore.edit { prefs -> prefs[key(userId)] = keyId }
    }

    override suspend fun clearKeyId(userId: String) {
        dataStore.edit { prefs -> prefs.remove(key(userId)) }
    }

    private fun key(userId: String) = stringPreferencesKey("device_reset_key_id_$userId")
}
