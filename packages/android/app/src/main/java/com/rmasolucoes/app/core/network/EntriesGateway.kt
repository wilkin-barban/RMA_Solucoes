package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.ResponseBody
import retrofit2.HttpException
import java.io.IOException

/**
 * The Lançamentos layer's view of the server, as an interface for the same
 * reason as the other gateways: the list/form logic is unit-tested on the
 * JVM with a fake, while production speaks Retrofit against the real
 * backend. Refusals arrive as [EntryApiException] with the server's stable
 * code and its own pt-BR `message`/`detail`, because the entries catalogue
 * quotes those texts exactly like the web panel does.
 */
interface EntriesGateway {

    suspend fun entries(accessToken: String, contractId: String, month: String): List<EntryDto>

    suspend fun calculation(accessToken: String, entryId: String): EntryCalculationDto

    suspend fun preview(accessToken: String, input: EntryInputDto): EntryCalculationDto

    suspend fun create(accessToken: String, input: EntryInputDto): EntrySaveResultDto

    suspend fun update(accessToken: String, entryId: String, input: EntryInputDto): EntrySaveResultDto

    suspend fun delete(accessToken: String, entryId: String)

    /** One entry read on its own: the only payload that carries its attachments. */
    suspend fun entry(accessToken: String, entryId: String): EntryDto

    /** Uploads one already-compressed JPEG image as an attachment of the entry. */
    suspend fun uploadAttachment(accessToken: String, entryId: String, bytes: ByteArray): EntryAttachmentDto

    /** The attachment's bytes, for the thumbnail and the viewer. */
    suspend fun attachmentBytes(accessToken: String, entryId: String, attachmentId: String): ByteArray

    suspend fun deleteAttachment(accessToken: String, entryId: String, attachmentId: String)

    suspend fun equipments(accessToken: String, clientId: String): List<EquipmentDto>
}

class RetrofitEntriesGateway(
    private val api: RmaApi,
    private val json: Json,
) : EntriesGateway {

    override suspend fun entries(accessToken: String, contractId: String, month: String): List<EntryDto> =
        call { api.entries(bearer(accessToken), contractId, month) }

    override suspend fun calculation(accessToken: String, entryId: String): EntryCalculationDto =
        call { api.entryCalculation(bearer(accessToken), entryId) }

    override suspend fun preview(accessToken: String, input: EntryInputDto): EntryCalculationDto =
        call { api.entryPreview(bearer(accessToken), input) }

    override suspend fun create(accessToken: String, input: EntryInputDto): EntrySaveResultDto =
        call { api.createEntry(bearer(accessToken), input) }

    override suspend fun update(accessToken: String, entryId: String, input: EntryInputDto): EntrySaveResultDto =
        call { api.updateEntry(bearer(accessToken), entryId, input) }

    override suspend fun delete(accessToken: String, entryId: String) {
        call { api.deleteEntry(bearer(accessToken), entryId) }
    }

    override suspend fun entry(accessToken: String, entryId: String): EntryDto =
        call { api.entry(bearer(accessToken), entryId) }

    override suspend fun uploadAttachment(
        accessToken: String,
        entryId: String,
        bytes: ByteArray,
    ): EntryAttachmentDto =
        call {
            val part = MultipartBody.Part.createFormData(
                "file",
                "anexo.jpg",
                bytes.toRequestBody("image/jpeg".toMediaType()),
            )
            api.uploadEntryAttachment(bearer(accessToken), entryId, part)
        }

    override suspend fun attachmentBytes(
        accessToken: String,
        entryId: String,
        attachmentId: String,
    ): ByteArray =
        // The endpoint is @Streaming: read the body on IO, never on the UI
        // thread, exactly like the parts photo bytes.
        call {
            kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                api.entryAttachmentBytes(bearer(accessToken), entryId, attachmentId).bytes()
            }
        }

    override suspend fun deleteAttachment(accessToken: String, entryId: String, attachmentId: String) {
        call { api.deleteEntryAttachment(bearer(accessToken), entryId, attachmentId) }
    }

    override suspend fun equipments(accessToken: String, clientId: String): List<EquipmentDto> =
        call { api.equipments(bearer(accessToken), clientId) }

    private fun bearer(accessToken: String): String = "Bearer $accessToken"

    private suspend fun <T> call(block: suspend () -> T): T {
        try {
            return block()
        } catch (error: HttpException) {
            val body = error.response()?.errorBody()?.parse(json)
            throw EntryApiException(error.code(), body?.error, body?.message, body?.detail)
        } catch (error: IOException) {
            throw NetworkException(error)
        }
    }

    private fun ResponseBody.parse(json: Json): EntryErrorBody? =
        runCatching { json.decodeFromString<EntryErrorBody>(string()) }.getOrNull()
}
