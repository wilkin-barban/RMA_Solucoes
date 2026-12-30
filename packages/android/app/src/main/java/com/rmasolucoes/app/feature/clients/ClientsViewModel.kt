package com.rmasolucoes.app.feature.clients

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.ClientAlerts
import com.rmasolucoes.app.core.network.ClientApiException
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.data.clients.ClientFormLogic
import com.rmasolucoes.app.data.clients.ClientsRepository
import com.rmasolucoes.app.data.dashboard.DashboardRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** The client form: creating (editingId null) or editing one client. */
data class ClientFormState(
    val editingId: String? = null,
    val name: String = "",
    /** The CNPJ as displayed: progressively masked while typing. */
    val cnpj: String = "",
    /** The stored CNPJ (normalized) when editing; null on create. */
    val storedCnpj: String? = null,
    /** Santa Clara D2: optional contact fields, plain text as typed. */
    val endereco: String = "",
    val whatsapp: String = "",
    val nameError: String? = null,
    val cnpjError: String? = null,
    val alert: AlertContent? = null,
    val isSaving: Boolean = false,
)

data class ClientsUiState(
    val isLoading: Boolean = true,
    val errorMessage: String? = null,
    val clients: List<ClientDto> = emptyList(),
    /** When the visible list is the offline snapshot: its fetch time label. */
    val cachedAtLabel: String? = null,
    val query: String = "",
    val form: ClientFormState? = null,
    /** The client whose move to the Lixeira waits for confirmation. */
    val pendingTrash: ClientDto? = null,
    val isTrashing: Boolean = false,
    /** One-shot outcome of the last action, shown once. */
    val notice: String? = null,
) {
    val visibleClients: List<ClientDto> get() = ClientFormLogic.filterClients(clients, query)

    /** A list read from the offline snapshot is read-only, like the rest of the app. */
    val isWritable: Boolean get() = cachedAtLabel == null
}

/**
 * Clientes (Fase 2, increment 1): the web panel's client management in the
 * app — list with search, create and edit with the server's own CNPJ rules,
 * and the soft delete to the Lixeira with its real refusals (a client with
 * contracts or equipments cannot go). After every accepted write the
 * Dashboard snapshot is refreshed too, so Início never keeps showing a
 * name the operator just changed.
 */
@HiltViewModel
class ClientsViewModel @Inject constructor(
    private val repository: ClientsRepository,
    private val dashboardRepository: DashboardRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ClientsUiState())
    val uiState: StateFlow<ClientsUiState> = _uiState.asStateFlow()

    init {
        load()
        viewModelScope.launch {
            repository.revision.drop(1).collect { load() }
        }
    }

    fun load() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = it.clients.isEmpty(), errorMessage = null) }
            try {
                val load = repository.load()
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        clients = load.clients,
                        cachedAtLabel = load.cachedAtEpochMs?.let { epoch -> BrFormat.timeLabel(epoch) },
                    )
                }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(isLoading = false, errorMessage = messageOf(error))
                }
            }
        }
    }

    fun onQueryChange(query: String) {
        _uiState.update { it.copy(query = query) }
    }

    fun openCreate() {
        if (!_uiState.value.isWritable) return
        _uiState.update { it.copy(form = ClientFormState(), notice = null) }
    }

    fun openEdit(client: ClientDto) {
        if (!_uiState.value.isWritable) return
        _uiState.update {
            it.copy(
                form = ClientFormState(
                    editingId = client.id,
                    name = client.name,
                    cnpj = client.cnpj?.let { cnpj -> ClientFormLogic.formatCnpj(cnpj) } ?: "",
                    storedCnpj = client.cnpj?.let { cnpj -> ClientFormLogic.normalizeCnpj(cnpj) },
                    endereco = client.endereco ?: "",
                    whatsapp = client.whatsapp ?: "",
                ),
                notice = null,
            )
        }
    }

    fun updateForm(name: String? = null, cnpj: String? = null, endereco: String? = null, whatsapp: String? = null) {
        _uiState.update { state ->
            val form = state.form ?: return@update state
            state.copy(
                form = form.copy(
                    name = name ?: form.name,
                    nameError = if (name != null) null else form.nameError,
                    cnpj = cnpj ?: form.cnpj,
                    cnpjError = if (cnpj != null) liveCnpjError(form, cnpj) else form.cnpjError,
                    endereco = endereco ?: form.endereco,
                    whatsapp = whatsapp ?: form.whatsapp,
                    alert = if (name != null || cnpj != null || endereco != null || whatsapp != null) null else form.alert,
                ),
            )
        }
    }

    fun cancelForm() {
        _uiState.update { it.copy(form = null) }
    }

    /**
     * The CNPJ field's live answer while the operator types, mirroring
     * the web form: an invalid number is named under the field right
     * away, an empty field stays silent until the save (creating
     * requires it), and the stored number being re-shown in an edit is
     * never an error.
     */
    private fun liveCnpjError(form: ClientFormState, masked: String): String? {
        val normalized = ClientFormLogic.normalizeCnpj(masked)
        return when {
            normalized.isEmpty() -> null
            form.editingId != null && normalized == form.storedCnpj -> null
            !ClientFormLogic.isValidCnpj(masked) -> INVALID_CNPJ_MESSAGE
            else -> null
        }
    }

    fun save() {
        val form = _uiState.value.form ?: return
        if (form.isSaving) return
        val name = form.name.trim()
        val cnpj = ClientFormLogic.normalizeCnpj(form.cnpj)
        val creating = form.editingId == null

        var nameError: String? = null
        var cnpjError: String? = null
        if (name.isEmpty()) nameError = "Informe o nome do cliente."
        if (creating) {
            if (cnpj.isEmpty()) {
                cnpjError = "Informe o CNPJ do cliente."
            } else if (!ClientFormLogic.isValidCnpj(form.cnpj)) {
                cnpjError = INVALID_CNPJ_MESSAGE
            }
        } else if (cnpj.isNotEmpty() && cnpj != form.storedCnpj && !ClientFormLogic.isValidCnpj(form.cnpj)) {
            cnpjError = INVALID_CNPJ_MESSAGE
        }
        if (nameError != null || cnpjError != null) {
            _uiState.update {
                it.copy(form = form.copy(nameError = nameError, cnpjError = cnpjError, alert = null))
            }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(form = form.copy(isSaving = true, alert = null)) }
            try {
                if (creating) {
                    repository.create(name, cnpj, form.endereco.trim().ifEmpty { null }, form.whatsapp.trim().ifEmpty { null })
                } else {
                    // An untouched (or emptied) CNPJ field keeps the stored
                    // number: the update omits it, like the server's COALESCE.
                    // The D2 contact fields always travel with their current
                    // text: an emptied one clears on the server.
                    val cnpjToSend = cnpj.takeIf { it.isNotEmpty() && it != form.storedCnpj }
                    repository.update(form.editingId, name, cnpjToSend, form.endereco.trim(), form.whatsapp.trim())
                }
                _uiState.update { it.copy(form = null, notice = "Cliente salvo.") }
                reloadAfterWrite()
            } catch (error: ClientApiException) {
                if (error.code == "cnpj_already_used") {
                    // The web wizard's reading: the conflict belongs to the field.
                    _uiState.update {
                        it.copy(
                            form = form.copy(
                                isSaving = false,
                                cnpjError = error.serverMessage?.takeIf { message -> message.isNotBlank() }
                                    ?: error.userMessage,
                                alert = null,
                            ),
                        )
                    }
                } else {
                    showFormAlert(ClientAlerts.alert(error.code, error.serverMessage))
                }
            } catch (error: NetworkException) {
                showFormAlert(AlertPresentation.fromMessage(error.userMessage))
            } catch (error: Exception) {
                showFormAlert(AlertPresentation.fromMessage(messageOf(error)))
            }
        }
    }

    fun requestTrash() {
        val form = _uiState.value.form ?: return
        val client = _uiState.value.clients.firstOrNull { it.id == form.editingId } ?: return
        _uiState.update { it.copy(pendingTrash = client) }
    }

    /**
     * The same move to the Lixeira, asked from the client's detail
     * header (organization remediation, 21/12/2026), where no edit form
     * needs to be open first.
     */
    fun requestTrashClient(client: ClientDto) {
        if (!_uiState.value.isWritable) return
        _uiState.update { it.copy(pendingTrash = client) }
    }

    fun cancelTrash() {
        _uiState.update { it.copy(pendingTrash = null) }
    }

    fun confirmTrash() {
        val client = _uiState.value.pendingTrash ?: return
        if (_uiState.value.isTrashing) return
        viewModelScope.launch {
            _uiState.update { it.copy(isTrashing = true) }
            try {
                repository.delete(client.id)
                _uiState.update {
                    it.copy(
                        pendingTrash = null,
                        isTrashing = false,
                        form = null,
                        notice = "Cliente enviado para a Lixeira.",
                    )
                }
                reloadAfterWrite()
            } catch (error: ClientApiException) {
                _uiState.update { it.copy(pendingTrash = null, isTrashing = false) }
                showFormAlert(ClientAlerts.alert(error.code, error.serverMessage))
            } catch (error: NetworkException) {
                _uiState.update { it.copy(pendingTrash = null, isTrashing = false) }
                showFormAlert(AlertPresentation.fromMessage(error.userMessage))
            } catch (error: Exception) {
                _uiState.update { it.copy(pendingTrash = null, isTrashing = false) }
                showFormAlert(AlertPresentation.fromMessage(messageOf(error)))
            }
        }
    }

    fun consumeNotice() {
        _uiState.update { it.copy(notice = null) }
    }

    private fun showFormAlert(alert: AlertContent) {
        _uiState.update { state ->
            val form = state.form ?: return@update state
            state.copy(form = form.copy(isSaving = false, alert = alert))
        }
    }

    /** Re-read the list and refresh the Dashboard snapshot (best effort). */
    private suspend fun reloadAfterWrite() {
        runCatching { repository.load() }.onSuccess { load ->
            _uiState.update {
                it.copy(
                    clients = load.clients,
                    cachedAtLabel = load.cachedAtEpochMs?.let { epoch -> BrFormat.timeLabel(epoch) },
                )
            }
        }
        runCatching { dashboardRepository.load() }
    }

    private fun messageOf(error: Exception): String = when (error) {
        is ClientApiException -> error.userMessage
        is ApiException -> error.userMessage
        is NetworkException -> error.userMessage
        else -> AuthErrorMessages.UNKNOWN
    }

    private companion object {
        /** The web wizard's own sentence for a malformed CNPJ. */
        const val INVALID_CNPJ_MESSAGE =
            "Informe um CNPJ válido: 12 posições com dígitos ou letras " +
                "(ex.: 12.ABC.345/01DE-35) e os 2 dígitos verificadores numéricos corretos."
    }
}
