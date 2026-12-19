package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import okhttp3.ResponseBody
import retrofit2.HttpException
import java.io.IOException

/**
 * The Dashboard layer's view of the server, as an interface for the same
 * reason as [AuthGateway]: the aggregation logic is unit-tested on the JVM
 * with a fake, while production speaks Retrofit against the real backend.
 * Every authenticated call receives a valid access token from the session
 * layer; the gateway never touches the token store itself.
 */
interface DashboardGateway {

    suspend fun contracts(accessToken: String): List<ContractDto>

    suspend fun clients(accessToken: String): List<ClientDto>

    suspend fun monthSummary(accessToken: String, contractId: String, month: String): MonthSummaryDto

    suspend fun radar(accessToken: String): RadarDto

    suspend fun inbox(accessToken: String, limit: Int, beforeId: String? = null): InboxPageDto

    suspend fun markInboxRead(accessToken: String, id: String): InboxItemDto

    suspend fun markAllInboxRead(accessToken: String)

    /** Public endpoint (Fase 0.4): no session is needed to check for updates. */
    suspend fun latestRelease(): LatestReleaseDto
}

class RetrofitDashboardGateway(
    private val api: RmaApi,
    private val json: Json,
) : DashboardGateway {

    override suspend fun contracts(accessToken: String): List<ContractDto> =
        call { api.contracts(bearer(accessToken)) }

    override suspend fun clients(accessToken: String): List<ClientDto> =
        call { api.clients(bearer(accessToken)) }

    override suspend fun monthSummary(accessToken: String, contractId: String, month: String): MonthSummaryDto =
        call { api.monthSummary(bearer(accessToken), contractId, month) }

    override suspend fun radar(accessToken: String): RadarDto =
        call { api.radar(bearer(accessToken)) }

    override suspend fun inbox(accessToken: String, limit: Int, beforeId: String?): InboxPageDto =
        call { api.inbox(bearer(accessToken), limit, beforeId) }

    override suspend fun markInboxRead(accessToken: String, id: String): InboxItemDto =
        call { api.markInboxRead(bearer(accessToken), id) }

    override suspend fun markAllInboxRead(accessToken: String) {
        call { api.markAllInboxRead(bearer(accessToken)) }
    }

    override suspend fun latestRelease(): LatestReleaseDto =
        call { api.latestRelease() }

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
