package com.rmasolucoes.app.feature.parametros

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.HolidayDto
import com.rmasolucoes.app.data.holidays.HolidayLogic
import com.rmasolucoes.app.feature.entries.MaskedDateField
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.components.AppAlertDialog
import com.rmasolucoes.app.ui.components.AppAlertKind
import com.rmasolucoes.app.ui.components.CardActionButton
import com.rmasolucoes.app.ui.components.CardDangerActionButton
import com.rmasolucoes.app.ui.components.CreateAction
import com.rmasolucoes.app.ui.components.CreateFabHost
import com.rmasolucoes.app.ui.components.ClaraFilterChip

/**
 * Feriados (Fase 2, increment 5; renamed from Parâmetros in the
 * organization remediation, 21/12/2026): the web panel's global holiday
 * calendar — the only thing the old Parâmetros still held for the app,
 * since Clientes, Contratos/Vigências and Equipamentos already live in
 * their own screens (increments 1–2), so the module now goes by what it
 * is. Every date classifies its hours as special while active; the date
 * itself never changes, only its name, scope and active state, and a
 * stale edit is refused by the server's version control instead of
 * overwriting a colleague's change. The operator guide's PDF, which
 * this screen also carried, moved to Minha conta in the same
 * remediation.
 */
@Composable
fun ParametrosScreen(
    onBack: () -> Unit,
    viewModel: ParametrosViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()

    LaunchedEffect(state.notice) {
        if (state.notice != null) {
            kotlinx.coroutines.delay(5000)
            viewModel.consumeNotice()
        }
    }

    val showCreateFab = state.form == null && !state.isLoading &&
        state.errorMessage == null && state.isWritable
    CreateFabHost(
        actions = if (showCreateFab) {
            listOf(CreateAction("Novo feriado", Icons.Filled.Add) { viewModel.openCreate() })
        } else {
            emptyList()
        },
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            Row(
                modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = { if (state.form != null) viewModel.cancelForm() else onBack() }) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Voltar")
                }
                Text(text = "Feriados", style = MaterialTheme.typography.headlineSmall)
            }
            when {
                state.form != null -> HolidayForm(
                    form = state.form!!,
                    isExistingDate = state.form!!.editingDate == null &&
                        HolidayLogic.isExistingDate(
                            state.holidays,
                            com.rmasolucoes.app.data.entries.EntryFormLogic.parseDateBr(state.form!!.dateText),
                        ),
                    onDateChange = { viewModel.updateForm(dateText = it) },
                    onNameChange = { viewModel.updateForm(name = it) },
                    onScopeChange = { viewModel.updateForm(scope = it) },
                    onSave = { viewModel.save() },
                    onCancel = { viewModel.cancelForm() },
                )
                state.isLoading -> Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center,
                ) { CircularProgressIndicator() }
                state.errorMessage != null -> Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    AppAlertCard(
                        alert = AlertPresentation.fromMessage(state.errorMessage!!, title = "Não foi possível carregar"),
                    )
                    Spacer(Modifier.height(12.dp))
                    Button(onClick = { viewModel.load() }) { Text("Tentar novamente") }
                }
                else -> HolidayList(state = state, viewModel = viewModel)
            }
        }
    }

    // A refused holiday action (the server's word on a toggle or a
    // delete) is a window now, not the card that used to sit at the top
    // of this long list (emergent-errors remediation, 25/12/2026).
    AppAlertDialog(alert = state.actionError, onDismiss = viewModel::dismissActionError)

    // The save confirmation («Pronto») is a window too, by Wilkin's
    // call (25/12/2026): the same AppAlertDialog and the same
    // once-per-state gate as the rest of this remediation, even
    // though the notice still consumes itself after 5 seconds. It
    // lives here, at the root, not as a list item: a dialog composed
    // inside the list would only exist while its row is on screen.
    AppAlertDialog(
        alert = state.notice?.let { notice ->
            AlertPresentation.fromMessage(notice, title = "Pronto")
        },
        kind = AppAlertKind.SUCCESS,
    )

    state.pendingDelete?.let { holiday ->
        AlertDialog(
            onDismissRequest = { if (!state.isSaving) viewModel.cancelDelete() },
            title = { Text("Excluir feriado?") },
            text = { Text(HolidayLogic.deleteConfirmText(holiday)) },
            confirmButton = {
                Button(
                    onClick = { viewModel.confirmDelete() },
                    enabled = !state.isSaving,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) { Text(if (state.isSaving) "Excluindo…" else "Excluir") }
            },
            dismissButton = {
                TextButton(onClick = { viewModel.cancelDelete() }, enabled = !state.isSaving) {
                    Text("Cancelar")
                }
            },
        )
    }
}

/**
 * The «Feriados (globais)» intro with its own collapsible «Descrição»
 * (AV-06, visual audit 31/12/2026), mirroring the web panel's
 * collapsed-by-default description: the card stays compact until the
 * operator asks for the rules.
 */
@Composable
internal fun HolidayIntroCard() {
    var expanded by rememberSaveable { mutableStateOf(false) }
    val description = "Os feriados valem para todos os contratos e clientes. " +
        "Um atendimento em feriado ativo tem as horas classificadas como " +
        "especiais (tarifa especial), em qualquer dia da semana. Feriados " +
        "desativados continuam no cadastro, mas deixam de classificar novas " +
        "horas. A data de um feriado não pode ser alterada, para preservar o " +
        "histórico já lançado."
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Feriados (globais)",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                )
                TextButton(onClick = { expanded = !expanded }) {
                    Text("Descrição")
                    Icon(
                        imageVector = if (expanded) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore,
                        contentDescription = if (expanded) "Recolher descrição" else "Expandir descrição",
                        modifier = Modifier.padding(start = 4.dp),
                    )
                }
            }
            if (expanded) {
                Text(
                    text = description,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(bottom = 8.dp),
                )
            }
        }
    }
}

@Composable
private fun HolidayList(state: ParametrosUiState, viewModel: ParametrosViewModel) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 20.dp, vertical = 4.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { HolidayIntroCard() }
        if (state.cachedAtLabel != null) {
            item {
                InfoBanner(
                    "Sem conexão — mostrando os dados de ${state.cachedAtLabel}. " +
                        "As alterações ficam disponíveis quando a conexão voltar.",
                )
            }
        }
        if (state.years.size > 1) {
            item {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    ClaraFilterChip(
                        selected = state.yearFilter == null,
                        onClick = { viewModel.setYearFilter(null) },
                        label = "Todos",
                    )
                    state.years.forEach { year ->
                        ClaraFilterChip(
                            selected = state.yearFilter == year,
                            onClick = { viewModel.setYearFilter(year) },
                            label = year.toString(),
                        )
                    }
                }
            }
        }
        if (state.visibleHolidays.isEmpty()) {
            item {
                Text(
                    text = if (state.holidays.isEmpty()) {
                        "Nenhum feriado cadastrado."
                    } else {
                        "Nenhum feriado neste ano."
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        items(state.visibleHolidays, key = { it.date }) { holiday ->
            HolidayRow(
                holiday = holiday,
                enabled = state.isWritable && !state.isSaving,
                onToggle = { viewModel.toggleEnabled(holiday) },
                onEdit = { viewModel.openEdit(holiday) },
                onDelete = { viewModel.requestDelete(holiday) },
            )
        }
        item { Spacer(Modifier.height(72.dp)) }
    }
}

@Composable
private fun HolidayRow(
    holiday: HolidayDto,
    enabled: Boolean,
    onToggle: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
) {
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = HolidayLogic.dateLabel(holiday.date),
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = holiday.name,
                        style = MaterialTheme.typography.bodyMedium,
                        color = if (holiday.enabled) {
                            MaterialTheme.colorScheme.onSurface
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        },
                    )
                    Text(
                        text = HolidayLogic.scopeLabel(holiday.scope),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Switch(
                        checked = holiday.enabled,
                        onCheckedChange = { onToggle() },
                        enabled = enabled,
                    )
                    Text(
                        text = if (holiday.enabled) "Ativo" else "Inativo",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                CardActionButton(onClick = onEdit, enabled = enabled) { Text("Editar") }
                CardDangerActionButton(onClick = onDelete, enabled = enabled) { Text("Excluir") }
            }
        }
    }
}

@Composable
private fun HolidayForm(
    form: HolidayFormState,
    isExistingDate: Boolean,
    onDateChange: (String) -> Unit,
    onNameChange: (String) -> Unit,
    onScopeChange: (String) -> Unit,
    onSave: () -> Unit,
    onCancel: () -> Unit,
) {
    val creating = form.editingDate == null
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            text = if (creating) "Novo feriado" else "Editar feriado",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
        )
        if (creating) {
            MaskedDateField(
                label = "Data",
                value = form.dateText,
                onValueChange = onDateChange,
                enabled = !form.isSaving,
            )
            if (isExistingDate) {
                InfoBanner(
                    "Esta data já tem um feriado cadastrado: ao salvar, o nome e a " +
                        "abrangência dele serão atualizados, como no painel web.",
                )
            }
        } else {
            Text(
                text = "Data: ${HolidayLogic.dateLabel(form.editingDate!!)}",
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = "A data não pode ser alterada: o histórico já lançado é preservado. " +
                    "Para outra data, exclua este feriado e cadastre um novo.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        OutlinedTextField(
            value = form.name,
            onValueChange = onNameChange,
            label = { Text("Nome do feriado") },
            singleLine = true,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        )
        Text(
            text = "Abrangência",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            HolidayLogic.SCOPES.forEach { (value, label) ->
                ClaraFilterChip(
                    selected = form.scope == value,
                    onClick = { onScopeChange(value) },
                    label = label,
                    enabled = !form.isSaving,
                )
            }
        }
        form.fieldError?.let { message ->
            AppAlertCard(alert = AlertPresentation.fromMessage(message, title = "Confira o feriado"))
        }
        form.alert?.let { alert -> AppAlertCard(alert = alert) }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Button(onClick = onSave, enabled = !form.isSaving) {
                Text(if (form.isSaving) "Salvando…" else "Salvar feriado")
            }
            OutlinedButton(onClick = onCancel, enabled = !form.isSaving) { Text("Cancelar") }
        }
    }
}

@Composable
private fun InfoBanner(text: String) {
    Card(
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.secondaryContainer,
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSecondaryContainer,
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
        )
    }
}
