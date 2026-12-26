import PDFDocument from 'pdfkit';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalizeCnpj, validCnpj } from '../routes/resources.js';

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
  return normalizeCnpj(value).replace(/^([0-9A-Z]{2})([0-9A-Z]{3})([0-9A-Z]{3})([0-9A-Z]{4})(\d{2})$/, '$1.$2.$3/$4-$5');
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
  // Each part names the visit it was changed in: the summary's visits carry the dates, keyed by
  // the same entry id the parts already reference, in the live summary and in the frozen snapshot.
  const visitDates = new Map(visits.filter(visit => visit?.id && visit?.date).map(visit => [visit.id, visit.date]));
  const fee = breakdown?.retainerFeeCents;
  const notes = ['A vigência é selecionada pela data de início de cada visita.', 'Arredondamento por visita: meio centavo para cima. As faixas são agregadas antes do arredondamento e podem diferir da soma das visitas.'];
  if (summary.partsTotalCents) notes.push('O total inclui os custos das peças registradas no período.');
  for (const visit of visits) {
    if (visit.schedule?.effectiveFrom) notes.push(`Visita ${visit.date}: vigência a partir de ${visit.schedule.effectiveFrom}.`);
    else if (visit.included) notes.push(`Visita ${visit.date}: ${fixed ? 'incluída no valor fixo' : 'incluída na cota'}, sem aplicação de tarifa.`);
    else if (visit.attendance === 'BILLED') notes.push(`Visita ${visit.date}: vigência não disponível no registro.`);
  }
  // Auditoria final 17/12: a retainer band stored before this fix valued the
  // included visits too (360 min / R$ 1.200,00), which read as the charge
  // instead of abono R$ 800,00 + excedente R$ 400,00. Minutes and rates stay
  // as recorded; when the snapshot carries its visits, the printed band
  // value is derived from the excess visits only, exactly like the panel.
  // Totals are never recomputed here. An excess visit with minutes but no
  // recorded rate makes the band unavailable instead of inventing a value.
  const bandRows = bands.map(([name, label]) => {
    const band = breakdown?.bands?.[name] ?? deriveBand(visits, name);
    if (!retainer || !visits.length) return { label, ...band };
    let weighted = 0, unknown = false;
    for (const visit of visits) {
      if (visit.attendance !== 'BILLED' || visit.included) continue;
      const count = visit[`${name}Minutes`] ?? 0;
      if (!count) continue;
      const rate = visit.schedule?.[`${name}RateCents`];
      if (rate == null) unknown = true; else weighted += count * rate;
    }
    return { label, ...band, amountCents: unknown ? null : Math.floor((weighted + 30) / 60) };
  });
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
    // Each part also carries the date of the visit it belongs to, crossed by entry id, so the reader
    // sees which day the part was changed; a part whose visit is not in the summary keeps no date.
    parts: (summary.parts ?? []).map(part => ({ name: partName(part.name), costCents: Number.isSafeInteger(part.costCents) ? part.costCents : null, date: visitDates.get(part.entryId) ?? null })),
    bands: bandRows,
    retainerFeeCents: modality === 'RETAINER_WITH_INCLUDED_VISITS' ? fee : null,
    includedVisits, visitRows, includedQuota: retainer ? breakdown?.includedVisits ?? null : null,
    excessVisits: retainer ? breakdown?.excessVisits ?? null : null,
    mixedRates: bands.some(([key]) => breakdown?.bands?.[key]?.mixedRates === true),
    totalCents: summary.totals.amountCents, notes: [...notes, fixed ? 'Os valores por faixa correspondem aos serviços extras cobrados; visitas incluídas e serviços sem cobrança não geram valor por faixa.' : retainer ? 'Os minutos por faixa somam todas as visitas com vigência; o valor por faixa considera apenas as visitas excedentes, porque as incluídas já estão no abono mensal. A cobrança é a soma do abono mensal, das visitas excedentes e das peças quando houver.' : 'Os valores por faixa são referenciais e incluem minutos de serviços sem cobrança; a cobrança é a soma das visitas e das peças quando houver.'],
    footer: ['RMA Solução e Prestação de Serviços Ltda.', 'CNPJ 22.248.823/0001-73 · IE 9096270876', 'Simples Nacional · WhatsApp (41) 99776-0585 · rmasolucoes@outlook.com.br']
  };
}

/** Brand palette from branding/README.md (Steel Navy / Safety Amber / Workshop White). */
const NAVY = '#0F2942', AMBER = '#E86F1A', SLATE = '#334155', STEEL = '#4A5D70';
const SURFACE = '#F8FAFC', ZEBRA = '#EFF4F8', BORDER = '#D7E0E8';
const stateLabel = state => ({ DRAFT: 'Rascunho', SENT: 'Enviado', BILLED: 'Faturado', PAID: 'Pago' })[state] ?? state ?? 'Não informada';

/** The primary logo concept from branding/logo-concept-primary.png, cropped to its artwork and
 * downscaled for print, lives inside the backend package so the API image (which only copies
 * packages/backend) ships it. A missing asset must never block the document: the header then
 * falls back to the wordmark in text. */
const logoPath = fileURLToPath(new URL('../assets/logo-rma.png', import.meta.url));
let logoCache;
const logoImage = () => {
  if (logoCache === undefined) {
    try { logoCache = readFileSync(logoPath); } catch { logoCache = null; }
  }
  return logoCache;
};

export function buildClosingPdf({ clientName, clientCnpj, closing, summary }) {
  const model = invoiceModel(summary, { clientName, closing });
  const doc = new PDFDocument({
    size: 'A4', bufferPages: true,
    margins: { top: 36, bottom: 40, left: 42, right: 42 },
    info: { Title: `Fechamento ${summary.month}`, Author: 'RMA Soluções Industriais' }
  });
  const chunks = [];
  doc.on('data', chunk => chunks.push(chunk));
  const done = new Promise((resolve, reject) => { doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject); });
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const right = left + width;
  const competence = `${model.period.slice(5, 7)}/${model.period.slice(0, 4)}`;
  const ensure = height => {
    if (doc.y + height > doc.page.maxY() && doc.y > doc.page.margins.top) doc.addPage();
  };
  const font = (face, size, color) => doc.font(face).fontSize(size).fillColor(color);
  const rule = (y, color = BORDER, weight = 0.7) =>
    doc.save().lineWidth(weight).strokeColor(color).moveTo(left, y).lineTo(right, y).stroke().restore();

  // Continuation pages get a compact running header; the first page carries the full brand block.
  doc.on('pageAdded', () => {
    font('Helvetica-Bold', 8.5, NAVY).text('RMA Soluções Industriais', left, 20, { lineBreak: false });
    font('Helvetica', 8.5, STEEL).text(`Fechamento ${competence} · Nº ${model.number}`, left, 20, { width, align: 'right', lineBreak: false });
    rule(32, AMBER, 1.4);
    doc.y = doc.page.margins.top;
  });

  const section = title => {
    font('Helvetica-Bold', 11, NAVY);
    const height = doc.currentLineHeight(true);
    // Keep the heading with at least the first ordinary line or table row.
    ensure(7 + height + 3 + 15);
    font('Helvetica-Bold', 11, NAVY); // pageAdded running header may have changed the font
    doc.y += 7;
    const y = doc.y;
    doc.save().rect(left, y + 1, 3, height - 2).fill(AMBER).restore();
    doc.text(title, left + 9, y, { lineBreak: false });
    doc.y = y + height + 3;
  };
  const line = (text, { size = 9.5, color = SLATE, face = 'Helvetica', gap = 0, indent = 0 } = {}) => {
    font(face, size, color);
    const singleLine = !/[\r\n]/.test(text) && doc.widthOfString(text) <= width - indent;
    // Reserve the measured height, not an extra line near the bottom of the A4.
    // A genuinely long paragraph can still continue using PDFKit's normal wrapping.
    const height = singleLine ? doc.currentLineHeight(true) : doc.heightOfString(text, { width: width - indent });
    ensure(height + gap);
    font(face, size, color); // pageAdded running header may have changed the font
    const y = doc.y;
    doc.text(text, left + indent, y, singleLine ? { lineBreak: false } : { width: width - indent });
    if (singleLine) doc.y = y + height;
    doc.y += gap;
  };

  /* ---- Brand header ---------------------------------------------------- */
  const headerTop = doc.y;
  const logo = logoImage();
  if (logo) {
    try { doc.image(logo, left, headerTop, { width: 128 }); }
    catch { font('Helvetica-Bold', 17, NAVY).text('RMA SOLUÇÕES', left, headerTop + 14, { lineBreak: false }); }
  } else {
    font('Helvetica-Bold', 17, NAVY).text('RMA SOLUÇÕES', left, headerTop + 14, { lineBreak: false });
  }
  font('Helvetica-Bold', 15, NAVY).text('FATURA DE SERVIÇOS', left, headerTop + 2, { width, align: 'right', lineBreak: false });
  font('Helvetica', 9.5, STEEL).text(`Competência ${competence} · ${stateLabel(model.state)}`, left, headerTop + 22, { width, align: 'right', lineBreak: false });
  font('Helvetica', 9, STEEL).text(model.footer[1], left, headerTop + 36, { width, align: 'right', lineBreak: false });
  doc.y = headerTop + 54;
  rule(doc.y, AMBER, 2);
  doc.y += 8;

  /* ---- Client / document boxes ----------------------------------------- */
  const boxGap = 12, boxWidth = (width - boxGap) / 2, pad = 8;
  const clientRows = [
    `Cliente: ${model.client}`,
    `CNPJ do cliente: ${maskedCnpj(clientCnpj)}`,
    `Modalidade: ${model.modality}`,
    `Contrato: ${closing?.contract_id ?? model.contractId}`
  ];
  const documentRows = [
    `Número: ${model.number}`,
    `Emissão: ${dateBR(model.issueDate)}`,
    `Competência: ${competence}`,
    `Situação: ${stateLabel(model.state)}`
  ];
  const rowHeight = text => {
    font('Helvetica', 9.5, SLATE);
    return Math.max(doc.currentLineHeight(true), doc.heightOfString(text, { width: boxWidth - pad * 2 })) + 1;
  };
  const boxHeight = Math.max(...[clientRows, documentRows].map(rows => rows.reduce((sum, text) => sum + rowHeight(text), 0))) + pad * 2 - 1;
  ensure(boxHeight + 4);
  const boxTop = doc.y;
  for (const [index, rows] of [clientRows, documentRows].entries()) {
    const x = left + index * (boxWidth + boxGap);
    doc.save().roundedRect(x, boxTop, boxWidth, boxHeight, 5).fillAndStroke(SURFACE, BORDER).restore();
    let y = boxTop + pad;
    for (const text of rows) {
      font('Helvetica', 9.5, SLATE).text(text, x + pad, y, { width: boxWidth - pad * 2 });
      y += rowHeight(text);
    }
  }
  doc.y = boxTop + boxHeight + 6;
  // The external invoice is the reference Ronaldo reconciles against the bank; the payment line
  // documents the manual PIX settlement. Both are omitted when absent, never invented.
  if (model.invoiceNumber) line(`Fatura externa: ${model.invoiceNumber}${model.invoiceTotalCents == null ? '' : ` · ${BRL(model.invoiceTotalCents)}`}${model.invoiceIssuedAt ? ` · emitida em ${dateBR(model.invoiceIssuedAt)}` : ''}${model.dueDate ? ` · vencimento ${dateBR(model.dueDate)}` : ''}`);
  if (model.paidAt) {
    line(`Pagamento: ${dateBR(model.paidAt.slice(0, 10))}${model.pixReference ? ` · PIX ${model.pixReference}` : ''}${model.paidAmountCents == null ? '' : ` · ${BRL(model.paidAmountCents)}`}`);
    line(`CNPJ do pagador: ${displayCnpj(model.payerCnpj)}`);
  }
  if (model.draft) {
    ensure(24);
    const y = doc.y + 3;
    doc.save().roundedRect(left, y, width, 19, 4).fillAndStroke('#FDF0E7', AMBER).restore();
    font('Helvetica-Bold', 9.5, '#8A3A2A').text('Documento de conferência — não é fatura definitiva.', left, y + 4.5, { width, align: 'center', lineBreak: false });
    doc.y = y + 23;
  }

  /* ---- Tables ----------------------------------------------------------- */
  // columns: [{ x, width, align }]; header repeats when a table crosses a page.
  const table = columns => {
    let zebra = false;
    const drawRow = (values, { header = false, total = false, size = 9.5, heights = null } = {}) => {
      const rowH = heights ? Math.max(...heights) + 5 : 15;
      if (!header && doc.y + rowH > doc.page.maxY() && doc.y > doc.page.margins.top) {
        doc.addPage();
        zebra = false;
        drawRow(columns.map(column => column.label), { header: true });
      }
      const y = doc.y;
      if (header) doc.save().rect(left, y, width, rowH).fill(NAVY).restore();
      else if (total) doc.save().rect(left, y, width, rowH).fill(NAVY).restore();
      else if (zebra) doc.save().rect(left, y, width, rowH).fill(ZEBRA).restore();
      values.forEach((value, i) => {
        const column = columns[i];
        font(header || total ? 'Helvetica-Bold' : 'Helvetica', total ? 10.5 : size, header || total ? '#FFFFFF' : i === 0 ? SLATE : NAVY);
        if (heights && i === 0) // a long first cell (e.g. a part name) wraps instead of truncating
          doc.text(String(value), column.x + pad, y + 2.5, { width: column.width - pad });
        else
          doc.text(String(value), column.x + (i === 0 ? pad : column.inset ?? 0), y + (rowH - doc.currentLineHeight(true)) / 2,
            { width: column.width - (i === 0 ? pad : (column.inset ?? 0) + 6), align: column.align, lineBreak: false, ellipsis: true });
      });
      if (!header && !total) rule(y + rowH);
      doc.y = y + rowH;
      if (!header) zebra = !zebra;
    };
    drawRow(columns.map(column => column.label), { header: true });
    return drawRow;
  };
  const moneyColumn = { x: right - 112, width: 112, align: 'right', label: 'Valor' };

  section('Detalhamento dos serviços');
  const breakdownRow = table([
    { x: left, width: 190, align: 'left', label: 'Faixa' },
    { x: left + 190, width: 92, align: 'right', label: 'Tempo' },
    { x: left + 282, width: 117, align: 'right', label: 'Tarifa/h' },
    { ...moneyColumn, label: 'Valor referencial' }
  ]);
  for (const band of model.bands) breakdownRow([band.label, hours(band.minutes), band.mixedRates ? 'tarifas misturadas' : band.rateCents == null ? '—' : BRL(band.rateCents), BRL(band.amountCents)]);
  if (model.retainerFeeCents != null) breakdownRow(['Abono mensal', '', '', BRL(model.retainerFeeCents)]);
  if (model.fixedFeeCents != null) breakdownRow(['Valor fixo mensal', '', '', BRL(model.fixedFeeCents)]);
  if (model.partsTotalCents) breakdownRow(['Peças', '', '', BRL(model.partsTotalCents)]);
  breakdownRow(['Total a faturar', '', '', BRL(model.totalCents)], { total: true });

  // H33: the client reads what each part cost, not only the parts total. Each part also names the
  // day of the visit it was changed in, crossed from the same summary, so the section answers when
  // each part entered the month, not only what it cost.
  if (model.parts.length) {
    section('Peças');
    const partRow = table([
      { x: left, width: width - 182, align: 'left', label: 'Peça' },
      { x: right - 182, width: 70, align: 'left', label: 'Visita' },
      moneyColumn
    ]);
    for (const part of model.parts) {
      font('Helvetica', 9.5, SLATE);
      const nameHeight = doc.heightOfString(part.name, { width: width - 182 - pad });
      partRow([part.name, part.date ? dateBR(part.date) : '—', part.costCents == null ? 'não disponível' : BRL(part.costCents)],
        nameHeight > doc.currentLineHeight(true) ? { heights: [nameHeight] } : {});
    }
  } else if (!model.partsTotalCents) { doc.y += 5; line('Peças: nenhuma peça registrada no período.', { gap: 2 }); }

  // Keep both subtotals together, even near a page break.
  ensure(38);
  doc.y += 5;
  const subtotalTop = doc.y;
  doc.save().roundedRect(right - 232, subtotalTop, 232, 32, 5).fillAndStroke(SURFACE, BORDER).restore();
  font('Helvetica-Bold', 9.5, NAVY)
    .text(`Total de visitas: ${BRL(model.visitSubtotalCents)}`, right - 232 + pad, subtotalTop + 4, { width: 232 - pad * 2, align: 'right', lineBreak: false })
    .text(`Total de peças: ${BRL(model.partsTotalCents)}`, right - 232 + pad, subtotalTop + 18, { width: 232 - pad * 2, align: 'right', lineBreak: false });
  doc.y = subtotalTop + 36;

  if (model.visitRows.length) {
    section('Visitas');
    line(!model.classified ? 'Abono mensal: informação indisponível neste fechamento antigo.' : model.fixedFeeCents != null ? 'Visitas ordinárias incluídas no valor fixo mensal.' : model.includedQuota == null ? 'Sem abono mensal neste contrato.' : `Incluídas utilizadas: ${model.includedVisits.length} de ${model.includedQuota} · Excedentes: ${model.excessVisits ?? 0}`, { size: 9, color: STEEL, gap: 3 });
    const visitRow = table([
      { x: left, width: 76, align: 'left', label: 'Data' },
      { x: left + 76, width: 98, align: 'left', inset: 6, label: 'Horário' },
      { x: left + 174, width: 62, align: 'right', label: 'Duração' },
      { x: left + 236, width: width - 236 - 112, align: 'left', inset: 10, label: 'Classificação' },
      moneyColumn
    ]);
    for (const visit of model.visitRows) {
      visitRow([
        dateBR(visit.date),
        `${visit.start ?? '—'}–${visit.end ?? '—'}`,
        visit.workedMinutes ? hours(visit.workedMinutes) : '—',
        visit.label,
        BRL(visit.amountCents)
      ]);
      if (model.mixedRates && visit.detail) line(`    ${visit.detail}`, { size: 8.5, color: STEEL });
    }
  } else line('Nenhuma visita registrada no mês.');

  section('Como foi calculado');
  for (const note of model.notes) line(`•  ${note}`, { size: 8.5, color: STEEL, indent: 11 });
  section('Prestador');
  for (const [index, item] of model.footer.entries())
    line(item, index === 0 ? { face: 'Helvetica-Bold', color: NAVY } : { size: 9, color: STEEL });

  /* ---- Footer on every page --------------------------------------------- */
  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(pages.start + i);
    doc.page.margins.bottom = 12; // footer sits below the content margin; writing there must not add pages
    const footerY = doc.page.height - 28;
    rule(footerY - 6);
    font('Helvetica', 7.5, STEEL)
      .text(`${model.footer[0]} · ${model.footer[1]}`, left, footerY, { lineBreak: false })
      .text(`Página ${i + 1} de ${pages.count}`, left, footerY, { width, align: 'right', lineBreak: false });
  }
  doc.end();
  return done;
}
