package com.rmasolucoes.app.feature.entries

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.data.entries.EntryDraft
import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.data.entries.EntryListItem
import com.rmasolucoes.app.data.entries.MonthComposition
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.components.AppAlertDialog
import com.rmasolucoes.app.ui.components.AppAlertKind
import com.rmasolucoes.app.ui.components.CardActionButton
import com.rmasolucoes.app.ui.components.CardDangerActionButton
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.feature.contracts.ContractRateViewModel
import com.rmasolucoes.app.ui.components.ContextChips
import com.rmasolucoes.app.ui.components.CreateAction
import com.rmasolucoes.app.ui.components.CreateFab
import com.rmasolucoes.app.ui.components.MonthNavRow
import com.rmasolucoes.app.ui.components.SingleContractBand
import com.rmasolucoes.app.ui.components.ClaraFilterChip
import com.rmasolucoes.app.ui.theme.ClaraIndigo
import com.rmasolucoes.app.ui.theme.ClaraOnGradient
import com.rmasolucoes.app.ui.theme.ClaraViolet
import kotlinx.coroutines.delay

/**
 * Lançamentos of design B «Clara» (Fase 1, increment 3): the month's visits
 * of one contract with the server's amount on every row, the month total in
 * the gradient hero, and the full form with the server's live preview, the
 * vigência gate and the >12 h confirmation — the web panel's module, on the
 * phone, against the same endpoints.
 */
@Composable
fun EntriesScreen(
    onOpenParts: (item: EntryListItem, clientId: String, monthClosed: Boolean, readOnly: Boolean) -> Unit =
        { _, _, _, _ -> },
    onOpenAttachments: (item: EntryListItem, monthClosed: Boolean, readOnly: Boolean) -> Unit =
        { _, _, _ -> },
    onOpenEntryWizard: (contractId: String, month: String) -> Unit = { _, _ -> },
    deepLinkContractId: String? = null,
    deepLinkMonth: String? = null,
    viewModel: EntriesViewModel = hiltViewModel(),
    rateViewModel: ContractRateViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val vigenteDesde by rateViewModel.vigenteDesde.collectAsStateWithLifecycle()

    // The single-contract band's «vigente desde»: read only when the
    // selected client has exactly one contract to identify.
    val singleContract = state.selectedContext?.contracts?.singleOrNull()
    LaunchedEffect(singleContract?.id, state.month) {
        rateViewModel.load(singleContract?.id, state.month)
    }

    LaunchedEffect(Unit) { viewModel.load() }
    LaunchedEffect(deepLinkContractId, deepLinkMonth) {
        viewModel.applyDeepLink(deepLinkContractId, deepLinkMonth)
    }

    LaunchedEffect(state.notice) {
        if (state.notice != null) {
            delay(5000)
            viewModel.consumeNotice()
        }
    }

    Box(Modifier.fillMaxSize()) {
        when {
            state.form != null -> EntryFormContent(state, viewModel)

            state.isLoading && state.monthData == null -> CenteredLoading("Carregando os lançamentos…")

            state.errorMessage != null && state.monthData == null -> Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(20.dp),
            ) {
                Text("Lançamentos", style = MaterialTheme.typography.headlineMedium)
                Spacer(Modifier.height(16.dp))
                AppAlertCard(
                    alert = AlertPresentation.fromMessage(state.errorMessage!!, title = "Não foi possível carregar"),
                )
                Spacer(Modifier.height(10.dp))
                OutlinedButton(onClick = viewModel::load) { Text("Tentar novamente") }
            }

            else -> EntriesListContent(state, viewModel, onOpenParts, onOpenAttachments, vigenteDesde)
        }

        if (state.form == null && state.monthData != null && !state.readOnlyOffline) {
            // The universal create button (see CreateFab): this screen's
            // one create action, a new entry. It replaces both the old
            // plain «+» and the «+ Nova visita» button at the list's end.
            // Remediation round 2 (22/12/2026): the button no longer vanishes
            // on a closed month — the state the operator sees most of the
            // month. Open month: the form, as before. Closed month: the
            // «Novo lançamento» wizard with this client and contract
            // preselected and the closed month marked ineligible there.
            // The month itself stays immutable — no path from here writes
            // into it; the wizard only creates in an open month.
            CreateFab(
                actions = listOf(
                    CreateAction("Novo lançamento", Icons.Filled.Add) {
                        if (state.monthClosed) {
                            val contractId = state.selectedContractId
                            if (contractId != null) onOpenEntryWizard(contractId, state.month)
                        } else {
                            viewModel.startNew()
                        }
                    },
                ),
            )
        }
    }

    LongVisitDialog(state, viewModel)
    FutureVisitDialog(state, viewModel)

    state.pendingDelete?.let { item ->
        AlertDialog(
            onDismissRequest = viewModel::dismissDelete,
            title = { Text("Excluir lançamento") },
            text = { Text("Excluir o lançamento de ${EntryFormLogic.formatDateBr(item.entry.date)}?") },
            confirmButton = {
                Button(
                    onClick = viewModel::confirmDelete,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) {
                    Text("Excluir")
                }
            },
            dismissButton = {
                TextButton(onClick = viewModel::dismissDelete) { Text("Cancelar") }
            },
        )
    }
}

@Composable
private fun CenteredLoading(label: String) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            CircularProgressIndicator(strokeWidth = 2.5.dp)
            Text(label, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun EntriesListContent(
    state: EntriesUiState,
    viewModel: EntriesViewModel,
    onOpenParts: (item: EntryListItem, clientId: String, monthClosed: Boolean, readOnly: Boolean) -> Unit,
    onOpenAttachments: (item: EntryListItem, monthClosed: Boolean, readOnly: Boolean) -> Unit,
    vigenteDesde: String? = null,
) {
    val data = state.monthData
    PullToRefreshBox(
        isRefreshing = state.isRefreshing,
        onRefresh = viewModel::refreshMonth,
        modifier = Modifier.fillMaxSize(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 20.dp),
        ) {
            Text("Lançamentos", style = MaterialTheme.typography.headlineMedium)
            Text(
                text = data?.let { "${it.clientName} · ${BrFormat.monthLabel(state.month)}" }
                    ?: BrFormat.monthLabel(state.month),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            Spacer(Modifier.height(14.dp))

            // Context: the shared client selector, then the client's
            // contracts — labelled rows of strong chips, so switching the
            // client reads as an action at a glance (affordance audit,
            // 21/12/2026; the old bare FilterChips measured ≈1.05:1).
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
                    Spacer(Modifier.height(10.dp))
                    ContextChips(
                        label = "Contrato",
                        items = context.contracts,
                        isSelected = { it.id == state.selectedContractId },
                        onSelect = { viewModel.selectContract(it.id) },
                        itemLabel = { contract ->
                            // The one contract label of the ficha and the
                            // Histórico (H3): modality · vigência · fee, so
                            // two contracts of one modality are told apart.
                            ContractFormLogic.contractLabel(
                                contract, context.ratesByContract[contract.id] ?: emptyList(),
                            ) + if (contract.active) "" else " (inativo)"
                        },
                        itemKey = { it.id },
                    )
                } else {
                    // One contract only: nothing to choose — the contract
                    // stays identified in the quiet band (remediation 6).
                    context.contracts.singleOrNull()?.let { contract ->
                        Spacer(Modifier.height(10.dp))
                        SingleContractBand(
                            contractTypeLabel = ContractFormLogic.contractTypeLabel(contract),
                            vigenteDesdeLabel = vigenteDesde?.let { EntryFormLogic.formatDateBr(it) },
                        )
                    }
                }
            }

            // Month navigation: one-line buttons, the month centred with
            // its own weight (remediation 2).
            MonthNavRow(
                monthLabel = BrFormat.monthLabel(state.month),
                onPrevious = { viewModel.shiftMonth(-1) },
                onNext = { viewModel.shiftMonth(1) },
            )

            if (state.cachedAtLabel != null) {
                InfoBanner("Sem conexão — mostrando os dados de ${state.cachedAtLabel}. As alterações ficam disponíveis quando a conexão voltar.")
                Spacer(Modifier.height(10.dp))
            }

            if (state.monthClosed) {
                InfoBanner("Este mês está fechado (${EntryFormLogic.closingStateLabel(data?.closingState) ?: "fechado"}) e não permite alterar lançamentos. Para lançar em outro mês, toque no botão +.")
                Spacer(Modifier.height(10.dp))
            }

            state.notice?.let { notice ->
                Card(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(notice, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                        TextButton(onClick = viewModel::consumeNotice) { Text("OK") }
                    }
                }
                Spacer(Modifier.height(10.dp))
            }

            AppAlertDialog(
                alert = state.actionError?.let { message -> AlertPresentation.fromMessage(message) },
                onDismiss = viewModel::dismissActionError,
            )

            if (data == null) {
                if (state.contexts.isEmpty()) {
                    Text(
                        "Nenhum cliente com contrato foi encontrado.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    CenteredLoading("Carregando o mês…")
                }
                return@Column
            }

            // The month total: the server's summary, in the gradient hero.
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        brush = Brush.linearGradient(listOf(ClaraIndigo, ClaraViolet)),
                        shape = RoundedCornerShape(24.dp),
                    )
                    .padding(20.dp),
            ) {
                Column {
                    Text("Total do mês", color = ClaraOnGradient.copy(alpha = 0.85f), style = MaterialTheme.typography.bodyMedium)
                    Text(
                        BrFormat.brl(data.totalCents),
                        color = ClaraOnGradient,
                        style = MaterialTheme.typography.headlineLarge,
                        fontWeight = FontWeight.ExtraBold,
                    )
                    val detail = buildString {
                        append("${data.items.size} ${if (data.items.size == 1) "visita" else "visitas"}")
                        append(" · ${data.contractLabel}")
                        EntryFormLogic.closingStateLabel(data.closingState)?.let { append(" · Fechamento: $it") }
                    }
                    Text(detail, color = ClaraOnGradient.copy(alpha = 0.85f), style = MaterialTheme.typography.bodyMedium)
                    // The composition of the total (fee · visits · parts),
                    // from the summary: only when a card alone cannot
                    // explain the total (approved study, variant c).
                    MonthComposition.line(data)?.let { composition ->
                        Spacer(Modifier.height(11.dp))
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .height(1.dp)
                                .background(ClaraOnGradient.copy(alpha = 0.28f)),
                        )
                        Spacer(Modifier.height(11.dp))
                        Text(
                            composition,
                            color = ClaraOnGradient,
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }

            Spacer(Modifier.height(14.dp))

            if (data.items.isEmpty()) {
                Card(
                    shape = RoundedCornerShape(20.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        "Nenhum lançamento neste mês.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(18.dp),
                    )
                }
            } else {
                data.items.forEach { item ->
                    EntryRow(
                        item = item,
                        equipmentNames = data.equipmentNames,
                        writable = !state.readOnlyOffline && !state.monthClosed,
                        onEdit = { viewModel.startEdit(item) },
                        onDelete = { viewModel.requestDelete(item) },
                        onRetryCalculation = { viewModel.retryCalculation(item) },
                        onOpenParts = {
                            onOpenParts(item, data.clientId, state.monthClosed, state.readOnlyOffline)
                        },
                        onOpenAttachments = {
                            onOpenAttachments(item, state.monthClosed, state.readOnlyOffline)
                        },
                    )
                    Spacer(Modifier.height(10.dp))
                }
            }

            Spacer(Modifier.height(72.dp))
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun EntryRow(
    item: EntryListItem,
    equipmentNames: Map<String, String>,
    writable: Boolean,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
    onRetryCalculation: () -> Unit,
    onOpenParts: () -> Unit,
    onOpenAttachments: () -> Unit,
) {
    val entry = item.entry
    Card(
        shape = RoundedCornerShape(20.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                Column(Modifier.weight(1f)) {
                    Text(
                        EntryFormLogic.rowHeading(entry),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                    val machines = entry.equipmentIds.mapNotNull { equipmentNames[it] }
                    val band = EntryFormLogic.bandLabel(item.calculation)
                    val sub = buildString {
                        append(if (machines.isEmpty()) "Sem máquina vinculada" else machines.joinToString(", "))
                        if (entry.attendance != "ABSENCE" && band != null) append(" · $band")
                        if (item.calculation?.included == true) append(" · incluída")
                        if (entry.holiday) append(" · feriado")
                    }
                    Text(
                        sub,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    if (!entry.note.isNullOrBlank()) {
                        Text(
                            entry.note,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                Column(horizontalAlignment = Alignment.End) {
                    // Santa Clara (29/12): a visit covered by the monthly fee or
                    // the retainer quota calculates R$ 0,00, which read as a
                    // free visit. Name the coverage instead of the zero.
                    if (item.calculation?.included == true) {
                        Text(
                            "Incluído",
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    } else if (item.amountCents != null) {
                        Text(
                            BrFormat.brl(item.amountCents),
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.ExtraBold,
                        )
                    }
                    AttendancePill(entry.attendance)
                    // The visit's parts ride in the month total, not in its
                    // card amount: name their share right on the card.
                    if (item.partsCents > 0) {
                        Spacer(Modifier.height(5.dp))
                        Text(
                            "+ Peças ${BrFormat.brl(item.partsCents)}",
                            color = ClaraIndigo,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }

            if (item.calcError != null) {
                Spacer(Modifier.height(10.dp))
                AppAlertCard(
                    alert = AlertPresentation.fromMessage(item.calcError, title = "Erro no cálculo"),
                    actionLabel = "Recalcular",
                    onAction = onRetryCalculation,
                )
            }

            // Peças and Anexos are reachable in every state (a closed
            // month still shows its parts, photos and attachments,
            // read-only); writing stays gated.
            // FlowRow, not Row: the four tonal buttons overflow the card
            // at phone width, and a plain Row squeezes the last one —
            // «Excluir» collapsed into a tall blank pill with its label
            // clipped away (the same latent squeeze remediation round 2
            // fixed in the form chips). Wrapping keeps every button at
            // its natural size.
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                CardActionButton(onClick = onOpenAttachments) { Text("Anexos") }
                CardActionButton(onClick = onOpenParts) { Text("Peças") }
                if (writable) {
                    CardActionButton(onClick = onEdit) { Text("Editar") }
                    CardDangerActionButton(onClick = onDelete) { Text("Excluir") }
                }
            }
        }
    }
}

@Composable
private fun AttendancePill(attendance: String) {
    val (label, background) = when (attendance) {
        "BILLED" -> "Cobrado" to MaterialTheme.colorScheme.primaryContainer
        "ABSENCE" -> "Ausência" to MaterialTheme.colorScheme.surfaceVariant
        else -> "Sem cobrança" to MaterialTheme.colorScheme.secondaryContainer
    }
    Box(
        modifier = Modifier
            .background(background, RoundedCornerShape(20.dp))
            .padding(horizontal = 9.dp, vertical = 3.dp),
    ) {
        Text(label, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
    }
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


/**
 * The visit-data section of the entry form (date, type, charge
 * treatment, times, pauses, holiday): step 2 of the entry wizard,
 * and the first half of the standalone form (remediation 1).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun EntryVisitFields(state: EntriesUiState, viewModel: EntriesViewModel) {
    val form = state.form ?: return
    val draft = form.draft
    val fixedMonthly = state.monthData?.fixedMonthly == true

    fun update(transform: (EntryDraft) -> EntryDraft) = viewModel.updateDraft(transform(draft))

    MaskedDateField(
        label = "Data",
        value = draft.dateBr,
        onValueChange = { formatted -> update { it.copy(dateBr = formatted) } },
    )
    Spacer(Modifier.height(12.dp))

    Text("Tipo", style = MaterialTheme.typography.labelLarge)
    // FlowRow like the equipment categories (remediation round 2): the same
    // latent squeeze lived here — three chips in a plain Row.
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        listOf("BILLED" to "Cobrado", "UNBILLED_SERVICE" to "Sem cobrança", "ABSENCE" to "Ausência").forEach { (value, label) ->
            ClaraFilterChip(
                selected = draft.attendance == value,
                onClick = { update { it.copy(attendance = value) } },
                label = label,
            )
        }
    }

    if (fixedMonthly) {
        Spacer(Modifier.height(12.dp))
        Text("Tratamento da cobrança", style = MaterialTheme.typography.labelLarge)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ClaraFilterChip(
                selected = draft.chargeTreatment == "INCLUDED",
                onClick = { update { it.copy(chargeTreatment = "INCLUDED") } },
                label = "Incluído na mensalidade",
            )
            ClaraFilterChip(
                selected = draft.chargeTreatment == "EXTRA",
                onClick = { update { it.copy(chargeTreatment = "EXTRA") } },
                label = "Extra",
            )
        }
        // The same error the save shows by the button, repeated beside
        // its control (H6): the form's alert sits far below these chips.
        // It only appears after a save attempt (form.alert is set) and
        // clears the moment a treatment is picked.
        if (form.alert != null) {
            EntryFormLogic.treatmentError(draft, fixedMonthly)?.let { error ->
                Text(
                    text = error,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error,
                )
            }
        }
    }

    if (draft.attendance != "ABSENCE") {
        Spacer(Modifier.height(12.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.weight(1f)) {
                MaskedTimeField(
                    label = "Início",
                    value = draft.start,
                    onValueChange = { formatted -> update { it.copy(start = formatted) } },
                )
            }
            Box(Modifier.weight(1f)) {
                MaskedTimeField(
                    label = "Fim",
                    value = draft.end,
                    onValueChange = { formatted -> update { it.copy(end = formatted) } },
                )
            }
        }

        Spacer(Modifier.height(8.dp))
        Text("Pausas e feriado", style = MaterialTheme.typography.labelLarge)
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .toggleable(
                    value = draft.lunch,
                    role = Role.Checkbox,
                    onValueChange = { checked -> update { it.copy(lunch = checked) } },
                ),
        ) {
            Checkbox(checked = draft.lunch, onCheckedChange = null)
            Text("Almoço (1h)")
        }
        if (draft.lunch) {
            OutlinedTextField(
                value = draft.lunchMinutesText,
                onValueChange = { value -> update { it.copy(lunchMinutesText = value.filter { c -> c.isDigit() }.take(4)) } },
                label = { Text("Duração do almoço (min) — vazio usa o padrão da vigência") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .toggleable(
                    value = draft.dinner,
                    role = Role.Checkbox,
                    onValueChange = { checked -> update { it.copy(dinner = checked) } },
                ),
        ) {
            Checkbox(checked = draft.dinner, onCheckedChange = null)
            Text("Janta (1h)")
        }
        if (draft.dinner) {
            OutlinedTextField(
                value = draft.dinnerMinutesText,
                onValueChange = { value -> update { it.copy(dinnerMinutesText = value.filter { c -> c.isDigit() }.take(4)) } },
                label = { Text("Duração da janta (min) — vazio usa o padrão da vigência") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .toggleable(
                value = draft.holiday,
                role = Role.Checkbox,
                onValueChange = { checked -> update { it.copy(holiday = checked) } },
            ),
    ) {
        Checkbox(checked = draft.holiday, onCheckedChange = null)
        Text("Feriado")
    }

}

/**
 * The equipments, observation, live preview and alert section of the
 * entry form: step 3 of the entry wizard, and the second half of
 * the standalone form (remediation 1).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun EntryEquipmentsPreview(
    state: EntriesUiState,
    viewModel: EntriesViewModel,
    formAlertAsDialog: Boolean = false,
) {
    val form = state.form ?: return
    val draft = form.draft

    fun update(transform: (EntryDraft) -> EntryDraft) = viewModel.updateDraft(transform(draft))

    Spacer(Modifier.height(8.dp))
    Text("Equipamentos", style = MaterialTheme.typography.labelLarge)
    when {
        form.equipmentsError != null -> AppAlertCard(
            alert = form.equipmentsError,
            kind = AppAlertKind.WARNING,
        )
        form.equipments.isEmpty() -> Text(
            "Nenhum equipamento cadastrado.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        else -> FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            form.equipments.forEach { equipment ->
                ClaraFilterChip(
                    selected = draft.equipmentIds.contains(equipment.id),
                    onClick = {
                        update {
                            it.copy(
                                equipmentIds = if (it.equipmentIds.contains(equipment.id)) {
                                    it.equipmentIds - equipment.id
                                } else {
                                    it.equipmentIds + equipment.id
                                },
                            )
                        }
                    },
                    label = equipment.name,
                )
            }
        }
    }

    Spacer(Modifier.height(12.dp))
    OutlinedTextField(
        value = draft.note,
        onValueChange = { value -> if (value.length <= 2000) update { it.copy(note = value) } },
        label = { Text("Observação") },
        modifier = Modifier.fillMaxWidth(),
        minLines = 2,
    )

    // The server's live preview: the same panel reading as the web's.
    Spacer(Modifier.height(16.dp))
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(14.dp)) {
            Text(
                "Como este total foi calculado — prévia da visita",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
            )
            Spacer(Modifier.height(6.dp))
            when (val preview = form.preview) {
                is PreviewUi.Idle -> Text(
                    "A prévia do servidor aparece aqui enquanto você preenche.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                is PreviewUi.Loading -> Text(
                    "Calculando a prévia…",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                is PreviewUi.Failed -> Text(
                    "A prévia não foi concluída — o aviso abaixo explica o motivo.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                is PreviewUi.Ready -> {
                    val calc = preview.calculation
                    if (draft.attendance == "ABSENCE") {
                        Text(
                            "Ausência: sem horários de início e fim, fora das visitas do mês e sem cobrança.",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    } else {
                        Text(
                            "Normal ${EntryFormLogic.durationLabel(calc.normalMinutes)} · " +
                                "Extra ${EntryFormLogic.durationLabel(calc.extraMinutes)} · " +
                                "Especial ${EntryFormLogic.durationLabel(calc.specialMinutes)} · " +
                                "Total ${EntryFormLogic.durationLabel(calc.totalMinutes)}",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        if (calc.included) {
                            Text(
                                "Visita incluída — o valor entra como R$ 0,00.",
                                style = MaterialTheme.typography.bodyMedium,
                            )
                        }
                    }
                    Spacer(Modifier.height(4.dp))
                    Text(
                        BrFormat.brl(calc.amountCents),
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.ExtraBold,
                    )
                }
            }
        }
    }

    // One alert only: a failed save replaces the preview's alert for
    // the same cause instead of stacking a second red paragraph.
    val formAlert = AlertPresentation.formAlert(
        form.alert,
        (form.preview as? PreviewUi.Failed)?.alert,
    )
    if (formAlertAsDialog) {
        // In the wizard the save button is the scaffold's fixed bottom
        // bar, far from this point of the scroll: the refusal is a
        // window (emergent-errors remediation, 25/12/2026). In the
        // standalone form the same alert stays a card, right above the
        // form's own save button.
        AppAlertDialog(alert = formAlert)
    } else {
        formAlert?.let { alert ->
            Spacer(Modifier.height(12.dp))
            AppAlertCard(alert = alert)
        }
    }
}

// --- Form ---------------------------------------------------------------------

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun EntryFormContent(state: EntriesUiState, viewModel: EntriesViewModel) {
    val form = state.form ?: return
    val draft = form.draft
    val monthData = state.monthData
    val fixedMonthly = monthData?.fixedMonthly == true

    fun update(transform: (EntryDraft) -> EntryDraft) = viewModel.updateDraft(transform(draft))

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 20.dp),
    ) {
        Text(
            if (form.editing != null) "Editar atendimento" else "Novo atendimento",
            style = MaterialTheme.typography.headlineMedium,
        )
        Text(
            text = monthData?.let { "${it.clientName} · ${it.contractLabel}" } ?: "",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(16.dp))

        EntryVisitFields(state, viewModel)

        EntryEquipmentsPreview(state, viewModel)
        Spacer(Modifier.height(16.dp))
        Button(
            onClick = viewModel::requestSave,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (form.isSaving) "Salvando…" else if (form.editing != null) "Salvar alterações" else "Salvar lançamento")
        }
        OutlinedButton(
            onClick = viewModel::cancelForm,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (form.editing != null) "Cancelar edição" else "Voltar")
        }
        Spacer(Modifier.height(24.dp))
    }
}

/**
 * The app's one masked date field (dd/mm/aaaa, cursor-safe): shared by the
 * entry form and the closing forms, so every date in the app is typed the
 * same way (audit H-11).
 */
@Composable
internal fun MaskedDateField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    enabled: Boolean = true,
) {
    MaskedField(
        label = label,
        value = value,
        placeholder = "dd/mm/aaaa",
        mask = EntryFormLogic::maskDateWithCursor,
        onValueChange = onValueChange,
        enabled = enabled,
    )
}

/**
 * The app's one masked money field (digits are cents, cursor-safe): the
 * same cash-register mask the contract fields use
 * ([ContractFormLogic.maskMoneyWithCursor]), shared by the part cost, the
 * invoice total and the payment amount, so every amount in the app is
 * typed the same way (auditoria Android 30/12/2026, H1: the part cost used
 * to be free pt-BR text read as reais, so the habit this mask teaches —
 * typing 18000 for R$ 180,00 — silently recorded R$ 18.000,00 there).
 *
 * Bound straight to the caller's [TextFieldValue] — the wiring the
 * contract money fields use — never to a copy remembered inside the
 * composable: that local copy desynced from Gboard's composition, the
 * cursor landing behind the last digit so the next digits interleaved
 * («12000» typed, «2.000,01» shown; candidata 1.2.9, pasada visual
 * 30/12/2026). Each ViewModel's change handler re-derives the text and
 * the selection from the digits typed, exactly like the contract
 * handlers — and the mask's cursor mapping also had to learn to
 * right-align the digit streams (see
 * [ContractFormLogic.maskMoneyWithCursor]): the wiring alone did not
 * cure the field that starts empty.
 */
@Composable
internal fun MaskedMoneyField(
    label: String,
    value: TextFieldValue,
    onValueChange: (TextFieldValue) -> Unit,
    enabled: Boolean = true,
    supportingText: String? = null,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        placeholder = { Text("0,00") },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        singleLine = true,
        enabled = enabled,
        supportingText = supportingText?.let { text -> { Text(text) } },
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun MaskedTimeField(label: String, value: String, onValueChange: (String) -> Unit) {
    MaskedField(
        label = label,
        value = value,
        placeholder = "HH:MM",
        mask = EntryFormLogic::maskTimeWithCursor,
        onValueChange = onValueChange,
    )
}

/**
 * A masked field that owns its cursor (audit H-04). The field state is a
 * [TextFieldValue]: on every change the mask re-derives the text AND the
 * selection from the digits the operator actually typed, so a separator
 * appearing can never push the cursor behind the last digit and permute
 * the next ones. External changes (an entry loaded for editing, a reset)
 * replace the text wholesale, with the cursor at the end.
 */
@Composable
private fun MaskedField(
    label: String,
    value: String,
    placeholder: String,
    mask: (String, Int) -> EntryFormLogic.MaskedText,
    onValueChange: (String) -> Unit,
    enabled: Boolean = true,
    supportingText: String? = null,
) {
    var fieldValue by remember {
        mutableStateOf(TextFieldValue(value, TextRange(value.length)))
    }
    LaunchedEffect(value) {
        if (fieldValue.text != value) {
            fieldValue = TextFieldValue(value, TextRange(value.length))
        }
    }
    OutlinedTextField(
        value = fieldValue,
        onValueChange = { incoming ->
            val masked = mask(incoming.text, incoming.selection.start)
            fieldValue = TextFieldValue(masked.text, TextRange(masked.cursor))
            if (masked.text != value) onValueChange(masked.text)
        },
        label = { Text(label) },
        placeholder = { Text(placeholder) },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        singleLine = true,
        enabled = enabled,
        supportingText = supportingText?.let { text -> { Text(text) } },
        modifier = Modifier.fillMaxWidth(),
    )
}


/**
 * The >12 h visit confirmation, shared by the entry form and the entry
 * wizard (organization remediation, 21/12/2026).
 */
@Composable
internal fun LongVisitDialog(state: EntriesUiState, viewModel: EntriesViewModel) {
    state.pendingLongVisit?.let { message ->
        AlertDialog(
            onDismissRequest = viewModel::dismissLongVisit,
            title = { Text("Atendimento longo") },
            text = { Text(message) },
            confirmButton = {
                Button(onClick = viewModel::confirmLongVisitSave) { Text("Salvar mesmo assim") }
            },
            dismissButton = {
                TextButton(onClick = viewModel::dismissLongVisit) { Text("Cancelar") }
            },
        )
    }
}

/**
 * The future-date confirmation (auditoria 2026-12, B5), shared by the
 * entry form and the entry wizard like [LongVisitDialog]: a lançamento
 * records work already done, so a date after today is confirmed by name
 * before anything is sent — the web's Data no futuro dialog, same words.
 */
@Composable
internal fun FutureVisitDialog(state: EntriesUiState, viewModel: EntriesViewModel) {
    state.pendingFutureVisit?.let { message ->
        AlertDialog(
            onDismissRequest = viewModel::dismissFutureVisit,
            title = { Text("Data no futuro") },
            text = { Text(message) },
            confirmButton = {
                Button(onClick = viewModel::confirmFutureVisitSave) { Text("Salvar mesmo assim") }
            },
            dismissButton = {
                TextButton(onClick = viewModel::dismissFutureVisit) { Text("Cancelar") }
            },
        )
    }
}
