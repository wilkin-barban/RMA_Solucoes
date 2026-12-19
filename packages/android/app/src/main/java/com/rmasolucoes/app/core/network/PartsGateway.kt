package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.ResponseBody
import retrofit2.HttpException
import java.io.File
import java.io.IOException

/**
 * The Peças layer's view of the server, as an interface for the same reason
 * as the other gateways: the parts/queue logic is unit-tested on the JVM
 * with a fake, while production speaks Retrofit against the real backend.
 * Refusals arrive as [PartApiException] with the server's stable code and
 * its own pt-BR `message`, because the parts catalogue quotes those texts
 * exactly like the web panel does.
 */
interface PartsGateway {

    suspend fun parts(accessToken: String, entryId: String): List<PartDto>

    suspend fun create(accessToken: String, input: PartInputDto): PartDto

    suspend fun update(accessToken: String, partId: String, input: PartUpdateDto): PartDto

    suspend fun delete(accessToken: String, partId: String)

    suspend fun photos(accessToken: String, partId: String): List<PartPhotoDto>

    /** Uploads one already-compressed JPEG/PNG file as a BEFORE/AFTER photo of the part. */
    suspend fun uploadPhoto(accessToken: String, partId: String, kind: String, file: File): PartPhotoDto

    /** The photo's bytes, for the thumbnail and the full-screen viewer. */
    suspend fun photoBytes(accessToken: String, partId: String, photoId: String): ByteArray

    suspend fun deletePhoto(accessToken: String, partId: String, photoId: String)
}

class RetrofitPartsGateway(
    private val api: RmaApi,
    private val json: Json,
) : PartsGateway {

    override suspend fun parts(accessToken: String, entryId: String): List<PartDto> =
        call { api.parts(bearer(accessToken), entryId) }

    override suspend fun create(accessToken: String, input: PartInputDto): PartDto =
        call { api.createPart(bearer(accessToken), input) }

    override suspend fun update(accessToken: String, partId: String, input: PartUpdateDto): PartDto =
        call { api.updatePart(bearer(accessToken), partId, input) }

    override suspend fun delete(accessToken: String, partId: String) {
        call { api.deletePart(bearer(accessToken), partId) }
    }

    override suspend fun photos(accessToken: String, partId: String): List<PartPhotoDto> =
        call { api.partPhotos(bearer(accessToken), partId) }

    override suspend fun uploadPhoto(accessToken: String, partId: String, kind: String, file: File): PartPhotoDto =
        call {
            val mediaType = if (file.name.endsWith(".png", ignoreCase = true)) {
                "image/png"
            } else {
                "image/jpeg"
            }.toMediaType()
            val filePart = MultipartBody.Part.createFormData("file", file.name, file.asRequestBody(mediaType))
            val kindPart = kind.toRequestBody("text/plain".toMediaType())
            api.uploadPartPhoto(bearer(accessToken), partId, filePart, kindPart)
        }

    override suspend fun photoBytes(accessToken: String, partId: String, photoId: String): ByteArray =
        // The endpoint is @Streaming, so Retrofit hands back the body unread
        // and the actual socket read happens in bytes() — on the caller's
        // thread. Read it on IO, never on the UI thread (StrictMode).
        call {
            kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                api.partPhotoBytes(bearer(accessToken), partId, photoId).bytes()
            }
        }

    override suspend fun deletePhoto(accessToken: String, partId: String, photoId: String) {
        call { api.deletePartPhoto(bearer(accessToken), partId, photoId) }
    }

    private fun bearer(accessToken: String): String = "Bearer $accessToken"

    private suspend fun <T> call(block: suspend () -> T): T {
        try {
            return block()
        } catch (error: HttpException) {
            val body = error.response()?.errorBody()?.parse(json)
            throw PartApiException(error.code(), body?.error, body?.message, body?.kind)
        } catch (error: IOException) {
            throw NetworkException(error)
        }
    }

    private fun ResponseBody.parse(json: Json): PartErrorBody? =
        runCatching { json.decodeFromString<PartErrorBody>(string()) }.getOrNull()
}
