import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { canOpenClosing, guidanceMessage } from '../src/modules/support-reminders.mjs';
import { radarBlocking, radarLabel } from '../src/modules/support-assistance.mjs';
import { blankContract, validateContractDraft } from '../src/modules/parameters/forms.js';

// Reauditoria 17/12/2026, N1–N5: the wording and validation halves of the
// findings. The browser halves live in e2e/reauditoria-n1-n5.spec.mjs.

test('N1: a below-total invoice has its own reminder, never "ready to bill"', () => {
  const message = guidanceMessage('invoice_below_total');
  assert.match(message, /abaixo do total apurado/);
  assert.match(message, /não pode ser marcado como faturado nem pago/);
  assert.equal(canOpenClosing('invoice_below_total'), true);
  assert.equal(radarLabel('invoice_below_total'), 'Corrigir fatura externa abaixo do total apurado');
  assert.equal(radarBlocking({ code: 'invoice_below_total' }), true, 'a below-total invoice is the blocking pendency announced on arrival');
  assert.equal(radarBlocking({ code: 'complete_invoice' }), false, 'a missing invoice stays a badge-only review step');
  assert.equal(radarBlocking(null), false);
});

test('N3: the amount that defines the modality must be typed, never R$ 0,00', () => {
  const fixedZero = { ...blankContract(), contractType: 'FIXED_MONTHLY', monthlyFee: '0,00' };
  assert.equal(validateContractDraft(fixedZero).field, 'monthlyFee');
  assert.match(validateContractDraft(fixedZero).message, /maior que zero/);
  const fixed = { ...blankContract(), contractType: 'FIXED_MONTHLY', monthlyFee: '1.500,00' };
  assert.equal(validateContractDraft(fixed), null);
  const retainerZero = { ...blankContract(), mode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: '2', retainer: '0,00' };
  assert.equal(validateContractDraft(retainerZero).field, 'retainer');
  assert.match(validateContractDraft(retainerZero).message, /maior que zero/);
  const retainer = { ...blankContract(), mode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: '0', retainer: '500,00' };
  assert.equal(validateContractDraft(retainer), null, 'zero included visits is a real retainer shape (client D of the audit)');
  const hourly = { ...blankContract(), mode: 'HOURLY_FROM_FIRST_VISIT' };
  assert.equal(validateContractDraft(hourly), null, 'hourly contracts carry no modality amount to refuse');
});

test('N5: the create-contract form is a titled section of its own', async () => {
  const panel = await readFile(new URL('../src/modules/parameters/ContractPanel.jsx', import.meta.url), 'utf8');
  assert.match(panel, /Novo contrato/);
  assert.match(panel, /não altera o contrato selecionado acima/);
  assert.match(panel, /aria-label="Novo contrato"/);
});

test('N1: the radar panel is placed with its height and capped to the viewport', async () => {
  const support = await readFile(new URL('../src/modules/Support.jsx', import.meta.url), 'utf8');
  assert.match(support, /height:320/, 'the radar placement uses a radar-sized estimate');
  assert.match(support, /support-nudge-head/, 'the close button sits in the panel head');
  const css = await readFile(new URL('../src/modules/support.css', import.meta.url), 'utf8');
  assert.match(css, /\.support-nudge\{[^}]*max-height:calc\(100dvh - 1rem\)[^}]*overflow-y:auto/);
});

test('N2/N4: the entry form resets clean and preselects a sole machine', async () => {
  const entries = await readFile(new URL('../src/modules/Entries.jsx', import.meta.url), 'utf8');
  assert.match(entries, /setForm\(\{ \.\.\.blank, date: savedDate \}\);\s+setEquipmentTouched\(false\);\s+setPristine\(true\)/, 'after saving, the form resets and stays pristine');
  assert.match(entries, /if \(key === 'start' \|\| key === 'end'\) setPristine\(false\)/, 'only typing a time revives the preview');
  assert.match(entries, /equipments\.length === 1 \? \[equipments\[0\]\.id\]/, 'a sole machine is derived as preselected');
  assert.match(entries, /effectiveEquipmentIds\.includes\(equipment\.id\)/, 'the checkbox reads the derived selection');
});
