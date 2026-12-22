package com.rmasolucoes.app.feature.mais

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.RestoreFromTrash
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/**
 * The «Mais» tab, reorganized (organization remediation, 21/12/2026 —
 * the approved mockup): Clientes first, because each client's contracts,
 * vigências and equipments now live inside its detail, so «Contratos e
 * equipamentos» is no longer a destination of its own; then Histórico
 * and Lixeira; Feriados (the old Parâmetros, holidays only — the guide
 * moved out); and Minha conta last, now also carrying the Guia de
 * primeiros passos. With the Fase 2 increments the app reaches full
 * parity with the web panel: the only web surfaces left out are the
 * Suporte mascot and its AI chat, by Wilkin's decision of 19/12/2026.
 */
@Composable
fun MaisScreen(
    onOpenAccount: () -> Unit,
    onOpenClients: () -> Unit,
    onOpenHistory: () -> Unit,
    onOpenTrash: () -> Unit,
    onOpenFeriados: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 12.dp),
    ) {
        Text(
            text = "Mais",
            style = MaterialTheme.typography.headlineSmall,
        )
        Spacer(Modifier.height(14.dp))
        MaisItem(
            icon = Icons.Filled.People,
            title = "Clientes",
            description = "Cadastrar e editar clientes — com os contratos, vigências e equipamentos de cada um.",
            onClick = onOpenClients,
        )
        Spacer(Modifier.height(14.dp))
        MaisItem(
            icon = Icons.Filled.History,
            title = "Histórico",
            description = "Meses enviados, faturados e pagos, com os filtros do painel web.",
            onClick = onOpenHistory,
        )
        Spacer(Modifier.height(14.dp))
        MaisItem(
            icon = Icons.Filled.RestoreFromTrash,
            title = "Lixeira",
            description = "Restaurar clientes e contratos ou excluí-los definitivamente, com o histórico de auditoria.",
            onClick = onOpenTrash,
        )
        Spacer(Modifier.height(14.dp))
        MaisItem(
            icon = Icons.Filled.CalendarMonth,
            title = "Feriados",
            description = "Feriados globais que classificam as horas como especiais.",
            onClick = onOpenFeriados,
        )
        Spacer(Modifier.height(14.dp))
        MaisItem(
            icon = Icons.Filled.Person,
            title = "Minha conta",
            description = "Perfil, senha, sessões e biometria — e o guia de primeiros passos em PDF.",
            onClick = onOpenAccount,
        )
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun MaisItem(
    icon: ImageVector,
    title: String,
    description: String,
    onClick: () -> Unit,
) {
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
            Icon(icon, contentDescription = null)
            Column(Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = description,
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
