package com.rmasolucoes.app.feature.clients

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.data.clients.ClientFormLogic
import com.rmasolucoes.app.feature.contracts.ContractForm
import com.rmasolucoes.app.feature.contracts.ContractsDialogs
import com.rmasolucoes.app.feature.contracts.ContractsIntegratedMain
import com.rmasolucoes.app.feature.contracts.ContractsUiState
import com.rmasolucoes.app.feature.contracts.ContractsViewModel
import com.rmasolucoes.app.feature.contracts.EquipmentForm
import com.rmasolucoes.app.feature.contracts.RateForm
import com.rmasolucoes.app.feature.contracts.RatesList
import com.rmasolucoes.app.feature.contracts.contractsBackAction
import com.rmasolucoes.app.feature.contracts.contractsHeaderTitle
import com.rmasolucoes.app.feature.contracts.contractsInSubView
import com.rmasolucoes.app.ui.components.CardActionButton
import com.rmasolucoes.app.ui.components.CardDangerActionButton
import com.rmasolucoes.app.ui.components.CreateAction
import com.rmasolucoes.app.ui.components.CreateFabHost
import com.rmasolucoes.app.ui.theme.ClaraIndigo

/**
 * One client's detail (organization remediation, 21/12/2026 — the
 * approved mockup): the client's name and CNPJ, its edit and
 * move-to-Lixeira actions, and — the point of the move — its contracts,
 * vigências and equipments integrated below, managed by the same
 * Contratos module that used to be a standalone «Mais» destination.
 * The module's sub-views (forms, vigências) take the screen over with
 * the module's own header cascade, exactly as they did there.
 */
@Composable
fun ClientDetailScreen(
    clientId: String,
    onBack: () -> Unit,
    clientsViewModel: ClientsViewModel = hiltViewModel(),
    contractsViewModel: ContractsViewModel = hiltViewModel(),
    accumulatedViewModel: ClientAccumulatedViewModel = hiltViewModel(),
) {
    val clientsState by clientsViewModel.uiState.collectAsStateWithLifecycle()
    val contractsState by contractsViewModel.uiState.collectAsStateWithLifecycle()
    val accumulatedTotals by accumulatedViewModel.totals.collectAsStateWithLifecycle()
    val accumulatedSummaries by accumulatedViewModel.summaries.collectAsStateWithLifecycle()

    LaunchedEffect(clientId) {
        contractsViewModel.selectClient(clientId)
        accumulatedViewModel.load(clientId)
    }
    LaunchedEffect(Unit) {
        clientsViewModel.load()
        contractsViewModel.refresh()
    }

    val client = clientsState.clients.firstOrNull { it.id == clientId }

    // Once the client has been seen and then leaves the list — the
    // move to the Lixeira succeeded — the detail returns to the list.
    var seenClient by remember { mutableStateOf(false) }
    LaunchedEffect(client?.id, clientsState.isLoading, clientsState.form) {
        if (client != null) {
            seenClient = true
        } else if (seenClient && !clientsState.isLoading && clientsState.form == null) {
            onBack()
        }
    }

    val inContractsSubView = contractsInSubView(contractsState)
    val showTopBar = clientsState.form != null || inContractsSubView

    val fabActions = when {
        clientsState.form == null && !inContractsSubView && !contractsState.isLoading &&
            contractsState.errorMessage == null && contractsState.isWritable -> listOf(
            CreateAction("Novo contrato", Icons.Filled.Description) {
                contractsViewModel.openNewContract()
            },
            CreateAction("Novo equipamento", Icons.Filled.Settings) {
                contractsViewModel.openNewEquipment()
            },
        )
        contractsState.ratesContract != null && contractsState.rateForm == null &&
            contractsState.isWritable -> listOf(
            CreateAction("Nova vigência", Icons.Filled.Schedule) {
                contractsViewModel.openNewRate()
            },
        )
        else -> emptyList()
    }
    CreateFabHost(actions = fabActions) {
        Column(modifier = Modifier.fillMaxSize()) {
            if (showTopBar) {
                Row(
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(
                        onClick = {
                            if (clientsState.form != null) {
                                clientsViewModel.cancelForm()
                            } else {
                                contractsBackAction(contractsState, contractsViewModel, onBack)()
                            }
                        },
                    ) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Voltar")
                    }
                    Text(
                        text = if (clientsState.form != null) {
                            "Editar cliente"
                        } else {
                            contractsHeaderTitle(contractsState)
                        },
                        style = MaterialTheme.typography.headlineSmall,
                    )
                }
            }
            when {
                clientsState.form != null -> ClientForm(
                    form = clientsState.form!!,
                    onNameChange = { clientsViewModel.updateForm(name = it) },
                    onCnpjChange = { clientsViewModel.updateForm(cnpj = it) },
                    onEnderecoChange = { clientsViewModel.updateForm(endereco = it) },
                    onWhatsappChange = { clientsViewModel.updateForm(whatsapp = it) },
                    onSave = { clientsViewModel.save() },
                    onCancel = { clientsViewModel.cancelForm() },
                    onTrash = { clientsViewModel.requestTrash() },
                )
                contractsState.contractForm != null -> ContractForm(
                    state = contractsState,
                    viewModel = contractsViewModel,
                )
                contractsState.rateForm != null -> RateForm(
                    state = contractsState,
                    viewModel = contractsViewModel,
                )
                contractsState.equipmentForm != null -> EquipmentForm(
                    state = contractsState,
                    viewModel = contractsViewModel,
                )
                contractsState.ratesContract != null -> RatesList(
                    state = contractsState,
                    viewModel = contractsViewModel,
                )
                contractsState.isLoading -> Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center,
                ) { CircularProgressIndicator() }
                contractsState.errorMessage != null -> Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Text(text = contractsState.errorMessage!!, style = MaterialTheme.typography.bodyLarge)
                    Spacer(Modifier.height(12.dp))
                    Button(onClick = { contractsViewModel.refresh() }) { Text("Tentar novamente") }
                }
                else -> DetailMain(
                    client = client,
                    clientsState = clientsState,
                    contractsState = contractsState,
                    accumulatedTotals = accumulatedTotals,
                    accumulatedSummaries = accumulatedSummaries,
                    onEvolutionMonthSelected = { month, contractIds ->
                        contractIds.forEach { accumulatedViewModel.ensureSummary(it, month) }
                    },
                    clientsViewModel = clientsViewModel,
                    contractsViewModel = contractsViewModel,
                    onBack = onBack,
                )
            }
        }
    }

    ClientTrashDialog(state = clientsState, viewModel = clientsViewModel)
    ContractsDialogs(state = contractsState, viewModel = contractsViewModel)
}

@Composable
private fun DetailMain(
    client: ClientDto?,
    clientsState: ClientsUiState,
    contractsState: ContractsUiState,
    accumulatedTotals: com.rmasolucoes.app.data.history.ClientTotals?,
    accumulatedSummaries: Map<String, com.rmasolucoes.app.data.history.MonthSummarySlot>,
    onEvolutionMonthSelected: (String, List<String>) -> Unit,
    clientsViewModel: ClientsViewModel,
    contractsViewModel: ContractsViewModel,
    onBack: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
    ) {
        TextButton(
            onClick = onBack,
            modifier = Modifier.padding(start = 8.dp, top = 4.dp),
        ) {
            Text(
                text = "‹ Clientes",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                color = ClaraIndigo,
            )
        }
        Column(
            modifier = Modifier.padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (client == null) {
                if (clientsState.errorMessage != null) {
                    Text(
                        text = clientsState.errorMessage!!,
                        style = MaterialTheme.typography.bodyLarge,
                    )
                    Button(onClick = { clientsViewModel.load() }) { Text("Tentar novamente") }
                } else {
                    CircularProgressIndicator()
                }
            } else {
                Text(
                    text = client.name,
                    style = MaterialTheme.typography.headlineMedium,
                )
                Text(
                    text = "CNPJ ${client.cnpj?.let { ClientFormLogic.formatCnpj(it) } ?: "—"}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                // Santa Clara D2: the optional contact data, when the client has it.
                client.whatsapp?.takeIf { it.isNotBlank() }?.let { whatsapp ->
                    Text(
                        text = "WhatsApp $whatsapp",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                client.endereco?.takeIf { it.isNotBlank() }?.let { endereco ->
                    Text(
                        text = endereco,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (clientsState.isWritable) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        CardActionButton(onClick = { clientsViewModel.openEdit(client) }) {
                            Text("Editar cliente")
                        }
                        CardDangerActionButton(onClick = { clientsViewModel.requestTrashClient(client) }) {
                            Text("Enviar para a Lixeira")
                        }
                    }
                }
                clientsState.notice?.let { notice ->
                    NoticeCard(notice) { clientsViewModel.consumeNotice() }
                }
            }
        }
        Spacer(Modifier.height(14.dp))
        if (client != null && accumulatedTotals != null) {
            Column(modifier = Modifier.padding(horizontal = 20.dp)) {
                ClientAccumulatedCard(
                    totals = accumulatedTotals,
                    contracts = contractsState.contracts,
                    ratesByContract = contractsState.ratesByContract,
                    contractsCount = contractsState.contracts.size,
                )
            }
            Spacer(Modifier.height(14.dp))
            Column(modifier = Modifier.padding(horizontal = 20.dp)) {
                ClientEvolutionCard(
                    totals = accumulatedTotals,
                    contracts = contractsState.contracts,
                    ratesByContract = contractsState.ratesByContract,
                    summaries = accumulatedSummaries,
                    onMonthSelected = onEvolutionMonthSelected,
                )
            }
            Spacer(Modifier.height(14.dp))
        }
        ContractsIntegratedMain(state = contractsState, viewModel = contractsViewModel)
    }
}
