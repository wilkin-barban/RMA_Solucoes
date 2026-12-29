package com.rmasolucoes.app.core.network

import okhttp3.MultipartBody
import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.HTTP
import retrofit2.http.Header
import retrofit2.http.Multipart
import retrofit2.http.POST
import retrofit2.http.PATCH
import retrofit2.http.PUT
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query
import retrofit2.http.QueryMap
import retrofit2.http.Streaming

/** The slice of the RMA API the app uses: auth, `me`, the Dashboard reads, Lançamentos, Peças and Fechamento. */
interface RmaApi {

    @POST("api/auth/login")
    suspend fun login(@Body body: LoginRequest): AuthResponseDto

    @POST("api/auth/login/mfa")
    suspend fun loginMfa(@Body body: MfaLoginRequest): AuthResponseDto

    @POST("api/auth/login/recovery")
    suspend fun loginRecovery(@Body body: RecoveryLoginRequest): AuthResponseDto

    @POST("api/auth/refresh")
    suspend fun refresh(@Body body: RefreshRequest): AuthResponseDto

    // Recuperación de senha (diseño cerrado, diciembre de 2026). Vía A:
    // clave de dispositivo con biometría — registro, lista, revocación
    // (con la senha actual en el cuerpo, de ahí el DELETE con body),
    // desafío de un solo uso y confirmación firmada. Vía B (pública):
    // e-mail + código MFA/de recuperación → token intermedio → reset.
    @POST("api/auth/device-keys")
    suspend fun registerDeviceKey(
        @Header("Authorization") authorization: String,
        @Body body: DeviceKeyRegisterRequest,
    ): DeviceKeyDto

    @GET("api/auth/device-keys")
    suspend fun deviceKeys(@Header("Authorization") authorization: String): DeviceKeysResponseDto

    @HTTP(method = "DELETE", path = "api/auth/device-keys/{id}", hasBody = true)
    suspend fun revokeDeviceKey(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
        @Body body: DeviceKeyRevokeRequest,
    ): AccountSuccessDto

    @POST("api/auth/device-reset/challenge")
    suspend fun deviceResetChallenge(
        @Header("Authorization") authorization: String,
        @Body body: DeviceChallengeRequest,
    ): DeviceChallengeDto

    @POST("api/auth/device-reset/confirm")
    suspend fun deviceResetConfirm(
        @Header("Authorization") authorization: String,
        @Body body: DeviceResetConfirmRequest,
    ): AuthResponseDto

    @POST("api/auth/password-reset/verify")
    suspend fun passwordResetVerify(@Body body: PasswordResetVerifyRequest): PasswordResetVerifyDto

    @POST("api/auth/password-reset")
    suspend fun passwordReset(@Body body: PasswordResetRequest): AuthResponseDto

    @POST("api/auth/logout")
    suspend fun logout(@Body body: LogoutRequest)

    @GET("api/auth/me")
    suspend fun me(@Header("Authorization") authorization: String): MeDto

    // Dashboard reads (Fase 1, increment 2). Money is always the server's:
    // the month summary is the same one the web panel reads.
    @GET("api/contracts")
    suspend fun contracts(@Header("Authorization") authorization: String): List<ContractDto>

    @GET("api/clients")
    suspend fun clients(@Header("Authorization") authorization: String): List<ClientDto>

    // Clientes management (Fase 2, increment 1): the same writes the web
    // panel makes — create (CNPJ required and validated by the server),
    // update (an omitted CNPJ keeps the stored one), the wizard's early
    // CNPJ check and the soft delete that sends the client to the Lixeira.
    @POST("api/clients")
    suspend fun createClient(
        @Header("Authorization") authorization: String,
        @Body body: ClientInputDto,
    ): ClientDto

    @PUT("api/clients/{id}")
    suspend fun updateClient(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
        @Body body: ClientUpdateDto,
    ): ClientDto

    @DELETE("api/clients/{id}")
    suspend fun deleteClient(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
    )

    @POST("api/clients/cnpj-check")
    suspend fun checkClientCnpj(
        @Header("Authorization") authorization: String,
        @Body body: CnpjCheckDto,
    )

    @GET("api/contracts/{id}/months/{month}/summary")
    suspend fun monthSummary(
        @Header("Authorization") authorization: String,
        @Path("id") contractId: String,
        @Path("month") month: String,
    ): MonthSummaryDto

    @GET("api/support/radar")
    suspend fun radar(@Header("Authorization") authorization: String): RadarDto

    @GET("api/inbox")
    suspend fun inbox(
        @Header("Authorization") authorization: String,
        @Query("limit") limit: Int,
        @Query("beforeId") beforeId: String? = null,
    ): InboxPageDto

    @POST("api/inbox/{id}/read")
    suspend fun markInboxRead(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
    ): InboxItemDto

    @POST("api/inbox/read-all")
    suspend fun markAllInboxRead(@Header("Authorization") authorization: String)

    // Minha Conta (Fase 1, increment 6): the account's live sessions by
    // application (Fase 0.2), the remote revoke — whose 409 answer is the
    // honest partial cut — and the real password change flow.
    @GET("api/auth/sessions")
    suspend fun sessions(@Header("Authorization") authorization: String): SessionsResponseDto

    @DELETE("api/auth/sessions/{id}")
    suspend fun revokeSession(
        @Header("Authorization") authorization: String,
        @Path("id") sessionId: String,
    ): AccountSuccessDto

    @PUT("api/auth/me/password")
    suspend fun changePassword(
        @Header("Authorization") authorization: String,
        @Body body: PasswordChangeRequest,
    ): AccountSuccessDto

    /** Public (Fase 0.4): the non-blocking update check needs no session. */
    @GET("api/app/latest-release")
    suspend fun latestRelease(): LatestReleaseDto

    // Lançamentos (Fase 1, increment 3). The list carries no amounts: each
    // row's value is the server's per-entry calculation, like the web panel.
    @GET("api/entries")
    suspend fun entries(
        @Header("Authorization") authorization: String,
        @Query("contractId") contractId: String,
        @Query("month") month: String,
    ): List<EntryDto>

    @GET("api/entries/{id}/calculation")
    suspend fun entryCalculation(
        @Header("Authorization") authorization: String,
        @Path("id") entryId: String,
    ): EntryCalculationDto

    @POST("api/entries/preview")
    suspend fun entryPreview(
        @Header("Authorization") authorization: String,
        @Body body: EntryInputDto,
    ): EntryCalculationDto

    @POST("api/entries")
    suspend fun createEntry(
        @Header("Authorization") authorization: String,
        @Body body: EntryInputDto,
    ): EntrySaveResultDto

    @PUT("api/entries/{id}")
    suspend fun updateEntry(
        @Header("Authorization") authorization: String,
        @Path("id") entryId: String,
        @Body body: EntryInputDto,
    ): EntrySaveResultDto

    @DELETE("api/entries/{id}")
    suspend fun deleteEntry(
        @Header("Authorization") authorization: String,
        @Path("id") entryId: String,
    )

    @GET("api/entries/{id}")
    suspend fun entry(
        @Header("Authorization") authorization: String,
        @Path("id") entryId: String,
    ): EntryDto

    // -- Anexos de lançamento (auditoria Android 2026-12, Fase 6): as imagens
    // que são a evidência da visita. O backend só aceita JPEG/PNG de até
    // 2 MB e congela altas e baixas com o mês (409 closing_closed).

    @Multipart
    @POST("api/entries/{id}/attachments")
    suspend fun uploadEntryAttachment(
        @Header("Authorization") authorization: String,
        @Path("id") entryId: String,
        @Part file: MultipartBody.Part,
    ): EntryAttachmentDto

    @Streaming
    @GET("api/entries/{id}/attachments/{attachmentId}")
    suspend fun entryAttachmentBytes(
        @Header("Authorization") authorization: String,
        @Path("id") entryId: String,
        @Path("attachmentId") attachmentId: String,
    ): ResponseBody

    @DELETE("api/entries/{id}/attachments/{attachmentId}")
    suspend fun deleteEntryAttachment(
        @Header("Authorization") authorization: String,
        @Path("id") entryId: String,
        @Path("attachmentId") attachmentId: String,
    )

    // -- Contratos, vigencias e equipamentos: gestao (Fase 2, incremento 2) --

    @GET("api/contracts")
    suspend fun contractsForClient(
        @Header("Authorization") authorization: String,
        @Query("clientId") clientId: String,
    ): List<ContractDto>

    @POST("api/contracts")
    suspend fun createContract(
        @Header("Authorization") authorization: String,
        @Body input: ContractInputDto,
    ): ContractDto

    @PUT("api/contracts/{id}")
    suspend fun updateContract(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
        @Body input: ContractUpdateDto,
    ): ContractDto

    @DELETE("api/contracts/{id}")
    suspend fun deleteContract(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
    )

    @GET("api/contracts/{id}/rates")
    suspend fun rates(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
    ): List<RateDto>

    @POST("api/contracts/{id}/rates")
    suspend fun createRate(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
        @Body input: RateInputDto,
    ): ResponseBody

    @PUT("api/contracts/{id}/rates/{rateId}")
    suspend fun updateRate(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
        @Path("rateId") rateId: String,
        @Body input: RateUpdateDto,
    ): RateDto

    @DELETE("api/contracts/{id}/rates/{rateId}")
    suspend fun deleteRate(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
        @Path("rateId") rateId: String,
    )

    @GET("api/equipments")
    suspend fun equipmentsWithUsage(
        @Header("Authorization") authorization: String,
        @Query("clientId") clientId: String,
    ): List<EquipmentListItemDto>

    @POST("api/equipments")
    suspend fun createEquipment(
        @Header("Authorization") authorization: String,
        @Body input: EquipmentInputDto,
    ): EquipmentListItemDto

    @PUT("api/equipments/{id}")
    suspend fun updateEquipment(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
        @Body input: EquipmentInputDto,
    ): EquipmentListItemDto

    @DELETE("api/equipments/{id}")
    suspend fun deleteEquipment(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
    )

    @GET("api/equipments")
    suspend fun equipments(
        @Header("Authorization") authorization: String,
        @Query("clientId") clientId: String,
    ): List<EquipmentDto>

    // Peças e fotos (Fase 1, increment 4). Parts belong to one entry; their
    // photos live per part and per side (BEFORE | AFTER) behind the same
    // session. The photo bytes themselves travel outside the JSON models.
    @GET("api/parts")
    suspend fun parts(
        @Header("Authorization") authorization: String,
        @Query("entryId") entryId: String,
    ): List<PartDto>

    @POST("api/parts")
    suspend fun createPart(
        @Header("Authorization") authorization: String,
        @Body body: PartInputDto,
    ): PartDto

    @PUT("api/parts/{id}")
    suspend fun updatePart(
        @Header("Authorization") authorization: String,
        @Path("id") partId: String,
        @Body body: PartUpdateDto,
    ): PartDto

    @DELETE("api/parts/{id}")
    suspend fun deletePart(
        @Header("Authorization") authorization: String,
        @Path("id") partId: String,
    )

    @GET("api/parts/{id}/photos")
    suspend fun partPhotos(
        @Header("Authorization") authorization: String,
        @Path("id") partId: String,
    ): List<PartPhotoDto>

    @Multipart
    @POST("api/parts/{id}/photos")
    suspend fun uploadPartPhoto(
        @Header("Authorization") authorization: String,
        @Path("id") partId: String,
        @Part file: MultipartBody.Part,
        @Part("kind") kind: okhttp3.RequestBody,
    ): PartPhotoDto

    @Streaming
    @GET("api/parts/{id}/photos/{photoId}")
    suspend fun partPhotoBytes(
        @Header("Authorization") authorization: String,
        @Path("id") partId: String,
        @Path("photoId") photoId: String,
    ): ResponseBody

    @DELETE("api/parts/{id}/photos/{photoId}")
    suspend fun deletePartPhoto(
        @Header("Authorization") authorization: String,
        @Path("id") partId: String,
        @Path("photoId") photoId: String,
    )

    // Fechamento (Fase 1, increment 5). The full month cycle against the
    // same endpoints the web panel uses: the closing of one contract+month,
    // its transitions, the external invoice, the validated payment, the
    // reopen and the server-generated PDF. PAID is never a transition: it
    // only happens through the payment endpoint.
    @GET("api/closings")
    suspend fun closings(
        @Header("Authorization") authorization: String,
        @Query("contractId") contractId: String,
        @Query("month") month: String,
    ): List<ClosingDto>

    @GET("api/closings/{id}")
    suspend fun closingDetail(
        @Header("Authorization") authorization: String,
        @Path("id") closingId: String,
    ): ClosingDetailDto

    @POST("api/closings")
    suspend fun createClosing(
        @Header("Authorization") authorization: String,
        @Body body: CreateClosingInputDto,
    ): CreateClosingResultDto

    @POST("api/closings/{id}/transition")
    suspend fun transitionClosing(
        @Header("Authorization") authorization: String,
        @Path("id") closingId: String,
        @Body body: TransitionInputDto,
    ): TransitionResultDto

    @PUT("api/closings/{id}/invoice")
    suspend fun registerInvoice(
        @Header("Authorization") authorization: String,
        @Path("id") closingId: String,
        @Body body: InvoiceInputDto,
    ): InvoiceResultDto

    @POST("api/closings/{id}/payment")
    suspend fun registerPayment(
        @Header("Authorization") authorization: String,
        @Path("id") closingId: String,
        @Body body: PaymentInputDto,
    ): PaymentResultDto

    @POST("api/closings/{id}/reopen")
    suspend fun reopenClosing(
        @Header("Authorization") authorization: String,
        @Path("id") closingId: String,
        @Body body: ReopenInputDto,
    ): TransitionResultDto

    @Streaming
    @GET("api/closings/{id}/pdf")
    suspend fun closingPdf(
        @Header("Authorization") authorization: String,
        @Path("id") closingId: String,
    ): ResponseBody

    // Historico (Fase 2, increment 3): the archive of non-DRAFT closings
    // behind the web panel's own server-side filters. The endpoint is
    // unpaginated and answers only the filters that are set, so the query
    // travels as a map built by HistoryLogic.
    @GET("api/history")
    suspend fun history(
        @Header("Authorization") authorization: String,
        @QueryMap query: Map<String, String>,
    ): List<HistoryRowDto>

    // Lixeira (Fase 2, increment 4): the trash lists, the audit trail,
    // the two restores and the definitive purge. The purge's server side
    // backs the database up before deleting anything; `kind` is one of
    // clients | contracts | all.
    @GET("api/trash")
    suspend fun trash(
        @Header("Authorization") authorization: String,
    ): TrashDto

    @GET("api/audit")
    suspend fun audit(
        @Header("Authorization") authorization: String,
        @Query("limit") limit: Int,
        @Query("offset") offset: Int,
    ): List<AuditEventDto>

    @POST("api/clients/{id}/restore")
    suspend fun restoreClient(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
    ): ClientDto

    @POST("api/contracts/{id}/restore")
    suspend fun restoreContract(
        @Header("Authorization") authorization: String,
        @Path("id") id: String,
    ): ContractDto

    @POST("api/trash/purge")
    suspend fun purgeTrash(
        @Header("Authorization") authorization: String,
        @Body body: PurgeInputDto,
    ): PurgeResultDto

    // Parâmetros — Feriados (Fase 2, increment 5): the global holiday
    // calendar the web panel manages in Parâmetros. The date is the row's
    // identity (it is never edited, only created and deleted), and the
    // PUT/PATCH writes echo the revision the operator read — a stale one
    // is refused with 409 `holiday_version_conflict` and nothing is
    // written. POST on an existing date updates name and scope (upsert).
    @GET("api/holidays")
    suspend fun holidays(@Header("Authorization") authorization: String): List<HolidayDto>

    @POST("api/holidays")
    suspend fun createHoliday(
        @Header("Authorization") authorization: String,
        @Body body: HolidayCreateDto,
    ): HolidayDto

    @PUT("api/holidays/{date}")
    suspend fun updateHoliday(
        @Header("Authorization") authorization: String,
        @Path("date") date: String,
        @Body body: HolidayUpdateDto,
    ): HolidayDto

    @PATCH("api/holidays/{date}")
    suspend fun setHolidayEnabled(
        @Header("Authorization") authorization: String,
        @Path("date") date: String,
        @Body body: HolidayEnabledDto,
    ): HolidayDto

    @DELETE("api/holidays/{date}")
    suspend fun deleteHoliday(
        @Header("Authorization") authorization: String,
        @Path("date") date: String,
    )

    // Minha Conta completa (Fase 2, increment 6): the profile save and
    // the whole 2FA management the web panel offers — setup, enable,
    // recovery-code regeneration with its confirmation, and disable.
    // Enable and disable revoke EVERY session server-side (this device
    // included); the regeneration only takes effect on confirmation.
    @PUT("api/auth/me")
    suspend fun updateProfile(
        @Header("Authorization") authorization: String,
        @Body body: ProfileUpdateDto,
    ): ProfileResultDto

    @POST("api/auth/mfa/setup")
    suspend fun mfaSetup(@Header("Authorization") authorization: String): MfaSetupDto

    @POST("api/auth/mfa/enable")
    suspend fun mfaEnable(
        @Header("Authorization") authorization: String,
        @Body body: MfaEnableRequestDto,
    ): MfaEnableResultDto

    @POST("api/auth/mfa/recovery-codes")
    suspend fun mfaRecoveryCodes(
        @Header("Authorization") authorization: String,
        @Body body: MfaProofDto,
    ): MfaRecoveryCodesResultDto

    @POST("api/auth/mfa/recovery-codes/confirm")
    suspend fun mfaRecoveryConfirm(
        @Header("Authorization") authorization: String,
        @Body body: MfaConfirmDto,
    ): AccountSuccessDto

    @POST("api/auth/mfa/disable")
    suspend fun mfaDisable(
        @Header("Authorization") authorization: String,
        @Body body: MfaProofDto,
    ): MfaDisableResultDto

    // Suporte — guia (Fase 2, increment 6, optional documental extra):
    // the same reviewed PDF the web panel downloads. Read-only; the
    // mascot and the AI chat stay web-only by Wilkin's decision.
    @Streaming
    @GET("api/support/guide")
    suspend fun supportGuide(@Header("Authorization") authorization: String): ResponseBody
}
