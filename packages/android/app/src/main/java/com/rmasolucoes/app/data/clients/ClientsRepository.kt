package com.rmasolucoes.app.data.clients

import com.rmasolucoes.app.data.cache.saveCacheBestEffort

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.ClientApiException
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ClientInputDto
import com.rmasolucoes.app.core.network.ClientUpdateDto
import com.rmasolucoes.app.core.network.ClientsGateway
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.data.session.SessionManager
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

/** The persisted clients read-cache (decision 2A), behind an interface for JVM tests. */
interface ClientsCacheStore {
    suspend fun save(clients: List<ClientDto>, savedAtEpochMs: Long)
    suspend fun load(): Pair<List<ClientDto>, Long>?
    suspend fun clear()
}

/** A clients list read: the server's rows, or the offline snapshot marked with its time. */
data class ClientsLoad(
    val clients: List<ClientDto>,
    val cachedAtEpochMs: Long? = null,
)

/**
 * Clientes (Fase 2, increment 1): the server's client list with the read
 * cache of decision 2A, and the three writes the web panel has — create,
 * update and send to the Lixeira. The offline rule matches the rest of the
 * app: reads fall back to the last good snapshot (marked with its time),
 * writes are never queued — without a connection they fail with the network
 * message and nothing is persisted locally. After every accepted write the
 * snapshot is re-read from the server, so the list the operator sees (and a
 * later offline read) is the server's truth, never a local guess.
 */
@Singleton
class ClientsRepository @Inject constructor(
    private val gateway: ClientsGateway,
    private val sessionManager: SessionManager,
    private val cache: ClientsCacheStore,
) {

    /** Clock, replaceable in tests. Not injected: Hilt cannot provide it. */
    internal var now: () -> Instant = { Instant.now() }

    private val _revision = MutableStateFlow(0L)

    /** Bumped after every accepted client write, so screens sharing this repository refresh. */
    val revision: StateFlow<Long> = _revision.asStateFlow()

    suspend fun load(): ClientsLoad {
        try {
            val clients = gateway.clients(sessionManager.validAccessToken())
            // Best-effort snapshot: a cache write failure (the Fase 7
            // encryption hitting a broken Keystore, a full disk) must never
            // discard a valid server response — the list is served anyway
            // and the snapshot simply stays stale.
            saveCacheBestEffort("ClientsCache") { cache.save(clients, now().toEpochMilli()) }
            return ClientsLoad(clients)
        } catch (error: NetworkException) {
            return cachedOrThrow(error)
        } catch (error: ClientApiException) {
            if (error.httpStatus >= 500) return cachedOrThrow(error)
            throw error
        } catch (error: ApiException) {
            if (error.httpStatus >= 500) return cachedOrThrow(error)
            throw error
        }
    }

    suspend fun create(name: String, cnpj: String, endereco: String? = null, whatsapp: String? = null): ClientDto {
        val created = gateway.create(
            sessionManager.validAccessToken(),
            ClientInputDto(name = name, cnpj = cnpj, endereco = endereco, whatsapp = whatsapp),
        )
        refreshSnapshot()
        _revision.value += 1
        return created
    }

    /** A null [cnpj] keeps the stored one (the server's `COALESCE`); the D2 contact
     *  fields follow the same rule — the form passes its current text ('' clears). */
    suspend fun update(id: String, name: String, cnpj: String?, endereco: String? = null, whatsapp: String? = null): ClientDto {
        val updated = gateway.update(
            sessionManager.validAccessToken(),
            id,
            ClientUpdateDto(name = name, cnpj = cnpj, endereco = endereco, whatsapp = whatsapp),
        )
        refreshSnapshot()
        _revision.value += 1
        return updated
    }

    suspend fun delete(id: String) {
        gateway.delete(sessionManager.validAccessToken(), id)
        refreshSnapshot()
        _revision.value += 1
    }

    /** The wizard's early question; throws `cnpj_already_used` on conflict. */
    suspend fun checkCnpj(cnpj: String) {
        gateway.checkCnpj(sessionManager.validAccessToken(), cnpj)
    }

    private suspend fun refreshSnapshot() {
        runCatching {
            val clients = gateway.clients(sessionManager.validAccessToken())
            saveCacheBestEffort("ClientsCache") { cache.save(clients, now().toEpochMilli()) }
        }
    }

    private suspend fun cachedOrThrow(original: Exception): ClientsLoad {
        val snapshot = cache.load() ?: throw original
        return ClientsLoad(snapshot.first, cachedAtEpochMs = snapshot.second)
    }
}
