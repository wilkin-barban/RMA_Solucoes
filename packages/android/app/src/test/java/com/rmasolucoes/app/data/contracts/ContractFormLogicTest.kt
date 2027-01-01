package com.rmasolucoes.app.data.contracts

import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.RateDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The Contratos/Vigências form logic (Fase 2, increment 2): the money
 * mask that owns its cursor (H-04), the web's payload shaping — above
 * all, a fixed contract never inheriting a hidden retainer mode — the
 * web's validation sentences, and the vigência draft rules.
 */
class ContractFormLogicTest {

    // ── Money mask ───────────────────────────────────────────────────────

    private fun type(digits: String): String {
        var text = ""
        for (digit in digits) {
            val raw = text + digit
            text = ContractFormLogic.maskMoneyWithCursor(raw, raw.length).text
        }
        return text
    }

    @Test
    fun `money mask shifts digits as cents while typing`() {
        assertEquals("0,01", type("1"))
        assertEquals("0,15", type("15"))
        assertEquals("1,50", type("150"))
        assertEquals("15,00", type("1500"))
        assertEquals("150,00", type("15000"))
        assertEquals("1.500,00", type("150000"))
        assertEquals("9.999.999,99", type("999999999"))
    }

    /**
     * Typing the way a real IME does: each digit lands AT the selection
     * the mask returned for the previous step. The older typing helper
     * appended to the text and ignored the returned selection — which
     * is why it never caught the empty-field permutation below.
     */
    private fun typeAtSelection(digits: String): TextFieldValue {
        var field = TextFieldValue("", TextRange.Zero)
        for (digit in digits) {
            val at = field.selection.start
            val raw = field.text.substring(0, at) + digit + field.text.substring(field.selection.end)
            field = ContractFormLogic.maskMoneyWithCursor(raw, at + 1)
        }
        return field
    }

    @Test
    fun `money mask typing from an empty field never permutes digits`() {
        // The part cost starts empty: "12000" must read "120,00", never
        // "2.000,01" (the Gboard corruption of the 1.2.9 candidate pass).
        val field = typeAtSelection("12000")
        assertEquals("120,00", field.text)
        assertEquals(field.text.length, field.selection.end)
        assertEquals("0,01", typeAtSelection("1").text)
        assertEquals("0,12", typeAtSelection("12").text)
        assertEquals("1,20", typeAtSelection("120").text)
        assertEquals("1.500,00", typeAtSelection("150000").text)
    }

    @Test
    fun `money mask never permutes digits on a middle deletion`() {
        // The field shows "1.500,00"; the operator deletes the "5":
        // the raw text the field reports is "1.00,00" with the cursor
        // right after the "1." — the value must become 100,00, never a
        // reshuffled amount (the H-04 class of bug).
        val masked = ContractFormLogic.maskMoneyWithCursor("1.00,00", 2)
        assertEquals("100,00", masked.text)
        assertEquals(1, masked.selection.end)
    }

    @Test
    fun `money mask clears to empty and caps the digits`() {
        assertEquals("", ContractFormLogic.maskMoneyWithCursor("", 0).text)
        assertEquals("", ContractFormLogic.maskMoneyWithCursor("abc", 3).text)
        val masked = ContractFormLogic.maskMoneyWithCursor("1234567890123", 13)
        assertEquals("1.234.567,89", masked.text)
    }

    @Test
    fun `money text and cents convert both ways`() {
        assertEquals(150000L, ContractFormLogic.moneyTextToCents("1.500,00"))
        assertEquals(90L, ContractFormLogic.moneyTextToCents("0,90"))
        assertNull(ContractFormLogic.moneyTextToCents(""))
        assertEquals("1.500,00", ContractFormLogic.centsToMoneyText(150000))
        assertEquals("0,00", ContractFormLogic.centsToMoneyText(0))
        assertEquals("0,05", ContractFormLogic.centsToMoneyText(5))
    }

    // ── Payload shaping (the web's contractPayload) ─────────────────────

    @Test
    fun `fixed contract rides the hourly shape and never inherits a retainer`() {
        // The draft still holds retainer leftovers from a previous
        // selection: the fixed payload must zero them (PR #45's bug).
        val input = ContractFormLogic.createInput(
            clientId = "c1",
            contractType = ContractFormLogic.TYPE_FIXED,
            billingMode = ContractFormLogic.MODE_RETAINER,
            includedVisitsText = "7",
            retainerText = "600,00",
            monthlyFeeText = "1.950,00",
            paymentTermDaysText = "30",
        )
        assertEquals(ContractFormLogic.MODE_HOURLY, input.billingMode)
        assertEquals(ContractFormLogic.TYPE_FIXED, input.contractType)
        assertEquals(0, input.includedVisits)
        assertEquals(0L, input.retainerFeeCents)
        assertEquals(195000L, input.monthlyFeeCents)
        assertEquals(30, input.paymentTermDays)
    }

    @Test
    fun `retainer contract carries quota and fee and no monthly fee`() {
        val input = ContractFormLogic.createInput(
            clientId = "c1",
            contractType = ContractFormLogic.TYPE_VARIABLE,
            billingMode = ContractFormLogic.MODE_RETAINER,
            includedVisitsText = "4",
            retainerText = "1.250,00",
            monthlyFeeText = "9.999,00",
            paymentTermDaysText = "45",
        )
        assertEquals(ContractFormLogic.MODE_RETAINER, input.billingMode)
        assertEquals(ContractFormLogic.TYPE_VARIABLE, input.contractType)
        assertEquals(4, input.includedVisits)
        assertEquals(125000L, input.retainerFeeCents)
        assertNull(input.monthlyFeeCents)
        assertEquals(45, input.paymentTermDays)
    }

    @Test
    fun `retainer with zero included visits is still the retainer mode`() {
        // «Abono sem visitas incluídas»: quota 0, the fee is the contract.
        val input = ContractFormLogic.createInput(
            clientId = "c1",
            contractType = ContractFormLogic.TYPE_VARIABLE,
            billingMode = ContractFormLogic.MODE_RETAINER,
            includedVisitsText = "0",
            retainerText = "850,00",
            monthlyFeeText = "",
            paymentTermDaysText = "30",
        )
        assertEquals(ContractFormLogic.MODE_RETAINER, input.billingMode)
        assertEquals(0, input.includedVisits)
        assertEquals(85000L, input.retainerFeeCents)
    }

    @Test
    fun `hourly contract zeroes quota and fee`() {
        val input = ContractFormLogic.createInput(
            clientId = "c1",
            contractType = ContractFormLogic.TYPE_VARIABLE,
            billingMode = ContractFormLogic.MODE_HOURLY,
            includedVisitsText = "9",
            retainerText = "700,00",
            monthlyFeeText = "700,00",
            paymentTermDaysText = "30",
        )
        assertEquals(ContractFormLogic.MODE_HOURLY, input.billingMode)
        assertEquals(0, input.includedVisits)
        assertEquals(0L, input.retainerFeeCents)
        assertNull(input.monthlyFeeCents)
    }

    @Test
    fun `update payload shapes like the create payload`() {
        val update = ContractFormLogic.updateInput(
            contractType = ContractFormLogic.TYPE_FIXED,
            billingMode = ContractFormLogic.MODE_RETAINER,
            includedVisitsText = "3",
            retainerText = "500,00",
            monthlyFeeText = "2.000,00",
            paymentTermDaysText = "15",
        )
        assertEquals(ContractFormLogic.MODE_HOURLY, update.billingMode)
        assertEquals(200000L, update.monthlyFeeCents)
        assertEquals(0, update.includedVisits)
        assertEquals(0L, update.retainerFeeCents)
        assertEquals(15, update.paymentTermDays)
    }

    // ── Validation (the web's validateContractDraft) ────────────────────

    @Test
    fun `creating a fixed contract requires a positive monthly fee`() {
        val zero = ContractFormLogic.validateContract(
            ContractFormLogic.TYPE_FIXED, ContractFormLogic.MODE_HOURLY,
            "0", "0,00", "0,00", "30", creating = true,
        )
        assertEquals(
            "Informe uma mensalidade maior que zero para o contrato mensal fixo.",
            zero.monthlyFee,
        )
        val blank = ContractFormLogic.validateContract(
            ContractFormLogic.TYPE_FIXED, ContractFormLogic.MODE_HOURLY,
            "0", "0,00", "", "30", creating = true,
        )
        assertEquals("Informe a mensalidade em reais, por exemplo 1.500,00.", blank.monthlyFee)
    }

    @Test
    fun `editing a fixed contract tolerates zero so the conversion reaches the server`() {
        val errors = ContractFormLogic.validateContract(
            ContractFormLogic.TYPE_FIXED, ContractFormLogic.MODE_HOURLY,
            "0", "0,00", "0,00", "30", creating = false,
        )
        assertNull(errors.monthlyFee)
    }

    @Test
    fun `creating a retainer requires a positive fee and a whole quota`() {
        val errors = ContractFormLogic.validateContract(
            ContractFormLogic.TYPE_VARIABLE, ContractFormLogic.MODE_RETAINER,
            "quatro", "0,00", "", "30", creating = true,
        )
        assertEquals(
            "Informe as visitas incluídas como um número inteiro não negativo, por exemplo 1.",
            errors.includedVisits,
        )
        assertEquals(
            "Informe um abono mensal maior que zero para o contrato com visitas incluídas.",
            errors.retainer,
        )
    }

    @Test
    fun `the payment term is always a whole non-negative number`() {
        val errors = ContractFormLogic.validateContract(
            ContractFormLogic.TYPE_VARIABLE, ContractFormLogic.MODE_HOURLY,
            "0", "0,00", "", "-5", creating = true,
        )
        assertEquals(
            "Informe o prazo de pagamento em dias como um número inteiro não negativo, por exemplo 30.",
            errors.paymentTermDays,
        )
        val ok = ContractFormLogic.validateContract(
            ContractFormLogic.TYPE_VARIABLE, ContractFormLogic.MODE_HOURLY,
            "lixo", "lixo", "lixo", "30", creating = true,
        )
        assertTrue("an hourly draft ignores the hidden fields", !ok.hasErrors)
    }

    // ── Labels ───────────────────────────────────────────────────────────

    private fun contract(
        billingMode: String,
        contractType: String = "VARIABLE",
        includedVisits: Int = 0,
        retainerFeeCents: Long = 0,
        monthlyFeeCents: Long = 0,
        paymentTermDays: Int = 30,
        createdAt: String? = null,
    ) = ContractDto(
        id = "12345678-abcd", clientId = "c1", billingMode = billingMode,
        contractType = contractType, includedVisits = includedVisits,
        retainerFeeCents = retainerFeeCents, monthlyFeeCents = monthlyFeeCents,
        paymentTermDays = paymentTermDays, createdAt = createdAt,
    )

    private fun rate(from: String, to: String? = null) = RateDto(
        id = "r-$from", contractId = "12345678-abcd", effectiveFrom = from, effectiveTo = to,
        normalStart = "08:00", normalEnd = "18:00", extraEnd = "22:00",
        normalRateCents = 20000, extraRateCents = 28600, specialRateCents = 33000,
    )

    @Test
    fun `labels follow the web's contractLabel`() {
        val retainer = contract(ContractFormLogic.MODE_RETAINER, includedVisits = 4, retainerFeeCents = 125000)
        assertEquals(
            "Abono 4 visitas · desde 12/2026 · R$ 1.250,00/mês",
            ContractFormLogic.contractLabel(retainer, listOf(rate("2026-12-16"), rate("2026-12-01"))),
        )
        assertEquals(
            "Visitas incluídas: 4 · Abono mensal: R$ 1.250,00",
            ContractFormLogic.contractTermsLine(retainer),
        )
        val fixed = contract(
            ContractFormLogic.MODE_HOURLY, contractType = "FIXED_MONTHLY",
            monthlyFeeCents = 195000, createdAt = "2026-11-03T10:00:00Z",
        )
        assertEquals("Mensal fixo · criado em 11/2026 · R$ 1.950,00/mês", ContractFormLogic.contractLabel(fixed, emptyList()))
        assertEquals(
            "Mensalidade: R$ 1.950,00 · Prazo: 30 dias",
            ContractFormLogic.contractTermsLine(fixed),
        )
        val hourly = contract(ContractFormLogic.MODE_HOURLY)
        assertEquals("Por hora · sem vigência", ContractFormLogic.contractLabel(hourly, emptyList()))
        assertEquals(
            "Cobrança direta de todas as horas trabalhadas",
            ContractFormLogic.contractTermsLine(hourly),
        )
        // The Santa Clara shapes: a closed fixed span and a single hourly month.
        val fixedSpan = contract(
            ContractFormLogic.MODE_HOURLY, contractType = "FIXED_MONTHLY", monthlyFeeCents = 150000,
        )
        assertEquals(
            "Mensal fixo · 08/2026–10/2026 · R$ 1.500,00/mês",
            ContractFormLogic.contractLabel(fixedSpan, listOf(rate("2026-08-01", "2026-10-31"))),
        )
        assertEquals(
            "Por hora · 11/2026",
            ContractFormLogic.contractLabel(hourly, listOf(rate("2026-11-01", "2026-11-30"))),
        )
    }

    @Test
    fun `contract status is derived from the vigência span`() {
        val today = java.time.LocalDate.of(2026, 12, 29)
        assertEquals("Vigente", ContractFormLogic.contractStatus(listOf(rate("2026-12-01")), today))
        assertEquals("Encerrado", ContractFormLogic.contractStatus(listOf(rate("2026-08-01", "2026-10-31")), today))
        assertEquals("Vigente", ContractFormLogic.contractStatus(listOf(rate("2026-12-01", "2026-12-31")), today))
        assertNull(ContractFormLogic.contractStatus(emptyList(), today))
    }

    // ── Vigência draft ───────────────────────────────────────────────────

    private fun validateRate(
        from: String = "01/12/2026",
        to: String = "",
        hasEnd: Boolean = false,
        start: String = "08:00",
        end: String = "18:00",
        extraEnd: String = "22:00",
        normal: String = "200,00",
        extra: String = "286,00",
        special: String = "330,00",
        lunch: String = "60",
        dinner: String = "60",
    ): String? = RateFormLogic.validateRate(
        from, to, hasEnd, start, end, extraEnd, normal, extra, special, lunch, dinner,
    )

    @Test
    fun `a sound rate draft passes`() {
        assertNull(validateRate())
        assertNull(validateRate(to = "31/12/2026", hasEnd = true))
        assertNull(validateRate(lunch = "", dinner = ""))
    }

    @Test
    fun `rate draft refuses impossible dates and an end before the start`() {
        assertEquals("Informe uma data válida para a vigência.", validateRate(from = "31/02/2026"))
        assertEquals(
            "A data final deve ser posterior ao início da vigência.",
            validateRate(from = "16/12/2026", to = "15/12/2026", hasEnd = true),
        )
    }

    @Test
    fun `rate draft refuses out-of-order bands`() {
        assertEquals(
            "As faixas devem seguir a ordem: início normal, fim normal e fim extra.",
            validateRate(end = "08:00"),
        )
        assertEquals(
            "As faixas devem seguir a ordem: início normal, fim normal e fim extra.",
            validateRate(extraEnd = "18:00"),
        )
        assertEquals(
            "As faixas devem seguir a ordem: início normal, fim normal e fim extra.",
            validateRate(start = "25:00"),
        )
    }

    @Test
    fun `rate draft refuses empty rates and non-numeric pauses`() {
        assertEquals(
            "Informe valores válidos e não negativos para todas as tarifas.",
            validateRate(normal = ""),
        )
        assertEquals("Informe minutos válidos para as pausas.", validateRate(lunch = "abc"))
        assertEquals("Informe minutos válidos para as pausas.", validateRate(dinner = "1441"))
    }

    @Test
    fun `rate payload converts dates and defaults the pauses`() {
        val input = RateFormLogic.createInput(
            "01/12/2026", "", false, "08:00", "18:00", "22:00",
            "200,00", "286,00", "330,00", "", "",
        )
        assertEquals("2026-12-01", input.effectiveFrom)
        assertNull(input.effectiveTo)
        assertEquals(20000L, input.normalRateCents)
        assertEquals(60, input.lunchMinutes)
        assertEquals(60, input.dinnerMinutes)
        val withEnd = RateFormLogic.createInput(
            "16/12/2026", "31/12/2026", true, "08:00", "18:00", "22:00",
            "210,00", "300,00", "350,00", "45", "30",
        )
        assertEquals("2026-12-31", withEnd.effectiveTo)
        assertEquals(45, withEnd.lunchMinutes)
    }

    @Test
    fun `rate labels read like the web's list`() {
        assertEquals("desde 01/12/2026 · sem data final", RateFormLogic.periodLabel(rate("2026-12-01")))
        assertEquals(
            "01/12/2026 a 15/12/2026",
            RateFormLogic.periodLabel(rate("2026-12-01", "2026-12-15")),
        )
        assertTrue(RateFormLogic.bandsLine(rate("2026-12-01")).contains("Normal R$ 200,00/h"))
        assertEquals(
            "Pausas: almoço 60 min · janta 60 min",
            RateFormLogic.pausesLine(rate("2026-12-01")),
        )
    }

    @Test
    fun `equipment categories carry the web's labels`() {
        assertEquals("Linha / Flow", ContractFormLogic.equipmentCategoryLabel("flow"))
        assertEquals("Refrigeração", ContractFormLogic.equipmentCategoryLabel("fria"))
        assertEquals("Outros", ContractFormLogic.equipmentCategoryLabel("other"))
        assertEquals("custom", ContractFormLogic.equipmentCategoryLabel("custom"))
    }

    // ── The selector's default contract (auditoria Android 30/12/2026, H3) ──

    private fun fixed(id: String) = contract(
        ContractFormLogic.MODE_HOURLY, contractType = "FIXED_MONTHLY", monthlyFeeCents = 150000,
    ).copy(id = id)

    private fun rateFor(contractId: String, from: String, to: String? = null) =
        rate(from, to).copy(id = "r-$contractId-$from", contractId = contractId)

    @Test
    fun `the default contract is the one in force for the month, never an encerrado`() {
        // The audit's Horizonte: A encerrado in October, B hourly in
        // November, C in force since December. Opening in December must
        // land on C even though A comes first in the list.
        val a = fixed("k-a")
        val b = contract(ContractFormLogic.MODE_HOURLY).copy(id = "k-b")
        val c = fixed("k-c")
        val rates = mapOf(
            "k-a" to listOf(rateFor("k-a", "2026-08-01", "2026-10-31")),
            "k-b" to listOf(rateFor("k-b", "2026-11-01", "2026-11-30")),
            "k-c" to listOf(rateFor("k-c", "2026-12-01")),
        )
        val contracts = listOf(a, b, c)
        assertEquals("k-c", ContractFormLogic.defaultContractForMonth(contracts, rates, "2026-12")?.id)
        assertEquals("k-b", ContractFormLogic.defaultContractForMonth(contracts, rates, "2026-11")?.id)
        assertEquals("k-a", ContractFormLogic.defaultContractForMonth(contracts, rates, "2026-09")?.id)
    }

    @Test
    fun `without a covering vigência the default is the most recently applicable contract`() {
        val a = fixed("k-a")
        val c = fixed("k-c")
        val rates = mapOf(
            "k-a" to listOf(rateFor("k-a", "2026-08-01", "2026-10-31")),
            "k-c" to listOf(rateFor("k-c", "2026-12-01")),
        )
        // November sits between the two vigências: A's is the most
        // recently applicable (it started latest on or before the month).
        assertEquals(
            "k-a",
            ContractFormLogic.defaultContractForMonth(listOf(c, a), rates, "2026-11")?.id,
        )
        // Before any vigência: the one that starts soonest.
        assertEquals(
            "k-a",
            ContractFormLogic.defaultContractForMonth(listOf(c, a), rates, "2026-06")?.id,
        )
        // No vigências at all: the list order decides (active-first upstream).
        assertEquals(
            "k-c",
            ContractFormLogic.defaultContractForMonth(listOf(c, a), emptyMap(), "2026-12")?.id,
        )
        assertNull(ContractFormLogic.defaultContractForMonth(emptyList(), emptyMap(), "2026-12"))
    }
    // ── The month follows the contract (the web's monthForContract, PR #170) ──

    @Test
    fun `contract month range reads the total span of every vigencia of the contract`() {
        val closed = listOf(rate("2026-08-01", "2026-10-31"))
        assertEquals(
            ContractFormLogic.ContractMonthRange("2026-08", "2026-10"),
            ContractFormLogic.contractMonthRange(closed),
        )
        val open = listOf(rate("2026-08-01"))
        assertEquals(
            "an open vigencia leaves the span open",
            ContractFormLogic.ContractMonthRange("2026-08", ""),
            ContractFormLogic.contractMonthRange(open),
        )
        val several = listOf(rate("2026-09-01", "2026-11-30"), rate("2026-03-01", "2026-05-31"))
        assertEquals(
            "the total period runs from the first start to the last end",
            ContractFormLogic.ContractMonthRange("2026-03", "2026-11"),
            ContractFormLogic.contractMonthRange(several),
        )
        val mixed = listOf(rate("2026-03-01", "2026-05-31"), rate("2026-06-01"))
        assertEquals(
            "one open vigencia opens the whole span",
            ContractFormLogic.ContractMonthRange("2026-03", ""),
            ContractFormLogic.contractMonthRange(mixed),
        )
        assertNull("no vigencia, no span", ContractFormLogic.contractMonthRange(emptyList()))
        assertNull(
            "a vigencia without a readable start gives no span",
            ContractFormLogic.contractMonthRange(listOf(rate(""))),
        )
    }

    @Test
    fun `month for contract moves an outside month to the nearest month inside the span`() {
        val closed = listOf(rate("2026-08-01", "2026-10-31"))
        // The case Wilkin captured (01/01/2027): Santa Clara, contract
        // 08/2026-10/2026, month 05/2026.
        assertEquals(
            "a month before the vigencia moves to its first month",
            "2026-08", ContractFormLogic.monthForContract("2026-05", closed),
        )
        assertEquals(
            "a month past a closed span moves back to its last month",
            "2026-10", ContractFormLogic.monthForContract("2026-12", closed),
        )
        assertEquals(
            "a month inside the span is untouched",
            "2026-09", ContractFormLogic.monthForContract("2026-09", closed),
        )
        assertEquals(
            "the first month is inside",
            "2026-08", ContractFormLogic.monthForContract("2026-08", closed),
        )
        assertEquals(
            "the last month is inside",
            "2026-10", ContractFormLogic.monthForContract("2026-10", closed),
        )
    }

    @Test
    fun `month for contract only pulls forward for an open contract`() {
        val open = listOf(rate("2026-08-01"))
        assertEquals(
            "before the start it moves to the first month",
            "2026-08", ContractFormLogic.monthForContract("2026-05", open),
        )
        assertEquals(
            "an open contract never pulls a later month back",
            "2027-03", ContractFormLogic.monthForContract("2027-03", open),
        )
    }

    @Test
    fun `month for contract judges a multi-vigencia contract by its total period`() {
        val several = listOf(rate("2026-03-01", "2026-05-31"), rate("2026-09-01", "2026-11-30"))
        assertEquals("2026-03", ContractFormLogic.monthForContract("2026-01", several))
        assertEquals("2026-11", ContractFormLogic.monthForContract("2026-12", several))
        assertEquals(
            "a gap month is inside the total period and stays",
            "2026-07", ContractFormLogic.monthForContract("2026-07", several),
        )
    }

    @Test
    fun `month for contract leaves the month alone when there is nothing to judge against`() {
        val closed = listOf(rate("2026-08-01", "2026-10-31"))
        assertEquals(
            "a contract without vigencias keeps the month",
            "2026-05", ContractFormLogic.monthForContract("2026-05", emptyList()),
        )
        assertEquals(
            "an empty month is not invented",
            "", ContractFormLogic.monthForContract("", closed),
        )
        assertEquals(
            "an invalid month is not judged",
            "2026-13", ContractFormLogic.monthForContract("2026-13", closed),
        )
    }
}
