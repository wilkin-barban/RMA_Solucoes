import { useEffect, useRef, useState } from 'react';
import { dateInputBR, maskDateBR, parseDateBR, timeReading } from '../../format.js';

const reading = (type, value) => (type === 'time' ? timeReading(value) : '');

function FieldReading({ value }) {
  if (!value) return null;
  return <span className="field-reading field-reading-secondary"><span className="field-reading-label">Leitura pt-BR</span><span className="field-reading-value tabular">{value}</span></span>;
}

/** A date field that reads and prints day/month/year itself (H05). The native date control takes
 * its reading from the browser locale, so under an American locale `01/12/2026` became 12 January;
 * this field takes the typed digits in the order the operator reads them and keeps the stored date
 * in ISO form for the payload. What it shows is what it reports: a partial or impossible reading is
 * reported as no date, so submit refuses it instead of keeping the date the field showed before. */
function DateField({ label, value, required, onChange }) {
  const [draft, setDraft] = useState(() => dateInputBR(value));
  const [notice, setNotice] = useState('');
  // The date this field last reported, so a value the caller replaces (edit, cancel, save) is
  // adopted while the operator's own typing is never overwritten mid-keystroke.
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
      return;
    }
    setNotice(`A data ${draft} não existe no calendário. Informe em DD/MM/AAAA.`);
  };
  return (
    <label className="text-xs text-[#9FB3BF]">
      {label}
      <input
        className="field mt-1 tabular"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="DD/MM/AAAA"
        required={required}
        value={draft}
        onChange={change}
        onBlur={settle}
        aria-invalid={notice ? 'true' : undefined}
      />
      {notice ? <span className="field-reading field-reading-secondary" role="status">{notice}</span> : <FieldReading value={reading('time', draft)} />}
    </label>
  );
}

const labels = {
  effectiveFrom: ['Vigente desde', { type: 'date' }],
  effectiveTo: ['Válida até', { type: 'date', required: false }],
  normal: ['Normal (R$/h)', { type: 'number', min: '0', step: '0.01', className: 'tabular' }],
  extra: ['Extra (R$/h)', { type: 'number', min: '0', step: '0.01', className: 'tabular' }],
  special: ['Especial (R$/h)', { type: 'number', min: '0', step: '0.01', className: 'tabular' }],
  normalStart: ['Início normal', { type: 'time' }],
  normalEnd: ['Fim normal', { type: 'time' }],
  extraEnd: ['Fim extra', { type: 'time' }],
  lunchMinutes: ['Almoço (min)', { type: 'number', min: '0', step: '1', className: 'tabular' }],
  dinnerMinutes: ['Janta (min)', { type: 'number', min: '0', step: '1', className: 'tabular' }]
};

export default function RateFields({ value, onChange }) {
  return (
    <>
      {Object.entries(labels).map(([key, [label, input]]) => input.type === 'date'
        ? <DateField key={key} label={label} value={value[key]} required={input.required !== false} onChange={next => onChange(key, next)} />
        : (
          <label key={key} className="text-xs text-[#9FB3BF]">
            {label}
            <input
              className={`field mt-1${input.className ? ` ${input.className}` : ''}`}
              type={input.type}
              min={input.min}
              step={input.step}
              required={input.required !== false}
              value={value[key] ?? ''}
              onChange={event => onChange(key, event.target.value)}
            />
            <FieldReading value={reading(input.type, value[key])} />
          </label>
        ))}
    </>
  );
}
