package com.rmasolucoes.app.feature.closings

import androidx.compose.foundation.background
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.ClosingErrorMessages
import com.rmasolucoes.app.data.closings.ClosingLogic
import com.rmasolucoes.app.feature.entries.MaskedDateField
import com.rmasolucoes.app.feature.entries.MaskedMoneyField
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.components.AppAlertDialog
import com.rmasolucoes.app.ui.components.AppAlertKind

/**
 * The Fechamento forms (invoice, payment, reopen), one full-screen form at
 * a time like Lançamentos: one alert at the top, the server's own texts,
 * and — for the payment — the uncertain-result lock the web applies: after
 * a lost answer the form cannot register anything until a fresh server
 * read says where the attempt landed.
 */
/**
 * A checkbox confirmation whose WHOLE row toggles — box and label alike
 * (the H-07 pattern from Lançamentos). A bare [Checkbox] beside a [Text]
 * leaves the label blind: tapping the words does nothing (finding N-01
 * of the re-audit, on the repayment confirmation). The checkbox itself
 * carries no click handler; the row owns it with the checkbox role.
 */
@Composable
private fun ConfirmationRow(
    checked: Boolean,
    text: String,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .padding(vertical = 6.dp)
            .toggleable(
                value = checked,
                role = Role.Checkbox,
                onValueChange = onCheckedChange,
            ),
    ) {
        Checkbox(checked = checked, onCheckedChange = null)
        Text(text, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
fun ClosingFormContent(state: ClosingsUiState, viewModel: ClosingsViewModel) {
    val form = state.form ?: return
    when (form.kind) {
        ClosingFormKind.INVOICE -> InvoiceForm(state, viewModel)
        ClosingFormKind.PAYMENT -> PaymentForm(state, viewModel)
        ClosingFormKind.REOPEN -> ReopenForm(state, viewModel)
    }
}

@Composable
private fun FormShell(
    title: String,
    subtitle: String,
    alert: com.rmasolucoes.app.core.network.AlertContent?,
    content: @Composable () -> Unit,
) {
    Box(Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 20.dp),
        ) {
            Text(title, style = MaterialTheme.typography.headlineMedium)
            Text(
                subtitle,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(14.dp))
            content()
        }
        // The save refusal of the three forms that share this shell is a
        // window now, not the card that used to sit at the top of the
        // scroll, far from the button at its end (remediation, 25/12/2026).
        AppAlertDialog(alert = alert)
    }
}

@Composable
private fun FormField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    enabled: Boolean = true,
    keyboardType: KeyboardType = KeyboardType.Text,
    supportingText: String? = null,
    singleLine: Boolean = true,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        enabled = enabled,
        singleLine = singleLine,
        keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
        supportingText = supportingText?.let { text -> { Text(text) } },
        modifier = Modifier.fillMaxWidth(),
    )
    Spacer(Modifier.height(10.dp))
}

@Composable
private fun InvoiceForm(state: ClosingsUiState, viewModel: ClosingsViewModel) {
    val form = state.form ?: return
    val draft = form.invoiceDraft
    val data = state.monthData
    FormShell(
        title = "Fatura externa da Receita Federal",
        subtitle = "${data?.clientName ?: ""} · ${data?.let { BrFormat.monthLabel(it.month) } ?: ""}",
        alert = form.alert,
    ) {
        FormField(
            label = "Número da fatura",
            value = draft.number,
            onValueChange = { viewModel.updateInvoiceDraft(draft.copy(number = it)) },
            enabled = !form.isSaving,
        )
        // The app's one money mask (digits are cents), like every other
        // amount in the app — never free pt-BR text again (H1 sweep).
        MaskedMoneyField(
            label = "Total da fatura (R$)",
            value = draft.totalText,
            onValueChange = { viewModel.updateInvoiceDraft(draft.copy(totalText = it)) },
            enabled = !form.isSaving,
            supportingText = "Se ficar abaixo do total apurado (${data?.let { BrFormat.brl(it.totalCents) } ?: ""}), " +
                "o fechamento não pode ser faturado nem pago. Acima, a fatura é o documento oficial.",
        )
        Spacer(Modifier.height(10.dp))
        MaskedDateField(
            label = "Emissão (dia/mês/ano)",
            value = draft.issuedBr,
            onValueChange = { viewModel.updateInvoiceDraft(draft.copy(issuedBr = it)) },
            enabled = !form.isSaving,
        )
        Spacer(Modifier.height(10.dp))
        MaskedDateField(
            label = "Vencimento (opcional)",
            value = draft.dueBr,
            onValueChange = { viewModel.updateInvoiceDraft(draft.copy(dueBr = it)) },
            enabled = !form.isSaving,
        )
        Text(
            text = "Em branco, vale o prazo de pagamento do contrato.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(10.dp))
        Spacer(Modifier.height(4.dp))
        // No-change save disabled: while the draft still says exactly what
        // is registered, the save button stays off; the first real change
        // turns it back on (the same no-change rule the web applies, in
        // ClosingLogic).
        val registered = data?.closing
        val unchanged = registered != null &&
            ClosingLogic.invoiceDraftMatchesRegistered(draft, registered)
        Button(
            onClick = viewModel::saveInvoice,
            enabled = !form.isSaving && !unchanged,
            modifier = Modifier.fillMaxWidth(),
        ) {
            if (form.isSaving) {
                CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.height(16.dp))
                Text("  Salvando…")
            } else {
                Text("Salvar fatura")
            }
        }
        OutlinedButton(
            onClick = viewModel::cancelForm,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) { Text("Cancelar") }
    }
}

@Composable
private fun PaymentForm(state: ClosingsUiState, viewModel: ClosingsViewModel) {
    val form = state.form ?: return
    val draft = form.paymentDraft
    val data = state.monthData ?: return
    val closing = data.closing ?: return
    val uncertain = form.uncertainPayment != null
    FormShell(
        title = "Registrar pagamento",
        subtitle = "${data.clientName} · ${BrFormat.monthLabel(data.month)}",
        alert = form.alert,
    ) {
        Text(
            "Fatura registrada: ${closing.invoiceTotalCents?.let { BrFormat.brl(it) } ?: "—"} · " +
                "CNPJ do cliente: ${data.clientCnpj?.let { ClosingErrorMessages.formatCnpj(it) } ?: "—"}. " +
                "Informe o valor e o CNPJ exatamente como no comprovante.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(12.dp))

        if (uncertain) {
            // The web's discipline: verify first; a second payment is never
            // offered blindly, and the same payload is the only resend.
            Button(
                onClick = viewModel::verifyUncertainPayment,
                enabled = !form.isSaving,
                modifier = Modifier.fillMaxWidth(),
            ) {
                if (form.isSaving) {
                    CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.height(16.dp))
                    Text("  Verificando…")
                } else {
                    Text("Verificar no servidor")
                }
            }
            if (form.uncertainVerifiedAbsent) {
                Spacer(Modifier.height(8.dp))
                OutlinedButton(
                    onClick = viewModel::resendSamePayment,
                    enabled = !form.isSaving,
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("Reenviar o mesmo pagamento") }
                Spacer(Modifier.height(4.dp))
                OutlinedButton(
                    onClick = viewModel::requestReleaseNewPayment,
                    enabled = !form.isSaving,
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("Liberar um novo registro") }
            }
            Spacer(Modifier.height(8.dp))
            OutlinedButton(
                onClick = viewModel::cancelForm,
                enabled = !form.isSaving,
                modifier = Modifier.fillMaxWidth(),
            ) { Text("Fechar sem registrar") }
            return@FormShell
        }

        val recorded = ClosingLogic.recordedPayments(closing)
        if (recorded.isNotEmpty()) {
            Text(
                "Histórico de pagamentos anteriores",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
            )
            recorded.forEach { payment ->
                Text(
                    "${ClosingLogic.paymentSourceLabel(payment.source)} · " +
                        "${payment.amountCents?.let { BrFormat.brl(it) } ?: "—"} · " +
                        ClosingLogic.dateTimeLabel(payment.paidAt) +
                        (payment.pixReference?.let { " · ${ClosingErrorMessages.pixReferenceLabel(it)}" } ?: ""),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            ConfirmationRow(
                checked = draft.historyConfirmed,
                text = "Confirmo que revisei o histórico de pagamentos anteriores (${recorded.size}) " +
                    "e que este é um novo pagamento.",
                onCheckedChange = { checked ->
                    viewModel.updatePaymentDraft(draft.copy(historyConfirmed = checked))
                },
            )
        }
        closing.pendingPayment?.let { pending ->
            Text(
                "Pagamento legado pendente: ${pending.amountCents?.let { BrFormat.brl(it) } ?: "—"} · " +
                    ClosingLogic.dateTimeLabel(pending.paidAt) +
                    (pending.pixReference?.let { " · ${ClosingErrorMessages.pixReferenceLabel(it)}" } ?: ""),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            ConfirmationRow(
                checked = draft.pendingConfirmed,
                text = "Confirmo o pagamento legado pendente exibido acima.",
                onCheckedChange = { checked ->
                    viewModel.updatePaymentDraft(draft.copy(pendingConfirmed = checked))
                },
            )
        }

        // The app's one money mask (digits are cents), like every other
        // amount in the app — never free pt-BR text again (H1 sweep).
        MaskedMoneyField(
            label = "Valor recebido (R$)",
            value = draft.amountText,
            onValueChange = { viewModel.updatePaymentDraft(draft.copy(amountText = it)) },
            enabled = !form.isSaving,
        )
        Spacer(Modifier.height(10.dp))
        FormField(
            label = "CNPJ de quem pagou",
            value = draft.payerCnpj,
            onValueChange = { viewModel.updatePaymentDraft(draft.copy(payerCnpj = it)) },
            enabled = !form.isSaving,
            keyboardType = KeyboardType.Number,
        )
        MaskedDateField(
            label = "Data de recebimento (dia/mês/ano)",
            value = draft.paidBr,
            onValueChange = { viewModel.updatePaymentDraft(draft.copy(paidBr = it)) },
            enabled = !form.isSaving,
        )
        Spacer(Modifier.height(10.dp))
        FormField(
            label = "Referência PIX",
            value = draft.pixReference,
            onValueChange = { viewModel.updatePaymentDraft(draft.copy(pixReference = it)) },
            enabled = !form.isSaving,
            supportingText = "A referência é única: a mesma não pode constar em outro pagamento.",
        )
        FormField(
            label = "Observação (opcional)",
            value = draft.note,
            onValueChange = { viewModel.updatePaymentDraft(draft.copy(note = it)) },
            enabled = !form.isSaving,
        )
        Spacer(Modifier.height(4.dp))
        Button(
            onClick = viewModel::savePayment,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) {
            if (form.isSaving) {
                CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.height(16.dp))
                Text("  Registrando…")
            } else {
                Text("Registrar pagamento")
            }
        }
        OutlinedButton(
            onClick = viewModel::cancelForm,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) { Text("Cancelar") }
    }
}

@Composable
private fun ReopenForm(state: ClosingsUiState, viewModel: ClosingsViewModel) {
    val form = state.form ?: return
    val data = state.monthData
    FormShell(
        title = "Reabrir fechamento",
        subtitle = "${data?.clientName ?: ""} · ${data?.let { BrFormat.monthLabel(it.month) } ?: ""}",
        alert = form.alert,
    ) {
        AppAlertCard(
            alert = com.rmasolucoes.app.core.network.AlertContent(
                title = "O mês volta a rascunho",
                body = "O total congelado é desfeito e os lançamentos do mês voltam a poder mudar. " +
                    "O motivo fica registrado no histórico do fechamento.",
            ),
            kind = AppAlertKind.WARNING,
        )
        Spacer(Modifier.height(12.dp))
        FormField(
            label = "Motivo da reabertura",
            value = form.reopenReason,
            onValueChange = viewModel::updateReopenReason,
            enabled = !form.isSaving,
            singleLine = false,
        )
        Button(
            onClick = viewModel::saveReopen,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) {
            if (form.isSaving) {
                CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.height(16.dp))
                Text("  Reabrindo…")
            } else {
                Text("Reabrir fechamento")
            }
        }
        OutlinedButton(
            onClick = viewModel::cancelForm,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) { Text("Cancelar") }
    }
}
