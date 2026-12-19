package com.rmasolucoes.app.core.network

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import okhttp3.ResponseBody
import retrofit2.HttpException
import java.io.IOException

/**
 * The Fechamento layer's view of the server, as an interface for the same
 * reason as the other gateways: the state-machine and repository logic is
 * unit-tested on the JVM with a fake, while production speaks Retrofit
 * against the real backend. Refusals arrive as [ClosingApiException] with
 * the whole error body kept, because the closing gates answer with
 * structured extras (missing cents, expected values) the catalogue quotes.
 */
interface ClosingsGateway {

    suspend fun closings(accessToken: String, contractId: String, month: String): List<ClosingDto>

    suspend fun detail(accessToken: String, closingId: String): ClosingDetailDto

    suspend fun create(accessToken: String, input: CreateClosingInputDto): CreateClosingResultDto

    suspend fun transition(accessToken: String, closingId: String, input: TransitionInputDto): TransitionResultDto

    suspend fun registerInvoice(accessToken: String, closingId: String, input: InvoiceInputDto): InvoiceResultDto

    suspend fun registerPayment(accessToken: String, closingId: String, input: PaymentInputDto): PaymentResultDto

    suspend fun reopen(accessToken: String, closingId: String, input: ReopenInputDto): TransitionResultDto

    /** The server-generated PDF bytes of the closing. */
    suspend fun pdfBytes(accessToken: String, closingId: String): ByteArray
}

class RetrofitClosingsGateway(
    private val api: RmaApi,
    private val json: Json,
) : ClosingsGateway {

    override suspend fun closings(accessToken: String, contractId: String, month: String): List<ClosingDto> =
        call { api.closings(bearer(accessToken), contractId, month) }

    override suspend fun detail(accessToken: String, closingId: String): ClosingDetailDto =
        call { api.closingDetail(bearer(accessToken), closingId) }

    override suspend fun create(accessToken: String, input: CreateClosingInputDto): CreateClosingResultDto =
        call { api.createClosing(bearer(accessToken), input) }

    override suspend fun transition(accessToken: String, closingId: String, input: TransitionInputDto): TransitionResultDto =
        call { api.transitionClosing(bearer(accessToken), closingId, input) }

    override suspend fun registerInvoice(accessToken: String, closingId: String, input: InvoiceInputDto): InvoiceResultDto =
        call { api.registerInvoice(bearer(accessToken), closingId, input) }

    override suspend fun registerPayment(accessToken: String, closingId: String, input: PaymentInputDto): PaymentResultDto =
        call { api.registerPayment(bearer(accessToken), closingId, input) }

    override suspend fun reopen(accessToken: String, closingId: String, input: ReopenInputDto): TransitionResultDto =
        call { api.reopenClosing(bearer(accessToken), closingId, input) }

    override suspend fun pdfBytes(accessToken: String, closingId: String): ByteArray =
        // The endpoint is @Streaming: the socket read happens in bytes(), so
        // it runs on IO, never on the UI thread (same lesson as part photos).
        call {
            withContext(Dispatchers.IO) {
                api.closingPdf(bearer(accessToken), closingId).bytes()
            }
        }

    private fun bearer(accessToken: String): String = "Bearer $accessToken"

    private suspend fun <T> call(block: suspend () -> T): T {
        try {
            return block()
        } catch (error: HttpException) {
            val body = error.response()?.errorBody()?.parse(json)
            throw ClosingApiException(error.code(), body)
        } catch (error: IOException) {
            throw NetworkException(error)
        }
    }

    private fun ResponseBody.parse(json: Json): ClosingErrorBody? =
        runCatching { json.decodeFromString<ClosingErrorBody>(string()) }.getOrNull()
}

/** A closing refusal with the server's whole body kept, for the catalogue. */
class ClosingApiException(
    val httpStatus: Int,
    val body: ClosingErrorBody?,
) : Exception("HTTP $httpStatus ${body?.error ?: ""}".trim()) {

    constructor(httpStatus: Int, code: String?, message: String? = null) :
        this(httpStatus, ClosingErrorBody(error = code, message = message))

    val code: String? get() = body?.error
    val serverMessage: String? get() = body?.message

    val userMessage: String get() = ClosingErrorMessages.forError(body)
}
