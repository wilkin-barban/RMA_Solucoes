import { useEffect, useRef, useState } from 'react';
import { dateInputBR, maskDateBR, parseDateBR } from '../format.js';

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
export default function BrDateField({ id, label, value, required = true, labelClassName = 'text-xs text-[#9FB3BF]', inputClassName = 'field mt-1 tabular', placeholder = 'DD/MM/AAAA', onChange, onBlur }) {
  const [draft, setDraft] = useState(() => dateInputBR(value));
  const [notice, setNotice] = useState('');
  // The date this field last reported, so a value the caller replaces (edit, cancel, save, a new
  // record) is adopted while the operator's own typing is never overwritten mid-keystroke.
  const reported = useRef(value ?? '');
  useEffect(() => {
    if ((value ?? '') === reported.current) return;
    reported.current = value ?? '';
    setDraft(dateInputBR(value));
    setNotice('');
  }, [value]);
  const change = event => {
    const text = maskDateBR(event.target.value);
    const iso = parseDateBR(text);
    setDraft(text);
    setNotice('');
    reported.current = iso;
    onChange(iso);
  };
  const settle = () => {
    const iso = parseDateBR(draft);
    if (!draft || iso) {
      if (iso) setDraft(dateInputBR(iso));
    } else setNotice(`A data ${draft} não existe no calendário. Informe em DD/MM/AAAA.`);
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
        onChange={change}
        onBlur={settle}
        aria-invalid={notice ? 'true' : undefined}
      />
      {notice && <span className="field-reading field-reading-secondary" role="status">{notice}</span>}
    </label>
  );
}
