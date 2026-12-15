import BrDateField, { BrTimeField } from '../../components/BrDateField.jsx';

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
    if (input.type === 'time') {
      return <BrTimeField key={key} label={label} value={value[key]} required={input.required !== false} onChange={next => onChange(key, next)} />;
    }
    if (input.type === 'date') {
      return <BrDateField key={key} label={label} value={value[key]} required={input.required !== false} onChange={next => onChange(key, next)} />;
    }
    return (
      <label key={key} className="text-xs text-muted">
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
