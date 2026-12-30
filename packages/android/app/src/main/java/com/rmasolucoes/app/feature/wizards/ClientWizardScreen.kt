package com.rmasolucoes.app.feature.wizards

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.feature.clients.CnpjField
import com.rmasolucoes.app.feature.contracts.DateField
import com.rmasolucoes.app.feature.contracts.MoneyField
import com.rmasolucoes.app.feature.contracts.TimeField
import com.rmasolucoes.app.ui.components.AppAlertDialog
import com.rmasolucoes.app.ui.components.ClaraFilterChip

/**
 * «Novo cliente e contrato» (organization remediation, 21/12/2026): the
 * three steps of the web's Visão geral wizard — Dados do cliente,
 * Contrato, Vigência inicial — with the modules' own fields (the CNPJ
 * field of Clientes, the money/date/time fields of Contratos) and the
 * chain in [ClientWizardViewModel]. Concluding leaves the client born
 * with a contract and its first vigência, like on the web.
 */
@Composable
fun ClientWizardScreen(
    onClose: () -> Unit,
    onDone: () -> Unit,
    viewModel: ClientWizardViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()

    if (state.done) {
        WizardDoneScreen(
            title = "Novo cliente e contrato",
            message = "Cliente, contrato e vigência cadastrados com sucesso.",
            onDone = onDone,
        )
        return
    }

    WizardScaffold(
        title = "Novo cliente e contrato",
        stepLabels = listOf("Cliente", "Contrato", "Vigência inicial"),
        step = state.step,
        stepTitle = when (state.step) {
            1 -> "Dados do cliente"
            2 -> "Contrato"
            else -> "Vigência inicial"
        },
        busy = state.isBusy,
        onClose = onClose,
        onCancel = onClose,
        onBack = if (state.step > 1) viewModel::back else null,
        nextLabel = if (state.step == 3) "Concluir" else "Continuar ›",
        nextEnabled = true,
        onNext = viewModel::advance,
    ) {
        AppAlertDialog(alert = state.alert)
        if (state.createdClientId != null && state.createdClientName != null && state.step >= 2) {
            WizardInfoBanner(
                text = "Cliente «${state.createdClientName ?: ""}» já criado — " +
                    if (state.createdContractId != null) {
                        "e o contrato também. Falta só a vigência inicial."
                    } else {
                        "falta concluir o contrato e a vigência inicial."
                    },
            )
        }
        when (state.step) {
            1 -> ClientStep(state, viewModel)
            2 -> ContractStep(state, viewModel)
            else -> RateStep(state, viewModel)
        }
    }
}

@Composable
private fun ClientStep(state: ClientWizardUiState, viewModel: ClientWizardViewModel) {
    OutlinedTextField(
        value = state.name,
        onValueChange = viewModel::onNameChange,
        label = { Text("Nome do cliente") },
        isError = state.nameError != null,
        supportingText = state.nameError?.let { error -> { Text(error) } },
        singleLine = true,
        enabled = !state.isBusy,
        modifier = Modifier.fillMaxWidth(),
    )
    CnpjField(
        value = state.cnpj,
        onValueChange = viewModel::onCnpjChange,
        error = state.cnpjError,
        enabled = !state.isBusy,
    )
    Text(
        text = "Mesmo cadastro do painel web: nome e CNPJ.",
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    WizardInfoBanner(
        text = "Ao concluir os 3 passos, o cliente nasce com contrato e a primeira " +
            "vigência — igual ao assistente «Novo cliente e contrato» da web.",
    )
}

@Composable
private fun ContractStep(state: ClientWizardUiState, viewModel: ClientWizardViewModel) {
    val form = state.contractForm
    Text(text = "Tipo de contrato", style = MaterialTheme.typography.titleSmall)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        ClaraFilterChip(
            selected = form.contractType == ContractFormLogic.TYPE_VARIABLE,
            onClick = { viewModel.onContractTypeChange(ContractFormLogic.TYPE_VARIABLE) },
            label = "Variável",
            enabled = !state.isBusy,
        )
        ClaraFilterChip(
            selected = form.contractType == ContractFormLogic.TYPE_FIXED,
            onClick = { viewModel.onContractTypeChange(ContractFormLogic.TYPE_FIXED) },
            label = "Mensal fixo",
            enabled = !state.isBusy,
        )
    }
    if (form.contractType == ContractFormLogic.TYPE_FIXED) {
        MoneyField(
            label = "Mensalidade (R$)",
            value = form.monthlyFee,
            onValueChange = { viewModel.onMonthlyFeeChange(it) },
            error = form.errors.monthlyFee,
            enabled = !state.isBusy,
        )
    } else {
        Text(text = "Modalidade", style = MaterialTheme.typography.titleSmall)
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            ClaraFilterChip(
                selected = form.billingMode == ContractFormLogic.MODE_HOURLY,
                onClick = { viewModel.onBillingModeChange(ContractFormLogic.MODE_HOURLY) },
                label = "Por hora desde a primeira visita",
                enabled = !state.isBusy,
            )
            ClaraFilterChip(
                selected = form.billingMode == ContractFormLogic.MODE_RETAINER,
                onClick = { viewModel.onBillingModeChange(ContractFormLogic.MODE_RETAINER) },
                label = "Abono com visitas incluídas",
                enabled = !state.isBusy,
            )
        }
        if (form.billingMode == ContractFormLogic.MODE_RETAINER) {
            OutlinedTextField(
                value = form.includedVisits,
                onValueChange = { viewModel.onIncludedVisitsChange(it) },
                label = { Text("Visitas incluídas") },
                isError = form.errors.includedVisits != null,
                supportingText = form.errors.includedVisits?.let { error -> { Text(error) } },
                singleLine = true,
                enabled = !state.isBusy,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                modifier = Modifier.fillMaxWidth(),
            )
            MoneyField(
                label = "Abono mensal (R$)",
                value = form.retainer,
                onValueChange = { viewModel.onRetainerChange(it) },
                error = form.errors.retainer,
                enabled = !state.isBusy,
            )
        }
    }
    OutlinedTextField(
        value = form.paymentTermDays,
        onValueChange = { viewModel.onPaymentTermDaysChange(it) },
        label = { Text("Prazo de pagamento (dias)") },
        isError = form.errors.paymentTermDays != null,
        supportingText = form.errors.paymentTermDays?.let { error -> { Text(error) } },
        singleLine = true,
        enabled = !state.isBusy,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        modifier = Modifier.fillMaxWidth(),
    )
    Text(
        text = "Um contrato novo não altera nenhum contrato existente; cada cliente " +
            "pode ter um contrato por modalidade comercial.",
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

@Composable
private fun RateStep(state: ClientWizardUiState, viewModel: ClientWizardViewModel) {
    val form = state.rateForm
    // Same validation summary as the standalone vigência form: a window,
    // and only when the wizard's own alert is not already showing one.
    AppAlertDialog(
        alert = form.error?.takeIf { state.alert == null }?.let { error ->
            AlertContent(title = "Confira os dados", body = error, detail = null)
        },
    )
    DateField(
        label = "Vigente desde",
        value = form.effectiveFrom,
        onValueChange = { viewModel.onRateFromChange(it) },
        enabled = !state.isBusy,
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .toggleable(
                value = form.hasEndDate,
                role = Role.Checkbox,
                enabled = !state.isBusy,
                onValueChange = { viewModel.onRateHasEndDateChange(it) },
            )
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Checkbox(checked = form.hasEndDate, onCheckedChange = null, enabled = !state.isBusy)
        Text(text = "Tem data final (Válida até)", style = MaterialTheme.typography.bodyLarge)
    }
    if (form.hasEndDate) {
        DateField(
            label = "Válida até",
            value = form.effectiveTo,
            onValueChange = { viewModel.onRateToChange(it) },
            enabled = !state.isBusy,
        )
    }
    MoneyField(
        label = "Normal (R$/h)",
        value = form.normal,
        onValueChange = { viewModel.onRateNormalChange(it) },
        error = null,
        enabled = !state.isBusy,
    )
    MoneyField(
        label = "Extra (R$/h)",
        value = form.extra,
        onValueChange = { viewModel.onRateExtraChange(it) },
        error = null,
        enabled = !state.isBusy,
    )
    MoneyField(
        label = "Especial (R$/h)",
        value = form.special,
        onValueChange = { viewModel.onRateSpecialChange(it) },
        error = null,
        enabled = !state.isBusy,
    )
    TimeField(
        label = "Início normal",
        value = form.normalStart,
        onValueChange = { viewModel.onRateNormalStartChange(it) },
        enabled = !state.isBusy,
    )
    TimeField(
        label = "Fim normal",
        value = form.normalEnd,
        onValueChange = { viewModel.onRateNormalEndChange(it) },
        enabled = !state.isBusy,
    )
    TimeField(
        label = "Fim extra",
        value = form.extraEnd,
        onValueChange = { viewModel.onRateExtraEndChange(it) },
        enabled = !state.isBusy,
    )
    OutlinedTextField(
        value = form.lunchMinutes,
        onValueChange = { viewModel.onRateLunchChange(it) },
        label = { Text("Almoço (min)") },
        singleLine = true,
        enabled = !state.isBusy,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        modifier = Modifier.fillMaxWidth(),
    )
    OutlinedTextField(
        value = form.dinnerMinutes,
        onValueChange = { viewModel.onRateDinnerChange(it) },
        label = { Text("Janta (min)") },
        singleLine = true,
        enabled = !state.isBusy,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        modifier = Modifier.fillMaxWidth(),
    )
    Text(
        text = "Ao salvar uma vigência nova, a vigência anterior em aberto é encerrada " +
            "automaticamente no dia anterior ao novo início.",
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

/** The wizards' quiet indigo note (the mockups' information band). */
@Composable
internal fun WizardInfoBanner(text: String) {
    Card(
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f),
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
        )
    }
}

/** A wizard's closing screen: what was done, and the way back. */
@Composable
internal fun WizardDoneScreen(title: String, message: String, onDone: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.background)
            .padding(horizontal = 20.dp, vertical = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(text = title, style = MaterialTheme.typography.headlineSmall)
        Card(
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(
                containerColor = MaterialTheme.colorScheme.primaryContainer,
            ),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                text = message,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(16.dp),
            )
        }
        Spacer(Modifier.height(4.dp))
        androidx.compose.material3.Button(
            onClick = onDone,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Concluir")
        }
    }
}
