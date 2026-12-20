package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import okhttp3.ResponseBody
import retrofit2.HttpException
import java.io.IOException

/**
 * The Histórico layer's view of the server (Fase 2, increment 3), as an
 * interface for the same reason as the other gateways: the filter, order
 * and repository logic is unit-tested on the JVM with a fake, while
 * production speaks Retrofit against the real backend. The archive is a
 * read: refusals arrive as the generic [ApiException] with the server's
 * stable code, and connectivity failures as [NetworkException], so the
 * repository can apply the read-cache rule of decision 2A.
 */
interface HistoryGateway {

    /** The archive rows for one filter set (server-side filters, unpaginated). */
    suspend fun history(accessToken: String, query: Map<String, String>): List<HistoryRowDto>
}

class RetrofitHistoryGateway(
    private val api: RmaApi,
    private val json: Json,
) : HistoryGateway {

    override suspend fun history(accessToken: String, query: Map<String, String>): List<HistoryRowDto> =
        call { api.history(bearer(accessToken), query) }

    private fun bearer(accessToken: String): String = "Bearer $accessToken"

    private suspend fun <T> call(block: suspend () -> T): T {
        try {
            return block()
        } catch (error: HttpException) {
            throw ApiException(error.code(), error.response()?.errorBody()?.code(json))
        } catch (error: IOException) {
            throw NetworkException(error)
        }
    }

    private fun ResponseBody.code(json: Json): String? =
        runCatching { json.decodeFromString<ApiErrorBody>(string()).error }.getOrNull()
}
