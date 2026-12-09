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
export default function BrDateField({ kind = 'date', id, label, value, required = true, labelClassName = 'text-xs text-[#9FB3BF]', inputClassName = 'field mt-1 tabular', onChange, onBlur }) {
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
        value={draft}
        onChange={event => change(event.currentTarget.value)}
        onPaste={month ? pasteMonth : undefined}
        onBlur={settle}
        aria-invalid={notice ? 'true' : undefined}
      />
      {notice && <span className="field-reading field-reading-secondary" role="status">{notice}</span>}
    </label>
  );
}
