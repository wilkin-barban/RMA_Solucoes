package com.rmasolucoes.app.feature.wizards

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.data.closings.ClosingLogic
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.feature.closings.ClosingDialogs
import com.rmasolucoes.app.feature.closings.ClosingFormContent
import com.rmasolucoes.app.feature.closings.ClosingsViewModel
import com.rmasolucoes.app.feature.contracts.ContractRateViewModel
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.components.AppAlertDialog
import com.rmasolucoes.app.ui.components.ContextChips
import com.rmasolucoes.app.ui.components.MonthNavRow
import com.rmasolucoes.app.ui.components.SingleContractBand

/**
 * «Fechamento assistido» (organization remediation, 21/12/2026): the
 * web's ClosingWizard, complete — Contrato e mês, Resumo do mês, and a
 * last step that executes the month's one next action (create the
 * draft, advance the transition, or register the payment), reusing the
 * Fechamento module's own ViewModel, its confirmation dialogs and its
 * forms: the wizard adds the guidance, the module keeps the rules —
 * including the billing block while the external invoice is below the
 * assessed total.
 */
@Composable
fun ClosingWizardScreen(
    onClose: () -> Unit,
    onDone: () -> Unit,
    viewModel: ClosingsViewModel = hiltViewModel(),
    rateViewModel: ContractRateViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    var step by rememberSaveable { mutableIntStateOf(1) }
    var doneMessage by rememberSaveable { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) { viewModel.load() }

    // An executed action lands its notice: the wizard shows it as its
    // closing word instead of dropping the operator back mid-flow.
    LaunchedEffect(state.notice) {
        val notice = state.notice ?: return@LaunchedEffect
        doneMessage = notice
        viewModel.consumeNotice()
    }

    val singleContract = state.selectedContext?.contracts?.singleOrNull()
    val vigenteDesde by rateViewModel.vigenteDesde.collectAsStateWithLifecycle()
    LaunchedEffect(singleContract?.id, state.month) {
        rateViewModel.load(singleContract?.id, state.month)
    }

    // The module's forms (invoice, payment, reopen) take the whole
    // screen, exactly as they do in Fechamento itself.
    if (state.form != null) {
        ClosingFormContent(state, viewModel)
        ClosingDialogs(state, viewModel)
        return
    }

    if (doneMessage != null) {
        WizardDoneScreen(
            title = "Fechamento assistido",
            message = doneMessage!!,
            onDone = onDone,
        )
        return
    }

    val data = state.monthData
    val closing = data?.closing
    val action = ClosingLogic.wizardNextAction(closing)
    val billingBlocked = ClosingLogic.wizardBillingBlocked(closing)

    WizardScaffold(
        title = "Fechamento assistido",
        stepLabels = listOf("Contrato e mês", "Resumo do mês", "Próxima ação"),
        step = step,
        stepTitle = when (step) {
            1 -> "Escolha o contrato e o mês"
            2 -> "Resumo do mês"
            else -> "Próxima ação disponível"
        },
        busy = false,
        onClose = onClose,
        onCancel = onClose,
        onBack = if (step > 1) ({ step -= 1 }) else null,
        nextLabel = when {
            step < 3 -> "Continuar ›"
            action == ClosingLogic.WizardNextAction.CREATE_DRAFT -> "Criar rascunho"
            action == ClosingLogic.WizardNextAction.TRANSITION ->
                ClosingLogic.transitionLabel(closing?.state) ?: "Continuar"
            action == ClosingLogic.WizardNextAction.REGISTER_PAYMENT -> "Registrar pagamento"
            else -> "Concluir"
        },
        nextEnabled = when (step) {
            1 -> data != null && state.selectedContractId != null
            2 -> data != null
            // REGISTER_PAYMENT also closes when there is no invoice to
            // pay against or the invoice fell below the total (H-03/H-05):
            // canRegisterPayment carries both gates.
            else -> action != ClosingLogic.WizardNextAction.NONE && !billingBlocked &&
                (action != ClosingLogic.WizardNextAction.REGISTER_PAYMENT ||
                    ClosingLogic.canRegisterPayment(closing)) &&
                !state.readOnlyOffline
        },
        onNext = {
            when (step) {
                1 -> step = 2
                2 -> step = 3
                else -> when (action) {
                    ClosingLogic.WizardNextAction.CREATE_DRAFT -> viewModel.requestCreate()
                    ClosingLogic.WizardNextAction.TRANSITION -> viewModel.requestTransition()
                    ClosingLogic.WizardNextAction.REGISTER_PAYMENT -> viewModel.openPaymentForm()
                    ClosingLogic.WizardNextAction.NONE -> Unit
                }
            }
        },
    ) {
        when (step) {
            1 -> ClosingWizardStep1(state, viewModel, vigenteDesde)
            2 -> ClosingWizardStep2(state)
            else -> ClosingWizardStep3(state, action, billingBlocked, viewModel::dismissActionAlert)
        }
    }

    ClosingDialogs(state, viewModel)
}

@Composable
private fun ClosingWizardStep1(
    state: com.rmasolucoes.app.feature.closings.ClosingsUiState,
    viewModel: ClosingsViewModel,
    vigenteDesde: String?,
) {
    if (state.contexts.isEmpty()) {
        Text(
            text = if (state.isLoading) {
                "Carregando os clientes…"
            } else {
                "Nenhum cliente com contrato foi encontrado."
            },
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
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
    state.selectedContext?.let { context ->
        if (context.contracts.size > 1) {
            ContextChips(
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
        } else {
            context.contracts.singleOrNull()?.let { contract ->
                SingleContractBand(
                    contractTypeLabel = ContractFormLogic.contractTypeLabel(contract),
                    vigenteDesdeLabel = vigenteDesde?.let { EntryFormLogic.formatDateBr(it) },
                )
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
                "As ações do fechamento ficam disponíveis quando a conexão voltar.",
        )
    }
}

@Composable
private fun ClosingWizardStep2(state: com.rmasolucoes.app.feature.closings.ClosingsUiState) {
    val data = state.monthData
    if (data == null) {
        Text(
            text = "Carregando o resumo…",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        return
    }
    Text(
        text = "${data.clientName} · ${BrFormat.monthLabel(state.month)}",
        style = MaterialTheme.typography.bodyLarge,
        fontWeight = FontWeight.SemiBold,
    )
    Text(
        text = "Situação: ${ClosingLogic.stateLabel(data.closing?.state)}",
        style = MaterialTheme.typography.bodyMedium,
    )
    SummaryLine("Normal", EntryFormLogic.durationLabel(data.normalMinutes))
    SummaryLine("Extra", EntryFormLogic.durationLabel(data.extraMinutes))
    SummaryLine("Especial", EntryFormLogic.durationLabel(data.specialMinutes))
    SummaryLine("Visitas", data.visitsCount.toString())
    SummaryLine("Total", BrFormat.brl(data.totalCents))
}

@Composable
private fun SummaryLine(label: String, value: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 2.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun ClosingWizardStep3(
    state: com.rmasolucoes.app.feature.closings.ClosingsUiState,
    action: ClosingLogic.WizardNextAction,
    billingBlocked: Boolean,
    onDismissActionAlert: () -> Unit,
) {
    val closing = state.monthData?.closing
    Text(
        text = if (closing == null) {
            "Ainda não existe fechamento para este mês."
        } else {
            "Situação atual: ${ClosingLogic.stateLabel(closing.state)}."
        },
        style = MaterialTheme.typography.bodyMedium,
    )
    when (action) {
        ClosingLogic.WizardNextAction.CREATE_DRAFT -> Text(
            text = "Próxima ação: criar o rascunho. Ele nasce acompanhando os " +
                "lançamentos até o envio para conferência.",
            style = MaterialTheme.typography.bodyMedium,
        )
        ClosingLogic.WizardNextAction.TRANSITION -> Text(
            text = "Próxima ação: ${ClosingLogic.transitionLabel(closing?.state)}.",
            style = MaterialTheme.typography.bodyMedium,
        )
        ClosingLogic.WizardNextAction.REGISTER_PAYMENT -> Text(
            text = "Próxima ação: registrar o pagamento deste fechamento.",
            style = MaterialTheme.typography.bodyMedium,
        )
        ClosingLogic.WizardNextAction.NONE -> Text(
            text = if (closing?.state == "PAID") {
                "Este fechamento já foi pago."
            } else {
                "Não há ação disponível para esta situação."
            },
            style = MaterialTheme.typography.bodyMedium,
        )
    }
    if (billingBlocked) {
        if (closing?.invoiceNumber == null) {
            // No invoice at all (H-02): there is no difference panel to
            // show — the block has its own words.
            AppAlertCard(
                alert = AlertPresentation.fromMessage(
                    ClosingLogic.billingBlockReason(closing) ?: "",
                    title = "Falta a fatura externa",
                ),
            )
            Text(
                text = "Registre a fatura na tela de Fechamento para poder marcar como faturado.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            ClosingLogic.differenceText(closing)?.let { difference ->
                AppAlertCard(
                    alert = AlertPresentation.fromMessage(
                        difference,
                        title = "A fatura externa está abaixo do total apurado",
                    ),
                )
            }
            Text(
                text = "Corrija a fatura na tela de Fechamento para poder marcar como faturado.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
    if (action == ClosingLogic.WizardNextAction.REGISTER_PAYMENT) {
        when {
            // A legacy BILLED without an invoice (H-05): step 3 shows the
            // module's blocked text instead of opening a form the server
            // would refuse with invoice_required.
            ClosingLogic.wizardPaymentBlocked(closing) -> AppAlertCard(
                alert = AlertPresentation.fromMessage(
                    ClosingLogic.PAYMENT_NEEDS_INVOICE_TEXT,
                    title = "Falta a fatura externa",
                ),
            )
            ClosingLogic.paymentBlocked(closing) -> AppAlertCard(
                alert = AlertPresentation.fromMessage(
                    ClosingLogic.PAYMENT_BLOCKED_TEXT,
                    title = "Pagamento bloqueado",
                ),
            )
        }
    }
    AppAlertDialog(alert = state.actionAlert, onDismiss = onDismissActionAlert)
}
