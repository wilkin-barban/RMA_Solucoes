package com.rmasolucoes.app.feature.wizards

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.font.FontWeight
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
import com.rmasolucoes.app.feature.entries.FutureVisitDialog
import com.rmasolucoes.app.feature.entries.LongVisitDialog
import com.rmasolucoes.app.ui.components.ContextChips
import com.rmasolucoes.app.ui.components.MonthNavRow
import com.rmasolucoes.app.ui.theme.ClaraIndigo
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
    initialContractId: String? = null,
    initialMonth: String? = null,
    viewModel: EntriesViewModel = hiltViewModel(),
    rateViewModel: ContractRateViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    var step by rememberSaveable { mutableIntStateOf(1) }

    LaunchedEffect(Unit) { viewModel.load() }
    // A preselection (the notice centre's deep-link shape) lands exactly
    // like the operator had tapped the chips by hand.
    LaunchedEffect(initialContractId, initialMonth) {
        viewModel.applyDeepLink(initialContractId, initialMonth)
    }

    // Opened from Lançamentos on a closed month (remediation round 2,
    // 22/12/2026 — the approved mockup): the deep link lands on that month,
    // and once its data confirms it is closed, the wizard keeps it on
    // screen as ineligible and preselects the next month. The entry can
    // only ever be created in an open month — the server keeps refusing
    // writes into a closed one, exactly as before.
    var closedMonthKey by rememberSaveable { mutableStateOf<String?>(null) }
    var closedMonthState by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(state.month, state.monthData) {
        if (closedMonthKey == null && initialMonth != null && state.month == initialMonth &&
            state.monthData != null && state.monthClosed
        ) {
            closedMonthKey = initialMonth
            closedMonthState = state.monthData?.closingState
            viewModel.shiftMonth(1)
        }
    }
    // Choosing another contract leaves the closed-month context behind:
    // the plain month row returns, and the closed-month banner still
    // guards whichever month is on screen.
    LaunchedEffect(state.selectedContractId) {
        if (closedMonthKey != null && initialContractId != null &&
            state.selectedContractId != initialContractId
        ) {
            closedMonthKey = null
            closedMonthState = null
        }
    }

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
            1 -> if (closedMonthKey != null) "Para quem é o lançamento?" else "Escolha o cliente e o contrato"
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
            1 -> EntryWizardStep1(
                state = state,
                viewModel = viewModel,
                vigenteDesde = vigenteDesde,
                onOpenClientWizard = onOpenClientWizard,
                closedMonthKey = closedMonthKey,
                closedMonthState = closedMonthState,
                onSelectOpenMonth = { target ->
                    val delta = monthKeyDelta(state.month, target)
                    if (delta != 0L) viewModel.shiftMonth(delta)
                },
            )
            2 -> EntryVisitFields(state, viewModel)
            else -> EntryEquipmentsPreview(state, viewModel, formAlertAsDialog = true)
        }
    }

    LongVisitDialog(state, viewModel)
    FutureVisitDialog(state, viewModel)
}

@Composable
private fun EntryWizardStep1(
    state: com.rmasolucoes.app.feature.entries.EntriesUiState,
    viewModel: EntriesViewModel,
    vigenteDesde: String?,
    onOpenClientWizard: () -> Unit,
    closedMonthKey: String? = null,
    closedMonthState: String? = null,
    onSelectOpenMonth: (String) -> Unit = {},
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
        itemKey = { it.client.id },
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
            itemKey = { it.id },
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

    if (closedMonthKey != null) {
        WizardMonthChoices(
            closedMonthKey = closedMonthKey,
            closedStateLabel = EntryFormLogic.closingStateLabel(closedMonthState),
            selectedMonth = state.month,
            onSelectMonth = onSelectOpenMonth,
        )
    } else {
        MonthNavRow(
            monthLabel = BrFormat.monthLabel(state.month),
            onPrevious = { viewModel.shiftMonth(-1) },
            onNext = { viewModel.shiftMonth(1) },
        )
    }

    if (state.readOnlyOffline) {
        WizardInfoBanner(
            "Sem conexão — mostrando os dados de ${state.cachedAtLabel}. " +
                "As alterações ficam disponíveis quando a conexão voltar.",
        )
    }
    if (state.monthClosed && closedMonthKey == null) {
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

/** Whole months between two «yyyy-MM» keys, for the closed-month choices. */
private fun monthKeyDelta(from: String, to: String): Long {
    fun index(key: String) = key.split("-").let { it[0].toInt() * 12 + it[1].toInt() }
    return (index(to) - index(from)).toLong()
}

/**
 * The month step as the approved mockup draws it when the wizard was
 * opened on a closed month: that month as a disabled card with its
 * closing state, the open months after it as selectable cards (the next
 * one preselected), and the explanation of where the entry will land.
 */
@Composable
private fun WizardMonthChoices(
    closedMonthKey: String,
    closedStateLabel: String?,
    selectedMonth: String,
    onSelectMonth: (String) -> Unit,
) {
    Text(
        text = "Mês",
        style = MaterialTheme.typography.labelLarge,
        fontWeight = FontWeight.SemiBold,
    )
    Spacer(Modifier.height(6.dp))
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        WizardMonthCard(
            monthKey = closedMonthKey,
            pillText = "Fechado" + (closedStateLabel?.let { " · $it" } ?: ""),
            selected = false,
            enabled = false,
            onClick = {},
        )
        listOf(1L, 2L).forEach { offset ->
            val month = EntryFormLogic.shiftMonth(closedMonthKey, offset)
            WizardMonthCard(
                monthKey = month,
                pillText = if (month == selectedMonth) "Selecionado" else null,
                selected = month == selectedMonth,
                enabled = true,
                onClick = { onSelectMonth(month) },
            )
        }
    }
    Spacer(Modifier.height(4.dp))
    Text(
        text = "${BrFormat.monthLabel(closedMonthKey).replaceFirstChar { it.uppercase() }} está fechado para este contrato " +
            "e não aceita lançamentos novos. O lançamento será criado em ${BrFormat.monthLabel(selectedMonth)}; " +
            "você pode tocar em outro mês aberto para trocar.",
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

@Composable
private fun WizardMonthCard(
    monthKey: String,
    pillText: String?,
    selected: Boolean,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    Card(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(
            containerColor = if (enabled) {
                MaterialTheme.colorScheme.surface
            } else {
                MaterialTheme.colorScheme.surfaceVariant
            },
        ),
        border = if (selected) BorderStroke(1.5.dp, ClaraIndigo) else null,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = BrFormat.monthLabel(monthKey),
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.SemiBold,
                color = if (enabled) {
                    MaterialTheme.colorScheme.onSurface
                } else {
                    MaterialTheme.colorScheme.onSurfaceVariant
                },
                modifier = Modifier.weight(1f),
            )
            if (pillText != null) {
                Surface(
                    shape = RoundedCornerShape(50),
                    color = if (selected) {
                        MaterialTheme.colorScheme.primaryContainer
                    } else {
                        MaterialTheme.colorScheme.surfaceVariant
                    },
                ) {
                    Text(
                        text = pillText,
                        style = MaterialTheme.typography.labelMedium,
                        color = if (selected) {
                            MaterialTheme.colorScheme.onPrimaryContainer
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        },
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
        }
    }
}
