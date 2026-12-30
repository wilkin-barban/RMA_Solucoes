package com.rmasolucoes.app.data.parts

import com.rmasolucoes.app.data.cache.saveCacheBestEffort

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.PartApiException
import com.rmasolucoes.app.core.network.PartDto
import com.rmasolucoes.app.core.network.PartInputDto
import com.rmasolucoes.app.core.network.PartUpdateDto
import com.rmasolucoes.app.core.network.PartsGateway
import com.rmasolucoes.app.data.session.SessionManager
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Peças of one visit against the server: the parts list with each part's
 * photos, and the writes (create, edit, delete part; delete photo) exactly
 * as the web panel does them — same endpoints, same refusals, amounts
 * always the server's.
 *
 * Offline rule (decision 2A): a network failure or a server error serves
 * the last good snapshot of that entry, marked with its time; an
 * authentication failure is never masked by the cache. Writes are never
 * queued offline — the single exception of the whole app is the photo
 * upload queue ([PhotoUploadManager]), because a photo changes no total.
 */
@Singleton
class PartsRepository @Inject constructor(
    private val gateway: PartsGateway,
    private val sessionManager: SessionManager,
    private val cache: PartsCacheStore,
) {

    internal var now: () -> Instant = { Instant.now() }

    suspend fun loadParts(entryId: String): EntryPartsLoad {
        try {
            val data = fetchParts(entryId)
            saveCacheBestEffort("PartsCache") { cache.save(entryId, data, now().toEpochMilli()) }
            return EntryPartsLoad(data, cachedAtEpochMs = null)
        } catch (error: NetworkException) {
            return cachedOrThrow(entryId, error)
        } catch (error: PartApiException) {
            if (error.httpStatus >= 500) return cachedOrThrow(entryId, error)
            throw error
        } catch (error: ApiException) {
            if (error.httpStatus >= 500) return cachedOrThrow(entryId, error)
            throw error
        }
    }

    suspend fun create(input: PartInputDto): PartDto {
        val token = sessionManager.validAccessToken()
        return gateway.create(token, input)
    }

    suspend fun update(partId: String, input: PartUpdateDto): PartDto {
        val token = sessionManager.validAccessToken()
        return gateway.update(token, partId, input)
    }

    suspend fun delete(partId: String) {
        val token = sessionManager.validAccessToken()
        gateway.delete(token, partId)
    }

    suspend fun deletePhoto(partId: String, photoId: String) {
        val token = sessionManager.validAccessToken()
        gateway.deletePhoto(token, partId, photoId)
    }

    /** The bytes of one server photo, for its thumbnail or the full-screen viewer. */
    suspend fun photoBytes(partId: String, photoId: String): ByteArray {
        val token = sessionManager.validAccessToken()
        return gateway.photoBytes(token, partId, photoId)
    }

    private suspend fun cachedOrThrow(entryId: String, original: Exception): EntryPartsLoad {
        val snapshot = cache.load(entryId) ?: throw original
        return EntryPartsLoad(snapshot.first, cachedAtEpochMs = snapshot.second)
    }

    private suspend fun fetchParts(entryId: String): EntryPartsData {
        val token = sessionManager.validAccessToken()
        val parts = gateway.parts(token, entryId)
        val items = coroutineScope {
            parts.map { part ->
                async {
                    // A part whose photo list fails still shows, without its
                    // photos: the count on the part row keeps the operator
                    // aware that photos exist on the server.
                    val photos = runCatching { gateway.photos(token, part.id) }.getOrDefault(emptyList())
                    PartWithPhotos(part, photos)
                }
            }.awaitAll()
        }
        return EntryPartsData(entryId = entryId, items = items)
    }
}
