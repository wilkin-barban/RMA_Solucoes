(() => {
  const input = document.querySelector('#visit-filter');
  const count = document.querySelector('#filter-count');
  const rows = Array.from(document.querySelectorAll('#visit-table [data-visit]'));
  const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  input.addEventListener('input', () => {
    const term = normalize(input.value.trim());
    let visible = 0;
    rows.forEach(row => {
      row.hidden = !normalize(row.textContent).includes(term);
      if (!row.hidden) visible++;
    });
    count.textContent = `${visible} ${visible === 1 ? 'lançamento' : 'lançamentos'}`;
  });
})();
