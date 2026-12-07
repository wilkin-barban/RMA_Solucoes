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
/** The year window a date field accepts. It is wide on purpose: it covers every date the app
 * works with and still rejects the year a misfocused `<input type="date">` segment leaves behind.
 * The native control shares one field between the day, month and year segments, so a click near
 * an edge can send the typed digits through all of them: 2026-12-03 becomes 0007-02-02. */
export const MIN_ACCEPTED_YEAR = 2000;
export const MAX_ACCEPTED_YEAR = 2100;
/** A date a field can keep: a real calendar date inside the accepted year window. Empty values are
 * a required-field matter for the form, not date damage. */
export const isAcceptedDate = iso => {
  if (!dateReading(iso)) return false;
  const year = Number(String(iso).slice(0, 4));
  return year >= MIN_ACCEPTED_YEAR && year <= MAX_ACCEPTED_YEAR;
};
/** What a date field keeps when the operator leaves it: an empty or accepted date stays as typed,
 * and a damaged one is replaced by the last date the field already had, with a message naming both.
 * The previous value may itself predate the accepted window (a stored record is never replaced),
 * so any non-empty value is worth keeping. `retained` is the date the edited record already stores:
 * keeping that exact date is not a new date, so a valid stored date outside the window may stay,
 * while every other rejected date is still refused, restored and named. */
export const settleDateInput = (value, fallback, retained) => {
  // An unchanged stored date is not a new value: an edit made for another field keeps the record's
  // own date even when its year predates the window, as long as it is a real calendar date.
  const unchangedStored = Boolean(value) && value === retained && Boolean(dateReading(value));
  if (!value || isAcceptedDate(value) || unchangedStored) return { value: value ?? '', notice: '' };
  const kept = Boolean(fallback);
  const reason = dateReading(value)
    ? `o ano ${String(value).slice(0, 4)} está fora do intervalo aceito (${MIN_ACCEPTED_YEAR} a ${MAX_ACCEPTED_YEAR})`
    : 'a data não existe no calendário';
  const notice = `A data ${dateBR(value)} não foi aceita: ${reason}. ${kept ? `Mantivemos ${dateBR(fallback)}.` : 'Informe a data novamente.'}`;
  return { value: kept ? fallback : '', notice };
};
export const timeReading = value => {
  const match = /^(\d{2}):(\d{2})/.exec(String(value ?? ''));
  if (!match) return '';
  const hours = Number(match[1]), minutes = match[2];
  if (hours > 23 || Number(minutes) > 59) return '';
  return `${String(hours).padStart(2, '0')}:${minutes}`;
};
export const share = (part, total) => (total > 0 ? Math.round((part / total) * 1000) / 10 : 0);
const clockMinutes = value => {
  const match = /^(\d{2}):(\d{2})$/.exec(String(value ?? ''));
  if (!match) return null;
  const hours = Number(match[1]), minutes = Number(match[2]);
  return hours > 23 || minutes > 59 ? null : hours * 60 + minutes;
};
/** Minutes of one visit window, counted across midnight exactly like the API does. */
const windowMinutes = (start, end) => {
  const from = clockMinutes(start), to = clockMinutes(end);
  if (from === null || to === null) return 0;
  return to < from ? to + 1440 - from : to - from;
};
/** The minutes a visit spends on each calendar day it touches. The API already classifies every
 * minute by its own calendar day (an overnight visit takes the next day's holiday and weekend into
 * account); this is the presentation of that division, derived from the same window, so the
 * operator can read how a night is split. A visit inside one day returns a single segment. */
export const visitDays = (date, start, end) => {
  const match = /^(\d{4}-\d{2})-(\d{2})$/.exec(String(date ?? ''));
  const base = Date.parse(`${date}T00:00:00.000Z`);
  const duration = windowMinutes(start, end);
  if (!match || Number.isNaN(base) || duration <= 0) return [];
  const started = clockMinutes(start);
  const segments = [];
  // The first day only holds the clock time left until midnight; the following ones hold a full day.
  for (let left = duration, offset = 0; left > 0; offset++) {
    const used = Math.min(left, offset === 0 ? 1440 - started : 1440);
    segments.push({ date: new Date(base + offset * 86_400_000).toISOString().slice(0, 10), minutes: used });
    left -= used;
  }
  return segments;
};
/** Day/month reading used inside a split, where the year is already on the visit line. */
export const dayMonthBR = iso => dateBR(iso).slice(0, 5);
/** The one per-day reading of a visit: `08/12 01h00 · 09/12 02h00`. A day that is a holiday in the
 * supplied calendar names it inline, so the night is readable without opening anything else. */
export const visitDaysReading = (segments, holidayByDate = new Map()) => segments
  .map(segment => `${dayMonthBR(segment.date)} ${hours(segment.minutes)}${holidayByDate.has(segment.date) ? ` (feriado: ${holidayByDate.get(segment.date)})` : ''}`)
  .join(' · ');
/** Active calendar holidays keyed by date, so a split can name the day that is a holiday. */
export const holidayNames = holidays => new Map((holidays ?? []).filter(holiday => holiday?.enabled).map(holiday => [holiday.date, holiday.name]));
export const whatsappSummary = ({ clientName, month, totals }) =>
  `Fechamento ${monthLabel(month)} · ${clientName}\nNormal ${hours(totals.normalMinutes)} · Extra ${hours(totals.extraMinutes)} · Especial ${hours(totals.specialMinutes)}\nTotal ${hours(totals.totalMinutes)} · ${brl(totals.amountCents)}`;
