package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import okhttp3.ResponseBody
import retrofit2.HttpException
import java.io.IOException

/** pt-BR copy for the password-recovery flows, keyed by the backend's stable codes. */
object PasswordRecoveryErrorMessages {

    fun forCode(code: String?): String = when (code) {
        "invalid_device_reset" ->
            "Não foi possível redefinir a senha com este dispositivo. Verifique e tente novamente."
        "password_unchanged" ->
            "A nova senha é igual à atual. Escolha uma senha diferente."
        "invalid_current_password" ->
            "A senha atual não confere. Confira e tente novamente."
        "device_key_not_found" ->
            "Este celular não está mais autorizado. Autorize novamente para usar a biometria."
        "device_key_already_registered" ->
            "Este celular já está registrado. Se ele não aparece como autorizado, revogue e autorize novamente."
        "invalid_public_key" ->
            "Não foi possível registrar a chave deste celular. Tente novamente."
        "invalid_reset_code" ->
            "Código inválido. Verifique o código e tente novamente."
        "invalid_reset_token" ->
            "Este pedido de redefinição expirou ou é inválido. Comece novamente."
        "too_many_requests" ->
            "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente."
        "invalid_request" ->
            "Confira os campos informados e tente novamente."
        else -> AuthErrorMessages.forCode(code)
    }

    /** The operator-facing message of an [ApiException] in these flows. */
    fun of(error: ApiException): String =
        if (error.httpStatus == 429) {
            AuthErrorMessages.forRateLimit(error.retryAfterSec)
        } else if (error.code == "invalid_device_reset" && !error.serverMessage.isNullOrBlank()) {
            // The server's own generic pt-BR refusal of the device reset.
            error.serverMessage
        } else {
            forCode(error.code)
        }
}

/**
 * The password-recovery layer's view of the server (vías A y B), behind an
 * interface so the account and recovery logic is JVM-testable with a fake,
 * like the other gateways.
 */
interface PasswordRecoveryGateway {

    /** Vía A: registra la clave pública de este celular (sesión viva). */
    suspend fun registerDeviceKey(accessToken: String, publicKey: String, label: String?): DeviceKeyDto

    /** Vía A: las claves activas de la cuenta. */
    suspend fun deviceKeys(accessToken: String): List<DeviceKeyDto>

    /** Vía A: revoca una clave; el servidor exige la senha actual. */
    suspend fun revokeDeviceKey(accessToken: String, keyId: String, currentPassword: String)

    /** Vía A: pide el desafío de un solo uso que la biometría va a firmar. */
    suspend fun deviceResetChallenge(accessToken: String, keyId: String): DeviceChallengeDto

    /** Vía A: confirma el reset con la firma; devuelve la sesión nueva. */
    suspend fun deviceResetConfirm(
        accessToken: String,
        keyId: String,
        nonce: String,
        signature: String,
        newPassword: String,
        deviceName: String,
    ): AuthResponseDto

    /** Vía B (público): e-mail + código MFA/de recuperación → token intermedio. */
    suspend fun passwordResetVerify(email: String, code: String): String

    /** Vía B (público): canjea el token intermedio por la nueva senha y la sesión. */
    suspend fun passwordReset(resetToken: String, newPassword: String, deviceName: String): AuthResponseDto
}

class RetrofitPasswordRecoveryGateway(
    private val api: RmaApi,
    private val json: Json,
) : PasswordRecoveryGateway {

    override suspend fun registerDeviceKey(
        accessToken: String,
        publicKey: String,
        label: String?,
    ): DeviceKeyDto = call {
        api.registerDeviceKey(bearer(accessToken), DeviceKeyRegisterRequest(publicKey = publicKey, label = label))
    }

    override suspend fun deviceKeys(accessToken: String): List<DeviceKeyDto> =
        call { api.deviceKeys(bearer(accessToken)).deviceKeys }

    override suspend fun revokeDeviceKey(accessToken: String, keyId: String, currentPassword: String) {
        call { api.revokeDeviceKey(bearer(accessToken), keyId, DeviceKeyRevokeRequest(currentPassword)) }
    }

    override suspend fun deviceResetChallenge(accessToken: String, keyId: String): DeviceChallengeDto =
        call { api.deviceResetChallenge(bearer(accessToken), DeviceChallengeRequest(keyId)) }

    override suspend fun deviceResetConfirm(
        accessToken: String,
        keyId: String,
        nonce: String,
        signature: String,
        newPassword: String,
        deviceName: String,
    ): AuthResponseDto = call {
        api.deviceResetConfirm(
            bearer(accessToken),
            DeviceResetConfirmRequest(
                keyId = keyId,
                nonce = nonce,
                signature = signature,
                newPassword = newPassword,
                client = CLIENT_ORIGIN_ANDROID,
                deviceName = deviceName,
            ),
        )
    }

    override suspend fun passwordResetVerify(email: String, code: String): String =
        call { api.passwordResetVerify(PasswordResetVerifyRequest(email = email, code = code)).resetToken }

    override suspend fun passwordReset(
        resetToken: String,
        newPassword: String,
        deviceName: String,
    ): AuthResponseDto = call {
        api.passwordReset(
            PasswordResetRequest(
                resetToken = resetToken,
                newPassword = newPassword,
                client = CLIENT_ORIGIN_ANDROID,
                deviceName = deviceName,
            ),
        )
    }

    private fun bearer(accessToken: String): String = "Bearer $accessToken"

    private suspend fun <T> call(block: suspend () -> T): T {
        try {
            return block()
        } catch (error: HttpException) {
            val body = error.response()?.errorBody()?.string()
            val decoded = body?.let { runCatching { json.decodeFromString<ApiErrorBody>(it) }.getOrNull() }
            throw ApiException(
                httpStatus = error.code(),
                code = decoded?.error,
                serverMessage = decoded?.message,
                retryAfterSec = error.response()?.headers()?.get("Retry-After")
                    ?.let(::parseRetryAfterSec),
            )
        } catch (error: IOException) {
            throw NetworkException(error)
        }
    }
}
