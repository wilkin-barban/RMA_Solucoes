import PDFDocument from 'pdfkit';
import { validCnpj } from '../routes/resources.js';

const BRL = cents => cents == null ? 'Não disponível' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const hours = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}h${String(minutes % 60).padStart(2, '0')}`;
const dateBR = iso => iso ? iso.slice(0, 10).split('-').reverse().join('/') : 'Não informada';
const bands = [['normal', 'Normal'], ['extra', 'Extra'], ['special', 'Especial']];

// Older snapshots have no breakdown; only derive values supported by the snapshot.
function deriveBand(visits, name) {
  let minutes = 0, weighted = 0, unknown = false;
  const rates = new Set();
  for (const visit of visits) {
    const count = visit[`${name}Minutes`] ?? 0;
    minutes += count;
    if (!count) continue;
    const rate = visit.schedule?.[`${name}RateCents`];
    if (rate == null) unknown = true;
    else { rates.add(rate); weighted += count * rate; }
  }
  return { minutes, rateCents: !unknown && rates.size === 1 ? [...rates][0] : null,
    ...(rates.size > 1 && !unknown ? { mixedRates: true } : {}),
    amountCents: unknown ? null : Math.floor((weighted + 30) / 60) };
}

const displayCnpj = value => {
  if (!value) return 'Não informado';
  if (!validCnpj(value)) return 'Inválido';
  return value.replace(/\D/g, '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
};
/** H33: the A4 document is handed to the client, so the client's own CNPJ is shown masked: only the
 * branch suffix stays readable and identifies the establishment that was served. The payer CNPJ on
 * the payment line is left unmasked on purpose — it documents the bank settlement Ronaldo reconciles.
 * A missing or invalid CNPJ keeps its explicit wording instead of becoming a mask over nothing. */
const maskedCnpj = value => {
  const shown = displayCnpj(value);
  return shown === 'Inválido' || shown === 'Não informado' ? shown : `**.***.***/${shown.slice(-8).replace(/^\//, '')}`;
};
const partName = name => String(name ?? '').trim() || 'Peça sem nome';

export function invoiceModel(summary, { clientName, closing = {} }) {
  const breakdown = summary.breakdown;
  const recordedVisits = breakdown?.visits ?? summary.entries;
  const visits = recordedVisits ?? [];
  const includedVisits = visits.filter(visit => visit.included).map(({ date, start, end }) => ({ date, start, end, label: 'incluída na cota' }));
  const classified = Boolean(breakdown);
  const modality = breakdown?.modality;
  const retainer = modality === 'RETAINER_WITH_INCLUDED_VISITS';
  const fixed = modality === 'FIXED_MONTHLY';
  const rateLabel = (minutes, rate) => minutes && rate != null ? `${hours(minutes)} × ${BRL(rate)}` : null;
  const visitRows = visits.map(visit => ({
    date: visit.date, start: visit.start, end: visit.end, workedMinutes: visit.workedMinutes,
    included: Boolean(visit.included), amountCents: visit.amountCents,
    label: visit.attendance === 'ABSENCE' ? 'ausência'
      : visit.attendance === 'UNBILLED_SERVICE' ? 'sem cobrança'
        : !classified ? 'classificação indisponível'
          : fixed ? (visit.included ? 'incluída no valor fixo' : 'extra')
          : !retainer ? 'cobrada'
            : visit.included ? 'incluída na cota' : 'excedente',
    detail: visit.schedule ? [
      ['Normal', visit.normalMinutes, visit.schedule.normalRateCents],
      ['Extra', visit.extraMinutes, visit.schedule.extraRateCents],
      ['Especial', visit.specialMinutes, visit.schedule.specialRateCents]
    ].map(([name, minutes, rate]) => { const text = rateLabel(minutes, rate); return text ? `${name} ${text}` : null; }).filter(Boolean).join(' · ') : ''
  }));
  const fee = breakdown?.retainerFeeCents;
  const notes = ['A vigência é selecionada pela data de início de cada visita.', 'Arredondamento por visita: meio centavo para cima. As faixas são agregadas antes do arredondamento e podem diferir da soma das visitas.'];
  if (summary.partsTotalCents) notes.push('O total inclui os custos das peças registradas no período.');
  for (const visit of visits) {
    if (visit.schedule?.effectiveFrom) notes.push(`Visita ${visit.date}: vigência a partir de ${visit.schedule.effectiveFrom}.`);
    else if (visit.included) notes.push(`Visita ${visit.date}: ${fixed ? 'incluída no valor fixo' : 'incluída na cota'}, sem aplicação de tarifa.`);
    else if (visit.attendance === 'BILLED') notes.push(`Visita ${visit.date}: vigência não disponível no registro.`);
  }
  return {
    classified, number: closing.id?.slice(0, 8) ?? 'Não informado',
    contractId: summary.contractId ?? closing.contract_id ?? 'Não informado',
    state: closing.state ?? summary.state ?? null,
    invoiceNumber: closing.invoice_number ?? closing.invoiceNumber ?? null,
    invoiceTotalCents: closing.invoice_total_cents ?? closing.invoiceTotalCents ?? null,
    invoiceIssuedAt: closing.invoice_issued_at ?? closing.invoiceIssuedAt ?? null,
    dueDate: closing.due_date ?? closing.dueDate ?? null,
    paidAt: closing.paid_at ?? closing.paidAt ?? null,
    pixReference: closing.pix_reference ?? closing.pixReference ?? null,
    paidAmountCents: closing.paid_amount_cents ?? closing.paidAmountCents ?? null,
    payerCnpj: closing.payer_cnpj ?? closing.payerCnpj ?? null,
    draft: (closing.state ?? summary.state) === 'DRAFT', issueDate: (closing.created_at ?? closing.createdAt ?? new Date().toISOString()).slice(0, 10),
    period: summary.month, client: clientName,
    modality: fixed ? 'Contrato fixo mensal' : modality === 'RETAINER_WITH_INCLUDED_VISITS' ? 'Abono com visitas incluídas' : modality === 'HOURLY_FROM_FIRST_VISIT' ? 'Por hora desde a primeira visita' : 'Não informada no fechamento',
    fixedFeeCents: fixed ? breakdown?.fixedFeeCents ?? null : null,
    partsTotalCents: summary.partsTotalCents ?? 0,
    // Presentation only: use the amounts already charged per visit in the snapshot.
    // A legacy snapshot with missing amounts cannot provide a trustworthy subtotal.
    visitSubtotalCents: Array.isArray(recordedVisits) &&
      visitRows.every(visit => Number.isSafeInteger(visit.amountCents))
      ? visitRows.reduce((sum, visit) => sum + visit.amountCents, 0) : null,
    // H33: the parts are listed one by one, from the same frozen snapshot the totals come from, so a
    // closed month keeps the items it was closed with. An amount is only printed when it is a stored
    // integer number of cents; anything else is named as unavailable instead of being invented.
    parts: (summary.parts ?? []).map(part => ({ name: partName(part.name), costCents: Number.isSafeInteger(part.costCents) ? part.costCents : null })),
    bands: bands.map(([name, label]) => ({ label, ...(breakdown?.bands?.[name] ?? deriveBand(visits, name)) })),
    retainerFeeCents: modality === 'RETAINER_WITH_INCLUDED_VISITS' ? fee : null,
    includedVisits, visitRows, includedQuota: retainer ? breakdown?.includedVisits ?? null : null,
    excessVisits: retainer ? breakdown?.excessVisits ?? null : null,
    mixedRates: bands.some(([key]) => breakdown?.bands?.[key]?.mixedRates === true),
    totalCents: summary.totals.amountCents, notes: [...notes, fixed ? 'Os valores por faixa correspondem aos serviços extras cobrados; visitas incluídas e serviços sem cobrança não geram valor por faixa.' : 'Os valores por faixa são referenciais e incluem minutos de visitas incluídas e de serviços sem cobrança; a cobrança é a soma das visitas, do abono mensal e das peças quando houver.'],
    footer: ['RMA Solução e Prestação de Serviços Ltda.', 'CNPJ 22.248.823/0001-73 · IE 9096270876', 'Simples Nacional · WhatsApp (41) 99776-0585 · rmasolucoes@outlook.com.br']
  };
}

export function buildClosingPdf({ clientName, clientCnpj, closing, summary }) {
  const model = invoiceModel(summary, { clientName, closing });
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `Fechamento ${summary.month}`, Author: 'RMA Soluções Industriais' } });
  const chunks = [];
  doc.on('data', chunk => chunks.push(chunk));
  const done = new Promise((resolve, reject) => { doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject); });
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const ensure = height => {
    if (doc.y + height > doc.page.maxY() && doc.y > doc.page.margins.top) doc.addPage();
  };
  const font = (face, size, color) => doc.font(face).fontSize(size).fillColor(color);
  const section = title => {
    font('Helvetica-Bold', 12, '#0F2942');
    const before = 8, after = 3;
    const height = doc.currentLineHeight(true);
    // Keep the heading with at least the first ordinary line or table row.
    ensure(before + height + after + 17);
    doc.y += before;
    const y = doc.y;
    doc.text(title, left, y, { lineBreak: false });
    doc.y = y + height + after;
  };
  const line = text => {
    font('Helvetica', 10, '#334155');
    const singleLine = !/[\r\n]/.test(text) && doc.widthOfString(text) <= width;
    // Reserve the measured height, not an extra line near the bottom of the A4.
    // A genuinely long paragraph can still continue using PDFKit's normal wrapping.
    const height = singleLine ? doc.currentLineHeight(true) : doc.heightOfString(text, { width });
    ensure(height);
    const y = doc.y;
    doc.text(text, left, y, singleLine ? { lineBreak: false } : { width });
    if (singleLine) doc.y = y + height;
  };
  doc.font('Helvetica-Bold').fontSize(16).fillColor('#0F2942').text('RMA Solução e Prestação de Serviços Ltda.');
  doc.font('Helvetica').fontSize(10).fillColor('#334155').text(model.footer[1]).text(model.footer[2]);
  section('FATURA DE SERVIÇOS');
  line(`Número: ${model.number}    Emissão: ${dateBR(model.issueDate)}    Competência: ${model.period.slice(5, 7)}/${model.period.slice(0, 4)}`);
  line(`Cliente: ${model.client}`);
  line(`CNPJ do cliente: ${maskedCnpj(clientCnpj)}`);
  line(`Modalidade: ${model.modality}`);
  line(`Contrato: ${closing?.contract_id ?? model.contractId}    Situação: ${model.state ?? 'Não informada'}`);
  // The external invoice is the reference Ronaldo reconciles against the bank; the payment line
  // documents the manual PIX settlement. Both are omitted when absent, never invented.
  if (model.invoiceNumber) line(`Fatura externa: ${model.invoiceNumber}${model.invoiceTotalCents == null ? '' : ` · ${BRL(model.invoiceTotalCents)}`}${model.invoiceIssuedAt ? ` · emitida em ${dateBR(model.invoiceIssuedAt)}` : ''}${model.dueDate ? ` · vencimento ${dateBR(model.dueDate)}` : ''}`);
  if (model.paidAt) {
    line(`Pagamento: ${dateBR(model.paidAt.slice(0, 10))}${model.pixReference ? ` · PIX ${model.pixReference}` : ''}${model.paidAmountCents == null ? '' : ` · ${BRL(model.paidAmountCents)}`}`);
    line(`CNPJ do pagador: ${displayCnpj(model.payerCnpj)}`);
  }
  if (model.draft) { ensure(26); doc.font('Helvetica-Bold').fontSize(10).fillColor('#8A3A2A').text('Documento de conferência — não é fatura definitiva.', left, doc.y, { width }); doc.moveDown(0.5); }
  section('Detalhamento dos serviços');
  ensure(30);
  const row = (values, bold = false) => {
    ensure(17);
    const y = doc.y;
    doc.font(bold ? 'Helvetica-Bold' : 'Courier').fontSize(10).fillColor('#0F2942');
    const x = [48, 180, 280, 410], widths = [130, 95, 125, 137];
    values.forEach((value, i) => doc.text(String(value), x[i], y, { width: widths[i], align: i ? 'right' : 'left', lineBreak: false }));
    doc.y = y + 17;
  };
  row(['Faixa', 'Tempo', 'Tarifa/h', 'Valor referencial'], true);
  for (const band of model.bands) row([band.label, hours(band.minutes), band.mixedRates ? 'tarifas misturadas' : band.rateCents == null ? '—' : BRL(band.rateCents), BRL(band.amountCents)]);
  if (model.retainerFeeCents != null) row(['Abono mensal', '', '', BRL(model.retainerFeeCents)]);
  if (model.fixedFeeCents != null) row(['Valor fixo mensal', '', '', BRL(model.fixedFeeCents)]);
  if (model.partsTotalCents) row(['Peças', '', '', BRL(model.partsTotalCents)]);
  row(['Total a faturar', '', '', BRL(model.totalCents)], true);
  // H33: the client reads what each part cost, not only the parts total. The rows reuse the same
  // four-column layout as the breakdown, with the part name in the first column.
  if (model.parts.length) {
    section('Peças');
    for (const part of model.parts) {
      ensure(17);
      const y = doc.y;
      doc.font('Helvetica').fontSize(10).fillColor('#334155').text(part.name, left, y, { width: 330, lineBreak: false, ellipsis: true });
      doc.font('Courier').fillColor('#0F2942').text(part.costCents == null ? 'não disponível' : BRL(part.costCents), 410, y, { width: 137, align: 'right', lineBreak: false });
      doc.y = y + 17;
    }
  } else if (!model.partsTotalCents) line('Peças: nenhuma peça registrada no período.');
  // Keep both subtotals together, even near a page break.
  ensure(42);
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#0F2942')
    .text(`Total de visitas: ${BRL(model.visitSubtotalCents)}`, left, doc.y, { width })
    .text(`Total de peças: ${BRL(model.partsTotalCents)}`, left, doc.y, { width });
  doc.moveDown(0.3);
  if (model.visitRows.length) {
    section('Visitas');
    line(!model.classified ? 'Abono mensal: informação indisponível neste fechamento antigo.' : model.fixedFeeCents != null ? 'Visitas ordinárias incluídas no valor fixo mensal.' : model.includedQuota == null ? 'Sem abono mensal neste contrato.' : `Incluídas utilizadas: ${model.includedVisits.length} de ${model.includedQuota} · Excedentes: ${model.excessVisits ?? 0}`);
    for (const visit of model.visitRows) {
      line(`${dateBR(visit.date)} · ${visit.start ?? '—'}–${visit.end ?? '—'}${visit.workedMinutes ? ` · ${hours(visit.workedMinutes)}` : ''} · ${visit.label} · ${BRL(visit.amountCents)}`);
      if (model.mixedRates && visit.detail) line(`    ${visit.detail}`);
    }
  } else line('Nenhuma visita registrada no mês.');
  section('Como foi calculado');
  for (const note of model.notes) line(note);
  section('Prestador');
  for (const item of model.footer) line(item);
  doc.end();
  return done;
}
