export const brl = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((cents ?? 0) / 100);
export const hours = minutes => `${String(Math.floor((minutes ?? 0) / 60)).padStart(2, '0')}h${String((minutes ?? 0) % 60).padStart(2, '0')}`;
export const dateBR = iso => (iso ? iso.split('-').reverse().join('/') : '');
export const monthLabel = month => (month ? `${month.slice(5, 7)}/${month.slice(0, 4)}` : '');
export const currentMonth = () => new Date().toISOString().slice(0, 7);
/** `<input type="date">` and `<input type="time">` follow the browser locale; these give the
 * pt-BR reading the operator expects, kept beside the control instead of replacing it. */
export const dateReading = iso => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!match) return '';
  const [year, month, day] = match.slice(1).map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth) return '';
  return `${match[3]}/${match[2]}/${match[1]}`;
};
export const timeReading = value => {
  const match = /^(\d{2}):(\d{2})/.exec(String(value ?? ''));
  if (!match) return '';
  const hours = Number(match[1]), minutes = match[2];
  if (hours > 23 || Number(minutes) > 59) return '';
  return `${String(hours).padStart(2, '0')}:${minutes}`;
};
export const share = (part, total) => (total > 0 ? Math.round((part / total) * 1000) / 10 : 0);
export const whatsappSummary = ({ clientName, month, totals }) =>
  `Fechamento ${monthLabel(month)} · ${clientName}\nNormal ${hours(totals.normalMinutes)} · Extra ${hours(totals.extraMinutes)} · Especial ${hours(totals.specialMinutes)}\nTotal ${hours(totals.totalMinutes)} · ${brl(totals.amountCents)}`;
