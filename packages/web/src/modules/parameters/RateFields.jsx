import BrDateField from '../../components/BrDateField.jsx';
import { timeReading } from '../../format.js';

const reading = (type, value) => (type === 'time' ? timeReading(value) : '');

function FieldReading({ value }) {
  if (!value) return null;
  return <span className="field-reading field-reading-secondary"><span className="field-reading-label">Leitura pt-BR</span><span className="field-reading-value tabular">{value}</span></span>;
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
  const field = key => {
    const [label, input] = labels[key];
    if (input.type === 'date') {
      return <BrDateField key={key} label={label} value={value[key]} required={input.required !== false} onChange={next => onChange(key, next)} />;
    }
    return (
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
    );
  };
  return (
    <>
      {['effectiveFrom', 'effectiveTo'].map(field)}
      <div className="rate-price-fields">
        {['normal', 'extra', 'special'].map(field)}
      </div>
      {['normalStart', 'normalEnd', 'extraEnd', 'lunchMinutes', 'dinnerMinutes'].map(field)}
    </>
  );
}
