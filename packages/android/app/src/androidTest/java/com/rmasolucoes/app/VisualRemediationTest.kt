package com.rmasolucoes.app

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.data.history.ClientContractTotal
import com.rmasolucoes.app.data.history.ClientMonthTotal
import com.rmasolucoes.app.data.history.ClientTotals
import com.rmasolucoes.app.feature.clients.ClientAccumulatedCard
import com.rmasolucoes.app.feature.clients.ClientForm
import com.rmasolucoes.app.feature.clients.ClientFormState
import com.rmasolucoes.app.feature.closings.ClosingStatusGuide
import com.rmasolucoes.app.feature.contracts.IntegratedContractCard
import com.rmasolucoes.app.feature.history.HistoryFact
import com.rmasolucoes.app.feature.parametros.HolidayIntroCard
import com.rmasolucoes.app.feature.wizards.WizardScaffold
import com.rmasolucoes.app.ui.components.CreateAction
import com.rmasolucoes.app.ui.components.CreateFabHost
import com.rmasolucoes.app.ui.components.EmptyStateCard
import com.rmasolucoes.app.ui.components.SelectableChipFlow
import com.rmasolucoes.app.ui.theme.CentralNoturnaTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class VisualRemediationTest {

    @get:Rule
    val composeRule = createComposeRule()

    private fun dpPx(value: Int): Float = with(composeRule.density) { value.dp.toPx() }

    private fun sampleContract(active: Boolean = true): ContractDto = ContractDto(
        id = "c1",
        clientId = "cl1",
        billingMode = "RETAINER_WITH_INCLUDED_VISITS",
        contractType = "FIXED_MONTHLY",
        includedVisits = 2,
        retainerFeeCents = 0,
        monthlyFeeCents = 180000,
        active = active,
    )

    private fun sampleRate(effectiveFrom: String = "2026-12-01", effectiveTo: String? = "2027-02-28"): RateDto =
        RateDto(
            id = "r1",
            contractId = "c1",
            effectiveFrom = effectiveFrom,
            effectiveTo = effectiveTo,
            normalStart = "08:00",
            normalEnd = "18:00",
            extraEnd = "22:00",
            normalRateCents = 1000,
            extraRateCents = 1500,
            specialRateCents = 2000,
        )

    @Test
    fun selectableChipFlowShowsEveryMonthAndSelectsTheLastOne() {
        var selected = ""
        val items = listOf("") + (1..12).map { it.toString().padStart(2, '0') }
        composeRule.setContent {
            CentralNoturnaTheme {
                Box(Modifier.width(360.dp)) {
                    SelectableChipFlow(
                        items = items,
                        isSelected = { selected == it },
                        onSelect = { selected = it },
                        itemLabel = { if (it.isEmpty()) "Todos" else it },
                    )
                }
            }
        }
        composeRule.onNodeWithText("05").assertIsDisplayed()
        composeRule.onNodeWithText("12").assertIsDisplayed().performClick()
        composeRule.waitForIdle()
        assertEquals("12", selected)
    }

    @Test
    fun accumulatedCardKeepsMonthAndContractLabelsWithinTheirBounds() {
        val totals = ClientTotals(
            totalCents = 180000,
            paidCents = 0,
            closings = 1,
            parts = 0,
            months = listOf(ClientMonthTotal("2026-12", 180000, 0)),
            contracts = listOf(ClientContractTotal("c1", 180000, 0, 1)),
        )
        val contract = sampleContract()
        val rate = sampleRate()
        val label = ContractFormLogic.contractLabel(contract, listOf(rate))
        composeRule.setContent {
            CentralNoturnaTheme {
                Box(Modifier.width(360.dp)) {
                    ClientAccumulatedCard(
                        totals = totals,
                        contracts = listOf(contract),
                        ratesByContract = mapOf("c1" to listOf(rate)),
                        contractsCount = 1,
                    )
                }
            }
        }
        val monthNode = composeRule.onNodeWithText(BrFormat.monthLabel("2026-12")).fetchSemanticsNode()
        assertTrue(
            "month label wrapped: ${monthNode.size.height}px",
            monthNode.size.height <= dpPx(24),
        )
        val contractNode = composeRule.onNodeWithText(label).fetchSemanticsNode()
        assertTrue(
            "contract label took more than two lines: ${contractNode.size.height}px",
            contractNode.size.height <= dpPx(50),
        )
        composeRule.onNodeWithText("R$ 1.800,00 · pendente R$ 1.800,00").assertIsDisplayed()
    }

    @Test
    fun historyFactKeepsLongReceitaLabelOnOneLine() {
        composeRule.setContent {
            CentralNoturnaTheme {
                Box(Modifier.width(320.dp)) {
                    HistoryFact(
                        label = "Fatura externa da Receita Federal",
                        value = "202612 · R$ 2.500,00",
                    )
                }
            }
        }
        val labelNode = composeRule.onNodeWithText("Fatura externa da Receita Federal").fetchSemanticsNode()
        assertTrue(
            "history fact label wrapped: ${labelNode.size.height}px",
            labelNode.size.height <= dpPx(24),
        )
        composeRule.onNodeWithText("202612 · R$ 2.500,00").assertIsDisplayed()
    }

    @Test
    fun clientFormDoesNotRepeatTheTopBarTitle() {
        composeRule.setContent {
            CentralNoturnaTheme {
                ClientForm(
                    form = ClientFormState(editingId = "cl1", name = "Mercado Santa Clara", cnpj = "12345678000199"),
                    onNameChange = {},
                    onCnpjChange = {},
                    onEnderecoChange = {},
                    onWhatsappChange = {},
                    onSave = {},
                    onCancel = {},
                    onTrash = {},
                )
            }
        }
        composeRule.onNodeWithText("Editar cliente").assertDoesNotExist()
        composeRule.onNodeWithText("Nome do cliente").assertExists()
    }

    @Test
    fun holidayDescriptionStartsCollapsedAndExpandsOnTap() {
        composeRule.setContent {
            CentralNoturnaTheme { HolidayIntroCard() }
        }
        composeRule.onNodeWithText("Feriados (globais)").assertIsDisplayed()
        composeRule.onNodeWithText("Os feriados valem", substring = true).assertDoesNotExist()
        composeRule.onNodeWithText("Descrição").performClick()
        composeRule.onNodeWithText("Os feriados valem", substring = true).assertIsDisplayed()
    }

    @Test
    fun closingStatusGuideStartsCollapsedAndMarksTheCurrentState() {
        composeRule.setContent {
            CentralNoturnaTheme { Box(Modifier.width(360.dp)) { ClosingStatusGuide(state = "BILLED") } }
        }
        composeRule.onNodeWithText("Entenda as situações").assertIsDisplayed()
        composeRule.onNodeWithText("Situações do fechamento").assertDoesNotExist()
        composeRule.onNodeWithText("Entenda as situações").performClick()
        composeRule.onNodeWithText("Situações do fechamento").assertIsDisplayed()
        composeRule.onNodeWithText("Faturado").assertIsDisplayed()
        composeRule.onNodeWithText("atual").assertIsDisplayed()
        composeRule.onNodeWithText("Nota emitida e cobrança registrada. O mês permanece congelado.").assertIsDisplayed()
    }

    @Test
    fun expiredActiveContractDoesNotShowTheContradictoryAtivoBadge() {
        val contract = sampleContract(active = true)
        val rate = sampleRate(effectiveFrom = "2020-01-01", effectiveTo = "2020-12-31")
        composeRule.setContent {
            CentralNoturnaTheme {
                Box(Modifier.width(360.dp)) {
                    IntegratedContractCard(
                        contract = contract,
                        rates = listOf(rate),
                        writable = true,
                        onRates = {},
                        onEdit = {},
                        onTrash = {},
                    )
                }
            }
        }
        composeRule.onNodeWithText("Vigência encerrada").assertExists()
        composeRule.onNodeWithText("Ativo").assertDoesNotExist()
    }

    @Test
    fun wizardHeaderSeparatesTitleFromSubtitleAndStepLabelsShareHeight() {
        composeRule.setContent {
            CentralNoturnaTheme {
                WizardScaffold(
                    title = "Novo cliente",
                    stepLabels = listOf("Cliente", "Contrato e vigência", "Revisão"),
                    step = 2,
                    stepTitle = "Contrato",
                    busy = false,
                    onClose = {},
                    onCancel = {},
                    onBack = {},
                    nextLabel = "Continuar",
                    nextEnabled = true,
                    onNext = {},
                ) { Text("Conteúdo") }
            }
        }
        val title = composeRule.onNodeWithText("Novo cliente").fetchSemanticsNode().boundsInRoot
        val subtitle = composeRule.onNodeWithText("Assistente — como em Visão geral no painel web")
            .fetchSemanticsNode().boundsInRoot
        assertTrue("title and subtitle touch", subtitle.top > title.bottom)
        val firstLabel = composeRule.onNodeWithText("1. Cliente").fetchSemanticsNode().size.height
        val secondLabel = composeRule.onNodeWithText("2. Contrato e vigência").fetchSemanticsNode().size.height
        assertEquals("step labels have uneven heights", firstLabel, secondLabel)
    }

    @Test
    fun createFabHostReservesClearanceSoContentActionIsNotCovered() {
        composeRule.setContent {
            CentralNoturnaTheme {
                Box(Modifier.size(360.dp, 640.dp)) {
                    CreateFabHost(
                        actions = listOf(CreateAction("Novo", Icons.Filled.Add) {}),
                    ) {
                        Box(Modifier.fillMaxSize()) {
                            Button(
                                onClick = {},
                                modifier = Modifier.align(Alignment.BottomCenter),
                            ) { Text("Última ação") }
                        }
                    }
                }
            }
        }
        val action = composeRule.onNodeWithText("Última ação").fetchSemanticsNode().boundsInRoot
        val fab = composeRule.onNodeWithContentDescription("Criar").fetchSemanticsNode().boundsInRoot
        assertTrue(
            "FAB covers the last action: action bottom=${action.bottom}, fab top=${fab.top}",
            action.bottom <= fab.top,
        )
    }

    @Test
    fun emptyStateCardRendersTitleAndBodyInOneClaraCard() {
        composeRule.setContent {
            CentralNoturnaTheme {
                Box(Modifier.width(360.dp)) {
                    EmptyStateCard(
                        title = "Nenhum anexo ainda",
                        body = "Fotografe ou escolha da galeria a imagem que é a evidência desta visita.",
                    )
                }
            }
        }
        composeRule.onNodeWithText("Nenhum anexo ainda").assertIsDisplayed()
        composeRule.onNodeWithText(
            "Fotografe ou escolha da galeria a imagem que é a evidência desta visita.",
        ).assertIsDisplayed()
    }
}
