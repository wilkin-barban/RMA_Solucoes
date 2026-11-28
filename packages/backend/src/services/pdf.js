import PDFDocument from 'pdfkit';

const BRL = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const hours = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}h${String(minutes % 60).padStart(2, '0')}`;
const dateBR = iso => iso.split('-').reverse().join('/');
const monthBR = month => `${month.slice(5, 7)}/${month.slice(0, 4)}`;

export function buildClosingPdf({ clientName, contractId, summary }) {
  const document = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `Fechamento ${summary.month}`, Author: 'RMA Soluções Industriais' } });
  const chunks = [];
  document.on('data', chunk => chunks.push(chunk));
  const done = new Promise((resolve, reject) => {
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
  });

  document.font('Helvetica-Bold').fontSize(16).fillColor('#0F2942').text('RMA Solução e Prestação de Serviços Ltda.');
  document.font('Helvetica').fontSize(9).fillColor('#334155');
  document.text('CNPJ 22.248.823/0001-73 · IE 9096270876');
  document.text('Rua Pedro Floriano Sobrinho, 894 - Fazendinha, Curitiba/PR - 81330-620');
  document.text('(41) 99776-0585 · rmasolucoes@outlook.com.br');
  document.moveDown(1);
  document.font('Helvetica-Bold').fontSize(13).fillColor('#0F2942').text(`Fechamento mensal · ${monthBR(summary.month)}`);
  document.font('Helvetica').fontSize(10).fillColor('#0F2942');
  document.text(`Cliente: ${clientName}`);
  document.text(`Contrato: ${contractId}`);
  document.text(`Situação: ${summary.state}`);
  document.moveDown(1);

  const columns = [48, 92, 132, 186, 232, 276, 330, 390, 460];
  const header = ['Data', 'Tipo', 'Início', 'Fim', 'Normal', 'Extra', 'Especial', 'Total', 'Valor'];
  let y = document.y;
  document.font('Helvetica-Bold').fontSize(8);
  header.forEach((label, index) => document.text(label, columns[index], y, { width: index === 8 ? 88 : 44 }));
  y += 14;
  document.moveTo(48, y - 3).lineTo(547, y - 3).strokeColor('#CBD5E1').stroke();
  document.font('Helvetica').fontSize(8);
  for (const entry of summary.entries) {
    if (y > 740) { document.addPage(); y = 48; }
    const values = [dateBR(entry.date), entry.attendance === 'BILLED' ? 'Cobrado' : entry.attendance === 'ABSENCE' ? 'Ausência' : 'Sem cobrança', entry.start ?? '—', entry.end ?? '—', hours(entry.normalMinutes), hours(entry.extraMinutes), hours(entry.specialMinutes), hours(entry.totalMinutes), BRL(entry.amountCents)];
    values.forEach((value, index) => document.text(String(value), columns[index], y, { width: index === 8 ? 88 : 44, align: index >= 4 ? 'right' : 'left' }));
    y += 13;
  }
  document.moveTo(48, y + 2).lineTo(547, y + 2).strokeColor('#CBD5E1').stroke();
  y += 10;
  document.font('Helvetica-Bold').fontSize(9);
  const totals = summary.totals;
  document.text(`Horas: normal ${hours(totals.normalMinutes)} · extra ${hours(totals.extraMinutes)} · especial ${hours(totals.specialMinutes)} · total ${hours(totals.totalMinutes)}`, 48, y, { width: 499 });
  y += 16;
  document.fontSize(11).text(`Total: ${BRL(totals.amountCents)}`, 48, y, { width: 499, align: 'right' });
  document.font('Helvetica').fontSize(7).fillColor('#64748B');
  document.text('Documento gerado pelo sistema de fechamento RMA. Valores calculados conforme a vigência de tarifas do contrato.', 48, 790, { width: 499 });
  document.end();
  return done;
}
