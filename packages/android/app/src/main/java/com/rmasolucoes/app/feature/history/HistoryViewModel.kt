package com.rmasolucoes.app.feature.history

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.HistoryRowDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.data.closings.ClosingsRepository
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.data.entries.ClientContext
import com.rmasolucoes.app.data.history.HistoryFilters
import com.rmasolucoes.app.data.history.HistoryLogic
import com.rmasolucoes.app.data.history.HistoryRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** A downloaded closing PDF waiting for the share sheet, with its file name parts. */
data class HistoryPdfShare(
    val bytes: ByteArray,
    val month: String,
    val clientName: String,
)

data class HistoryUiState(
    val isLoading: Boolean = true,
    val errorMessage: String? = null,
    val rows: List<HistoryRowDto> = emptyList(),
    /** When the visible rows are the offline snapshot: its fetch time label. */
    val cachedAtLabel: String? = null,
    val filters: HistoryFilters = HistoryFilters(),
    /** The name behind the hidden client filter («Histórico do cliente»). */
    val clientFilterLabel: String? = null,
    val contexts: List<ClientContext> = emptyList(),
    /** Vigências per contract, so the filter and the cards name each contract with the one
     *  label instead of an opaque id fragment (Santa Clara review, 29/12/2026). */
    val ratesByContract: Map<String, List<RateDto>> = emptyMap(),
    val pdfToShare: HistoryPdfShare? = null,
    val summaryToShare: String? = null,
    val isSharingPdf: Boolean = false,
    /** One-shot outcome of a failed share action, shown once. */
    val shareError: AlertContent? = null,
) {
    /** The web form's rule: a malformed year is named and never reaches the API. */
    val yearError: String? get() = HistoryLogic.yearError(filters.year)

    /** A list read from the offline snapshot is read-only, like the rest of the app. */
    val isWritable: Boolean get() = cachedAtLabel == null

    /** The contracts the contract filter offers: the filtered client's, or all. */
    val contractOptions: List<Pair<String, String>>
        get() = contexts
            .filter { filters.clientId == null || it.client.id == filters.clientId }
            .flatMap { context ->
                context.contracts.map { contract ->
                    contract.id to "${context.client.name} · ${ContractFormLogic.contractLabel(contract, ratesByContract[contract.id] ?: emptyList())}"
                }
            }

    /** The one label of a row's contract, when the contexts know it; null otherwise. */
    fun contractLabelFor(contractId: String): String? =
        contexts.asSequence()
            .flatMap { it.contracts.asSequence() }
            .firstOrNull { it.id == contractId }
            ?.let { ContractFormLogic.contractLabel(it, ratesByContract[it.id] ?: emptyList()) }
}

/**
 * Histórico (Fase 2, increment 3): the web panel's archive of closed
 * months — every non-DRAFT closing, with the web's own filters answered
 * by the server and the web's competence-descending order (D4). The row actions are
 * the web's: «Abrir mês» hands the month to Fechamento (where paying and
 * reopening live), the internal PDF is the server's own file shared
 * through the system sheet, and the WhatsApp summary is the web's text.
 */
@HiltViewModel
class HistoryViewModel @Inject constructor(
    private val repository: HistoryRepository,
    private val closingsRepository: ClosingsRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(HistoryUiState())
    val uiState: StateFlow<HistoryUiState> = _uiState.asStateFlow()

    private var textReloadJob: Job? = null
    private var reloadJob: Job? = null
    private var reloadGeneration = 0

    init {
        loadContexts()
        reload()
    }

    fun load() {
        loadContexts()
        reload()
    }

    private fun loadContexts() {
        viewModelScope.launch {
            runCatching { repository.contexts() }.onSuccess { contexts ->
                _uiState.update { it.copy(contexts = contexts) }
                // The labels need the vigências; a rates failure only degrades the labels
                // back to the creation month, never the list itself.
                runCatching {
                    repository.ratesByContract(contexts.flatMap { context -> context.contracts.map { it.id } })
                }.onSuccess { rates ->
                    _uiState.update { it.copy(ratesByContract = rates) }
                }
            }
        }
    }

    fun onClientTextChange(text: String) {
        // Typing a name drops the hidden client filter, like the web form.
        _uiState.update {
            it.copy(
                filters = it.filters.copy(client = text, clientId = null, contractId = null),
                clientFilterLabel = null,
            )
        }
        scheduleTextReload()
    }

    fun onYearChange(year: String) {
        _uiState.update { it.copy(filters = it.filters.copy(year = year.filter { char -> char.isDigit() }.take(4))) }
        scheduleTextReload()
    }

    fun onMonthChange(month: String) {
        _uiState.update { it.copy(filters = it.filters.copy(month = month)) }
        reload()
    }

    fun onContractTypeChange(contractType: String) {
        _uiState.update { it.copy(filters = it.filters.copy(contractType = contractType)) }
        reload()
    }

    fun onPaymentStatusChange(paymentStatus: String) {
        _uiState.update { it.copy(filters = it.filters.copy(paymentStatus = paymentStatus)) }
        reload()
    }

    fun onContractChange(contractId: String?) {
        _uiState.update { it.copy(filters = it.filters.copy(contractId = contractId)) }
        reload()
    }

    /** «Histórico do cliente»: the web resets every other filter for this one. */
    fun filterByClient(row: HistoryRowDto) {
        _uiState.update {
            it.copy(
                filters = HistoryFilters(clientId = row.clientId),
                clientFilterLabel = row.clientName,
            )
        }
        reload()
    }

    fun removeClientFilter() {
        _uiState.update {
            it.copy(
                filters = it.filters.copy(clientId = null, contractId = null),
                clientFilterLabel = null,
            )
        }
        reload()
    }

    fun clearFilters() {
        _uiState.update { it.copy(filters = HistoryFilters(), clientFilterLabel = null) }
        reload()
    }

    fun downloadPdf(row: HistoryRowDto) {
        if (_uiState.value.isSharingPdf || !row.internalPdfAvailable) return
        viewModelScope.launch {
            _uiState.update { it.copy(isSharingPdf = true, shareError = null) }
            try {
                val bytes = closingsRepository.pdfBytes(row.closingId)
                _uiState.update {
                    it.copy(
                        isSharingPdf = false,
                        pdfToShare = HistoryPdfShare(bytes, row.month, row.clientName),
                    )
                }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(
                        isSharingPdf = false,
                        shareError = AlertPresentation.fromMessage(
                            messageOf(error),
                            title = "Não foi possível baixar o PDF",
                        ),
                    )
                }
            }
        }
    }

    fun reportPdfShareFailure() {
        _uiState.update {
            it.copy(
                shareError = AlertPresentation.fromMessage(
                    "Não foi possível salvar ou compartilhar o PDF no aparelho.",
                    title = "Não foi possível compartilhar o PDF",
                ),
            )
        }
    }

    fun consumePdf() {
        _uiState.update { it.copy(pdfToShare = null) }
    }

    fun shareSummary(row: HistoryRowDto) {
        _uiState.update { it.copy(summaryToShare = HistoryLogic.whatsAppSummary(row)) }
    }

    fun consumeSummary() {
        _uiState.update { it.copy(summaryToShare = null) }
    }

    fun consumeShareError() {
        _uiState.update { it.copy(shareError = null) }
    }

    /** Free text reaches the server as the operator pauses, not per keystroke. */
    private fun scheduleTextReload() {
        textReloadJob?.cancel()
        textReloadJob = viewModelScope.launch {
            delay(TEXT_DEBOUNCE_MS)
            reload()
        }
    }

    private fun reload() {
        val filters = _uiState.value.filters
        reloadJob?.cancel()
        val generation = ++reloadGeneration
        if (HistoryLogic.yearError(filters.year) != null) {
            // The web names the year and does not call the API.
            _uiState.update {
                it.copy(
                    isLoading = false,
                    rows = emptyList(),
                    cachedAtLabel = null,
                    errorMessage = null,
                )
            }
            return
        }
        // A new filter starts a new answer: the previous rows and any
        // still-running request belong to the old selection.
        _uiState.update {
            it.copy(
                isLoading = true,
                rows = emptyList(),
                cachedAtLabel = null,
                errorMessage = null,
            )
        }
        reloadJob = viewModelScope.launch {
            try {
                val load = repository.load(filters)
                if (generation != reloadGeneration) return@launch
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        rows = load.rows,
                        cachedAtLabel = load.cachedAtEpochMs?.let { epoch -> BrFormat.timeLabel(epoch) },
                    )
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                if (generation != reloadGeneration) return@launch
                // The web clears the list on a failed load: keeping the
                // previous filter set's rows under the new selection
                // would dress one answer up as another.
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        rows = emptyList(),
                        cachedAtLabel = null,
                        errorMessage = messageOf(error),
                    )
                }
            }
        }
    }

    private fun messageOf(error: Exception): String = when (error) {
        is ApiException -> error.userMessage
        is NetworkException -> error.userMessage
        else -> AuthErrorMessages.UNKNOWN
    }

    private companion object {
        const val TEXT_DEBOUNCE_MS = 400L
    }
}
