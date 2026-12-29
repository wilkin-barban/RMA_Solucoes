package com.rmasolucoes.app.feature.clients

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.data.history.ClientTotals
import com.rmasolucoes.app.data.history.HistoryFilters
import com.rmasolucoes.app.data.history.HistoryRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * The «Acumulado do cliente» block of the client detail (Santa Clara
 * review, Fase 3, 29/12/2026): a read model over the client's history,
 * kept in its own ViewModel so the contracts module is untouched. A load
 * failure simply leaves the block out — the detail never fails over a
 * summary.
 */
@HiltViewModel
class ClientAccumulatedViewModel @Inject constructor(
    private val repository: HistoryRepository,
) : ViewModel() {

    private val _totals = MutableStateFlow<ClientTotals?>(null)
    val totals: StateFlow<ClientTotals?> = _totals.asStateFlow()

    private var loadedClientId: String? = null

    fun load(clientId: String) {
        if (loadedClientId == clientId) return
        loadedClientId = clientId
        viewModelScope.launch {
            runCatching { repository.load(HistoryFilters(clientId = clientId)) }
                .onSuccess { load ->
                    _totals.value = ClientTotals.summarize(load.rows)
                        .takeIf { it.closings > 0 }
                }
        }
    }
}
