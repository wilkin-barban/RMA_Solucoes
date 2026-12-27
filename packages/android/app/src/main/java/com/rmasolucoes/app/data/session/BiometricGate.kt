package com.rmasolucoes.app.data.session

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import kotlinx.coroutines.flow.first

/**
 * The operator's choice about the biometric re-entry gate (plan, Fase 1
 * point 9: Minha Conta can switch it on and off). Enabled by default —
 * decision 5A is a long session behind biometrics; turning it off is the
 * operator's explicit choice on their own phone, and the next cold start
 * then opens the saved session directly (a failed refresh still ends it).
 */
interface BiometricGate {
    suspend fun isEnabled(): Boolean
    suspend fun setEnabled(enabled: Boolean)

    /**
     * Whether this device can actually authenticate with strong
     * biometrics right now — hardware present and at least one biometric
     * enrolled. The gate only exists where it can be passed (audit M-A2):
     * an enabled switch on a device without usable biometrics must not
     * lock the operator behind a prompt that can never succeed.
     */
    fun isAvailable(): Boolean

    /** The pre-increment-6 behaviour, also the default in JVM tests. */
    object AlwaysEnabled : BiometricGate {
        override suspend fun isEnabled(): Boolean = true
        override suspend fun setEnabled(enabled: Boolean) = Unit
        override fun isAvailable(): Boolean = true
    }
}

/** The preference lives beside the (encrypted) session in the same store. */
class DataStoreBiometricGate(
    private val dataStore: DataStore<Preferences>,
    /**
     * The platform availability check, injected so the gate stays
     * JVM-testable; production passes the `BiometricManager` answer and
     * the default keeps plain constructions permissive.
     */
    private val strongBiometricsAvailable: () -> Boolean = { true },
) : BiometricGate {

    override suspend fun isEnabled(): Boolean =
        dataStore.data.first()[KEY_ENABLED] ?: true

    override fun isAvailable(): Boolean = strongBiometricsAvailable()

    override suspend fun setEnabled(enabled: Boolean) {
        dataStore.edit { prefs -> prefs[KEY_ENABLED] = enabled }
    }

    private companion object {
        val KEY_ENABLED = booleanPreferencesKey("biometric_gate_enabled")
    }
}
