package com.rmasolucoes.app.core.network

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST

/** The slice of the RMA API this increment uses: the auth flow and `me`. */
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
}
