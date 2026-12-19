package com.rmasolucoes.app.core.network

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/** The slice of the RMA API the app uses: auth, `me`, and the Dashboard reads. */
interface RmaApi {

    @POST("api/auth/login")
    suspend fun login(@Body body: LoginRequest): AuthResponseDto

    @POST("api/auth/login/mfa")
    suspend fun loginMfa(@Body body: MfaLoginRequest): AuthResponseDto

    @POST("api/auth/login/recovery")
    suspend fun loginRecovery(@Body body: RecoveryLoginRequest): AuthResponseDto

    @POST("api/auth/refresh")
    suspend fun refresh(@Body body: RefreshRequest): AuthResponseDto

    @POST("api/auth/logout")
    suspend fun logout(@Body body: LogoutRequest)

    @GET("api/auth/me")
    suspend fun me(@Header("Authorization") authorization: String): MeDto

    // Dashboard reads (Fase 1, increment 2). Money is always the server's:
    // the month summary is the same one the web panel reads.
    @GET("api/contracts")
    suspend fun contracts(@Header("Authorization") authorization: String): List<ContractDto>

    @GET("api/clients")
    suspend fun clients(@Header("Authorization") authorization: String): List<ClientDto>

    @GET("api/contracts/{id}/months/{month}/summary")
    suspend fun monthSummary(
        @Header("Authorization") authorization: String,
        @Path("id") contractId: String,
        @Path("month") month: String,
    ): MonthSummaryDto

    @GET("api/support/radar")
    suspend fun radar(@Header("Authorization") authorization: String): RadarDto

    @GET("api/inbox")
    suspend fun inbox(
        @Header("Authorization") authorization: String,
        @Query("limit") limit: Int,
    ): InboxPageDto

    @POST("api/inbox/{id}/read")
    suspend fun markInboxRead(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
    ): InboxItemDto

    @POST("api/inbox/read-all")
    suspend fun markAllInboxRead(@Header("Authorization") authorization: String)

    /** Public (Fase 0.4): the non-blocking update check needs no session. */
    @GET("api/app/latest-release")
    suspend fun latestRelease(): LatestReleaseDto
}
