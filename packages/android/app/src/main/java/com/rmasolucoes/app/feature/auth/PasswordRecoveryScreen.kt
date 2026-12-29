package com.rmasolucoes.app.feature.auth

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.theme.ClaraIndigo

/**
 * «Esqueci minha senha» sin sesión: la vía B (e-mail + código de la
 * verificación en dos etapas o código de recuperación → nova senha) y la
 * explicación de la vía A, que necesita un celular ya autorizado con la
 * sesión iniciada. Mismos componentes y patrones que la pantalla de login.
 */
@Composable
fun PasswordRecoveryScreen(
    onBack: () -> Unit,
    viewModel: PasswordRecoveryViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 28.dp),
    ) {
        IconButton(onClick = onBack) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                contentDescription = "Voltar",
            )
        }
        Text("Redefinir senha", style = MaterialTheme.typography.headlineMedium)
        Spacer(Modifier.height(6.dp))
        Text(
            "Se a verificação em duas etapas está ativa na sua conta, use o " +
                "código do aplicativo autenticador ou um código de recuperação " +
                "para criar uma senha nova aqui.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(18.dp))
        if (state.errorMessage != null) {
            AppAlertCard(
                alert = AlertPresentation.fromMessage(state.errorMessage!!, title = "Não foi possível redefinir"),
            )
            Spacer(Modifier.height(14.dp))
        }
        Card(
            shape = RoundedCornerShape(24.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            elevation = CardDefaults.cardElevation(defaultElevation = 3.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(Modifier.padding(20.dp)) {
                when (state.step) {
                    PasswordRecoveryStep.Verify -> VerifyStep(state, viewModel)
                    PasswordRecoveryStep.NewPassword -> NewPasswordStep(state, viewModel)
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        Card(
            shape = RoundedCornerShape(24.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
            elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(Modifier.padding(20.dp)) {
                Text("Celular autorizado", style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(6.dp))
                Text(
                    "Se você já autorizou este celular em Minha Conta, também dá " +
                        "para redefinir a senha com a biometria, sem código: entre " +
                        "normalmente e abra Minha Conta → «Redefinir senha». " +
                        "A autorização do celular só pode ser feita com a sessão " +
                        "iniciada. Sem a verificação em duas etapas e sem um celular " +
                        "autorizado, fale com o suporte para recuperar o acesso.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun VerifyStep(state: PasswordRecoveryUiState, viewModel: PasswordRecoveryViewModel) {
    Text("Confirme que é você", style = MaterialTheme.typography.titleLarge)
    Spacer(Modifier.height(18.dp))
    OutlinedTextField(
        value = state.email,
        onValueChange = viewModel::onEmailChange,
        label = { Text("E-mail") },
        singleLine = true,
        isError = state.emailError != null,
        supportingText = state.emailError?.let { { Text(it) } },
        keyboardOptions = KeyboardOptions(
            keyboardType = KeyboardType.Email,
            imeAction = ImeAction.Next,
        ),
        modifier = Modifier.fillMaxWidth(),
    )
    Spacer(Modifier.height(12.dp))
    OutlinedTextField(
        value = state.code,
        onValueChange = viewModel::onCodeChange,
        label = { Text("Código do autenticador ou de recuperação") },
        singleLine = true,
        isError = state.codeError != null,
        supportingText = state.codeError?.let { { Text(it) } },
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
        modifier = Modifier.fillMaxWidth(),
    )
    Spacer(Modifier.height(20.dp))
    RecoveryPrimaryButton(
        text = "Continuar",
        isLoading = state.isLoading,
        onClick = viewModel::submitVerify,
    )
}

@Composable
private fun NewPasswordStep(state: PasswordRecoveryUiState, viewModel: PasswordRecoveryViewModel) {
    var newPassword by remember { mutableStateOf("") }
    var confirmation by remember { mutableStateOf("") }
    Text("Nova senha", style = MaterialTheme.typography.titleLarge)
    Spacer(Modifier.height(6.dp))
    Text(
        "Código confirmado. Escolha a nova senha: ao salvar, todas as sessões " +
            "da conta são encerradas e você entra aqui já com a senha nova. " +
            "Este pedido vale por 10 minutos.",
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    Spacer(Modifier.height(18.dp))
    RecoveryPasswordField(
        label = "Nova senha",
        value = newPassword,
        onValueChange = { newPassword = it },
    )
    Spacer(Modifier.height(12.dp))
    RecoveryPasswordField(
        label = "Confirmar nova senha",
        value = confirmation,
        onValueChange = { confirmation = it },
    )
    if (state.newPasswordError != null) {
        Spacer(Modifier.height(12.dp))
        AppAlertCard(
            alert = AlertPresentation.fromMessage(state.newPasswordError!!, title = "Confira a senha"),
        )
    }
    Spacer(Modifier.height(20.dp))
    RecoveryPrimaryButton(
        text = "Redefinir senha e entrar",
        isLoading = state.isLoading,
        onClick = { viewModel.submitNewPassword(newPassword, confirmation) },
    )
}

@Composable
private fun RecoveryPasswordField(label: String, value: String, onValueChange: (String) -> Unit) {
    var passwordVisible by remember { mutableStateOf(false) }
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        singleLine = true,
        visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
        trailingIcon = {
            IconButton(onClick = { passwordVisible = !passwordVisible }) {
                Icon(
                    imageVector = if (passwordVisible) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                    contentDescription = if (passwordVisible) "Ocultar senha" else "Mostrar senha",
                )
            }
        },
        keyboardOptions = KeyboardOptions(
            keyboardType = KeyboardType.Password,
            imeAction = ImeAction.Done,
        ),
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun RecoveryPrimaryButton(text: String, isLoading: Boolean, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        enabled = !isLoading,
        shape = RoundedCornerShape(16.dp),
        colors = ButtonDefaults.buttonColors(containerColor = ClaraIndigo),
        modifier = Modifier
            .fillMaxWidth()
            .height(54.dp),
    ) {
        if (isLoading) {
            CircularProgressIndicator(
                color = MaterialTheme.colorScheme.onPrimary,
                strokeWidth = 2.5.dp,
                modifier = Modifier.size(22.dp),
            )
        } else {
            Text(text, style = MaterialTheme.typography.labelLarge)
        }
    }
}
