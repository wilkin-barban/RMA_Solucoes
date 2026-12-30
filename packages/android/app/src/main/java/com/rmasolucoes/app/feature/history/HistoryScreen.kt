package com.rmasolucoes.app.feature.history

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material3.Button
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.HistoryRowDto
import com.rmasolucoes.app.data.cache.writePdfCacheFile
import com.rmasolucoes.app.data.clients.ClientFormLogic
import com.rmasolucoes.app.data.history.HistoryLogic
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.components.CardActionButton
import com.rmasolucoes.app.ui.components.ClaraFilterChip
import java.io.File

/**
 * Histórico (Fase 2, increment 3): the web panel's archive on the phone —
 * every sent, billed or paid month, with the web's filters and order.
 * «Abrir mês» hands the month to Fechamento, where the cycle (payment,
 * reopen, PDF) already lives; the PDF button shares the server's own
 * file and the WhatsApp action shares the web's summary text.
 */
@Composable
fun HistoryScreen(
    onBack: () -> Unit,
    onOpenClosing: (contractId: String, month: String) -> Unit,
    viewModel: HistoryViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current

    // Reload on entry (the house pattern in Parts and Minha Conta):
    // returning from «Abrir mês» after registering a payment there must
    // not keep showing the pre-payment archive.
    LaunchedEffect(Unit) { viewModel.load() }

    // The downloaded PDF goes to the app's cache and out through the
    // system share sheet — the same route Fechamento uses.
    LaunchedEffect(state.pdfToShare) {
        val share = state.pdfToShare ?: return@LaunchedEffect
        val dir = File(context.cacheDir, "fechamentos")
        val file = writePdfCacheFile(dir, "fechamento-${share.month}.pdf", share.bytes) {
            viewModel.reportPdfShareFailure()
        }
        if (file != null) {
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "application/pdf"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, "Fechamento ${share.month} — ${share.clientName}")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val launched = runCatching {
                context.startActivity(Intent.createChooser(intent, "Compartilhar PDF do fechamento"))
            }.isSuccess
            if (!launched) viewModel.reportPdfShareFailure()
        }
        viewModel.consumePdf()
    }

    // The WhatsApp summary is plain text through the same share sheet.
    LaunchedEffect(state.summaryToShare) {
        val summary = state.summaryToShare ?: return@LaunchedEffect
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, summary)
        }
        context.startActivity(Intent.createChooser(intent, "Compartilhar resumo"))
        viewModel.consumeSummary()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Voltar")
            }
            Text(text = "Histórico", style = MaterialTheme.typography.headlineSmall)
        }

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item {
                Text(
                    text = "O Histórico mostra apenas meses enviados, faturados ou pagos. " +
                        "Um mês em rascunho ainda não aparece aqui: consulte e avance o " +
                        "rascunho no módulo Fechamento.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            item { HistoryFilters(state = state, viewModel = viewModel) }

            if (state.filters.clientId != null) {
                item {
                    Card(
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.surfaceVariant,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "Cliente filtrado: ${state.clientFilterLabel ?: "cliente selecionado"}",
                                style = MaterialTheme.typography.bodyMedium,
                                modifier = Modifier.weight(1f),
                            )
                            OutlinedButton(onClick = viewModel::removeClientFilter) {
                                Text("Remover filtro")
                            }
                        }
                    }
                }
            }

            if (state.cachedAtLabel != null) {
                item {
                    Text(
                        text = "Sem conexão — mostrando os dados de ${state.cachedAtLabel}. " +
                            "Toque em «Tentar novamente» para atualizar.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            when {
                state.isLoading -> item {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 32.dp),
                        contentAlignment = Alignment.Center,
                    ) { CircularProgressIndicator() }
                }

                state.errorMessage != null && state.rows.isEmpty() -> item {
                    AppAlertCard(
                        alert = AlertPresentation.fromMessage(
                            state.errorMessage!!,
                            title = "Não foi possível carregar",
                        ),
                    )
                    Spacer(Modifier.height(10.dp))
                    OutlinedButton(onClick = viewModel::load) { Text("Tentar novamente") }
                }

                else -> {
                    item {
                        Text(
                            text = "${state.rows.size} ${if (state.rows.size == 1) "resultado" else "resultados"}",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (state.rows.isEmpty()) {
                        item {
                            Card(
                                shape = RoundedCornerShape(18.dp),
                                colors = CardDefaults.cardColors(
                                    containerColor = MaterialTheme.colorScheme.surface,
                                ),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    text = "Nenhum mês fechado para os filtros selecionados.",
                                    style = MaterialTheme.typography.bodyLarge,
                                    modifier = Modifier.padding(16.dp),
                                )
                            }
                        }
                    } else {
                        items(state.rows, key = { it.closingId }) { row ->
                            HistoryRowCard(
                                row = row,
                                contractLabel = state.contractLabelFor(row.contractId),
                                isSharingPdf = state.isSharingPdf,
                                onOpenMonth = { onOpenClosing(row.contractId, row.month) },
                                onDownloadPdf = { viewModel.downloadPdf(row) },
                                onShareSummary = { viewModel.shareSummary(row) },
                                onFilterClient = { viewModel.filterByClient(row) },
                            )
                        }
                    }
                }
            }

            item { Spacer(Modifier.height(16.dp)) }
        }
    }

    state.shareError?.let { alert ->
        // One alert at a time, dismissed by the operator.
        androidx.compose.material3.AlertDialog(
            onDismissRequest = viewModel::consumeShareError,
            title = { Text(alert.title) },
            text = { Text(alert.body) },
            confirmButton = {
                Button(onClick = viewModel::consumeShareError) { Text("Entendi") }
            },
        )
    }
}

@Composable
internal fun HistoryFiltersHeader(
    expanded: Boolean,
    hasActiveFilters: Boolean,
    onToggle: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clickable(onClick = onToggle)
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = "Filtros",
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.weight(1f),
        )
        if (hasActiveFilters) {
            Text(
                text = "ativos",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.width(6.dp))
        }
        Icon(
            imageVector = if (expanded) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore,
            contentDescription = if (expanded) "Recolher filtros" else "Expandir filtros",
        )
    }
}

@Composable
private fun HistoryFilters(state: HistoryUiState, viewModel: HistoryViewModel) {
    val filters = state.filters
    // Collapsed until asked (auditoria Android 30/12/2026, H6): the panel
    // used to take ~75% of the first screen before the first result. It
    // opens already expanded when a filter is active, so what is
    // filtering the list is never hidden.
    var expanded by remember {
        mutableStateOf(!filters.isBlank || state.clientFilterLabel != null)
    }
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            HistoryFiltersHeader(
                expanded = expanded,
                hasActiveFilters = !filters.isBlank || state.clientFilterLabel != null,
                onToggle = { expanded = !expanded },
            )
            if (expanded) {
            OutlinedTextField(
                value = filters.client,
                onValueChange = viewModel::onClientTextChange,
                label = { Text("Cliente ou CNPJ") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = filters.year,
                onValueChange = viewModel::onYearChange,
                label = { Text("Ano") },
                singleLine = true,
                isError = state.yearError != null,
                supportingText = state.yearError?.let { error -> { Text(error) } },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                modifier = Modifier.fillMaxWidth(),
            )

            Text("Mês", style = MaterialTheme.typography.labelLarge)
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                ClaraFilterChip(
                    selected = filters.month.isEmpty(),
                    onClick = { viewModel.onMonthChange("") },
                    label = "Todos",
                )
                for (month in 1..12) {
                    val value = month.toString().padStart(2, '0')
                    ClaraFilterChip(
                        selected = filters.month == value,
                        onClick = { viewModel.onMonthChange(value) },
                        label = value,
                    )
                }
            }

            Text("Tipo de contrato", style = MaterialTheme.typography.labelLarge)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ClaraFilterChip(
                    selected = filters.contractType.isEmpty(),
                    onClick = { viewModel.onContractTypeChange("") },
                    label = "Todos",
                )
                ClaraFilterChip(
                    selected = filters.contractType == "VARIABLE",
                    onClick = { viewModel.onContractTypeChange("VARIABLE") },
                    label = "Variável",
                )
                ClaraFilterChip(
                    selected = filters.contractType == "FIXED_MONTHLY",
                    onClick = { viewModel.onContractTypeChange("FIXED_MONTHLY") },
                    label = "Mensal fixo",
                )
            }

            Text("Pagamento", style = MaterialTheme.typography.labelLarge)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ClaraFilterChip(
                    selected = filters.paymentStatus.isEmpty(),
                    onClick = { viewModel.onPaymentStatusChange("") },
                    label = "Todos",
                )
                ClaraFilterChip(
                    selected = filters.paymentStatus == "pending",
                    onClick = { viewModel.onPaymentStatusChange("pending") },
                    label = "Pendente",
                )
                ClaraFilterChip(
                    selected = filters.paymentStatus == "paid",
                    onClick = { viewModel.onPaymentStatusChange("paid") },
                    label = "Pago",
                )
            }

            if (state.contractOptions.isNotEmpty()) {
                Text("Contrato", style = MaterialTheme.typography.labelLarge)
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    ClaraFilterChip(
                        selected = filters.contractId == null,
                        onClick = { viewModel.onContractChange(null) },
                        label = "Todos",
                    )
                    state.contractOptions.forEach { (id, label) ->
                        ClaraFilterChip(
                            selected = filters.contractId == id,
                            onClick = { viewModel.onContractChange(id) },
                            label = label,
                        )
                    }
                }
            }

            if (!filters.isBlank || state.clientFilterLabel != null) {
                CardActionButton(onClick = viewModel::clearFilters) { Text("Limpar filtros") }
            }
            }
        }
    }
}

@Composable
private fun HistoryRowCard(
    row: HistoryRowDto,
    contractLabel: String?,
    isSharingPdf: Boolean,
    onOpenMonth: () -> Unit,
    onDownloadPdf: () -> Unit,
    onShareSummary: () -> Unit,
    onFilterClient: () -> Unit,
) {
    val paid = row.paymentStatus == "paid"
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = "${row.clientName} · ${BrFormat.monthLabel(row.month)}",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                )
                Card(
                    shape = RoundedCornerShape(50),
                    colors = CardDefaults.cardColors(
                        containerColor = if (paid) {
                            MaterialTheme.colorScheme.primaryContainer
                        } else {
                            MaterialTheme.colorScheme.secondaryContainer
                        },
                    ),
                ) {
                    Text(
                        text = if (paid) "Pago" else "Pendente",
                        style = MaterialTheme.typography.labelMedium,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
            Spacer(Modifier.height(4.dp))
            Text(
                text = "CNPJ: ${row.clientCnpj?.takeIf { it.isNotBlank() }?.let { ClientFormLogic.formatCnpj(it) } ?: "—"} · ${HistoryLogic.typeLabel(row)}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            // Santa Clara H3: the card names its contract with the one label, like the web.
            if (contractLabel != null) {
                Text(
                    text = "Contrato: $contractLabel",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(Modifier.height(10.dp))
            HistoryFact("Total calculado", row.calculatedTotalCents?.let { BrFormat.brl(it) } ?: "—")
            HistoryFact(
                "Fatura externa da Receita Federal",
                "${row.invoiceNumber ?: "—"} · ${row.invoiceTotalCents?.let { BrFormat.brl(it) } ?: "—"}",
            )
            HistoryFact("Vencimento", HistoryLogic.dateBr(row.dueDate))
            HistoryFact("Pago em", HistoryLogic.dateBr(row.paidAt))
            Spacer(Modifier.height(12.dp))
            // One action per row, full width (remediation round 2 — the
            // approved mockup): two buttons sharing a row squeezed
            // «Histórico do cliente» into a circle of stacked syllables.
            // The hierarchy is unchanged: primary, outline, tonal, tonal.
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = onOpenMonth, modifier = Modifier.fillMaxWidth()) { Text("Abrir mês") }
                if (row.internalPdfAvailable) {
                    OutlinedButton(
                        onClick = onDownloadPdf,
                        enabled = !isSharingPdf,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Baixar PDF interno")
                    }
                }
                CardActionButton(onClick = onShareSummary, modifier = Modifier.fillMaxWidth()) { Text("Resumo para WhatsApp") }
                CardActionButton(onClick = onFilterClient, modifier = Modifier.fillMaxWidth()) { Text("Histórico do cliente") }
            }
        }
    }
}

@Composable
private fun HistoryFact(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.weight(1f),
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Medium,
        )
    }
}
