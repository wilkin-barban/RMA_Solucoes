package com.rmasolucoes.app.data.update

import android.content.Context
import com.rmasolucoes.app.BuildConfig
import com.rmasolucoes.app.core.update.InstalledVersionProvider
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton

/**
 * [InstalledVersionProvider] over the Android package manager. The
 * build-config constants are only the fallback for the (theoretical) case
 * the package cannot be read: normally the installed package is the truth,
 * including right after an update the running process predates (H-03).
 */
@Singleton
class AndroidInstalledVersion @Inject constructor(
    @ApplicationContext private val context: Context,
) : InstalledVersionProvider {

    override fun versionCode(): Int =
        packageInfo()?.let { info ->
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                info.longVersionCode.toInt()
            } else {
                @Suppress("DEPRECATION")
                info.versionCode
            }
        } ?: BuildConfig.APP_VERSION_CODE

    override fun versionName(): String =
        packageInfo()?.versionName ?: BuildConfig.APP_VERSION_NAME

    private fun packageInfo() = runCatching {
        context.packageManager.getPackageInfo(context.packageName, 0)
    }.getOrNull()
}
