import { whatsappUrl } from '../lib/whatsapp.mjs';

const header = document.querySelector('.site-header');
const menu = document.querySelector('.menu-toggle');
const nav = document.querySelector('#primary-nav');
if (header && menu && nav) {
  header.classList.add('menu-ready');
  const closeMenu = () => { menu.setAttribute('aria-expanded', 'false'); nav.classList.remove('open'); };
  menu.addEventListener('click', () => { const open = menu.getAttribute('aria-expanded') !== 'true'; menu.setAttribute('aria-expanded', String(open)); nav.classList.toggle('open', open); });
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
  const description = gallery.querySelector('[data-gallery-description]');
  gallery.querySelectorAll('[data-image]').forEach(button => button.addEventListener('click', () => {
    if (image.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const previous = image.cloneNode(); previous.classList.add('gallery-previous'); previous.removeAttribute('data-gallery-image'); previous.setAttribute('aria-hidden', 'true'); image.parentElement.append(previous);
      const animation = previous.animate([{opacity:1},{opacity:0}], {duration:420,easing:'cubic-bezier(.16,1,.3,1)',fill:'forwards'});
      animation.finished.then(() => previous.remove(), () => previous.remove());
    }
    image.src = button.dataset.image; image.alt = button.dataset.alt; description.textContent = button.dataset.description;
    gallery.querySelectorAll('[data-image]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  }));
});
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const reveal = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    if (typeof entry.target.animate === 'function') entry.target.animate([{ opacity: .75, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 550, easing: 'cubic-bezier(.16,1,.3,1)' });
    reveal.unobserve(entry.target);
  }), { threshold: .12 });
  document.querySelectorAll('main section').forEach(section => reveal.observe(section));
}
const tilt = document.querySelector('.tilt-card');
if (tilt) {
  tilt.addEventListener('pointermove', event => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; const rect = tilt.getBoundingClientRect(); tilt.style.setProperty('--rx', `${(.5 - (event.clientY - rect.top) / rect.height) * 5}deg`); tilt.style.setProperty('--ry', `${((event.clientX - rect.left) / rect.width - .5) * 5}deg`); });
  tilt.addEventListener('pointerleave', () => { tilt.style.setProperty('--rx','0deg'); tilt.style.setProperty('--ry','0deg'); });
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
