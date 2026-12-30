package com.rmasolucoes.app.di

import android.content.Context
import android.os.Build
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.preferencesDataStore
import com.jakewharton.retrofit2.converter.kotlinx.serialization.asConverterFactory
import com.rmasolucoes.app.BuildConfig
import com.rmasolucoes.app.core.network.AccountGateway
import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.RetrofitAccountGateway
import com.rmasolucoes.app.core.network.ClosingsGateway
import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.core.network.EntriesGateway
import com.rmasolucoes.app.core.network.RetrofitAuthGateway
import com.rmasolucoes.app.core.network.RetrofitClosingsGateway
import com.rmasolucoes.app.core.network.RetrofitDashboardGateway
import com.rmasolucoes.app.core.network.RetrofitEntriesGateway
import com.rmasolucoes.app.core.network.PartsGateway
import com.rmasolucoes.app.core.network.RetrofitPartsGateway
import com.rmasolucoes.app.core.network.RmaApi
import com.rmasolucoes.app.core.update.DataStoreUpdateDismissal
import com.rmasolucoes.app.core.update.UpdateDismissalStore
import com.rmasolucoes.app.data.closings.ClosingsCacheStore
import com.rmasolucoes.app.data.closings.DataStoreClosingsCache
import com.rmasolucoes.app.data.dashboard.DashboardCacheStore
import com.rmasolucoes.app.data.dashboard.DataStoreDashboardCache
import com.rmasolucoes.app.data.entries.DataStoreEntriesCache
import com.rmasolucoes.app.data.entries.EntriesCacheStore
import com.rmasolucoes.app.data.entries.EntriesRepository
import com.rmasolucoes.app.data.entries.EntriesSessionCleaner
import com.rmasolucoes.app.data.inbox.AndroidInboxNotifier
import com.rmasolucoes.app.data.inbox.DataStoreInboxCache
import com.rmasolucoes.app.data.inbox.DataStoreNotificationPermissionStore
import com.rmasolucoes.app.data.inbox.DataStoreNotificationSeenStore
import com.rmasolucoes.app.data.inbox.InboxCacheStore
import com.rmasolucoes.app.data.inbox.InboxNotificationPoster
import com.rmasolucoes.app.data.inbox.PostedNotificationCanceller
import com.rmasolucoes.app.data.inbox.NotificationPermissionStore
import com.rmasolucoes.app.data.inbox.NotificationSeenStore
import com.rmasolucoes.app.data.session.BiometricGate
import com.rmasolucoes.app.data.session.DataStoreBiometricGate
import com.rmasolucoes.app.data.session.EncryptedSessionStore
import com.rmasolucoes.app.data.parts.DataStorePartsCache
import com.rmasolucoes.app.data.parts.DataStorePhotoQueueStore
import com.rmasolucoes.app.data.parts.LocalQueuedPhotoFiles
import com.rmasolucoes.app.data.parts.PartsCacheStore
import com.rmasolucoes.app.data.parts.PhotoQueueSessionCleaner
import com.rmasolucoes.app.data.parts.PhotoQueueStore
import com.rmasolucoes.app.data.parts.PhotoUploadManager
import com.rmasolucoes.app.data.parts.QueuedPhotoFiles
import com.rmasolucoes.app.data.session.BusinessCacheFiles
import com.rmasolucoes.app.data.session.DefaultSessionCleanup
import com.rmasolucoes.app.data.session.LocalBusinessCacheFiles
import com.rmasolucoes.app.data.session.SessionCleanup
import com.rmasolucoes.app.data.session.SessionStore
import java.io.File
import dagger.Binds
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import java.util.concurrent.TimeUnit
import javax.inject.Qualifier
import javax.inject.Singleton

private val Context.sessionDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "central_noturna_session",
)

private val Context.dashboardDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "central_noturna_dashboard",
)

private val Context.updateDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "central_noturna_updates",
)

private val Context.entriesDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "central_noturna_entries",
)

private val Context.closingsDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "central_noturna_closings",
)

private val Context.partsDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "central_noturna_parts",
)

private val Context.inboxDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "central_noturna_inbox",
)

private val Context.photoQueueDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "central_noturna_photo_queue",
)

private val Context.clientsDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "central_noturna_clients",
)

private val Context.historyDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "central_noturna_history",
)

private val Context.trashDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "central_noturna_trash",
)

private val Context.holidaysDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "central_noturna_holidays",
)

@Qualifier
@Retention(AnnotationRetention.BINARY)
annotation class DeviceName

@Module
@InstallIn(SingletonComponent::class)
object AppModule {

    @Provides
    @Singleton
    fun provideJson(): Json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
    }

    @Provides
    @Singleton
    fun provideOkHttpClient(tokenBridge: com.rmasolucoes.app.core.network.SessionTokenBridge): OkHttpClient {
        val logging = HttpLoggingInterceptor().apply {
            // Headers only, and only in debug: tokens must never reach logcat.
            level = if (BuildConfig.DEBUG) {
                HttpLoggingInterceptor.Level.HEADERS
            } else {
                HttpLoggingInterceptor.Level.NONE
            }
            redactHeader("Authorization")
        }
        return OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            // The one 401 policy for every route (audit H-01/H-02/H-05):
            // refresh-and-retry once, through the session's single flight.
            .authenticator(com.rmasolucoes.app.core.network.TokenRefreshAuthenticator(tokenBridge))
            .addInterceptor(logging)
            .addInterceptor { chain ->
                // Fase 0.2: every request carries its correlation id, so a
                // problem can be followed end to end in the server log.
                val request = chain.request().newBuilder()
                    .header("x-correlation-id", java.util.UUID.randomUUID().toString())
                    .build()
                chain.proceed(request)
            }
            .build()
    }

    @Provides
    @Singleton
    fun provideRetrofit(client: OkHttpClient, json: Json): Retrofit =
        Retrofit.Builder()
            .baseUrl(BuildConfig.API_BASE_URL)
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()

    @Provides
    @Singleton
    fun provideRmaApi(retrofit: Retrofit): RmaApi = retrofit.create(RmaApi::class.java)

    @Provides
    @Singleton
    fun provideAuthGateway(api: RmaApi, json: Json): AuthGateway = RetrofitAuthGateway(api, json)

    @Provides
    @Singleton
    fun provideDashboardGateway(api: RmaApi, json: Json): DashboardGateway =
        RetrofitDashboardGateway(api, json)

    @Provides
    @Singleton
    fun provideEntriesGateway(api: RmaApi, json: Json): EntriesGateway =
        RetrofitEntriesGateway(api, json)

    @Provides
    @Singleton
    fun provideClientsGateway(api: RmaApi, json: Json): com.rmasolucoes.app.core.network.ClientsGateway =
        com.rmasolucoes.app.core.network.RetrofitClientsGateway(api, json)

    @Provides
    @Singleton
    fun provideContractsGateway(api: RmaApi, json: Json): com.rmasolucoes.app.core.network.ContractsGateway =
        com.rmasolucoes.app.core.network.RetrofitContractsGateway(api, json)

    @Provides
    @Singleton
    fun provideClientsCache(
        @ApplicationContext context: Context,
        json: Json,
        cipher: com.rmasolucoes.app.data.crypto.SnapshotCipher,
    ): com.rmasolucoes.app.data.clients.ClientsCacheStore =
        com.rmasolucoes.app.data.clients.DataStoreClientsCache(context.clientsDataStore, json, cipher)

    @Provides
    @Singleton
    fun provideEntriesCache(
        @ApplicationContext context: Context,
        json: Json,
    ): EntriesCacheStore = DataStoreEntriesCache(context.entriesDataStore, json)

    @Provides
    @Singleton
    fun provideHistoryGateway(api: RmaApi, json: Json): com.rmasolucoes.app.core.network.HistoryGateway =
        com.rmasolucoes.app.core.network.RetrofitHistoryGateway(api, json)

    @Provides
    @Singleton
    fun provideHistoryCache(
        @ApplicationContext context: Context,
        json: Json,
    ): com.rmasolucoes.app.data.history.HistoryCacheStore =
        com.rmasolucoes.app.data.history.DataStoreHistoryCache(context.historyDataStore, json)

    @Provides
    @Singleton
    fun provideTrashGateway(api: RmaApi, json: Json): com.rmasolucoes.app.core.network.TrashGateway =
        com.rmasolucoes.app.core.network.RetrofitTrashGateway(api, json)

    @Provides
    @Singleton
    fun provideTrashCache(
        @ApplicationContext context: Context,
        json: Json,
    ): com.rmasolucoes.app.data.trash.TrashCacheStore =
        com.rmasolucoes.app.data.trash.DataStoreTrashCache(context.trashDataStore, json)

    @Provides
    @Singleton
    fun provideClosingsGateway(api: RmaApi, json: Json): ClosingsGateway =
        RetrofitClosingsGateway(api, json)

    @Provides
    @Singleton
    fun provideClosingsCache(
        @ApplicationContext context: Context,
        json: Json,
        cipher: com.rmasolucoes.app.data.crypto.SnapshotCipher,
    ): ClosingsCacheStore = DataStoreClosingsCache(context.closingsDataStore, json, cipher)

    @Provides
    @Singleton
    fun provideDashboardCache(
        @ApplicationContext context: Context,
        json: Json,
    ): DashboardCacheStore = DataStoreDashboardCache(context.dashboardDataStore, json)

    @Provides
    @Singleton
    fun provideInstalledVersion(
        @ApplicationContext context: Context,
    ): com.rmasolucoes.app.core.update.InstalledVersionProvider =
        com.rmasolucoes.app.data.update.AndroidInstalledVersion(context)

    @Provides
    @Singleton
    fun provideUpdateDismissalStore(
        @ApplicationContext context: Context,
    ): UpdateDismissalStore = DataStoreUpdateDismissal(context.updateDataStore)

    @Provides
    @Singleton
    fun provideUpdateDownloadStore(
        @ApplicationContext context: Context,
    ): com.rmasolucoes.app.core.update.UpdateDownloadStore =
        com.rmasolucoes.app.core.update.DataStoreUpdateDownloadStore(context.updateDataStore)

    @Provides
    @Singleton
    fun providePartsGateway(api: RmaApi, json: Json): PartsGateway = RetrofitPartsGateway(api, json)

    @Provides
    @Singleton
    fun providePartsCache(
        @ApplicationContext context: Context,
        json: Json,
    ): PartsCacheStore = DataStorePartsCache(context.partsDataStore, json)

    @Provides
    @Singleton
    fun providePhotoQueueStore(
        @ApplicationContext context: Context,
        json: Json,
    ): PhotoQueueStore = DataStorePhotoQueueStore(context.photoQueueDataStore, json)

    @Provides
    @Singleton
    fun provideQueuedPhotoFiles(
        @ApplicationContext context: Context,
    ): QueuedPhotoFiles = LocalQueuedPhotoFiles(File(context.filesDir, "photo_queue"))

    /**
     * The business files the screens cache for the system viewers (closing
     * PDFs, downloaded attachments): [DefaultSessionCleanup] purges them
     * when a session ends (residual R-Android-1).
     */
    @Provides
    @Singleton
    fun provideBusinessCacheFiles(
        @ApplicationContext context: Context,
    ): BusinessCacheFiles = LocalBusinessCacheFiles(context.cacheDir)

    @Provides
    @Singleton
    fun provideHolidaysGateway(api: RmaApi, json: Json): com.rmasolucoes.app.core.network.HolidaysGateway =
        com.rmasolucoes.app.core.network.RetrofitHolidaysGateway(api, json)

    @Provides
    @Singleton
    fun provideHolidaysCache(
        @ApplicationContext context: Context,
        json: Json,
    ): com.rmasolucoes.app.data.holidays.HolidaysCacheStore =
        com.rmasolucoes.app.data.holidays.DataStoreHolidaysCache(context.holidaysDataStore, json)

    @Provides
    @Singleton
    fun provideGuideGateway(api: RmaApi, json: Json): com.rmasolucoes.app.core.network.GuideGateway =
        com.rmasolucoes.app.core.network.RetrofitGuideGateway(api, json)

    @Provides
    @Singleton
    fun provideAccountGateway(api: RmaApi, json: Json): AccountGateway =
        RetrofitAccountGateway(api, json)

    @Provides
    @Singleton
    fun providePasswordRecoveryGateway(
        api: RmaApi,
        json: Json,
    ): com.rmasolucoes.app.core.network.PasswordRecoveryGateway =
        com.rmasolucoes.app.core.network.RetrofitPasswordRecoveryGateway(api, json)

    @Provides
    @Singleton
    fun provideDeviceKeyManager(): com.rmasolucoes.app.data.recovery.DeviceKeyManager =
        com.rmasolucoes.app.data.recovery.AndroidDeviceKeyManager()

    /** El id de la clave de dispositivo vive junto a la sesión, en su mismo almacén. */
    @Provides
    @Singleton
    fun provideDeviceKeyIdStore(
        @ApplicationContext context: Context,
    ): com.rmasolucoes.app.data.recovery.DeviceKeyIdStore =
        com.rmasolucoes.app.data.recovery.DataStoreDeviceKeyIdStore(context.sessionDataStore)

    @Provides
    @Singleton
    fun provideBiometricGate(
        @ApplicationContext context: Context,
    ): BiometricGate = DataStoreBiometricGate(context.sessionDataStore) {
        // The gate may only be offered where the prompt can succeed
        // (audit M-A2): strong biometrics, hardware and enrolment.
        androidx.biometric.BiometricManager.from(context).canAuthenticate(
            androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG,
        ) == androidx.biometric.BiometricManager.BIOMETRIC_SUCCESS
    }

    @Provides
    @Singleton
    fun provideInboxCache(
        @ApplicationContext context: Context,
        json: Json,
    ): InboxCacheStore = DataStoreInboxCache(context.inboxDataStore, json)

    @Provides
    @Singleton
    fun provideNotificationSeenStore(
        @ApplicationContext context: Context,
    ): NotificationSeenStore = DataStoreNotificationSeenStore(context.inboxDataStore)

    @Provides
    @Singleton
    fun provideNotificationPermissionStore(
        @ApplicationContext context: Context,
    ): NotificationPermissionStore = DataStoreNotificationPermissionStore(context.inboxDataStore)

    @Provides
    @Singleton
    fun provideInboxNotificationPoster(
        notifier: AndroidInboxNotifier,
    ): InboxNotificationPoster = notifier

    @Provides
    @Singleton
    fun providePostedNotificationCanceller(
        notifier: AndroidInboxNotifier,
    ): PostedNotificationCanceller = notifier

    /**
     * The session-end cleanup of audit M-A1: [DefaultSessionCleanup] is
     * built by Hilt from the cache stores already provided above; this
     * binding hands it to the session layer as the [SessionCleanup] it
     * invokes on every way out.
     */
    @Provides
    @Singleton
    fun provideSessionCleanup(impl: DefaultSessionCleanup): SessionCleanup = impl

    /**
     * Fase 7: the at-rest cipher of the clients and closings read caches.
     * AES-GCM with the cache key of the Android Keystore (no per-use
     * authentication: transparent encryption of server copies, not an
     * authorisation factor).
     */
    @Provides
    @Singleton
    fun provideSnapshotCipher(): com.rmasolucoes.app.data.crypto.SnapshotCipher =
        com.rmasolucoes.app.data.crypto.AesGcmSnapshotCipher {
            com.rmasolucoes.app.data.crypto.KeystoreCacheKey.getOrCreate()
        }

    @Provides
    @Singleton
    fun provideSessionStore(
        @ApplicationContext context: Context,
        json: Json,
    ): SessionStore = EncryptedSessionStore(context.sessionDataStore, json)

    /**
     * The name this device declares at login (Fase 0.2 `deviceName`), shown in
     * the operator's session list: manufacturer + model, e.g. "Samsung SM-G991B".
     */
    @Provides
    @DeviceName
    fun provideDeviceName(): String {
        val manufacturer = Build.MANUFACTURER?.trim().orEmpty()
        val model = Build.MODEL?.trim().orEmpty()
        return listOf(manufacturer, model)
            .filter { it.isNotBlank() }
            .joinToString(" ")
            .replaceFirstChar { it.uppercase() }
            .ifBlank { "Android" }
            .take(120)
    }
}

@Module
@InstallIn(SingletonComponent::class)
abstract class PhotoQueueBindings {
    @Binds
    @Singleton
    abstract fun bindPhotoQueueSessionCleaner(impl: PhotoUploadManager): PhotoQueueSessionCleaner

    @Binds
    @Singleton
    abstract fun bindEntriesSessionCleaner(impl: EntriesRepository): EntriesSessionCleaner
}
