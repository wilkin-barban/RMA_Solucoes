package com.rmasolucoes.app.core.network

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import okhttp3.ResponseBody
import retrofit2.HttpException
import java.io.IOException

/**
 * The operator guide's PDF (Fase 2, increment 6, the plan's optional
 * documental extra): `GET /api/support/guide` serves the same reviewed
 * PDF the web panel's Suporte downloads — read-only, no mascot and no
 * AI chat, which stay web-only by Wilkin's decision of 19/12/2026.
 * The endpoint is per-user rate-limited (429 `support_limit`), and the
 * refusal catalogue below says so in the operator's words.
 */
interface GuideGateway {

    /** The guide PDF bytes, exactly as the server serves them. */
    suspend fun guidePdf(accessToken: String): ByteArray
}

class RetrofitGuideGateway(
    private val api: RmaApi,
    private val json: Json,
) : GuideGateway {

    override suspend fun guidePdf(accessToken: String): ByteArray =
        // @Streaming hands the body to the caller: reading it belongs on
        // the IO dispatcher, never on the caller's (the first live pass
        // read it on Main and Android refused with
        // NetworkOnMainThreadException, which the screen could only
        // report as the unknown-error card).
        call { withContext(Dispatchers.IO) { api.supportGuide("Bearer $accessToken").bytes() } }

    private suspend fun <T> call(block: suspend () -> T): T {
        try {
            return block()
        } catch (error: HttpException) {
            val body = error.response()?.errorBody()?.parse(json)
            throw GuideApiException(error.code(), body?.error, body?.message)
        } catch (error: IOException) {
            throw NetworkException(error)
        }
    }

    private fun ResponseBody.parse(json: Json): ApiErrorBody? =
        runCatching { json.decodeFromString<ApiErrorBody>(string()) }.getOrNull()
}

/** pt-BR copy for the guide download refusals, keyed by the server's stable codes. */
object GuideErrorMessages {

    fun forError(code: String?, serverMessage: String? = null): String =
        when (code) {
            "support_limit" ->
                "Muitas consultas ao guia em pouco tempo. Aguarde um momento e tente novamente."
            "guide_unavailable" ->
                "O guia não está disponível no servidor agora. Tente novamente mais tarde."
            "not_found" ->
                "O guia não foi encontrado no servidor. Tente novamente mais tarde."
            else -> serverMessage?.takeIf { it.isNotBlank() } ?: AuthErrorMessages.forCode(code)
        }
}

/** A guide download refusal with the server's own message kept, for the catalogue above. */
class GuideApiException(
    val httpStatus: Int,
    val code: String?,
    val serverMessage: String?,
) : Exception("HTTP $httpStatus ${code ?: ""}".trim()) {

    val userMessage: String get() = GuideErrorMessages.forError(code, serverMessage)
}
