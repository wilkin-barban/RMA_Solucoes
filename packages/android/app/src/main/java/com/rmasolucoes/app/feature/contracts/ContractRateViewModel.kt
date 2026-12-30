package com.rmasolucoes.app.feature.contracts

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.data.contracts.ContractsRepository
import com.rmasolucoes.app.data.contracts.RateFormLogic
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * The current vigência's start for the single-contract band
 * (organization remediation, 21/12/2026): Lançamentos and Fechamento ask
 * this small model for the «vigente desde» of the one contract on
 * screen, so their own ViewModels — and their tests — stay untouched.
 * A failed read simply leaves the band without a date; the band is
 * information, never a gate.
 */
@HiltViewModel
class ContractRateViewModel @Inject constructor(
    private val repository: ContractsRepository,
) : ViewModel() {

    private val _vigenteDesde = MutableStateFlow<String?>(null)

    /** The covering vigência's ISO start date for the loaded pair, when any. */
    val vigenteDesde: StateFlow<String?> = _vigenteDesde.asStateFlow()

    private var loadedKey: String? = null
    private var loadJob: Job? = null
    private var requestGeneration = 0

    fun load(contractId: String?, month: String) {
        if (contractId == null) {
            requestGeneration++
            loadJob?.cancel()
            loadJob = null
            loadedKey = null
            _vigenteDesde.value = null
            return
        }
        val key = "$contractId@$month"
        if (key == loadedKey) return
        val generation = ++requestGeneration
        loadJob?.cancel()
        loadJob = viewModelScope.launch {
            val start = try {
                Result.success(RateFormLogic.rateCoveringMonth(repository.rates(contractId), month)?.effectiveFrom)
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                Result.failure(error)
            }
            if (generation != requestGeneration) return@launch
            start.onSuccess { value ->
                loadedKey = key
                _vigenteDesde.value = value
            }.onFailure {
                // A transient read failure is not remembered: the band
                // stays blank and the next load for this pair retries.
                loadedKey = null
                _vigenteDesde.value = null
            }
        }
    }
}
