package com.rmasolucoes.app.core.network

import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path
import retrofit2.http.Query

/** The slice of the RMA API the app uses: auth, `me`, the Dashboard reads and Lançamentos. */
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

    // Lançamentos (Fase 1, increment 3). The list carries no amounts: each
    // row's value is the server's per-entry calculation, like the web panel.
    @GET("api/entries")
    suspend fun entries(
        @Header("Authorization") authorization: String,
        @Query("contractId") contractId: String,
        @Query("month") month: String,
    ): List<EntryDto>

    @GET("api/entries/{id}/calculation")
    suspend fun entryCalculation(
        @Header("Authorization") authorization: String,
        @Path("id") entryId: String,
    ): EntryCalculationDto

    @POST("api/entries/preview")
    suspend fun entryPreview(
        @Header("Authorization") authorization: String,
        @Body body: EntryInputDto,
    ): EntryCalculationDto

    @POST("api/entries")
    suspend fun createEntry(
        @Header("Authorization") authorization: String,
        @Body body: EntryInputDto,
    ): EntrySaveResultDto

    @PUT("api/entries/{id}")
    suspend fun updateEntry(
        @Header("Authorization") authorization: String,
        @Path("id") entryId: String,
        @Body body: EntryInputDto,
    ): EntrySaveResultDto

    @DELETE("api/entries/{id}")
    suspend fun deleteEntry(
        @Header("Authorization") authorization: String,
        @Path("id") entryId: String,
    )

    @GET("api/equipments")
    suspend fun equipments(
        @Header("Authorization") authorization: String,
        @Query("clientId") clientId: String,
    ): List<EquipmentDto>
}
