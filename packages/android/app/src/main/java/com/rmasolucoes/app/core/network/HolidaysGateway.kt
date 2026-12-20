package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import okhttp3.ResponseBody
import retrofit2.HttpException
import java.io.IOException

/**
 * The Parâmetros — Feriados layer's view of the server (Fase 2,
 * increment 5), behind an interface so the holiday logic is
 * JVM-testable with a fake, like the other gateways. Refusals arrive as
 * [HolidayApiException] with the server's stable code and its own pt-BR
 * `message`, because the conflict catalogue quotes the server's
 * sentence exactly like the web panel does. Connectivity failures
 * arrive as [NetworkException], so the repository can apply the
 * read-cache rule of decision 2A to the list read.
 */
interface HolidaysGateway {

    /** Every holiday row, ordered by date (the server's own order). */
    suspend fun holidays(accessToken: String): List<HolidayDto>

    /** Creates a holiday — or updates name/scope when the date already exists. */
    suspend fun create(accessToken: String, input: HolidayCreateDto): HolidayDto

    /** Edits name and scope of one date, guarded by the revision that was read. */
    suspend fun update(accessToken: String, date: String, input: HolidayUpdateDto): HolidayDto

    /** Activates or deactivates one date, guarded by the revision that was read. */
    suspend fun setEnabled(accessToken: String, date: String, input: HolidayEnabledDto): HolidayDto

    /** Deletes one date for good (204; there is no holiday trash). */
    suspend fun delete(accessToken: String, date: String)
}

class RetrofitHolidaysGateway(
    private val api: RmaApi,
    private val json: Json,
) : HolidaysGateway {

    override suspend fun holidays(accessToken: String): List<HolidayDto> =
        call { api.holidays(bearer(accessToken)) }

    override suspend fun create(accessToken: String, input: HolidayCreateDto): HolidayDto =
        call { api.createHoliday(bearer(accessToken), input) }

    override suspend fun update(accessToken: String, date: String, input: HolidayUpdateDto): HolidayDto =
        call { api.updateHoliday(bearer(accessToken), date, input) }

    override suspend fun setEnabled(accessToken: String, date: String, input: HolidayEnabledDto): HolidayDto =
        call { api.setHolidayEnabled(bearer(accessToken), date, input) }

    override suspend fun delete(accessToken: String, date: String) {
        call { api.deleteHoliday(bearer(accessToken), date) }
    }

    private fun bearer(accessToken: String): String = "Bearer $accessToken"

    private suspend fun <T> call(block: suspend () -> T): T {
        try {
            return block()
        } catch (error: HttpException) {
            val body = error.response()?.errorBody()?.parse(json)
            throw HolidayApiException(error.code(), body?.error, body?.message)
        } catch (error: IOException) {
            throw NetworkException(error)
        }
    }

    private fun ResponseBody.parse(json: Json): ApiErrorBody? =
        runCatching { json.decodeFromString<ApiErrorBody>(string()) }.getOrNull()
}
