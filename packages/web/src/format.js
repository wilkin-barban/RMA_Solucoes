export const brl = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((cents ?? 0) / 100);
/** The bar-top reading of a money value: whole reais without the ,00 tail («R$ 1.500»); anything
 * with cents keeps the full brl() reading, so the short label never rounds money away. */
export const brlShort = cents => ((cents ?? 0) % 100 === 0
  ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format((cents ?? 0) / 100)
  : brl(cents));
export const hours = minutes => `${String(Math.floor((minutes ?? 0) / 60)).padStart(2, '0')}h${String((minutes ?? 0) % 60).padStart(2, '0')}`;
// A stored date may arrive with a time: the payment keeps the typed day plus a UTC timestamp, and
// reading that instant in −03 turned 07/12 into 06/12 22:32 (R4-H03). The panel reads the day that
// was typed, whatever the browser's zone.
export const dateBR = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
export const monthLabel = month => (month ? `${month.slice(5, 7)}/${month.slice(0, 4)}` : '');

/** The month scope's own reading: the stored month as month/year, whatever locale the browser runs
 * under. A native `<input type="month">` prints its reading in the browser's language, so the panel
 * keeps this text instead. */
export const monthInputBR = monthLabel;

/** What one keystroke leaves in a month/year field: `122026` → `12/2026`. */
export const maskMonthBR = value => {
  const digits = String(value ?? '').replace(/\D/g, '').slice(0, 6);
  return digits.length <= 2 ? digits : `${digits.slice(0, 2)}/${digits.slice(2)}`;
};

/** The stored month of a pt-BR reading: `12/2026` → `2026-12`. A month that does not exist has
 * none, so it is refused instead of being guessed. */
export const parseMonthBR = value => {
  const match = /^(\d{1,2})\/(\d{4})$/.exec(String(value ?? '').trim());
  if (!match) return '';
  const month = Number(match[1]);
  return month >= 1 && month <= 12 ? `${match[2]}-${String(month).padStart(2, '0')}` : '';
};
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
/** A date the operator reads and types in the Brazilian order, whatever locale the browser runs
 * under. A native date control reads `01/12/2026` as 12 January under an American locale, so the
 * vigência field keeps its own day/month/year text and never delegates that reading (H05). */
export const dateInputBR = iso => dateReading(iso);

/** What one keystroke leaves in a day/month/year field: digits are kept in typing order and the
 * separators are restored, so `01122026` reads `01/12/2026` and `0112` reads `01/12`. */
export const maskDateBR = value => {
  const digits = String(value ?? '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
};

/** The stored date of a pt-BR reading: `01/12/2026` → `2026-12-01`. Only a complete real calendar
 * date has one, so an impossible day or a two-digit year is refused instead of being guessed. */
export const parseDateBR = value => {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(value ?? '').trim());
  if (!match) return '';
  const day = match[1].padStart(2, '0'), month = match[2].padStart(2, '0');
  const iso = `${match[3]}-${month}-${day}`;
  return dateReading(iso) === `${day}/${month}/${match[3]}` ? iso : '';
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

/** Today on the operator's own clock, never the UTC day a late-night panel would read. */
export const localDateISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** The neutral date a fresh visit draft starts from in one selected month (auditoria 17/12, H4):
 * today when today belongs to that month, otherwise the first day of the month. A draft never
 * inherits the date (or the holiday warning that date carried) from the previous client, contract
 * or month, and a month the scope cannot read falls back to today instead of inventing a day. */
export const neutralDateForMonth = (month, today = localDateISO()) =>
  /^\d{4}-(0[1-9]|1[0-2])$/.test(String(month ?? '')) ? (today.slice(0, 7) === month ? today : `${month}-01`) : today;

/** Proposed UI-only guard (auditoria 17/12, H6): a gross window longer than twelve hours asks for
 * confirmation before saving. The threshold is a product choice still to be confirmed by Wilkin
 * before merge; it is not a server rule, it caps nothing, and exactly twelve hours, absences and
 * an edit that keeps the stored date, times and type never ask. Equal start/end never reaches
 * this guard: since the B9 decision (auditoria 2026-12, decisão de Wilkin, 26/12/2026) the write
 * is refused with `equal_start_end` — see equalWindowRefusal below — so the old divergence
 * between the visit calculation (0 minutes) and workedMinutes (1440) is unreachable, not
 * settled by changing the arithmetic. */
/** The refusal for a window that starts and ends at the same time (auditoria 2026-12, B9 —
 * decisão de Wilkin, 26/12/2026): the API refuses the write with `equal_start_end`, and the
 * panel refuses it before sending, in the same words, so the operator reads one rule in both
 * places. An overnight visit is untouched — end before start crosses midnight — and an
 * absence has no window, so it never reads this. */
export const equalWindowRefusal = visit => {
  if (!visit || visit.attendance === 'ABSENCE' || !visit.start || visit.start !== visit.end) return '';
  return `O início e o fim da visita são o mesmo horário (${visit.start}). Uma visita com início igual ao fim não tem duração para calcular: corrija o horário de fim. Se o atendimento cruza a meia-noite, o fim é o horário do dia seguinte — por exemplo, início às 22:00 e fim às 02:00.`;
};
export const LONG_VISIT_MINUTES = 12 * 60;
export const longVisitConfirmation = (visit, previous = null) => {
  if (!visit || visit.attendance === 'ABSENCE' || !dateReading(visit.date)) return '';
  if (previous && previous.date === visit.date && (previous.start ?? '') === (visit.start ?? '')
    && (previous.end ?? '') === (visit.end ?? '') && previous.attendance === visit.attendance) return '';
  const duration = windowMinutes(visit.start, visit.end);
  if (duration <= LONG_VISIT_MINUTES) return '';
  const nextDay = clockMinutes(visit.end) < clockMinutes(visit.start);
  const endDate = new Date(Date.parse(`${visit.date}T00:00:00.000Z`) + (nextDay ? 86_400_000 : 0)).toISOString().slice(0, 10);
  return `Este atendimento dura ${hours(duration)} brutas: começa em ${dateBR(visit.date)} às ${visit.start} e termina às ${visit.end} ${nextDay ? `do dia seguinte (${dateBR(endDate)})` : 'do mesmo dia'}. Confira a data e os horários. Salvar mesmo assim?`;
};
/** UI-only notice (auditoria 2026-12, B5): a visit dated after today asks for an
 * informed confirmation before it is saved. A lançamento records work already
 * done, so a future date is almost always a typing slip — but it is not a
 * server rule: the API keeps accepting any valid date (a legitimate future
 * load and the documented January example both exist), and an edit that keeps
 * the stored date never asks. */
export const futureVisitConfirmation = (visit, previous = null, today = localDateISO()) => {
  if (!visit || !dateReading(visit.date)) return '';
  if (previous && previous.date === visit.date) return '';
  if (visit.date <= today) return '';
  return `A data deste atendimento está no futuro: ${dateBR(visit.date)}, depois de hoje (${dateBR(today)}). Lançamentos costumam registrar atendimentos já realizados; confira a data. Salvar mesmo assim?`;
};
/** The text an operator reviews before sending the month by WhatsApp (H34). Everything it states comes
 * from the data the caller was given: `stateLabel` is the same localized state the panel shows,
 * `invoiceNumber` is the invoice actually registered on the closing, and `partsTotalCents` is the parts
 * total of the month. A missing invoice or an unreported parts total is left out of the text instead of
 * being guessed, and a reported zero is stated, because `R$ 0,00` is a fact and `absent` is not. The
 * parts line says they are already inside the month total, the same relation the PDF states, because
 * the summary is read by the client without the panel's breakdown beside it.
 * Below that total, each part is also named with its own value and the day of the visit it was
 * changed in, crossed by entry id from the entries the caller passes, so the client can see when
 * each part entered the month. A part whose visit is not among the entries keeps its line without
 * a day instead of inventing one, and a part without a stored integer cost is left out.
 * The hours and the month total are the ones already printed in the panel: the summary repeats them,
 * it never recomputes or adds parts to them. Reviewing and sending stay with the operator. */
export const whatsappSummary = ({ clientName, month, totals, stateLabel, invoiceNumber, partsTotalCents, parts, entries }) => {
  const number = String(invoiceNumber ?? '').trim();
  const partsTotal = Number.isSafeInteger(partsTotalCents) ? partsTotalCents : null;
  const situation = stateLabel || number ? [stateLabel ? `Situação ${stateLabel}` : '', number ? `Fatura ${number}` : ''].filter(Boolean).join(' · ') : '';
  const visitDates = new Map((entries ?? []).filter(entry => entry?.id && entry?.date).map(entry => [entry.id, entry.date]));
  const partLines = (Array.isArray(parts) ? parts : [])
    .filter(part => part && Number.isSafeInteger(part.costCents))
    .map(part => {
      const day = visitDates.get(part.entryId);
      return `Peça ${String(part.name ?? '').trim() || 'Peça sem nome'} — ${brl(part.costCents)}${day ? ` (visita de ${dayMonthBR(day)})` : ''}`;
    });
  return [
    `Fechamento ${monthLabel(month)} · ${clientName}`,
    situation,
    `Normal ${hours(totals.normalMinutes)} · Extra ${hours(totals.extraMinutes)} · Especial ${hours(totals.specialMinutes)}`,
    `Total ${hours(totals.totalMinutes)} · ${brl(totals.amountCents)}`,
    partsTotal === null ? '' : `Peças (incluídas no total) ${brl(partsTotal)}`,
    ...partLines
  ].filter(Boolean).join('\n');
};

/* H21: the part cost is a plain number the API stores in cents, but the operator reads and edits
   it in the same pt-BR form the card shows. These helpers keep the field and the card in one
   language without changing what is submitted: the request still carries integer cents. */

/** Integer cents as the amount an operator types: `15000 → "150,00"`, `123456 → "1.234,56"`. */
export const brlInput = cents => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true }).format((cents ?? 0) / 100);

const groupWhole = whole => whole.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** A whole part the field can regroup without guessing: plain digits, a well-formed pt-BR thousands
 * grouping, or nothing (a leading comma reads as zero reais). A stray dot between groups, like
 * `1.2.3`, is not one of them. */
const isReadableWhole = whole => /^\d*$/.test(whole) || /^\d{1,3}(?:\.\d{3})+$/.test(whole);

/** The presentation around an amount, which cannot change its value: the currency marker the card
 * prints and the spaces a pt-BR format may leave between groups. Only these are ever removed. */
const costPresentation = raw => raw.replace(/R\$/gi, '').replace(/[\s\u00a0]/g, '');

/** A dot is the field's own grouping only when a deletion removed a character from `1.234`; never a paste. */
const deletedFromGroupedWhole = ({ inputType = '', previous = '' } = {}) => /^delete/i.test(String(inputType)) && /^\d{1,3}(?:\.\d{3})+$/.test(String(previous));

/** A reading the field itself could have printed: a plain or correctly grouped whole, with an
 * optional comma and the decimals exactly as typed. Anything else — `1.5` while a dot is still
 * undecided, `1,2,3` — is the operator's unfinished or contradictory text, not the field's own
 * formatting, so an edit on it is never regrouped into another amount. */
const isFieldFormattedCost = text => /^\d{1,3}(?:\.\d{3})*(?:,\d*)?$/.test(text) || /^\d+(?:,\d*)?$/.test(text);

/** Whether an edit may re-derive the thousands grouping of the whole it leaves behind. Only an
 * edit on a field-formatted reading qualifies — a keystroke or a deletion, never a complete
 * insertion (a paste reads its own dot, below) — and a dot typed in this very edit never does:
 * it may be the decimal separator the operator is still writing (H1), so it stays on screen
 * undecided. A caller that cannot name the inserted character qualifies when the edit kept
 * the previous reading's dots: a typed dot adds one, a digit or a deletion keeps them. */
const regroupsEditedWhole = (edit, text) => {
  const previous = String(edit?.previous ?? '');
  if (!isFieldFormattedCost(previous)) return false;
  if (!/^(insertText|delete)/.test(String(edit?.inputType ?? ''))) return false;
  if (edit?.inserted != null) return edit.inserted !== '.';
  const dots = string => (String(string).match(/\./g) ?? []).length;
  return dots(text) === dots(previous);
};

/** What the cost field shows after one keystroke. Digits the operator typed are regrouped in pt-BR
 * form and a comma starts the decimals. A dot is never decided while the operator is still typing
 * (auditoria 17/12, H1): `1.5` on the way to `1.500,00` used to become `1,5`, so the finished
 * `1,500,00` was refused by the very format the message recommended. Only a complete insertion
 * (paste or drop) reads a single dot with one or two trailing digits as the decimal separator, so
 * a pasted `150.00` lands as `150,00`; a typed one keeps its dot on screen and is settled when the
 * field is finished (see settleCostInput), where one or two digits are decimals and three are
 * thousands.
 * Decimals are kept exactly as typed: cutting a third digit here would save an amount the operator
 * never wrote (`12,345` became `12,34`), so an impossible amount stays visible and submit refuses it.
 * The same holds for a contradictory amount: regrouping `1,2,3` would move the decimal break, drop
 * the digits after the second comma and save R$ 1,20, so such a value is returned exactly as typed
 * and the submit refuses it instead of storing a number the operator never wrote.
 * Nothing the operator typed is deleted either: stripping the `e` from `1e3` left `13` and saved
 * thirteen reais instead of one thousand, so anything that is not a pt-BR amount is also returned
 * exactly as typed and left for the submit to refuse. Editing a grouped whole is not that: deleting
 * the last digit of `1.234` leaves `1.23`, read as R$ 1,23 instead of R$ 123,00, so only a deletion
 * from a value the field grouped itself reads its dots as thousands separators. */
export const mergedCostInput = (value, edit = {}) => {
  const raw = String(value ?? '');
  if (/[-−]/.test(raw)) return raw;
  const cleaned = costPresentation(raw);
  if (!/^[\d.,]*$/.test(cleaned)) return raw;
  // A deletion from a grouped whole keeps the digits the field still shows as one whole amount.
  // Paste and drop arrive complete, so their dot can be read; every other edit leaves an ambiguous
  // dot exactly as typed (it is not a readable whole below, so it is returned untouched).
  const completeInsertion = ['insertFromPaste', 'insertFromDrop'].includes(String(edit?.inputType ?? ''));
  let text = !cleaned.includes(',') && cleaned.includes('.') && deletedFromGroupedWhole(edit) ? cleaned.replace(/\./g, '') : !cleaned.includes(',') && completeInsertion && /^\d+\.\d{1,2}$/.test(cleaned) ? cleaned.replace('.', ',') : cleaned;
  // An edit on a field-formatted reading re-derives the grouping from the whole's own digits:
  // erasing one digit of `1.640` leaves `164`, never the malformed `1.64` the field used to
  // strand on screen (pieza 3), and a digit typed into the middle of a grouped whole lands in
  // a whole that is grouped again around it. The decimals are not touched: they stay exactly
  // as typed, as settled above.
  if (regroupsEditedWhole(edit, text)) {
    const commaIndex = text.indexOf(',');
    const wholePart = commaIndex === -1 ? text : text.slice(0, commaIndex);
    if (wholePart.includes('.')) text = groupWhole(wholePart.replace(/\./g, '')) + (commaIndex === -1 ? '' : text.slice(commaIndex));
  }
  const [whole = '', fraction, ...extra] = text.split(',');
  if (extra.length || !isReadableWhole(whole) || (fraction !== undefined && !/^\d*$/.test(fraction))) return text;
  const integer = groupWhole(whole.replace(/\./g, ''));
  if (fraction === undefined) return integer;
  return `${integer || '0'},${fraction}`;
};

/** The caret anchor of a money reading: how many digits stand before the caret and whether
 * the decimal comma is among them. The grouping dots are presentation, so they never anchor:
 * two readings of one amount share an anchor wherever their digits and their comma agree,
 * however the dots moved between them. */
const costCaretAnchor = (text, caret) => {
  const before = String(text).slice(0, caret);
  return { digits: (before.match(/\d/g) ?? []).length, comma: before.includes(',') };
};

const costCaretForAnchor = (text, anchor) => {
  if (!anchor.digits && !anchor.comma) return 0;
  const reading = String(text);
  let seen = 0;
  let position = reading.length;
  for (let index = 0; index < reading.length; index += 1) {
    if (!/\d/.test(reading[index])) continue;
    seen += 1;
    if (seen === anchor.digits) { position = index + 1; break; }
  }
  if (seen < anchor.digits) position = reading.length;
  const commaIndex = reading.indexOf(',');
  if (anchor.comma && commaIndex !== -1 && position <= commaIndex) position = commaIndex + 1;
  return position;
};

/** A deletion aimed at a separator the field owns, settled as the digit it aimed at. The
 * grouping dot is presentation: deleting it alone would only redraw it, and the caret would
 * then sit over a digit the operator never aimed at, so the next Backspace ate that digit
 * instead (pieza 3). The decimal comma is the amount's own break: deleting it alone would
 * merge the whole and the decimals into another amount. Either way the edit removes exactly
 * the neighbouring digit — the one before the separator on Backspace, the one after it on
 * Delete — and no other. Returns the reading and caret the edit leaves, or null when the
 * edit removed no separator of a field-formatted reading. */
const costSeparatorDeletion = (raw, edit) => {
  const type = String(edit?.inputType ?? '');
  if (!/^deleteContent(?:Backward|Forward)$/.test(type)) return null;
  const previous = String(edit?.previous ?? '');
  const caret = edit?.caret;
  if (!Number.isInteger(caret) || !isFieldFormattedCost(previous)) return null;
  // A single-character deletion leaves the raw text equal to the previous reading minus the
  // character at the caret; anything else (a range, a replaced selection) is not this edit.
  if (raw !== previous.slice(0, caret) + previous.slice(caret + 1)) return null;
  const removed = previous[caret];
  if (removed !== '.' && removed !== ',') return null;
  const commaIndex = previous.indexOf(',');
  let digits = (commaIndex === -1 ? previous : previous.slice(0, commaIndex)).replace(/\./g, '');
  let fraction = commaIndex === -1 ? null : previous.slice(commaIndex + 1);
  let anchor;
  if (removed === '.') {
    const digitsBefore = (previous.slice(0, caret).match(/\d/g) ?? []).length;
    const at = type === 'deleteContentBackward' ? digitsBefore - 1 : digitsBefore;
    if (at < 0 || at >= digits.length) return null;
    digits = digits.slice(0, at) + digits.slice(at + 1);
    anchor = { digits: at, comma: false };
  } else if (type === 'deleteContentBackward') {
    if (!digits.length) return null;
    digits = digits.slice(0, -1);
    anchor = { digits: digits.length, comma: true };
  } else {
    if (!fraction) return null;
    fraction = fraction.slice(1);
    anchor = { digits: digits.length, comma: false };
  }
  const text = groupWhole(digits) + (fraction === null ? '' : `,${fraction}`);
  return { text, caret: costCaretForAnchor(text, anchor) };
};

/** One edit of the money field, whole: the reading it leaves and where the caret belongs in
 * it. The reading is mergedCostInput's; the caret is the part the field used to lose — the
 * reformatting moved the text under the operator's caret, the browser dropped the caret at
 * the end of the amount, and the next keystroke or Backspace landed on a digit at the end
 * instead of the one being edited (pieza 3). Anchored to the digits, the caret survives
 * every regrouping; an edit the reformatting leaves untouched keeps the browser's caret,
 * and a deletion aimed at a separator is settled first, as the digit it aimed at. */
export const mergedCostEdit = (value, edit = {}) => {
  const raw = String(value ?? '');
  const separator = costSeparatorDeletion(raw, edit);
  if (separator) return separator;
  const text = mergedCostInput(raw, edit);
  const caret = Number.isInteger(edit?.caret) ? edit.caret : null;
  if (caret === null || text === raw) return { text, caret };
  return { text, caret: costCaretForAnchor(text, costCaretAnchor(raw, caret)) };
};

/** The amount a submit reads when the operator left one decimal typed: `1.234,5 → 1.234,50`. Only a
 * well-formed pt-BR reading is completed; anything else — a third decimal, a second comma, a stray
 * dot between groups, a letter — is returned untouched, so the caller refuses it with its own message
 * instead of rounding, truncating, regrouping or stripping a number the operator never wrote. This is
 * the save path, so it never sanitizes: a value it cannot read as a pt-BR amount stays unreadable. */
export const settleCostInput = value => {
  const text = String(value ?? '').trim();
  // The field is finished, so the dot typing left undecided can be read: a single dot with one or
  // two trailing digits is the decimal separator (`150.00` → `150,00`), while three trailing
  // digits stay the thousands grouping the pt-BR reading below already knows (`1.500`).
  const dotDecimal = /^(\d+)\.(\d{1,2})$/.exec(text);
  if (dotDecimal) return `${groupWhole(dotDecimal[1]) || '0'},${dotDecimal[2].padEnd(2, '0')}`;
  const match = /^(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{0,2}))?$/.exec(text);
  if (!match) return text;
  const [, whole, fraction] = match;
  return `${groupWhole(whole.replace(/\./g, '')) || '0'},${(fraction ?? '').padEnd(2, '0')}`;
};

/** The amount a computed money value rounds to: `5.526,169921875` → `5.526,17`. Only a pt-BR
 * reading that already carries reais is rounded to cents; a value the field cannot read is returned
 * untouched, so the caller still refuses it instead of guessing. This is for values that come from
 * arithmetic (a month total reaching the invoice form), where a fraction of a cent is an artifact
 * rather than something the operator typed (H32). */
export const roundCostInput = value => {
  const text = String(value ?? '').trim();
  if (parseBrlCents(text) !== null) return settleCostInput(text);
  const match = /^(\d{1,3}(?:\.\d{3})*|\d+),(\d{3,})$/.exec(text);
  if (!match) return text;
  const cents = Math.round(Number(`${match[1].replace(/\./g, '')}.${match[2]}`) * 100);
  return Number.isSafeInteger(cents) ? brlInput(cents) : text;
};

/** Integer cents from the pt-BR reading the cost field shows: `1.234,56 → 123456`. Returns null for
 * anything that is not a plain non-negative amount, so the caller keeps its own limit message. */
export const parseBrlCents = value => {
  const text = settleCostInput(value);
  const match = /^(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const cents = Number(match[1].replace(/\./g, '')) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
};
