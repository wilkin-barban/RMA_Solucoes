(() => {
  const form = document.querySelector('#calculator');
  const result = document.querySelector('#result');
  const history = document.querySelector('#rate-history');
  const saveVersion = document.querySelector('#save-version');
  const schedules = [];
  const format = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const hours = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}h${String(minutes % 60).padStart(2, '0')}`;
  function update() {
    const data = new FormData(form);
    try {
      const rates = ['normal', 'extra', 'especial'].map(name => Number(data.get(name)));
      if (rates.some(value => !Number.isFinite(value) || value < 0)) throw new Error('Informe tarifas válidas.');
      const effectiveRates = window.RMACalc.ratesForDate(data.get('date'), [200, 286, 330], schedules);
      const calculation = window.RMACalc.calculate({ date: data.get('date'), start: data.get('start'), end: data.get('end'), status: data.get('status'), lunch: data.has('lunch'), dinner: data.has('dinner'), holiday: data.has('holiday'), rates: effectiveRates });
      result.textContent = `Normais ${hours(calculation.minutes[0])} · Extras ${hours(calculation.minutes[1])} · Especiais ${hours(calculation.minutes[2])} · Total ${format.format(calculation.total)}`;
    } catch (error) { result.textContent = error.message; }
  }
  saveVersion.addEventListener('click', () => {
    const data = new FormData(form);
    const from = data.get('effective');
    const rates = ['normal', 'extra', 'especial'].map(name => Number(data.get(name)));
    if (!from || rates.some(value => !Number.isFinite(value) || value < 0)) { history.textContent = 'Informe a data de vigência e tarifas válidas.'; return; }
    const previous = schedules.findIndex(schedule => schedule.from === from);
    if (previous >= 0) schedules.splice(previous, 1);
    schedules.push({ from, rates });
    history.textContent = schedules.slice().sort((a, b) => a.from.localeCompare(b.from)).map(schedule => `A partir de ${schedule.from.split('-').reverse().join('/')}: ${schedule.rates.map(rate => format.format(rate)).join(' / ')}`).join(' · ');
    update();
  });
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  update();
  document.querySelectorAll('[data-print]').forEach(button => button.addEventListener('click', () => window.print()));
})();
