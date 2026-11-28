/* Shared prototype calculation; this is not a production billing engine. */
(function (root) {
  function calculate(input) {
    const minutes = [0, 0, 0];
    if (input.status === 'ausencia') return { minutes, total: 0 };
    const parse = value => { const [h, m] = value.split(':').map(Number); return h * 60 + m; };
    const start = parse(input.start), end = parse(input.end);
    const date = new Date(input.date + 'T00:00:00Z');
    if (!Number.isFinite(start) || !Number.isFinite(end) || Number.isNaN(date.getTime())) throw new Error('Informe data e horários válidos.');
    const duration = end < start ? end + 1440 - start : end - start;
    for (let i = 0; i < duration; i++) {
      const absolute = start + i;
      const offset = Math.floor(absolute / 1440);
      const day = new Date(date.getTime() + offset * 86400000).getUTCDay();
      const time = absolute % 1440;
      const kind = (input.holiday && offset === 0) || day === 0 ? 2 : day === 6 ? 1 : time >= 480 && time < 1080 ? 0 : time >= 1080 && time < 1320 ? 1 : 2;
      minutes[kind]++;
    }
    function deduct(preferred) {
      let left = 60;
      const weekendOrHoliday = input.holiday || [0, 6].includes(date.getUTCDay());
      const order = weekendOrHoliday ? [preferred, ...[0, 1, 2].filter(x => x !== preferred)] : [preferred];
      for (const index of order) {
        const take = Math.min(minutes[index], left); minutes[index] -= take; left -= take;
        if (!left) break;
      }
    }
    if (input.lunch) deduct(0);
    if (input.dinner) deduct(1);
    const total = input.status === 'sem-cobranca' ? 0 : minutes.reduce((sum, n, i) => sum + n * input.rates[i] / 60, 0);
    return { minutes, total };
  }
  function ratesForDate(date, baseline, schedules) {
    const applicable = schedules.filter(schedule => schedule.from <= date).sort((a, b) => b.from.localeCompare(a.from));
    return applicable.length ? applicable[0].rates : baseline;
  }
  if (typeof module !== 'undefined') module.exports = { calculate, ratesForDate };
  root.RMACalc = { calculate, ratesForDate };
})(typeof window === 'undefined' ? globalThis : window);
