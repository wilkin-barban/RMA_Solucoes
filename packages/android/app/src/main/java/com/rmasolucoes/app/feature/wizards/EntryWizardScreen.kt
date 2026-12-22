package com.rmasolucoes.app.feature.wizards

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.feature.contracts.ContractRateViewModel
import com.rmasolucoes.app.feature.entries.EntriesViewModel
import com.rmasolucoes.app.feature.entries.EntryEquipmentsPreview
import com.rmasolucoes.app.feature.entries.EntryVisitFields
import com.rmasolucoes.app.feature.entries.LongVisitDialog
import com.rmasolucoes.app.ui.components.ContextChips
import com.rmasolucoes.app.ui.components.MonthNavRow
import com.rmasolucoes.app.ui.components.SingleContractBand

/**
 * «Novo lançamento» (organization remediation, 21/12/2026): the web's
 * EntryWizard in three steps — Cliente e contrato, Dados da visita,
 * Equipamentos e prévia — driving the Lançamentos module's own
 * ViewModel and form sections, so the draft, the server preview, the
 * vigência gate and the >12 h confirmation are the module's, unchanged.
 * A client with no contract (or no client at all) offers the jump to
 * the client wizard, like the web's step 1.
 */
@Composable
fun EntryWizardScreen(
    onClose: () -> Unit,
    onDone: () -> Unit,
    onOpenClientWizard: () -> Unit,
    viewModel: EntriesViewModel = hiltViewModel(),
    rateViewModel: ContractRateViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    var step by rememberSaveable { mutableIntStateOf(1) }

    LaunchedEffect(Unit) { viewModel.load() }

    // A saved entry closes the form and lands its notice: the wizard
    // has done its job and returns to the Dashboard.
    LaunchedEffect(state.notice) {
        if (state.notice != null) onDone()
    }
    // If the form vanished mid-wizard without a save (the context
    // changed under it), fall back to the context step.
    LaunchedEffect(state.form) {
        if (state.form == null && step > 1 && state.notice == null) step = 1
    }

    val singleContract = state.selectedContext?.contracts?.singleOrNull()
    val vigenteDesde by rateViewModel.vigenteDesde.collectAsStateWithLifecycle()
    LaunchedEffect(singleContract?.id, state.month) {
        rateViewModel.load(singleContract?.id, state.month)
    }

    val form = state.form
    WizardScaffold(
        title = "Novo lançamento",
        stepLabels = listOf("Cliente e contrato", "Dados da visita", "Equipamentos e prévia"),
        step = step,
        stepTitle = when (step) {
            1 -> "Escolha o cliente e o contrato"
            2 -> "Dados da visita"
            else -> "Equipamentos, observação e prévia"
        },
        busy = form?.isSaving == true,
        onClose = { viewModel.cancelForm(); onClose() },
        onCancel = { viewModel.cancelForm(); onClose() },
        onBack = if (step > 1) ({ step -= 1 }) else null,
        nextLabel = if (step == 3) "Salvar lançamento" else "Continuar ›",
        nextEnabled = when (step) {
            1 -> state.monthData != null && !state.monthClosed && !state.readOnlyOffline &&
                state.selectedContractId != null
            2 -> form != null
            else -> form != null
        },
        onNext = {
            when (step) {
                1 -> {
                    viewModel.startNew()
                    if (viewModel.uiState.value.form != null) step = 2
                }
                2 -> step = 3
                else -> viewModel.requestSave()
            }
        },
    ) {
        when (step) {
            1 -> EntryWizardStep1(state, viewModel, vigenteDesde, onOpenClientWizard)
            2 -> EntryVisitFields(state, viewModel)
            else -> EntryEquipmentsPreview(state, viewModel)
        }
    }

    LongVisitDialog(state, viewModel)
}

@Composable
private fun EntryWizardStep1(
    state: com.rmasolucoes.app.feature.entries.EntriesUiState,
    viewModel: EntriesViewModel,
    vigenteDesde: String?,
    onOpenClientWizard: () -> Unit,
) {
    if (state.contexts.isEmpty()) {
        Text(
            text = if (state.isLoading) {
                "Carregando os clientes…"
            } else {
                "Nenhum cliente cadastrado ainda. Cadastre o primeiro com o assistente " +
                    "de cliente e contrato."
            },
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (!state.isLoading) {
            Button(onClick = onOpenClientWizard, modifier = Modifier.fillMaxWidth()) {
                Text("Novo cliente e contrato")
            }
        }
        return
    }

    ContextChips(
        label = "Cliente",
        items = state.contexts,
        isSelected = { it.client.id == state.selectedClientId },
        onSelect = { viewModel.selectClient(it.client.id) },
        itemLabel = { it.client.name },
    )
    val context = state.selectedContext
    when {
        context == null -> Unit
        context.contracts.size > 1 -> ContextChips(
            label = "Contrato",
            items = context.contracts,
            isSelected = { it.id == state.selectedContractId },
            onSelect = { viewModel.selectContract(it.id) },
            itemLabel = { contract ->
                when {
                    contract.contractType == "FIXED_MONTHLY" -> "Mensal fixo"
                    contract.billingMode == "RETAINER_WITH_INCLUDED_VISITS" -> "Abono"
                    else -> "Por hora"
                } + if (contract.active) "" else " (inativo)"
            },
        )
        context.contracts.size == 1 -> SingleContractBand(
            contractTypeLabel = ContractFormLogic.contractTypeLabel(context.contracts.first()),
            vigenteDesdeLabel = vigenteDesde?.let { EntryFormLogic.formatDateBr(it) },
        )
        else -> {
            Text(
                text = "Este cliente ainda não tem contrato. Sem contrato não há " +
                    "lançamento: cadastre pelo assistente de cliente e contrato.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Button(onClick = onOpenClientWizard, modifier = Modifier.fillMaxWidth()) {
                Text("Novo cliente e contrato")
            }
        }
    }

    MonthNavRow(
        monthLabel = BrFormat.monthLabel(state.month),
        onPrevious = { viewModel.shiftMonth(-1) },
        onNext = { viewModel.shiftMonth(1) },
    )

    if (state.readOnlyOffline) {
        WizardInfoBanner(
            "Sem conexão — mostrando os dados de ${state.cachedAtLabel}. " +
                "As alterações ficam disponíveis quando a conexão voltar.",
        )
    }
    if (state.monthClosed) {
        WizardInfoBanner(
            "Este mês está fechado (${EntryFormLogic.closingStateLabel(state.monthData?.closingState) ?: "fechado"}) " +
                "e não permite alterar lançamentos.",
        )
    }
    if (state.errorMessage != null && state.monthData == null) {
        Card(
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                text = state.errorMessage!!,
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(14.dp),
            )
        }
    }
}
