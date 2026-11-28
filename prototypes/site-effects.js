(() => {
  const progress = document.querySelector('.scroll-progress');
  if (progress) {
    const update = () => { const range = document.documentElement.scrollHeight - innerHeight; progress.style.transform = `scaleX(${range > 0 ? scrollY / range : 0})`; };
    window.addEventListener('scroll', update, { passive: true });
    update();
  }
  document.querySelectorAll('[data-gallery]').forEach(gallery => {
    const image = gallery.querySelector('[data-gallery-image]');
    const description = gallery.querySelector('[data-gallery-description]');
    gallery.querySelectorAll('[data-image]').forEach(button => button.addEventListener('click', () => {
      const canAnimate = typeof window !== 'undefined' && typeof image.cloneNode === 'function' && typeof image.animate === 'function' && image.parentElement && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (canAnimate) {
        const previous = image.cloneNode();
        previous.classList.add('gallery-previous');
        previous.setAttribute('aria-hidden', 'true');
        image.parentElement.appendChild(previous);
        const animation = previous.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
        animation.finished.then(() => previous.remove(), () => previous.remove());
      }
      image.src = button.dataset.image;
      image.alt = button.dataset.alt;
      if (description) description.textContent = button.dataset.description;
      gallery.querySelectorAll('[data-image]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    }));
  });
  document.querySelectorAll('.image-accordion button').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('.image-accordion button').forEach(item => item.setAttribute('aria-expanded', String(item === button)));
  }));
  document.querySelectorAll('[data-service-switch] button').forEach(button => button.addEventListener('click', () => {
    const group = button.closest('[data-service-switch]');
    group.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    group.querySelectorAll('[data-service-panel]').forEach(panel => { panel.hidden = panel.dataset.servicePanel !== button.dataset.target; });
  }));
  document.querySelectorAll('.tilt-card, .spotlight').forEach(element => {
    element.addEventListener('pointermove', event => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const rect = element.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width, y = (event.clientY - rect.top) / rect.height;
      element.style.setProperty('--rx', `${(0.5 - y) * 5}deg`);
      element.style.setProperty('--ry', `${(x - 0.5) * 5}deg`);
      element.style.setProperty('--spot-x', `${x * 100}%`);
      element.style.setProperty('--spot-y', `${y * 100}%`);
    });
    element.addEventListener('pointerleave', () => { element.style.setProperty('--rx', '0deg'); element.style.setProperty('--ry', '0deg'); });
  });
  document.querySelectorAll('[data-region]').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('[data-region]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    const target = document.querySelector('#region-selected');
    if (target) target.textContent = `Atendimento em ${button.dataset.region} e região. Consulte disponibilidade.`;
  }));
  document.querySelectorAll('[data-copy]').forEach(button => button.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(button.dataset.copy); button.textContent = 'Copiado'; }
    catch { button.textContent = 'Não foi possível copiar'; }
  }));
  if (typeof IntersectionObserver !== 'undefined' && typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      if (typeof entry.target.animate === 'function') entry.target.animate([{ opacity: .7, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 600, easing: 'cubic-bezier(.16,1,.3,1)' });
      observer.unobserve(entry.target);
    }), { threshold: .12 });
    document.querySelectorAll('main section').forEach(section => observer.observe(section));
  }
  const quick = document.querySelector('#hero-triage');
  if (quick) quick.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(quick);
    const text = `Olá, RMA! Preciso de atendimento: ${data.get('topic')}. Equipamento ou cidade: ${data.get('detail') || 'não informado'}.`;
    window.open(`https://wa.me/5541997760585?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  });
})();
