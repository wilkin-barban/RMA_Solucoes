package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import okhttp3.ResponseBody
import retrofit2.HttpException
import java.io.IOException

/**
 * The Lixeira layer's view of the server (Fase 2, increment 4), as an
 * interface for the same reason as the other gateways: the mapping,
 * order and repository logic is unit-tested on the JVM with a fake,
 * while production speaks Retrofit against the real backend. Refusals
 * arrive as [TrashApiException] with the server's stable code and its
 * own pt-BR `message`, because the trash catalogue quotes those texts
 * exactly like the web panel does — above all the CNPJ conflict on a
 * client restore, which names the client that now owns the number.
 * Connectivity failures arrive as [NetworkException], so the repository
 * can apply the read-cache rule of decision 2A to the list read.
 */
interface TrashGateway {

    /** The whole trash: trashed clients and contracts, newest first. */
    suspend fun trash(accessToken: String): TrashDto

    /** One page of the audit trail (the web pages by 100). */
    suspend fun audit(accessToken: String, limit: Int, offset: Int): List<AuditEventDto>

    /** Restores a trashed client; the server may refuse with `cnpj_already_used`. */
    suspend fun restoreClient(accessToken: String, id: String): ClientDto

    /** Restores a trashed contract; the server refuses with `client_trashed` while its client is trashed. */
    suspend fun restoreContract(accessToken: String, id: String): ContractDto

    /**
     * The definitive purge of one section (or all): the server backs the
     * database up before deleting and may refuse with `purge_blocked`
     * while a trashed client still holds a live contract.
     */
    suspend fun purge(accessToken: String, kind: String): PurgeResultDto
}

class RetrofitTrashGateway(
    private val api: RmaApi,
    private val json: Json,
) : TrashGateway {

    override suspend fun trash(accessToken: String): TrashDto =
        call { api.trash(bearer(accessToken)) }

    override suspend fun audit(accessToken: String, limit: Int, offset: Int): List<AuditEventDto> =
        call { api.audit(bearer(accessToken), limit, offset) }

    override suspend fun restoreClient(accessToken: String, id: String): ClientDto =
        call { api.restoreClient(bearer(accessToken), id) }

    override suspend fun restoreContract(accessToken: String, id: String): ContractDto =
        call { api.restoreContract(bearer(accessToken), id) }

    override suspend fun purge(accessToken: String, kind: String): PurgeResultDto =
        call { api.purgeTrash(bearer(accessToken), PurgeInputDto(kind)) }

    private fun bearer(accessToken: String): String = "Bearer $accessToken"

    private suspend fun <T> call(block: suspend () -> T): T {
        try {
            return block()
        } catch (error: HttpException) {
            val body = error.response()?.errorBody()?.parse(json)
            throw TrashApiException(error.code(), body?.error, body?.message)
        } catch (error: IOException) {
            throw NetworkException(error)
        }
    }

    private fun ResponseBody.parse(json: Json): ApiErrorBody? =
        runCatching { json.decodeFromString<ApiErrorBody>(string()) }.getOrNull()
}
