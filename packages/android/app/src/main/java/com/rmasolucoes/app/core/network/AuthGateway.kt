package com.rmasolucoes.app.core.network

import com.rmasolucoes.app.data.session.StoredSession
import kotlinx.serialization.json.Json
import okhttp3.ResponseBody
import retrofit2.HttpException
import java.io.IOException

/**
 * The session layer's view of the server. Keeping it an interface is what
 * lets the session logic be unit-tested on the JVM with a fake, while the
 * production implementation below speaks Retrofit against the real backend.
 */
interface AuthGateway {

    suspend fun login(email: String, password: String, deviceName: String): AuthResponseDto

    suspend fun loginMfa(mfaToken: String, code: String, deviceName: String): AuthResponseDto

    suspend fun loginRecovery(mfaToken: String, code: String, deviceName: String): AuthResponseDto

    suspend fun refresh(refreshToken: String): AuthResponseDto

    suspend fun logout(refreshToken: String)

    suspend fun me(accessToken: String): MeDto
}

class RetrofitAuthGateway(
    private val api: RmaApi,
    private val json: Json,
) : AuthGateway {

    override suspend fun login(email: String, password: String, deviceName: String): AuthResponseDto =
        call { api.login(LoginRequest(email = email, password = password, client = CLIENT_ORIGIN_ANDROID, deviceName = deviceName)) }

    override suspend fun loginMfa(mfaToken: String, code: String, deviceName: String): AuthResponseDto =
        call { api.loginMfa(MfaLoginRequest(mfaToken = mfaToken, code = code, client = CLIENT_ORIGIN_ANDROID, deviceName = deviceName)) }

    override suspend fun loginRecovery(mfaToken: String, code: String, deviceName: String): AuthResponseDto =
        call { api.loginRecovery(RecoveryLoginRequest(mfaToken = mfaToken, code = code, client = CLIENT_ORIGIN_ANDROID, deviceName = deviceName)) }

    override suspend fun refresh(refreshToken: String): AuthResponseDto =
        call { api.refresh(RefreshRequest(refreshToken = refreshToken)) }

    override suspend fun logout(refreshToken: String) {
        // Logout is idempotent on the server and best-effort here: a failed
        // call must never keep the local session alive against the user.
        runCatching { api.logout(LogoutRequest(refreshToken = refreshToken)) }
    }

    override suspend fun me(accessToken: String): MeDto =
        call { api.me("Bearer $accessToken") }

    private suspend fun <T> call(block: suspend () -> T): T {
        try {
            return block()
        } catch (error: HttpException) {
            throw ApiException(
                error.code(),
                error.response()?.errorBody()?.code(json),
                retryAfterSec = error.response()?.headers()?.get("Retry-After")
                    ?.let(::parseRetryAfterSec),
            )
        } catch (error: IOException) {
            throw NetworkException(error)
        }
    }

    private fun ResponseBody.code(json: Json): String? =
        runCatching { json.decodeFromString<ApiErrorBody>(string()).error }.getOrNull()
}

/**
 * `Retry-After` as whole seconds (audit M2, Android side): the
 * delta-seconds form the backend limiter sends, or an HTTP-date read
 * against [nowEpochMs]. Any other shape counts as absent — the generic
 * wait sentence then applies, never a made-up number.
 */
internal fun parseRetryAfterSec(
    header: String?,
    nowEpochMs: Long = System.currentTimeMillis(),
): Long? {
    val value = header?.trim()?.takeIf { it.isNotEmpty() } ?: return null
    value.toLongOrNull()?.let { return it.coerceAtLeast(0) }
    return runCatching {
        val date = java.time.ZonedDateTime.parse(
            value,
            java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME,
        )
        val deltaSec = (date.toInstant().toEpochMilli() - nowEpochMs + 999) / 1000
        deltaSec.coerceAtLeast(0)
    }.getOrNull()
}

/** Turns a successful auth response into the session to persist. */
fun AuthResponseDto.toStoredSession(): StoredSession {
    val access = requireNotNull(accessToken) { "auth response without access token" }
    val refresh = requireNotNull(refreshToken) { "auth response without refresh token" }
    val user = requireNotNull(user) { "auth response without user" }
    return StoredSession(
        accessToken = access,
        refreshToken = refresh,
        accessExpiresAtEpochSec = JwtExpiry.epochSeconds(access),
        userId = user.id,
        userName = user.name,
        userEmail = user.email,
        mfaEnabled = user.mfaEnabled,
        sessionExpiresAt = sessionExpiresAt,
    )
}

val AuthResponseDto.isMfaChallenge: Boolean
    get() = mfaRequired == true && !mfaToken.isNullOrBlank()
