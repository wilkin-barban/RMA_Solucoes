(() => {
  const launcher = document.querySelector('#chat-launcher');
  const panel = document.querySelector('#chat-panel');
  const close = document.querySelector('#chat-close');
  const form = document.querySelector('#chat-form');
  function hide() { panel.hidden = true; launcher.setAttribute('aria-expanded', 'false'); launcher.focus(); }
  launcher.addEventListener('click', () => { panel.hidden = false; launcher.setAttribute('aria-expanded', 'true'); close.focus(); });
  close.addEventListener('click', hide);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !panel.hidden) hide(); });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const text = `Olá, RMA! Preciso de atendimento: ${data.get('topic')}. Equipamento ou cidade: ${data.get('detail') || 'não informado'}.`;
    window.open(`https://wa.me/5541997760585?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  });
})();
