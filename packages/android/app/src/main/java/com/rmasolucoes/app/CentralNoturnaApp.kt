package com.rmasolucoes.app

import android.app.Application
import com.rmasolucoes.app.data.parts.PhotoUploadScheduler
import dagger.hilt.android.HiltAndroidApp

@HiltAndroidApp
class CentralNoturnaApp : Application() {

    override fun onCreate() {
        super.onCreate()
        // Photos left in the upload queue by an earlier session get their
        // background retry as soon as the app is back (WorkManager still
        // requires connectivity, so this never spends mobile data offline).
        PhotoUploadScheduler.schedule(this)
    }
}
