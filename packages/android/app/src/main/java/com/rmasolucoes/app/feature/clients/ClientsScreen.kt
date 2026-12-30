package com.rmasolucoes.app.feature.clients

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Search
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
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.data.clients.ClientFormLogic
import com.rmasolucoes.app.ui.components.AppAlertDialog
import com.rmasolucoes.app.ui.components.CardDangerActionButton
import com.rmasolucoes.app.ui.components.CreateAction
import com.rmasolucoes.app.ui.components.CreateFab

/**
 * Clientes (Fase 2, increment 1): the web panel's client management — the
 * list with search, the create/edit form with the server's CNPJ rules, and
 * the move to the Lixeira with its real refusals. Creating goes through
 * the universal round button, like everywhere else in the app.
 */
@Composable
fun ClientsScreen(
    onBack: () -> Unit,
    onOpenClient: (String) -> Unit = {},
    viewModel: ClientsViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()

    LaunchedEffect(Unit) { viewModel.load() }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            Row(
                modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = { if (state.form != null) viewModel.cancelForm() else onBack() }) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Voltar")
                }
                Text(text = "Clientes", style = MaterialTheme.typography.headlineSmall)
            }
            when {
                state.form != null -> ClientForm(
                    form = state.form!!,
                    onNameChange = { viewModel.updateForm(name = it) },
                    onCnpjChange = { viewModel.updateForm(cnpj = it) },
                    onEnderecoChange = { viewModel.updateForm(endereco = it) },
                    onWhatsappChange = { viewModel.updateForm(whatsapp = it) },
                    onSave = { viewModel.save() },
                    onCancel = { viewModel.cancelForm() },
                    onTrash = { viewModel.requestTrash() },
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
                    Text(
                        text = state.errorMessage!!,
                        style = MaterialTheme.typography.bodyLarge,
                    )
                    Spacer(Modifier.height(12.dp))
                    Button(onClick = { viewModel.load() }) { Text("Tentar novamente") }
                }
                else -> ClientsList(state = state, viewModel = viewModel, onOpenClient = onOpenClient)
            }
        }
        if (state.form == null && !state.isLoading && state.errorMessage == null && state.isWritable) {
            CreateFab(
                actions = listOf(
                    CreateAction("Novo cliente", Icons.Filled.PersonAdd) { viewModel.openCreate() },
                ),
            )
        }
    }

    ClientTrashDialog(state = state, viewModel = viewModel)
}

/**
 * The move-to-Lixeira confirmation, shared by the client list and the
 * client detail (organization remediation, 21/12/2026).
 */
@Composable
internal fun ClientTrashDialog(state: ClientsUiState, viewModel: ClientsViewModel) {
    state.pendingTrash?.let { client ->
        AlertDialog(
            onDismissRequest = { if (!state.isTrashing) viewModel.cancelTrash() },
            title = { Text("Enviar para a Lixeira?") },
            text = {
                Text(
                    "«${client.name}» sai da lista de clientes e vai para a Lixeira, " +
                        "de onde pode ser restaurado. Clientes com contratos ou " +
                        "equipamentos vinculados não podem ser enviados.",
                )
            },
            confirmButton = {
                Button(
                    onClick = { viewModel.confirmTrash() },
                    enabled = !state.isTrashing,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) { Text(if (state.isTrashing) "Enviando…" else "Enviar para a Lixeira") }
            },
            dismissButton = {
                TextButton(onClick = { viewModel.cancelTrash() }, enabled = !state.isTrashing) {
                    Text("Cancelar")
                }
            },
        )
    }
}

@Composable
private fun ClientsList(
    state: ClientsUiState,
    viewModel: ClientsViewModel,
    onOpenClient: (String) -> Unit = {},
) {
    Column(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier.padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            OutlinedTextField(
                value = state.query,
                onValueChange = { viewModel.onQueryChange(it) },
                label = { Text("Buscar cliente") },
                placeholder = { Text("Nome ou CNPJ") },
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            if (state.cachedAtLabel != null) {
                InfoBanner(
                    "Sem conexão — mostrando os dados de ${state.cachedAtLabel}. " +
                        "As alterações ficam disponíveis quando a conexão voltar.",
                )
            }
            state.notice?.let { notice ->
                NoticeCard(notice) { viewModel.consumeNotice() }
            }
        }
        Spacer(Modifier.height(12.dp))
        if (state.visibleClients.isEmpty()) {
            Text(
                text = if (state.query.isBlank()) {
                    "Nenhum cliente cadastrado. Toque em + para cadastrar o primeiro."
                } else {
                    "Nenhum cliente encontrado para esta busca."
                },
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
                items(state.visibleClients, key = { it.id }) { client ->
                    ClientRow(
                        client = client,
                        // The row opens the client's detail — where its
                        // contracts and equipments now live (remediation
                        // 5); editing is one tap further, inside it.
                        onClick = { onOpenClient(client.id) },
                    )
                }
                item { Spacer(Modifier.height(84.dp)) }
            }
        }
    }
}

@Composable
private fun ClientRow(client: ClientDto, onClick: () -> Unit) {
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() },
    ) {
        Row(
            modifier = Modifier.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    text = client.name,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = client.cnpj?.let { ClientFormLogic.formatCnpj(it) } ?: "Sem CNPJ",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                // Santa Clara D2: the WhatsApp line joins the card when present.
                client.whatsapp?.takeIf { it.isNotBlank() }?.let { whatsapp ->
                    Text(
                        text = "WhatsApp $whatsapp",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Icon(
                Icons.AutoMirrored.Filled.KeyboardArrowRight,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
internal fun ClientForm(
    form: ClientFormState,
    onNameChange: (String) -> Unit,
    onCnpjChange: (String) -> Unit,
    onEnderecoChange: (String) -> Unit,
    onWhatsappChange: (String) -> Unit,
    onSave: () -> Unit,
    onCancel: () -> Unit,
    onTrash: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 4.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(
            text = if (form.editingId == null) "Novo cliente" else "Editar cliente",
            style = MaterialTheme.typography.titleLarge,
        )
        AppAlertDialog(alert = form.alert)
        OutlinedTextField(
            value = form.name,
            onValueChange = onNameChange,
            label = { Text("Nome do cliente") },
            isError = form.nameError != null,
            supportingText = form.nameError?.let { error -> { Text(error) } },
            singleLine = true,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        )
        CnpjField(
            value = form.cnpj,
            onValueChange = onCnpjChange,
            error = form.cnpjError,
            enabled = !form.isSaving,
        )
        // Santa Clara D2: optional contact fields — no validation, blank is fine.
        OutlinedTextField(
            value = form.endereco,
            onValueChange = onEnderecoChange,
            label = { Text("Endereço do cliente (opcional)") },
            singleLine = false,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = form.whatsapp,
            onValueChange = onWhatsappChange,
            label = { Text("WhatsApp do cliente (opcional)") },
            singleLine = true,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        )
        Button(
            onClick = onSave,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (form.isSaving) "Salvando…" else "Salvar")
        }
        OutlinedButton(
            onClick = onCancel,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Cancelar")
        }
        if (form.editingId != null) {
            Spacer(Modifier.height(10.dp))
            CardDangerActionButton(
                onClick = onTrash,
                enabled = !form.isSaving,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Enviar para a Lixeira")
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}

/**
 * The CNPJ field: alphanumeric, progressively masked
 * («00.000.000/0000-00») and owning its cursor, the audit H-04 rule — the
 * mask re-derives the text and the selection from the characters the
 * operator actually typed, so a separator can never permute the next ones.
 */
@Composable
internal fun CnpjField(
    value: String,
    onValueChange: (String) -> Unit,
    error: String?,
    enabled: Boolean,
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
            val masked = ClientFormLogic.maskCnpjWithCursor(incoming.text, incoming.selection.start)
            fieldValue = TextFieldValue(masked.text, TextRange(masked.cursor))
            if (masked.text != value) onValueChange(masked.text)
        },
        label = { Text("CNPJ") },
        placeholder = { Text("00.000.000/0000-00") },
        isError = error != null,
        supportingText = error?.let { message -> { Text(message) } },
        keyboardOptions = KeyboardOptions(
            keyboardType = KeyboardType.Text,
            capitalization = KeyboardCapitalization.Characters,
            autoCorrectEnabled = false,
        ),
        singleLine = true,
        enabled = enabled,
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
internal fun NoticeCard(text: String, onOk: () -> Unit) {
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
