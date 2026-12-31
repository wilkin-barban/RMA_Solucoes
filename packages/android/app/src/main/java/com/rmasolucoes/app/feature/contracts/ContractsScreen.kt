package com.rmasolucoes.app.feature.contracts

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import com.rmasolucoes.app.ui.theme.ClaraSuccess
import com.rmasolucoes.app.ui.theme.ClaraSuccessContainer
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.EquipmentListItemDto
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.data.contracts.RateFormLogic
import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.ui.components.AppAlertDialog
import com.rmasolucoes.app.ui.components.CardActionButton
import com.rmasolucoes.app.ui.components.CardDangerActionButton
import com.rmasolucoes.app.ui.components.ClaraFilterChip
import java.time.LocalDate
/**
 * Contratos, vigências e equipamentos (Fase 2, increment 2) — since the
 * organization remediation (21/12/2026) this module lives inside the
 * client detail (feature.clients.ClientDetailScreen): the forms, the
 * vigências list and the dialogs below are the same ones the old
 * standalone «Contratos e equipamentos» screen rendered, now composed
 * under the client's own header, with the contracts and equipments of
 * the one client stacked in a single scroll (the approved mockup).
 */

/** The header title of each contracts sub-view, as the standalone screen showed them. */
internal fun contractsHeaderTitle(state: ContractsUiState): String {
    val rateFormState = state.rateForm
    return when {
        rateFormState != null ->
            if (rateFormState.editingId == null) "Nova vigência" else "Editar vigência"
        state.ratesContract != null -> "Vigências"
        state.contractForm != null -> "Contratos"
        state.equipmentForm != null -> "Equipamentos"
        else -> "Contratos e equipamentos"
    }
}

/** True while the contracts module is in one of its sub-views (a form or the vigências). */
internal fun contractsInSubView(state: ContractsUiState): Boolean =
    state.contractForm != null || state.rateForm != null ||
        state.equipmentForm != null || state.ratesContract != null

/** The contracts module's back cascade: close the innermost sub-view first. */
internal fun contractsBackAction(
    state: ContractsUiState,
    viewModel: ContractsViewModel,
    fallback: () -> Unit,
): () -> Unit = when {
    state.rateForm != null -> viewModel::closeRateForm
    state.ratesContract != null -> viewModel::closeRates
    state.contractForm != null -> viewModel::closeContractForm
    state.equipmentForm != null -> viewModel::closeEquipmentForm
    else -> fallback
}

/** The contracts confirmations, shared by every surface that hosts the module. */
@Composable
internal fun ContractsDialogs(state: ContractsUiState, viewModel: ContractsViewModel) {
    state.pendingTrashContract?.let { contract ->
        AlertDialog(
            onDismissRequest = { if (!state.isTrashing) viewModel.cancelTrashContract() },
            title = { Text("Enviar o contrato para a Lixeira?") },
            text = {
                Text(
                    "O contrato «${ContractFormLogic.contractTypeLabel(contract)}» de " +
                        "«${state.selectedClient?.name ?: ""}» sai da lista e vai para a Lixeira, " +
                        "de onde pode ser restaurado. Contratos com lançamentos ou fechamentos " +
                        "vinculados não podem ser enviados.",
                )
            },
            confirmButton = {
                Button(
                    onClick = { viewModel.confirmTrashContract() },
                    enabled = !state.isTrashing,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) { Text(if (state.isTrashing) "Enviando…" else "Enviar para a Lixeira") }
            },
            dismissButton = {
                TextButton(onClick = { viewModel.cancelTrashContract() }, enabled = !state.isTrashing) {
                    Text("Cancelar")
                }
            },
        )
    }

    state.pendingDeleteRate?.let { rate ->
        AlertDialog(
            onDismissRequest = { if (!state.isDeleting) viewModel.cancelDeleteRate() },
            title = { Text("Excluir a vigência?") },
            text = {
                Text(
                    "A vigência de ${RateFormLogic.periodLabel(rate)} será excluída e a vigência " +
                        "anterior passa a cobrir o período. A única vigência do contrato não pode " +
                        "ser excluída.",
                )
            },
            confirmButton = {
                Button(
                    onClick = { viewModel.confirmDeleteRate() },
                    enabled = !state.isDeleting,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) { Text(if (state.isDeleting) "Excluindo…" else "Excluir") }
            },
            dismissButton = {
                TextButton(onClick = { viewModel.cancelDeleteRate() }, enabled = !state.isDeleting) {
                    Text("Cancelar")
                }
            },
        )
    }

    state.pendingDeleteEquipment?.let { equipment ->
        AlertDialog(
            onDismissRequest = { if (!state.isDeleting) viewModel.cancelDeleteEquipment() },
            title = { Text("Excluir o equipamento?") },
            text = {
                Text(
                    "«${equipment.name}» será excluído de forma definitiva (equipamentos não vão " +
                        "para a Lixeira). Equipamentos com lançamentos vinculados não podem ser " +
                        "excluídos.",
                )
            },
            confirmButton = {
                Button(
                    onClick = { viewModel.confirmDeleteEquipment() },
                    enabled = !state.isDeleting,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) { Text(if (state.isDeleting) "Excluindo…" else "Excluir") }
            },
            dismissButton = {
                TextButton(onClick = { viewModel.cancelDeleteEquipment() }, enabled = !state.isDeleting) {
                    Text("Cancelar")
                }
            },
        )
    }
}

/**
 * The integrated main view of the client detail (organization
 * remediation, 21/12/2026 — the approved mockup): the client's contracts
 * and equipments stacked in one scroll, each section closing with its
 * own create button, instead of the old screen's tabbed sections behind
 * a client selector.
 */
@Composable
internal fun ContractsIntegratedMain(state: ContractsUiState, viewModel: ContractsViewModel) {
    Column(
        modifier = Modifier.padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (state.cachedAtLabel != null) {
            InfoBanner(
                "Sem conexão — mostrando os dados de ${state.cachedAtLabel}. " +
                    "As alterações ficam disponíveis quando a conexão voltar.",
            )
        }
        state.notice?.let { notice ->
            NoticeCard(notice) { viewModel.dismissNotice() }
        }
        AppAlertDialog(alert = state.listAlert, onDismiss = { viewModel.dismissListAlert() })
        when {
            state.listLoading -> Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 24.dp),
                contentAlignment = Alignment.Center,
            ) { CircularProgressIndicator() }
            state.listError != null -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    text = state.listError,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Button(onClick = { viewModel.refresh() }) { Text("Tentar novamente") }
            }
            else -> {
                Text(
                    text = "Contratos",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                )
                if (state.contracts.isEmpty()) {
                    Text(
                        text = "Nenhum contrato para este cliente.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                state.contracts.forEach { contract ->
                    IntegratedContractCard(
                        contract = contract,
                        rates = state.ratesByContract[contract.id] ?: emptyList(),
                        writable = state.isWritable,
                        onRates = { viewModel.openRates(contract) },
                        onEdit = { viewModel.openEditContract(contract) },
                        onTrash = { viewModel.requestTrashContract(contract) },
                    )
                }
                // «Novo contrato» lives in the client detail's (+) since
                // remediation round 2 — one create pattern for the whole app.
                Spacer(Modifier.height(8.dp))
                Text(
                    text = "Equipamentos",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                )
                if (state.equipments.isEmpty()) {
                    Text(
                        text = "Nenhum equipamento para este cliente.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                state.equipments.forEach { equipment ->
                    IntegratedEquipmentRow(
                        equipment = equipment,
                        writable = state.isWritable,
                        onClick = { viewModel.openEditEquipment(equipment) },
                    )
                }
                // «Novo equipamento»: the same (+), next to «Novo contrato».
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun IntegratedContractCard(
    contract: ContractDto,
    rates: List<RateDto>,
    writable: Boolean,
    onRates: () -> Unit,
    onEdit: () -> Unit,
    onTrash: () -> Unit,
) {
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            // FlowRow, not Row (auditoria Android 30/12/2026, H6): with the
            // vigência state spelled out, the three header pieces no longer
            // fit one line on a narrow phone — wrapping keeps every piece
            // whole instead of squeezing the last chip off the card.
            FlowRow(
                verticalArrangement = Arrangement.spacedBy(6.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                // AV-08 (visual audit 31/12/2026): the default administrative
                // «Ativo» no longer sits beside «Vigência encerrada» and reads
                // as two states of the same thing; the administrative chip
                // appears only when the contract is disabled, naming its object.
                if (!contract.active) {
                    Box(
                        modifier = Modifier
                            .background(
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                shape = RoundedCornerShape(50),
                            )
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                    ) {
                        Text(
                            text = "Contrato inativo",
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                Text(
                    text = ContractFormLogic.contractTypeLabel(contract),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                // D3 (Santa Clara review, 29/12/2026): the state derived from the vigência —
                // «Vigente» while any vigência is open or running, «Encerrado» once all ended.
                // It is not the stored Ativo/Inativo flag beside it: that one is administrative.
                // H6 (auditoria Android 30/12/2026): the chip names its object — «Vigência
                // encerrada», not a bare «Encerrado» beside the contract's «Ativo», which read
                // as two states of the same thing.
                ContractFormLogic.contractStatus(rates, LocalDate.now(BrFormat.OPERATOR_ZONE))?.let { status ->
                    Box(
                        modifier = Modifier
                            .background(
                                color = if (status == "Vigente") {
                                    ClaraSuccessContainer
                                } else {
                                    MaterialTheme.colorScheme.surfaceVariant
                                },
                                shape = RoundedCornerShape(50),
                            )
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                    ) {
                        Text(
                            text = if (status == "Vigente") "Vigência vigente" else "Vigência encerrada",
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold,
                            color = if (status == "Vigente") {
                                ClaraSuccess
                            } else {
                                MaterialTheme.colorScheme.onSurfaceVariant
                            },
                        )
                    }
                }
            }
            Text(
                text = integratedTermsLine(contract),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            // The line names the vigência's real state (H6): «atual» only
            // while one is in force, never for an encerrada or a future one.
            RateFormLogic.currentRateLine(rates, LocalDate.now(BrFormat.OPERATOR_ZONE).toString())?.let { line ->
                Text(
                    text = line,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            // FlowRow, not Row: with the longer «Editar contrato» label
            // (H6) a plain Row crushed «Lixeira» into a vertical letter
            // stack; wrapping moves it to a second line at natural size —
            // the same remedy as the attachment viewer's actions.
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                CardActionButton(onClick = onRates) { Text("Vigências") }
                if (writable) {
                    CardActionButton(onClick = onEdit) { Text("Editar contrato") }
                    CardDangerActionButton(onClick = onTrash) { Text("Lixeira") }
                }
            }
        }
    }
}

/** The mockup's friendly terms line for the integrated contract card. */
private fun integratedTermsLine(contract: ContractDto): String = when {
    contract.contractType == ContractFormLogic.TYPE_FIXED ->
        "Mensalidade de ${BrFormat.brl(contract.monthlyFeeCents)}/mês · prazo de ${contract.paymentTermDays} dias"
    contract.billingMode == ContractFormLogic.MODE_RETAINER ->
        "Cota de ${contract.includedVisits} visitas incluídas · ${BrFormat.brl(contract.retainerFeeCents)}/mês"
    else -> "Cobrança por hora · prazo de ${contract.paymentTermDays} dias"
}

@Composable
private fun IntegratedEquipmentRow(
    equipment: EquipmentListItemDto,
    writable: Boolean,
    onClick: () -> Unit,
) {
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = writable) { onClick() },
    ) {
        Row(
            modifier = Modifier.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    text = equipment.name,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = equipmentUsageLine(equipment),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Icon(
                Icons.AutoMirrored.Filled.KeyboardArrowRight,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

internal fun equipmentUsageLine(equipment: EquipmentListItemDto): String {
    val usage = equipment.usage ?: return "Sem visitas ainda"
    if (usage.visits == 0) return "Sem visitas ainda"
    val visits = if (usage.visits == 1) "1 visita" else "${usage.visits} visitas"
    val last = usage.lastVisit?.let { " · última em ${EntryFormLogic.formatDateBr(it)}" } ?: ""
    return visits + last
}

// ── Contract form: the assistant, as fields ─────────────────────────────

@Composable
internal fun ContractForm(state: ContractsUiState, viewModel: ContractsViewModel) {
    val form = state.contractForm ?: return
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 4.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(
            text = if (form.editingId == null) {
                "Novo contrato para ${state.selectedClient?.name ?: ""}"
            } else {
                "Editar contrato"
            },
            style = MaterialTheme.typography.titleLarge,
        )
        Text(
            text = "Um contrato novo não altera o contrato selecionado; cada cliente pode ter " +
                "um contrato por modalidade comercial.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        AppAlertDialog(alert = form.alert)
        Text(text = "Tipo de contrato", style = MaterialTheme.typography.titleSmall)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ClaraFilterChip(
                selected = form.contractType == ContractFormLogic.TYPE_VARIABLE,
                onClick = { viewModel.onContractTypeChange(ContractFormLogic.TYPE_VARIABLE) },
                label = "Variável",
                enabled = !form.isSaving,
            )
            ClaraFilterChip(
                selected = form.contractType == ContractFormLogic.TYPE_FIXED,
                onClick = { viewModel.onContractTypeChange(ContractFormLogic.TYPE_FIXED) },
                label = "Mensal fixo",
                enabled = !form.isSaving,
            )
        }
        if (form.contractType == ContractFormLogic.TYPE_FIXED) {
            MoneyField(
                label = "Mensalidade (R$)",
                value = form.monthlyFee,
                onValueChange = { viewModel.onMonthlyFeeChange(it) },
                error = form.errors.monthlyFee,
                enabled = !form.isSaving,
            )
        } else {
            Text(text = "Modalidade", style = MaterialTheme.typography.titleSmall)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ClaraFilterChip(
                    selected = form.billingMode == ContractFormLogic.MODE_HOURLY,
                    onClick = { viewModel.onBillingModeChange(ContractFormLogic.MODE_HOURLY) },
                    label = "Por hora desde a primeira visita",
                    enabled = !form.isSaving,
                )
                ClaraFilterChip(
                    selected = form.billingMode == ContractFormLogic.MODE_RETAINER,
                    onClick = { viewModel.onBillingModeChange(ContractFormLogic.MODE_RETAINER) },
                    label = "Abono com visitas incluídas",
                    enabled = !form.isSaving,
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
                    enabled = !form.isSaving,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth(),
                )
                MoneyField(
                    label = "Abono mensal (R$)",
                    value = form.retainer,
                    onValueChange = { viewModel.onRetainerChange(it) },
                    error = form.errors.retainer,
                    enabled = !form.isSaving,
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
            enabled = !form.isSaving,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth(),
        )
        if (form.editingId == null) {
            Text(
                text = "Depois de salvar, cadastre a vigência do contrato: sem vigência, " +
                    "visitas cobradas não podem ser salvas.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Button(
            onClick = { viewModel.saveContract() },
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (form.isSaving) "Salvando…" else "Salvar")
        }
        OutlinedButton(
            onClick = { viewModel.closeContractForm() },
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Cancelar")
        }
        if (form.editingId != null) {
            val contract = state.contracts.firstOrNull { it.id == form.editingId }
            if (contract != null) {
                Spacer(Modifier.height(10.dp))
                CardDangerActionButton(
                    onClick = { viewModel.requestTrashContract(contract) },
                    enabled = !form.isSaving,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Enviar para a Lixeira")
                }
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}

// ── Vigências ────────────────────────────────────────────────────────────

@Composable
internal fun RatesList(state: ContractsUiState, viewModel: ContractsViewModel) {
    val contract = state.ratesContract ?: return
    Column(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier.padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = ContractFormLogic.contractLabel(contract, state.rates),
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = "${ContractFormLogic.contractTermsLine(contract)} · " +
                    "Cliente: ${state.selectedClient?.name ?: ""}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            state.notice?.let { notice ->
                NoticeCard(notice) { viewModel.dismissNotice() }
            }
            AppAlertDialog(alert = state.listAlert, onDismiss = { viewModel.dismissListAlert() })
        }
        Spacer(Modifier.height(12.dp))
        if (state.rates.isEmpty()) {
            Text(
                text = "Nenhuma vigência cadastrada. Toque em + para cadastrar a primeira: " +
                    "sem vigência, visitas cobradas não podem ser salvas.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 20.dp),
            )
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 20.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                items(state.rates, key = { it.id }) { rate ->
                    RateCard(
                        rate = rate,
                        writable = state.isWritable,
                        onEdit = { viewModel.openEditRate(rate) },
                        onDelete = { viewModel.requestDeleteRate(rate) },
                    )
                }
                item { Spacer(Modifier.height(84.dp)) }
            }
        }
    }
}

@Composable
private fun RateCard(
    rate: RateDto,
    writable: Boolean,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
) {
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = RateFormLogic.periodLabel(rate),
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = RateFormLogic.bandsLine(rate),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                text = RateFormLogic.pausesLine(rate),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (writable) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    CardActionButton(onClick = onEdit) { Text("Editar vigência") }
                    CardDangerActionButton(onClick = onDelete) { Text("Excluir") }
                }
            }
        }
    }
}

@Composable
internal fun RateForm(state: ContractsUiState, viewModel: ContractsViewModel) {
    val form = state.rateForm ?: return
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 4.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(
            text = state.ratesContract?.let {
                ContractFormLogic.contractLabel(it, state.rates)
            } ?: "",
            style = MaterialTheme.typography.titleMedium,
        )
        // One window at a time: the server's refusal wins over the form's
        // own validation summary (the ViewModel never sets both at once).
        if (form.alert != null) {
            AppAlertDialog(alert = form.alert)
        } else {
            AppAlertDialog(
                alert = form.error?.let { error ->
                    AlertContent(title = "Confira os dados", body = error, detail = null)
                },
            )
        }
        DateField(
            label = "Vigente desde",
            value = form.effectiveFrom,
            onValueChange = { viewModel.onRateFromChange(it) },
            enabled = !form.isSaving,
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .toggleable(
                    value = form.hasEndDate,
                    role = Role.Checkbox,
                    enabled = !form.isSaving,
                    onValueChange = { viewModel.onRateHasEndDateChange(it) },
                )
                .padding(vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Checkbox(checked = form.hasEndDate, onCheckedChange = null, enabled = !form.isSaving)
            Text(text = "Tem data final (Válida até)", style = MaterialTheme.typography.bodyLarge)
        }
        if (form.hasEndDate) {
            DateField(
                label = "Válida até",
                value = form.effectiveTo,
                onValueChange = { viewModel.onRateToChange(it) },
                enabled = !form.isSaving,
            )
        }
        MoneyField(
            label = "Normal (R$/h)",
            value = form.normal,
            onValueChange = { viewModel.onRateNormalChange(it) },
            error = null,
            enabled = !form.isSaving,
        )
        MoneyField(
            label = "Extra (R$/h)",
            value = form.extra,
            onValueChange = { viewModel.onRateExtraChange(it) },
            error = null,
            enabled = !form.isSaving,
        )
        MoneyField(
            label = "Especial (R$/h)",
            value = form.special,
            onValueChange = { viewModel.onRateSpecialChange(it) },
            error = null,
            enabled = !form.isSaving,
        )
        TimeField(
            label = "Início normal",
            value = form.normalStart,
            onValueChange = { viewModel.onRateNormalStartChange(it) },
            enabled = !form.isSaving,
        )
        TimeField(
            label = "Fim normal",
            value = form.normalEnd,
            onValueChange = { viewModel.onRateNormalEndChange(it) },
            enabled = !form.isSaving,
        )
        TimeField(
            label = "Fim extra",
            value = form.extraEnd,
            onValueChange = { viewModel.onRateExtraEndChange(it) },
            enabled = !form.isSaving,
        )
        OutlinedTextField(
            value = form.lunchMinutes,
            onValueChange = { viewModel.onRateLunchChange(it) },
            label = { Text("Almoço (min)") },
            singleLine = true,
            enabled = !form.isSaving,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = form.dinnerMinutes,
            onValueChange = { viewModel.onRateDinnerChange(it) },
            label = { Text("Janta (min)") },
            singleLine = true,
            enabled = !form.isSaving,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth(),
        )
        Text(
            text = "Ao salvar uma vigência nova, a vigência anterior em aberto é encerrada " +
                "automaticamente no dia anterior ao novo início.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Button(
            onClick = { viewModel.saveRate() },
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (form.isSaving) "Salvando…" else "Salvar")
        }
        OutlinedButton(
            onClick = { viewModel.closeRateForm() },
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Cancelar")
        }
        Spacer(Modifier.height(24.dp))
    }
}

// ── Equipment form ───────────────────────────────────────────────────────

@Composable
@OptIn(ExperimentalLayoutApi::class)
internal fun EquipmentForm(state: ContractsUiState, viewModel: ContractsViewModel) {
    val form = state.equipmentForm ?: return
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 4.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(
            text = if (form.editingId == null) "Novo equipamento" else "Editar equipamento",
            style = MaterialTheme.typography.titleLarge,
        )
        AppAlertDialog(alert = form.alert)
        OutlinedTextField(
            value = form.name,
            onValueChange = { viewModel.onEquipmentNameChange(it) },
            label = { Text("Nome do equipamento") },
            isError = form.nameError != null,
            supportingText = form.nameError?.let { error -> { Text(error) } },
            singleLine = true,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        )
        Text(text = "Categoria", style = MaterialTheme.typography.titleSmall)
        // FlowRow (remediation round 2): the three long category chips keep
        // their natural width and «Outros» wraps whole to a second line
        // instead of being compressed until its word split in two.
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            ContractFormLogic.EQUIPMENT_CATEGORIES.forEach { (value, label) ->
                ClaraFilterChip(
                    selected = form.category == value,
                    onClick = { viewModel.onEquipmentCategoryChange(value) },
                    label = label,
                    enabled = !form.isSaving,
                )
            }
        }
        Text(text = "Cliente", style = MaterialTheme.typography.titleSmall)
        // FlowRow, not LazyRow (auditoria Android 30/12/2026, H6): the
        // preselected client — the one whose ficha opened this form — sat
        // third in the row, cut off at the screen's edge, so the
        // preselection read as none. Wrapping keeps every client whole
        // and the selected one visible, like the categories above.
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            state.clients.forEach { client ->
                ClaraFilterChip(
                    selected = form.clientId == client.id,
                    onClick = { viewModel.onEquipmentClientChange(client.id) },
                    label = client.name,
                    enabled = !form.isSaving,
                )
            }
        }
        Button(
            onClick = { viewModel.saveEquipment() },
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (form.isSaving) "Salvando…" else "Salvar")
        }
        OutlinedButton(
            onClick = { viewModel.closeEquipmentForm() },
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Cancelar")
        }
        if (form.editingId != null) {
            val equipment = state.equipments.firstOrNull { it.id == form.editingId }
            if (equipment != null) {
                Spacer(Modifier.height(10.dp))
                CardDangerActionButton(
                    onClick = { viewModel.requestDeleteEquipment(equipment) },
                    enabled = !form.isSaving,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Excluir equipamento")
                }
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}

// ── Shared fields ────────────────────────────────────────────────────────

/**
 * A money field bound straight to the ViewModel's [TextFieldValue]: the
 * mask owns the cursor (H-04) — the value that comes back is already the
 * masked text with its selection, so typing can never permute digits.
 */
@Composable
internal fun MoneyField(
    label: String,
    value: TextFieldValue,
    onValueChange: (TextFieldValue) -> Unit,
    error: String?,
    enabled: Boolean,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        isError = error != null,
        supportingText = error?.let { message -> { Text(message) } },
        singleLine = true,
        enabled = enabled,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
internal fun DateField(
    label: String,
    value: TextFieldValue,
    onValueChange: (TextFieldValue) -> Unit,
    enabled: Boolean,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        placeholder = { Text("dd/mm/aaaa") },
        singleLine = true,
        enabled = enabled,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
internal fun TimeField(
    label: String,
    value: TextFieldValue,
    onValueChange: (TextFieldValue) -> Unit,
    enabled: Boolean,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        placeholder = { Text("hh:mm") },
        singleLine = true,
        enabled = enabled,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun InfoBanner(text: String) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text(
            text,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
        )
    }
}

@Composable
private fun NoticeCard(text: String, onOk: () -> Unit) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(text, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
            TextButton(onClick = onOk) { Text("OK") }
        }
    }
}
