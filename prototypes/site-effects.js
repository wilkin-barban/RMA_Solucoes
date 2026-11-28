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
  document.querySelectorAll('.tilt-card').forEach(element => {
    element.addEventListener('pointermove', event => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const rect = element.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width, y = (event.clientY - rect.top) / rect.height;
      element.style.setProperty('--rx', `${(0.5 - y) * 5}deg`);
      element.style.setProperty('--ry', `${(x - 0.5) * 5}deg`);
    });
    element.addEventListener('pointerleave', () => { element.style.setProperty('--rx', '0deg'); element.style.setProperty('--ry', '0deg'); });
  });
  if (typeof IntersectionObserver !== 'undefined' && typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      if (typeof entry.target.animate === 'function') entry.target.animate([{ opacity: .7, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 600, easing: 'cubic-bezier(.16,1,.3,1)' });
      observer.unobserve(entry.target);
    }), { threshold: .12 });
    document.querySelectorAll('main section').forEach(section => observer.observe(section));
  }
})();
