package com.rmasolucoes.app.feature.auth

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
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
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.R
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.theme.ClaraIndigo
import com.rmasolucoes.app.ui.theme.ClaraViolet

/**
 * Sign-in in pt-BR, in the three steps the backend defines: credentials,
 * authenticator code (2FA) and recovery code. Field problems stay beside
 * their field; server refusals arrive as one clear message in the error card
 * (the bounded catalogue of the plan, §7).
 */
@Composable
fun LoginScreen(
    onForgotPasswordClick: () -> Unit = {},
    viewModel: LoginViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 28.dp),
    ) {
        LoginHeader()
        Spacer(Modifier.height(22.dp))
        if (state.errorMessage != null) {
            AppAlertCard(
                alert = AlertPresentation.fromMessage(state.errorMessage!!, title = "Não foi possível entrar"),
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
                    LoginStep.Credentials -> CredentialsStep(state, viewModel, onForgotPasswordClick)
                    LoginStep.Mfa -> MfaStep(state, viewModel)
                    LoginStep.Recovery -> RecoveryStep(state, viewModel)
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        Text(
            text = "O mesmo painel da web, agora no seu bolso. Seus dados e " +
                "totais vêm do servidor, iguais aos do computador.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun LoginHeader() {
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
        Box(
            modifier = Modifier
                .size(76.dp)
                .clip(RoundedCornerShape(22.dp))
                .background(Brush.linearGradient(listOf(ClaraIndigo, ClaraViolet))),
            contentAlignment = Alignment.Center,
        ) {
            Image(
                painter = painterResource(R.drawable.app_logo),
                contentDescription = null,
                modifier = Modifier
                    .size(62.dp)
                    .clip(RoundedCornerShape(16.dp)),
            )
        }
        Spacer(Modifier.height(14.dp))
        Text("Central Noturna", style = MaterialTheme.typography.headlineMedium)
        Spacer(Modifier.height(4.dp))
        Text(
            "Painel operacional RMA Soluções",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun CredentialsStep(
    state: LoginUiState,
    viewModel: LoginViewModel,
    onForgotPasswordClick: () -> Unit,
) {
    Text("Entrar", style = MaterialTheme.typography.titleLarge)
    Spacer(Modifier.height(6.dp))
    Text(
        "Use o mesmo e-mail e senha do painel web.",
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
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
    var passwordVisible by remember { mutableStateOf(false) }
    OutlinedTextField(
        value = state.password,
        onValueChange = viewModel::onPasswordChange,
        label = { Text("Senha") },
        singleLine = true,
        isError = state.passwordError != null,
        supportingText = state.passwordError?.let { { Text(it) } },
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
    Spacer(Modifier.height(20.dp))
    PrimaryButton(
        text = "Entrar",
        isLoading = state.isLoading,
        onClick = viewModel::submitCredentials,
    )
    // «Esqueci minha senha» solo tras un 429 del login (el mismo
    // disparador que en web): el estado lo enciende y aquí solo se pinta.
    if (state.showForgotPassword) {
        Spacer(Modifier.height(6.dp))
        TextButton(
            onClick = onForgotPasswordClick,
            enabled = !state.isLoading,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Esqueci minha senha")
        }
    }
}

@Composable
private fun MfaStep(state: LoginUiState, viewModel: LoginViewModel) {
    StepHeader("Verificação em duas etapas", viewModel::backToCredentials)
    Text(
        "Digite o código de 6 dígitos do seu aplicativo autenticador.",
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    Spacer(Modifier.height(18.dp))
    OutlinedTextField(
        value = state.code,
        onValueChange = viewModel::onCodeChange,
        label = { Text("Código de verificação") },
        singleLine = true,
        isError = state.codeError != null,
        supportingText = state.codeError?.let { { Text(it) } },
        keyboardOptions = KeyboardOptions(
            keyboardType = KeyboardType.NumberPassword,
            imeAction = ImeAction.Done,
        ),
        modifier = Modifier.fillMaxWidth(),
    )
    Spacer(Modifier.height(20.dp))
    PrimaryButton(
        text = "Confirmar",
        isLoading = state.isLoading,
        onClick = viewModel::submitMfa,
    )
    Spacer(Modifier.height(6.dp))
    TextButton(
        onClick = viewModel::useRecoveryCode,
        enabled = !state.isLoading,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text("Usar um código de recuperação")
    }
}

@Composable
private fun RecoveryStep(state: LoginUiState, viewModel: LoginViewModel) {
    StepHeader("Código de recuperação", viewModel::backToMfa)
    Text(
        "Digite um dos códigos de recuperação guardados quando a verificação " +
            "em duas etapas foi ativada. Cada código funciona uma única vez.",
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    Spacer(Modifier.height(18.dp))
    OutlinedTextField(
        value = state.recoveryCode,
        onValueChange = viewModel::onRecoveryCodeChange,
        label = { Text("Código de recuperação") },
        singleLine = true,
        isError = state.recoveryCodeError != null,
        supportingText = state.recoveryCodeError?.let { { Text(it) } },
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
        modifier = Modifier.fillMaxWidth(),
    )
    Spacer(Modifier.height(20.dp))
    PrimaryButton(
        text = "Confirmar",
        isLoading = state.isLoading,
        onClick = viewModel::submitRecovery,
    )
}

@Composable
private fun StepHeader(title: String, onBack: () -> Unit) {
    Column {
        IconButton(onClick = onBack, modifier = Modifier.padding(start = 0.dp)) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                contentDescription = "Voltar",
            )
        }
        Text(title, style = MaterialTheme.typography.titleLarge)
        Spacer(Modifier.height(6.dp))
    }
}

@Composable
private fun PrimaryButton(text: String, isLoading: Boolean, onClick: () -> Unit) {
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
