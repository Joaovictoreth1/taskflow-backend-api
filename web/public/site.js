const media = matchMedia('(prefers-reduced-motion: reduce)');
const figure = document.querySelector('[data-scene]');

if (!media.matches && 'IntersectionObserver' in window) {
  const reveal = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      target.classList.add('revealed');
      reveal.unobserve(target);
    }
  }, { threshold: 0.12 });

  for (const item of document.querySelectorAll('[data-reveal]')) reveal.observe(item);

  const scene = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting) return;
    scene.disconnect();
    const idle = window.requestIdleCallback ?? ((fn) => window.setTimeout(fn, 200));
    idle(async () => {
      if (media.matches) return;
      try {
        const { mountScene } = await import('./scene.js');
        if (!media.matches) mountScene(figure.querySelector('[data-stage]'));
      } catch {
        // The SVG remains visible if the optional scene cannot load.
      }
    }, { timeout: 1200 });
  }, { rootMargin: '48px' });

  scene.observe(figure);
}
