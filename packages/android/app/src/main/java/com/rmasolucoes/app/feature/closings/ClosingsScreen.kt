package com.rmasolucoes.app.feature.closings

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.clickable
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.ClosingEventDto
import com.rmasolucoes.app.core.network.ClosingErrorMessages
import com.rmasolucoes.app.data.cache.writePdfCacheFile
import com.rmasolucoes.app.data.closings.ClosingLogic
import com.rmasolucoes.app.data.closings.ClosingMonthData
import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.components.AppAlertDialog
import com.rmasolucoes.app.ui.components.AppAlertKind
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.feature.contracts.ContractRateViewModel
import com.rmasolucoes.app.ui.components.ContextChips
import com.rmasolucoes.app.ui.components.CreateAction
import com.rmasolucoes.app.ui.components.CreateFabHost
import com.rmasolucoes.app.ui.components.MonthNavRow
import com.rmasolucoes.app.ui.components.SingleContractBand
import com.rmasolucoes.app.ui.theme.ClaraIndigo
import com.rmasolucoes.app.ui.theme.ClaraOnGradient
import com.rmasolucoes.app.ui.theme.ClaraViolet
import kotlinx.coroutines.delay
import java.io.File

/**
 * Fechamento of design B «Clara» (Fase 1, increment 5): the month's full
 * cycle on the phone — the live draft, the frozen total, the external
 * invoice under the server's rule, the validated payment and the reopen —
 * with every total read from the server and the server's own PDF shared
 * through the Android share sheet.
 */
@Composable
fun ClosingsScreen(
    deepLinkContractId: String? = null,
    deepLinkMonth: String? = null,
    viewModel: ClosingsViewModel = hiltViewModel(),
    rateViewModel: ContractRateViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val vigenteDesde by rateViewModel.vigenteDesde.collectAsStateWithLifecycle()
    val context = LocalContext.current

    // The single-contract band's «vigente desde» (remediation 6).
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
            delay(6000)
            viewModel.consumeNotice()
        }
    }

    // The downloaded PDF is written to the app's cache and handed to the
    // system share sheet: the file shared is the server's own PDF.
    LaunchedEffect(state.pdfToShare) {
        val bytes = state.pdfToShare ?: return@LaunchedEffect
        val month = state.monthData?.month ?: state.month
        val dir = File(context.cacheDir, "fechamentos")
        val file = writePdfCacheFile(dir, "fechamento-$month.pdf", bytes) {
            viewModel.reportPdfShareFailure()
        }
        if (file != null) {
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "application/pdf"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, "Fechamento $month — ${state.monthData?.clientName ?: ""}")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val launched = runCatching {
                context.startActivity(Intent.createChooser(intent, "Compartilhar PDF do fechamento"))
            }.isSuccess
            if (!launched) viewModel.reportPdfShareFailure()
        }
        viewModel.consumePdf()
    }

    val showCreateFab = state.form == null && state.monthData != null &&
        state.monthData?.closing == null && !state.readOnlyOffline
    CreateFabHost(
        actions = if (showCreateFab) {
            listOf(CreateAction("Gerar fechamento", Icons.Filled.Add) { viewModel.requestCreate() })
        } else {
            emptyList()
        },
    ) {
        when {
            state.form != null -> ClosingFormContent(state, viewModel)

            state.isLoading && state.monthData == null -> CenteredLoading("Carregando o fechamento…")

            state.errorMessage != null && state.monthData == null -> Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(20.dp),
            ) {
                Text("Fechamento", style = MaterialTheme.typography.headlineMedium)
                Spacer(Modifier.height(16.dp))
                AppAlertCard(
                    alert = AlertPresentation.fromMessage(state.errorMessage!!, title = "Não foi possível carregar"),
                )
                Spacer(Modifier.height(10.dp))
                OutlinedButton(onClick = viewModel::load) { Text("Tentar novamente") }
            }

            else -> ClosingsContent(state, viewModel, vigenteDesde)
        }

    }

    ClosingDialogs(state, viewModel)
}

/**
 * The Fechamento confirmation dialogs (create, forward transition,
 * release a new payment), shared by the Fechamento screen and the
 * closing wizard (organization remediation, 21/12/2026): the same
 * confirmations, whichever surface asked for the action.
 */
@Composable
internal fun ClosingDialogs(state: ClosingsUiState, viewModel: ClosingsViewModel) {
    if (state.pendingCreate) {
        AlertDialog(
            onDismissRequest = viewModel::dismissCreate,
            title = { Text("Gerar fechamento") },
            text = {
                Text(
                    "Gerar o fechamento de ${BrFormat.monthLabel(state.month)}? Ele nasce em rascunho: " +
                        "o total continua acompanhando os lançamentos até ser enviado para conferência.",
                )
            },
            confirmButton = {
                Button(onClick = viewModel::confirmCreate) { Text("Gerar fechamento") }
            },
            dismissButton = {
                TextButton(onClick = viewModel::dismissCreate) { Text("Cancelar") }
            },
        )
    }

    state.pendingTransitionTo?.let { to ->
        val label = ClosingLogic.transitionLabel(state.monthData?.closing?.state) ?: "Continuar"
        AlertDialog(
            onDismissRequest = viewModel::dismissTransition,
            title = { Text(label) },
            text = {
                Text(
                    when (to) {
                        "SENT" -> "Enviar o fechamento para conferência? O total de " +
                            "${state.monthData?.let { BrFormat.brl(it.totalCents) } ?: ""} fica congelado " +
                            "a partir daqui e os lançamentos do mês não podem mais mudar."
                        "BILLED" -> if (state.monthData?.closing?.invoiceNumber != null) {
                            "Marcar o fechamento como faturado? A fatura externa registrada " +
                                "passa a ser o documento oficial deste fechamento."
                        } else {
                            // The button is closed in this case (H-02); the
                            // dialog never presupposes an invoice that is
                            // not there if it is ever reached anyway.
                            "Marcar o fechamento como faturado? Registre a fatura externa " +
                                "antes de concluir esta etapa."
                        }
                        else -> "Continuar com esta ação?"
                    },
                )
            },
            confirmButton = {
                Button(onClick = viewModel::confirmTransition) { Text(label) }
            },
            dismissButton = {
                TextButton(onClick = viewModel::dismissTransition) { Text("Cancelar") }
            },
        )
    }

    if (state.pendingReleaseNewPayment) {
        AlertDialog(
            onDismissRequest = viewModel::dismissReleaseNewPayment,
            title = { Text("Liberar novo registro") },
            text = {
                Text(
                    "A leitura nova do servidor não encontrou o pagamento anterior. Liberar um novo " +
                        "registro mesmo assim? Se a tentativa anterior ainda estiver em curso, confira o " +
                        "histórico antes de registrar para não duplicar o pagamento.",
                )
            },
            confirmButton = {
                Button(onClick = viewModel::confirmReleaseNewPayment) { Text("Liberar novo registro") }
            },
            dismissButton = {
                TextButton(onClick = viewModel::dismissReleaseNewPayment) { Text("Voltar") }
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
private fun ClosingsContent(
    state: ClosingsUiState,
    viewModel: ClosingsViewModel,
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
            Text("Fechamento", style = MaterialTheme.typography.headlineMedium)
            Spacer(Modifier.height(2.dp))
            Text(
                text = data?.let { "${it.clientName} · ${BrFormat.monthLabel(state.month)}" }
                    ?: BrFormat.monthLabel(state.month),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            Spacer(Modifier.height(14.dp))

            // The shared context selector, as in Lançamentos (affordance
            // audit, 21/12/2026): labelled strong chips for client and
            // contract instead of the old near-invisible FilterChips.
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
                    // One contract only: the quiet identifying band
                    // instead of a one-chip selector (remediation 6).
                    context.contracts.singleOrNull()?.let { contract ->
                        Spacer(Modifier.height(10.dp))
                        SingleContractBand(
                            contractTypeLabel = ContractFormLogic.contractTypeLabel(contract),
                            vigenteDesdeLabel = vigenteDesde?.let { EntryFormLogic.formatDateBr(it) },
                        )
                    }
                }
            }

            // Month navigation: one-line buttons, month centred with
            // its own weight (remediation 2).
            MonthNavRow(
                monthLabel = BrFormat.monthLabel(state.month),
                onPrevious = { viewModel.shiftMonth(-1) },
                onNext = { viewModel.shiftMonth(1) },
            )

            if (state.cachedAtLabel != null) {
                InfoBanner("Sem conexão — mostrando os dados de ${state.cachedAtLabel}. As ações do fechamento ficam disponíveis quando a conexão voltar.")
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

            AppAlertDialog(alert = state.actionAlert, onDismiss = viewModel::dismissActionAlert)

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

            // The month total: the server's summary (frozen once sent), in the hero.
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
                    Text(
                        if (data.closing == null || data.closing.state == "DRAFT") "Total apurado (prévia)" else "Total apurado",
                        color = ClaraOnGradient.copy(alpha = 0.85f),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    Text(
                        BrFormat.brl(data.totalCents),
                        color = ClaraOnGradient,
                        style = MaterialTheme.typography.headlineLarge,
                        fontWeight = FontWeight.ExtraBold,
                    )
                    val detail = buildString {
                        append("${data.visitsCount} ${if (data.visitsCount == 1) "visita" else "visitas"}")
                        append(" · ${data.contractLabel}")
                        append(" · Situação: ${ClosingLogic.stateLabel(data.closing?.state)}")
                    }
                    Text(detail, color = ClaraOnGradient.copy(alpha = 0.85f), style = MaterialTheme.typography.bodyMedium)
                }
            }

            Spacer(Modifier.height(14.dp))

            MonthBreakdown(data)

            Spacer(Modifier.height(14.dp))

            if (data.closing == null) {
                Card(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        Text(
                            "Sem fechamento neste mês",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "Use o botão + para gerar o fechamento: ele nasce em rascunho e o total " +
                                "continua acompanhando os lançamentos até o envio para conferência.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                Spacer(Modifier.height(14.dp))
                ClosingHistoryCard(events = emptyList(), state = null)
                return@Column
            }

            val closing = data.closing

            closing.reopenedReason?.takeIf { closing.state == "DRAFT" && it.isNotBlank() }?.let { reason ->
                InfoBanner("Este fechamento foi reaberto. Motivo registrado: $reason")
                Spacer(Modifier.height(10.dp))
            }

            InvoiceSection(state, viewModel, data)

            Spacer(Modifier.height(14.dp))

            PaymentSection(state, viewModel, data)

            // The history card is always present, as on the web panel
            // (AV-07, visual audit 31/12/2026): even a month with no events
            // carries the «Entenda as situações» guide, collapsed by default.
            Spacer(Modifier.height(14.dp))
            ClosingHistoryCard(events = closing.events, state = closing.state)

            Spacer(Modifier.height(14.dp))

            // Actions of the cycle at the very end, exactly the ones the
            // server allows now. (The invoice/payment register buttons
            // stay inside their own sections, above.)
            val offline = state.readOnlyOffline
            // «Marcar como faturado» closes while billing is blocked
            // (no invoice, or invoice below the total — audit H-01/H-02):
            // the reason stands right under the button, as the web's
            // difference panel does for the same button.
            val billingBlocked = ClosingLogic.billingBlocked(closing)
            ClosingLogic.transitionLabel(closing.state)?.let { label ->
                Button(
                    onClick = viewModel::requestTransition,
                    enabled = !offline && !billingBlocked,
                    modifier = Modifier.fillMaxWidth(),
                ) { Text(label) }
                if (billingBlocked) {
                    Text(
                        ClosingLogic.billingBlockReason(closing) ?: "",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }
                Spacer(Modifier.height(8.dp))
            }
            if (ClosingLogic.canReopen(closing.state)) {
                OutlinedButton(
                    onClick = viewModel::openReopenForm,
                    enabled = !offline,
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("Reabrir fechamento") }
                Spacer(Modifier.height(8.dp))
            }
            OutlinedButton(
                onClick = viewModel::downloadPdf,
                enabled = !offline && !state.isPdfBusy,
                modifier = Modifier.fillMaxWidth(),
            ) {
                if (state.isPdfBusy) {
                    CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.height(16.dp))
                    Spacer(Modifier.height(0.dp))
                    Text("  Gerando o PDF…")
                } else {
                    Text("Baixar / compartilhar PDF")
                }
            }
        }
    }
}

@Composable
private fun MonthBreakdown(data: ClosingMonthData) {
    Card(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Text("Resumo do mês", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(6.dp))
            if (data.totalMinutes > 0) {
                DetailLine("Horas trabalhadas", EntryFormLogic.durationLabel(data.totalMinutes))
                if (data.specialMinutes > 0 || data.extraMinutes > 0) {
                    // The band breakdown does not fit the label-value row:
                    // as one long value ("Normal 3:00 · Extra 6:00 ·
                    // Especial 4:00") it squeezed against its label and
                    // broke the card's grid on a real phone (Wilkin's
                    // screenshot, 27/12/2026). The label takes its own
                    // line and each band becomes a row of the same grid —
                    // which also lets the three values read as the sum
                    // they are against «Horas trabalhadas».
                    Text(
                        "Faixas",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 2.dp),
                    )
                    DetailLine("Normal", EntryFormLogic.durationLabel(data.normalMinutes))
                    DetailLine("Extra", EntryFormLogic.durationLabel(data.extraMinutes))
                    DetailLine("Especial", EntryFormLogic.durationLabel(data.specialMinutes))
                }
            }
            if (data.fixedMonthly) {
                data.fixedFeeCents?.let { DetailLine("Mensalidade", BrFormat.brl(it)) }
            } else if (data.contractLabel == "Abono") {
                data.retainerFeeCents?.let { DetailLine("Abono do mês", BrFormat.brl(it)) }
                DetailLine("Visitas incluídas usadas", "${data.includedUsed} de ${data.includedVisits}")
                if (data.excessVisits > 0) {
                    DetailLine("Visitas excedentes", data.excessVisits.toString())
                }
            }
            if (data.parts.isNotEmpty()) {
                Spacer(Modifier.height(6.dp))
                Text("Peças do mês", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
                // Each part reads under the day of the visit it was changed in, crossed by
                // entry id, instead of a loose list: the operator sees when each part entered
                // the month, the same reading the web breakdown gives.
                ClosingLogic.partsByVisit(data.parts, data.visits).forEach { group ->
                    group.date?.let { date ->
                        Text(
                            "Visita de ${EntryFormLogic.formatDateBr(date)}",
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    }
                    group.parts.forEach { part ->
                        DetailLine(part.name, BrFormat.brl(part.costCents))
                    }
                }
                DetailLine("Total de peças", BrFormat.brl(data.partsTotalCents))
            }
            Text(
                "Os valores são os do servidor: a prévia acompanha os lançamentos e, depois do envio, fica congelada.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 6.dp),
            )
        }
    }
}

@Composable
private fun InvoiceSection(state: ClosingsUiState, viewModel: ClosingsViewModel, data: ClosingMonthData) {
    val closing = data.closing ?: return
    Card(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Text("Fatura externa da Receita Federal", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(6.dp))
            when {
                // A reopened draft keeps the invoice it had (audit H-04):
                // show it, and warn when the live total no longer matches
                // it — the web's `invoiceDiverges` warning, same words.
                closing.state == "DRAFT" && closing.invoiceNumber != null -> {
                    Text(
                        "Este fechamento foi reaberto e a fatura registrada foi mantida:",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(4.dp))
                    DetailLine("Número", closing.invoiceNumber ?: "")
                    DetailLine("Total da fatura", closing.invoiceTotalCents?.let { BrFormat.brl(it) } ?: "")
                    DetailLine(
                        "Emissão",
                        closing.invoiceIssuedAt?.let { EntryFormLogic.formatDateBr(it) } ?: "",
                    )
                    ClosingLogic.draftInvoiceDivergenceText(closing, data.totalCents)?.let { divergence ->
                        Spacer(Modifier.height(10.dp))
                        AppAlertCard(
                            alert = AlertContent(title = "Confira os valores", body = divergence),
                            kind = AppAlertKind.WARNING,
                        )
                    }
                }
                closing.state == "DRAFT" -> Text(
                    "O fechamento está em rascunho. Envie para conferência para registrar a fatura externa.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                closing.invoiceNumber == null -> {
                    Text(
                        if (closing.state == "PAID") {
                            "Este fechamento está pago e não tem fatura externa registrada."
                        } else {
                            "Registre o número, o total e a emissão da fatura externa para liberar o pagamento."
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                else -> {
                    DetailLine("Número", closing.invoiceNumber ?: "")
                    DetailLine("Total da fatura", closing.invoiceTotalCents?.let { BrFormat.brl(it) } ?: "")
                    DetailLine(
                        "Emissão",
                        closing.invoiceIssuedAt?.let { EntryFormLogic.formatDateBr(it) } ?: "",
                    )
                    DetailLine(
                        "Vencimento",
                        closing.dueDate?.let { EntryFormLogic.formatDateBr(it) } ?: "",
                    )
                }
            }

            ClosingLogic.differenceText(closing)?.let { text ->
                Spacer(Modifier.height(10.dp))
                val kind = when (ClosingLogic.differenceKind(closing)) {
                    ClosingLogic.DifferenceKind.MATCHES -> AppAlertKind.SUCCESS
                    ClosingLogic.DifferenceKind.ABOVE -> AppAlertKind.WARNING
                    else -> AppAlertKind.ERROR
                }
                val title = when (ClosingLogic.differenceKind(closing)) {
                    ClosingLogic.DifferenceKind.MATCHES -> "Fatura confere"
                    ClosingLogic.DifferenceKind.ABOVE -> "Fatura maior que o apurado"
                    else -> "Falta valor na fatura"
                }
                AppAlertCard(alert = AlertContent(title = title, body = text), kind = kind)
            }

            if (ClosingLogic.invoiceEditable(closing.state) && !state.readOnlyOffline) {
                Spacer(Modifier.height(10.dp))
                Button(onClick = viewModel::openInvoiceForm, modifier = Modifier.fillMaxWidth()) {
                    Text(if (closing.invoiceNumber == null) "Registrar fatura" else "Corrigir fatura")
                }
            }
            if (closing.state == "PAID" && closing.invoiceNumber != null) {
                Spacer(Modifier.height(6.dp))
                Text(
                    "A fatura de um fechamento pago não pode ser alterada. Reabra o fechamento para corrigir a fatura.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun PaymentSection(state: ClosingsUiState, viewModel: ClosingsViewModel, data: ClosingMonthData) {
    val closing = data.closing ?: return
    Card(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Text("Pagamento", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(6.dp))
            when {
                closing.state == "PAID" -> {
                    DetailLine("Recebido em", ClosingLogic.dateTimeLabel(closing.paidAt))
                    DetailLine("Valor", closing.paidAmountCents?.let { BrFormat.brl(it) } ?: "")
                    DetailLine("Referência PIX", closing.pixReference ?: "")
                    DetailLine(
                        "Pagador",
                        closing.payerCnpj?.let { ClosingErrorMessages.formatCnpj(it) } ?: "",
                    )
                }
                closing.state == "BILLED" -> {
                    if (closing.invoiceNumber != null) {
                        Text(
                            "Fatura registrada: ${closing.invoiceTotalCents?.let { BrFormat.brl(it) } ?: ""} · " +
                                "CNPJ do cliente: ${data.clientCnpj?.let { ClosingErrorMessages.formatCnpj(it) } ?: "—"}. " +
                                "Informe o valor e o CNPJ exatamente como no comprovante.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    } else {
                        Text(
                            "Registre a fatura externa antes de marcar o fechamento como pago.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (ClosingLogic.paymentBlocked(closing)) {
                        // The invoice was corrected below the total in
                        // BILLED (audit H-03): the web hides its payment
                        // form here — the button becomes its blocked text.
                        Spacer(Modifier.height(10.dp))
                        AppAlertCard(
                            alert = AlertContent(
                                title = "Pagamento bloqueado",
                                body = ClosingLogic.PAYMENT_BLOCKED_TEXT,
                            ),
                            kind = AppAlertKind.ERROR,
                        )
                    } else if (!ClosingLogic.historyUsable(closing.paymentHistoryStatus)) {
                        Spacer(Modifier.height(10.dp))
                        AppAlertCard(
                            alert = AlertContent(
                                title = "Histórico inconsistente",
                                body = "O histórico de pagamentos deste fechamento está inconsistente " +
                                    "e o pagamento fica bloqueado até ser resolvido.",
                            ),
                            kind = AppAlertKind.WARNING,
                        )
                    } else if (!state.readOnlyOffline && closing.invoiceNumber != null) {
                        Spacer(Modifier.height(10.dp))
                        Button(onClick = viewModel::openPaymentForm, modifier = Modifier.fillMaxWidth()) {
                            Text("Registrar pagamento")
                        }
                    }
                }
                else -> Text(
                    "O pagamento é registrado depois que o fechamento é faturado, com a fatura externa conferida.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            val recorded = ClosingLogic.recordedPayments(closing)
            if (recorded.isNotEmpty() || closing.pendingPayment != null) {
                Spacer(Modifier.height(10.dp))
                Text(
                    "Histórico de pagamentos",
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(Modifier.height(4.dp))
                recorded.forEach { payment ->
                    PaymentHistoryLine(
                        title = ClosingLogic.paymentSourceLabel(payment.source),
                        payment = payment,
                        pending = false,
                    )
                }
                closing.pendingPayment?.let { pending ->
                    PaymentHistoryLine(
                        title = "${ClosingLogic.paymentSourceLabel(pending.source)} · pendente de confirmação",
                        payment = pending,
                        pending = true,
                    )
                }
            }
        }
    }
}

@Composable
private fun PaymentHistoryLine(
    title: String,
    payment: com.rmasolucoes.app.core.network.ClosingPaymentDto,
    pending: Boolean,
) {
    Column(Modifier.padding(vertical = 4.dp)) {
        Text(title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
        Text(
            "${payment.amountCents?.let { BrFormat.brl(it) } ?: "—"} · ${ClosingLogic.dateTimeLabel(payment.paidAt)}" +
                (payment.pixReference?.let { " · ${ClosingErrorMessages.pixReferenceLabel(it)}" } ?: "") +
                (payment.payerCnpj?.let { " · ${ClosingErrorMessages.formatCnpj(it)}" } ?: "") +
                if (pending) " · ainda não confirmado no histórico" else "",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/**
 * The closing's history as one collapsible card (organization
 * remediation, 21/12/2026): the header always reads — title, event
 * count and chevron — and the events unfold inside the same card,
 * divided, only when the operator asks. Collapsed by default.
 */
@Composable
private fun ClosingHistoryCard(events: List<ClosingEventDto>, state: String?) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(enabled = events.isNotEmpty()) { expanded = !expanded }
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "Histórico do fechamento",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f),
            )
            if (events.isNotEmpty()) {
                Box(
                    modifier = Modifier
                        .background(
                            color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f),
                            shape = RoundedCornerShape(50),
                        )
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                ) {
                    Text(
                        text = if (events.size == 1) "1 evento" else "${events.size} eventos",
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.SemiBold,
                        color = ClaraIndigo,
                    )
                }
                Icon(
                    imageVector = if (expanded) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore,
                    contentDescription = if (expanded) "Recolher histórico" else "Expandir histórico",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        if (events.isNotEmpty()) {
            if (expanded) {
                events.forEachIndexed { index, event ->
                    if (index > 0) {
                        HorizontalDivider(
                            modifier = Modifier.padding(horizontal = 16.dp),
                            color = MaterialTheme.colorScheme.outlineVariant,
                        )
                    }
                    Column(Modifier.padding(horizontal = 16.dp, vertical = 10.dp)) {
                        Text(
                            ClosingLogic.eventLabel(event),
                            style = MaterialTheme.typography.bodyLarge,
                            fontWeight = FontWeight.SemiBold,
                        )
                        val subtitle = ClosingLogic.eventSubtitle(event)
                        if (subtitle.isNotBlank()) {
                            Text(
                                subtitle,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        event.reason?.takeIf { it.isNotBlank() }?.let { reason ->
                            Text(
                                "Motivo: $reason",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Text(
                            ClosingLogic.dateTimeLabel(event.createdAt),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                Spacer(Modifier.height(6.dp))
            }
        } else {
            Text(
                text = if (state == null) "Ainda não há fechamento para este mês." else "Nenhum evento registrado ainda.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 2.dp),
            )
        }
        HorizontalDivider(
            modifier = Modifier.padding(horizontal = 16.dp),
            color = MaterialTheme.colorScheme.outlineVariant,
        )
        ClosingStatusGuide(state = state)
    }
}

private val closingStatusMeanings = listOf(
    Triple("DRAFT", "Rascunho", "Mês aberto para lançamentos e correções. O cálculo acompanha as alterações em tempo real."),
    Triple("SENT", "Enviado", "Fechamento enviado ao cliente para conferência. O valor é congelado e novas alterações ficam bloqueadas."),
    Triple("BILLED", "Faturado", "Nota emitida e cobrança registrada. O mês permanece congelado."),
    Triple("PAID", "Pago", "Cobrança liquidada. O ciclo do mês está encerrado."),
)

/** The web's «Entenda as situações» guide, collapsed by default (AV-07). */
@Composable
internal fun ClosingStatusGuide(state: String?) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)) {
        TextButton(
            onClick = { expanded = !expanded },
            contentPadding = PaddingValues(horizontal = 0.dp, vertical = 4.dp),
        ) {
            Text("Entenda as situações")
            Icon(
                imageVector = if (expanded) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore,
                contentDescription = if (expanded) "Recolher situações" else "Expandir situações",
                modifier = Modifier.padding(start = 4.dp),
            )
        }
        if (expanded) {
            Column(Modifier.padding(bottom = 12.dp)) {
                Text(
                    text = "Situações do fechamento",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                closingStatusMeanings.forEach { (code, label, meaning) ->
                    Column(Modifier.padding(top = 8.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                            )
                            if (code == state) {
                                Text(
                                    text = "atual",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = ClaraIndigo,
                                    modifier = Modifier.padding(start = 6.dp),
                                )
                            }
                        }
                        Text(
                            text = meaning,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun DetailLine(label: String, value: String) {
    if (value.isBlank()) return
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 2.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        // The label takes the room that is left and wraps inside it: a
        // long part name must not crush its value against the right edge
        // (the same grid the «Faixas» row broke before its split above).
        Text(
            label,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier
                .weight(1f)
                .padding(end = 12.dp),
        )
        Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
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
