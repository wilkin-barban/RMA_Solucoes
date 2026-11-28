(() => {
  document.querySelectorAll('[data-fleet-filter]').forEach(button => button.addEventListener('click', () => {
    const group = button.closest('[data-fleet-controls]');
    group.querySelectorAll('[data-fleet-filter]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    document.querySelectorAll('[data-machine]').forEach(card => { card.hidden = button.dataset.fleetFilter !== 'all' && card.dataset.machine !== button.dataset.fleetFilter; });
  }));
})();
