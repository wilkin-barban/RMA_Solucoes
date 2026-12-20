package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import okhttp3.ResponseBody
import retrofit2.HttpException
import java.io.IOException

/** How a session revoke ended, in terms the account screen can act on. */
sealed interface RevokeOutcome {
    /** The session is fully cut. [current] marks the caller's own session. */
    data class Revoked(val current: Boolean) : RevokeOutcome

    /**
     * The session can no longer be renewed, but the server honestly reports
     * a residual old access (409 `session_revocation_partial`): [message] is
     * the server's own pt-BR explanation.
     */
    data class RevokedPartial(val current: Boolean, val message: String) : RevokeOutcome
}

/** pt-BR copy for the account flows, keyed by the backend's stable codes. */
object AccountErrorMessages {

    fun forCode(code: String?): String = when (code) {
        "invalid_current_password" ->
            "A senha atual não confere. Confira e tente novamente."
        "password_unchanged" ->
            "A nova senha é igual à atual. Escolha uma senha diferente."
        "session_not_found" ->
            "Esta sessão já não está ativa. A lista foi atualizada."
        "session_revocation_partial" ->
            "A sessão foi encerrada, mas um acesso antigo pode continuar até expirar."
        "too_many_requests" ->
            "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente."
        "invalid_request" ->
            "Confira os campos informados e tente novamente."
        "email_in_use" ->
            "Este e-mail já é o acesso de outra conta. Confira o endereço e tente novamente."
        "mfa_already_enabled" ->
            "A verificação em duas etapas já está ativa nesta conta."
        "mfa_setup_required" ->
            "A preparação da verificação expirou. Comece novamente para gerar uma nova chave."
        "mfa_not_enabled" ->
            "A verificação em duas etapas não está ativa nesta conta."
        "invalid_mfa_credentials" ->
            "A senha ou o código não confere. Confira os dados e tente novamente."
        "invalid_mfa_code" ->
            "Código de verificação incorreto. Confira o código no seu aplicativo autenticador e tente novamente."
        "invalid_recovery_confirmation" ->
            "Não foi possível confirmar os códigos. Gere um novo conjunto e tente novamente."
        else -> AuthErrorMessages.forCode(code)
    }
}

/**
 * The Minha Conta layer's view of the server (sessions and password),
 * behind an interface so the account logic is JVM-testable with a fake,
 * like the other gateways.
 */
interface AccountGateway {

    suspend fun sessions(accessToken: String): List<SessionDto>

    suspend fun revokeSession(accessToken: String, sessionId: String): RevokeOutcome

    suspend fun changePassword(accessToken: String, currentPassword: String, newPassword: String)

    /** Saves the profile (name + e-mail); a changed e-mail revokes every session. */
    suspend fun updateProfile(accessToken: String, input: ProfileUpdateDto): ProfileResultDto

    /** Starts the 2FA setup: a fresh secret for the authenticator app. */
    suspend fun mfaSetup(accessToken: String): MfaSetupDto

    /** Confirms the setup code; the answer carries the one-time recovery codes. */
    suspend fun mfaEnable(accessToken: String, code: String): MfaEnableResultDto

    /** Generates a new, still unconfirmed, recovery-code batch. */
    suspend fun mfaRecoveryCodes(accessToken: String, proof: MfaProofDto): MfaRecoveryCodesResultDto

    /** Confirms the batch on screen: only then do the old codes stop working. */
    suspend fun mfaConfirmRecoveryCodes(accessToken: String, confirmationToken: String)

    /** Turns 2FA off; every session is revoked, this one included. */
    suspend fun mfaDisable(accessToken: String, proof: MfaProofDto): MfaDisableResultDto
}

class RetrofitAccountGateway(
    private val api: RmaApi,
    private val json: Json,
) : AccountGateway {

    override suspend fun sessions(accessToken: String): List<SessionDto> =
        call { api.sessions(bearer(accessToken)).sessions }

    override suspend fun revokeSession(accessToken: String, sessionId: String): RevokeOutcome {
        return try {
            val result = call { api.revokeSession(bearer(accessToken), sessionId) }
            RevokeOutcome.Revoked(current = result.current)
        } catch (error: ApiException) {
            // The revoke's honest 409: the session is cut for renewal and
            // the server explains the residual itself, in pt-BR.
            if (error.httpStatus == 409 && error.code == "session_revocation_partial") {
                RevokeOutcome.RevokedPartial(
                    current = false,
                    message = error.serverMessage ?: AccountErrorMessages.forCode(error.code),
                )
            } else {
                throw error
            }
        }
    }

    override suspend fun changePassword(accessToken: String, currentPassword: String, newPassword: String) {
        call {
            api.changePassword(
                bearer(accessToken),
                PasswordChangeRequest(currentPassword = currentPassword, newPassword = newPassword),
            )
        }
    }

    override suspend fun updateProfile(accessToken: String, input: ProfileUpdateDto): ProfileResultDto =
        call { api.updateProfile(bearer(accessToken), input) }

    override suspend fun mfaSetup(accessToken: String): MfaSetupDto =
        call { api.mfaSetup(bearer(accessToken)) }

    override suspend fun mfaEnable(accessToken: String, code: String): MfaEnableResultDto =
        call { api.mfaEnable(bearer(accessToken), MfaEnableRequestDto(code)) }

    override suspend fun mfaRecoveryCodes(
        accessToken: String,
        proof: MfaProofDto,
    ): MfaRecoveryCodesResultDto =
        call { api.mfaRecoveryCodes(bearer(accessToken), proof) }

    override suspend fun mfaConfirmRecoveryCodes(accessToken: String, confirmationToken: String) {
        call { api.mfaRecoveryConfirm(bearer(accessToken), MfaConfirmDto(confirmationToken)) }
    }

    override suspend fun mfaDisable(accessToken: String, proof: MfaProofDto): MfaDisableResultDto =
        call { api.mfaDisable(bearer(accessToken), proof) }

    private fun bearer(accessToken: String): String = "Bearer $accessToken"

    private suspend fun <T> call(block: suspend () -> T): T {
        try {
            return block()
        } catch (error: HttpException) {
            val body = error.response()?.errorBody()
            throw ApiException(
                httpStatus = error.code(),
                code = body?.code(json),
                serverMessage = body?.message(json),
            )
        } catch (error: IOException) {
            throw NetworkException(error)
        }
    }

    private fun ResponseBody.code(json: Json): String? =
        runCatching { json.decodeFromString<ApiErrorBody>(string()).error }.getOrNull()

    private fun ResponseBody.message(json: Json): String? =
        runCatching { json.decodeFromString<SessionRevokePartialDto>(string()).message }.getOrNull()
}
