import { whatsappUrl } from '../lib/whatsapp.mjs';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const header = document.querySelector('.site-header');
const menu = document.querySelector('.menu-toggle');
const nav = document.querySelector('#primary-nav');
if (header && menu && nav) {
  header.classList.add('menu-ready');
  const closeMenu = () => { menu.setAttribute('aria-expanded', 'false'); menu.setAttribute('aria-label', 'Abrir menu'); nav.classList.remove('open'); };
  menu.addEventListener('click', () => { const open = menu.getAttribute('aria-expanded') !== 'true'; menu.setAttribute('aria-expanded', String(open)); menu.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu'); nav.classList.toggle('open', open); });
  nav.addEventListener('click', event => { if (event.target.closest('a')) closeMenu(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') { closeMenu(); menu.focus(); } });
  const links = [...nav.querySelectorAll('a')];
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      links.forEach(link => { if (link.hash === `#${entry.target.id}`) link.setAttribute('aria-current', 'location'); else link.removeAttribute('aria-current'); });
    }), { rootMargin: '-25% 0px -65% 0px' });
    links.forEach(link => { const section = document.getElementById(link.hash.slice(1)); if (section) observer.observe(section); });
  }
}
const progress = document.querySelector('.scroll-progress');
if (progress) {
  const update = () => { const range = document.documentElement.scrollHeight - innerHeight; progress.style.transform = `scaleX(${range > 0 ? scrollY / range : 0})`; header?.classList.toggle('scrolled', scrollY > 8); };
  let scrollTimer;
  const onScroll = () => {
    update();
    const button = document.querySelector('#chat-launcher');
    const drawer = document.querySelector('#chat-panel');
    if (button && drawer?.hidden && matchMedia('(max-width: 640px)').matches) {
      button.classList.add('scrolling');
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => button.classList.remove('scrolling'), 220);
    }
  };
  window.addEventListener('scroll', onScroll, { passive: true }); update();
}
document.querySelectorAll('[data-gallery]').forEach(gallery => {
  const image = gallery.querySelector('[data-gallery-image]');
  let selection = 0;
  gallery.querySelectorAll('[data-image]').forEach(button => button.addEventListener('click', () => {
    const current = ++selection;
    image.classList.add('is-switching');
    image.src = button.dataset.image; image.alt = button.dataset.alt;
    const settle = () => { if (current !== selection) return; requestAnimationFrame(() => { if (current === selection) image.classList.remove('is-switching'); }); };
    if (typeof image.decode === 'function') image.decode().then(settle, settle); else settle();
    const action = gallery.querySelector('[data-equipment-link]');
    if (action) action.href = whatsappUrl({topic:'Atendimento de equipamento', detail: button.dataset.alt});
    gallery.querySelectorAll('[data-image]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  }));
});
const heroSection = document.querySelector('[data-hero]');
if (heroSection) {
  const gear = heroSection.querySelector('.clay-art');
  if (gear && 'IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => heroSection.classList.toggle('is-live', entry.isIntersecting), { threshold: .15 }).observe(heroSection);
  }
  const photo = heroSection.querySelector('.hero-frame img');
  if (photo && !reducedMotion && matchMedia('(pointer: fine)').matches) {
    let queued = false;
    heroSection.addEventListener('pointermove', event => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        const rect = heroSection.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - .5;
        const y = (event.clientY - rect.top) / rect.height - .5;
        photo.style.setProperty('--photo-x', `${(x * 5).toFixed(2)}px`);
        photo.style.setProperty('--photo-y', `${(y * 4).toFixed(2)}px`);
        queued = false;
      });
    });
    heroSection.addEventListener('pointerleave', () => {
      photo.style.setProperty('--photo-x', '0px');
      photo.style.setProperty('--photo-y', '0px');
    });
  }
}
const revealItems = document.querySelectorAll('[data-reveal]');
if (revealItems.length && 'IntersectionObserver' in window && !reducedMotion) {
  document.documentElement.classList.add('reveal-ready');
  const reveal = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    entry.target.classList.add('is-visible');
    reveal.unobserve(entry.target);
  }), { threshold: .16 });
  revealItems.forEach(item => reveal.observe(item));
}
document.querySelectorAll('[data-zone]').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('[data-zone]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  document.querySelector('#zone-result').textContent = `${button.dataset.zone} · consulte disponibilidade pelo WhatsApp.`;
}));
document.querySelectorAll('[data-copy]').forEach(button => button.addEventListener('click', async () => {
  const status = document.querySelector('#copy-status');
  try { await navigator.clipboard.writeText(button.dataset.copy); status.textContent = 'Copiado.'; }
  catch { status.textContent = 'Não foi possível copiar. Selecione o texto e copie manualmente.'; }
}));
function connectForm(form) {
  if (!form) return;
  form.addEventListener('submit', event => { event.preventDefault(); const data = new FormData(form); window.open(whatsappUrl({topic:data.get('topic'), detail:data.get('detail')}), '_blank', 'noopener,noreferrer'); });
}
connectForm(document.querySelector('#contact-triage'));
connectForm(document.querySelector('#chat-form'));
const launcher = document.querySelector('#chat-launcher');
const panel = document.querySelector('#chat-panel');
const close = document.querySelector('#chat-close');
const hero = document.querySelector('.hero');
if (launcher && hero && 'IntersectionObserver' in window) {
  const hideOverHero = new IntersectionObserver(([entry]) => launcher.classList.toggle('chat-hidden', entry.isIntersecting), { threshold: .35 });
  hideOverHero.observe(hero);
}
if (launcher && panel && close) {
  const hide = () => { panel.hidden = true; launcher.setAttribute('aria-expanded','false'); launcher.focus(); };
  launcher.addEventListener('click', event => { event.preventDefault(); panel.hidden = false; launcher.setAttribute('aria-expanded','true'); close.focus(); });
  close.addEventListener('click', hide);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !panel.hidden) hide(); });
}
