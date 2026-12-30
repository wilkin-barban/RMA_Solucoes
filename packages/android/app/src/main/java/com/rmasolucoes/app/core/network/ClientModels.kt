package com.rmasolucoes.app.core.network

import kotlinx.serialization.Serializable

/**
 * Wire models for Clientes management (Fase 2, increment 1), mirroring the
 * real backend contract in `packages/backend/src/routes/resources.js`:
 * creating a client requires a valid CNPJ (the server validates and
 * normalizes it), while an update may omit the CNPJ to keep the stored one
 * (`COALESCE` on the server). [ClientDto] itself already lives with the
 * Dashboard models — the server answers the same `{id, name, cnpj}` shape
 * on every client route.
 *
 * Serialization discipline (the Fase 1, increment 5 lesson): [name] has no
 * default, so it is always sent; [ClientUpdateDto.cnpj] is null — and with
 * `explicitNulls = false`, omitted — exactly when the operator did not
 * change it, which is what «keep the stored CNPJ» means on the wire.
 */
@Serializable
data class ClientInputDto(
    val name: String,
    val cnpj: String,
    // Santa Clara D2: optional contact fields; null is omitted on the wire
    // (explicitNulls = false), which the server reads as "not provided".
    val endereco: String? = null,
    val whatsapp: String? = null,
)

@Serializable
data class ClientUpdateDto(
    val name: String,
    val cnpj: String? = null,
    // D2: unlike the CNPJ, these are always sent by the form (the current text,
    // '' clears on the server); a null here still means "keep the stored value".
    val endereco: String? = null,
    val whatsapp: String? = null,
)

@Serializable
data class CnpjCheckDto(
    val cnpj: String,
)
