package com.rmasolucoes.app.core.update

/**
 * The version of the app that is actually installed on this device, read
 * from the package manager at the moment it is asked (audit H-03/H-10).
 *
 * A build-time constant cannot answer this: right after the operator
 * returns from the system installer, the still-running process was built
 * from the previous APK, and only the package manager knows whether the
 * install really happened. Every «which version is running» decision —
 * the update state machine and the version label of Minha Conta — reads
 * through this provider.
 */
interface InstalledVersionProvider {
    /** The installed package's versionCode (monotonic; what releases compare). */
    fun versionCode(): Int

    /** The installed package's versionName, as the operator reads it. */
    fun versionName(): String
}
