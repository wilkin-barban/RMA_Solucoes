export const brl = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((cents ?? 0) / 100);
export const hours = minutes => `${String(Math.floor((minutes ?? 0) / 60)).padStart(2, '0')}h${String((minutes ?? 0) % 60).padStart(2, '0')}`;
export const dateBR = iso => (iso ? iso.split('-').reverse().join('/') : '');
export const monthLabel = month => (month ? `${month.slice(5, 7)}/${month.slice(0, 4)}` : '');
export const currentMonth = () => new Date().toISOString().slice(0, 7);
export const share = (part, total) => (total > 0 ? Math.round((part / total) * 1000) / 10 : 0);
export const whatsappSummary = ({ clientName, month, totals }) =>
  `Fechamento ${monthLabel(month)} · ${clientName}\nNormal ${hours(totals.normalMinutes)} · Extra ${hours(totals.extraMinutes)} · Especial ${hours(totals.specialMinutes)}\nTotal ${hours(totals.totalMinutes)} · ${brl(totals.amountCents)}`;
