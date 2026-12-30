import { useEffect, useRef, useState } from 'react';
import { dateInputBR, maskDateBR, monthInputBR, maskMonthBR, parseDateBR, parseMonthBR } from '../format.js';

/** A date field that reads and prints day/month/year itself, whatever locale the browser runs under
 * (H05). A native `<input type="date">` takes its reading from the browser locale, so `01/12/2026`
 * became 12 January under an American locale — silently, on a date that prices a contract.
 *
 * The stored value stays ISO for the payload; this field owns only its text. What it shows is what it
 * reports: a partial or impossible reading is reported as no date, so a submit refuses it instead of
 * keeping the date the field showed before. An impossible date completed on the way out is named.
 *
 * `notice` is rendered beside the field when the operator leaves an impossible date, so the refusal
 * is visible where the value was typed. `onBlur` stays free for the caller. */
export default function BrDateField({ kind = 'date', id, label, value, required = true, disabled = false, describedBy, labelClassName = 'text-xs text-muted', inputClassName = 'field mt-1 tabular', onChange, onBlur }) {
  // One field, two readings: a full date and a month scope share the same behaviour, so they cannot
  // drift apart. The month reading exists because a native month control prints in browser language.
  const month = kind === 'month';
  const [print, mask, parse] = month ? [monthInputBR, maskMonthBR, parseMonthBR] : [dateInputBR, maskDateBR, parseDateBR];
  const placeholder = month ? 'MM/AAAA' : 'DD/MM/AAAA';
  const [draft, setDraft] = useState(() => print(value));
  const [notice, setNotice] = useState('');
  // The date this field last reported, so a value the caller replaces (edit, cancel, save, a new
  // record) is adopted while the operator's own typing is never overwritten mid-keystroke.
  const reported = useRef(value ?? '');
  // The caller's value is the truth: when a change this field reported is not adopted (a locked
  // scope, a refused save), the text goes back to what the caller actually holds instead of showing
  // a reading the panel never accepted.
  useEffect(() => {
    if ((value ?? '') === reported.current) return;
    reported.current = value ?? '';
    setDraft(print(value));
    setNotice('');
  });
  const change = raw => {
    const text = mask(raw);
    const iso = parse(text);
    setDraft(text);
    setNotice('');
    reported.current = iso;
    onChange(iso);
  };
  const pasteMonth = event => {
    const raw = event.clipboardData.getData('text/plain');
    const digits = raw.replace(/\D/g, '');
    if (digits.length !== 6) return; // Let native selection/editing handle partial pastes.
    event.preventDefault();
    change(digits);
  };
  const settle = () => {
    const iso = parse(draft);
    if (!draft || iso) {
      if (iso) setDraft(print(iso));
    } else setNotice(month ? `O mês ${draft} não é um mês do calendário. Informe em MM/AAAA.` : `A data ${draft} não existe no calendário. Informe em DD/MM/AAAA.`);
    onBlur?.(iso);
  };
  return (
    <label className={labelClassName} htmlFor={id}>
      {label}
      <input
        id={id}
        className={inputClassName}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        aria-describedby={describedBy}
        value={draft}
        onChange={event => change(event.currentTarget.value)}
        onPaste={month ? pasteMonth : undefined}
        onBlur={settle}
        aria-invalid={notice ? 'true' : undefined}
      />
      {notice && <span className="field-notice" role="status">{notice}</span>}
    </label>
  );
}

/** A time field that prints HH:MM itself (R9-H13): the native time control follows the browser
 * locale («08:00 a.m.») and needed a duplicated pt-BR reading under it. This field is the single
 * reading; the stored value stays `HH:MM` for the payload.
 *
 * Auditoria final 17/12: typing over a full field used to keep the first four
 * digits and drop the new ones («21:00» over «08:00» became a refused «10:0»,
 * then a generic "Dados inválidos" at save). Focus now selects the whole
 * reading, digits typed against a full field start a new reading, and an
 * incomplete or impossible time is named beside the field. */
export const maskTimeBR = (raw, previous = '') => {
  let digits = String(raw ?? '').replace(/\D/g, '');
  const before = String(previous ?? '').replace(/\D/g, '');
  if (digits.length > 4 && before.length === 4) {
    // New digits against a complete reading: the ones just typed are the new
    // time, whether they arrived at the end, at the start or as a whole paste.
    digits = digits.startsWith(before) ? digits.slice(4)
      : digits.endsWith(before) ? digits.slice(0, digits.length - 4)
        : digits.slice(-4);
  }
  digits = digits.slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
};
export const validTimeBR = text => /^([01]\d|2[0-3]):[0-5]\d$/.test(text ?? '');

export function BrTimeField({ label, value, required = true, labelClassName = 'text-xs text-muted', inputClassName = 'field mt-1 tabular', onChange }) {
  const [draft, setDraft] = useState(value ?? '');
  const [notice, setNotice] = useState('');
  const reported = useRef(value ?? '');
  useEffect(() => {
    if ((value ?? '') === reported.current) return;
    reported.current = value ?? '';
    setDraft(value ?? '');
    setNotice('');
  });
  const change = raw => {
    const text = maskTimeBR(raw, draft);
    setDraft(text);
    setNotice('');
    const valid = validTimeBR(text) ? text : '';
    reported.current = valid;
    onChange(valid);
  };
  const settle = () => {
    if (draft && !validTimeBR(draft)) setNotice(`O horário ${draft} não é válido. Informe em HH:MM, de 00:00 a 23:59.`);
  };
  return (
    <label className={labelClassName}>
      {label}
      <input className={inputClassName} type="text" inputMode="numeric" autoComplete="off" placeholder="HH:MM"
        required={required} value={draft} aria-invalid={notice ? 'true' : undefined}
        onFocus={event => event.currentTarget.select?.()} onBlur={settle}
        onChange={event => change(event.currentTarget.value)} />
      {notice && <span className="field-notice" role="status">{notice}</span>}
    </label>
  );
}
