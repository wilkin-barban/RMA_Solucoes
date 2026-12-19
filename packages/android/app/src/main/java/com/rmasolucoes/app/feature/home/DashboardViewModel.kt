package com.rmasolucoes.app.feature.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.BuildConfig
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.update.UpdateChecker
import com.rmasolucoes.app.core.update.UpdateOffer
import com.rmasolucoes.app.data.dashboard.DashboardData
import com.rmasolucoes.app.data.dashboard.DashboardRepository
import com.rmasolucoes.app.data.session.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class DashboardUiState(
    val isLoading: Boolean = true,
    val data: DashboardData? = null,
    /** When the visible data is the offline snapshot: its fetch time label. */
    val cachedAtLabel: String? = null,
    val errorMessage: String? = null,
    val updateOffer: UpdateOffer? = null,
    val isSigningOut: Boolean = false,
)

/**
 * The Dashboard (Início): month totals per client from the server's own
 * summaries, the operational radar, the inbox unread count and the
 * non-blocking update card (§12). Loading is driven by the screen's
 * lifecycle, so returning from the inbox refreshes the bell badge.
 */
@HiltViewModel
class DashboardViewModel @Inject constructor(
    private val repository: DashboardRepository,
    private val updateChecker: UpdateChecker,
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val _uiState = MutableStateFlow(DashboardUiState())
    val uiState: StateFlow<DashboardUiState> = _uiState.asStateFlow()

    fun load() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = it.data == null, errorMessage = null) }
            try {
                val load = repository.load()
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        data = load.data,
                        cachedAtLabel = load.cachedAtEpochMs?.let { epoch ->
                            com.rmasolucoes.app.core.format.BrFormat.timeLabel(epoch)
                        },
                        errorMessage = null,
                    )
                }
            } catch (error: ApiException) {
                if (error.httpStatus == 401) {
                    sessionManager.logout()
                } else {
                    showError(error.userMessage)
                }
            } catch (error: NetworkException) {
                showError(error.userMessage)
            } catch (error: Exception) {
                showError(AuthErrorMessages.UNKNOWN)
            }
            // The update check is independent and silent: its failure or its
            // absence never touches the dashboard data above.
            val offer = runCatching {
                updateChecker.currentOffer(BuildConfig.APP_VERSION_CODE)
            }.getOrNull()
            _uiState.update { it.copy(updateOffer = offer) }
        }
    }

    private fun showError(message: String) {
        _uiState.update { current ->
            if (current.data != null) {
                // Data on screen already: keep it, the pull of a later load
                // will refresh it. No stacked error panels (§7 catalogue).
                current.copy(isLoading = false)
            } else {
                current.copy(isLoading = false, errorMessage = message)
            }
        }
    }

    fun dismissUpdate() {
        val offer = _uiState.value.updateOffer ?: return
        viewModelScope.launch {
            updateChecker.dismiss(offer.versionCode)
            _uiState.update { it.copy(updateOffer = null) }
        }
    }

    fun logout() {
        _uiState.update { it.copy(isSigningOut = true) }
        viewModelScope.launch {
            runCatching { repository.clearCache() }
            sessionManager.logout()
        }
    }
}
