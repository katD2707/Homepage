/* ==========================================================================
   Nguyen Cong Dat — homepage behaviour
   1. theme toggle (system default, remembered override)
   2. lazy start / pause for the interactive figures
   3. scroll reveal
   4. active-section nav state
   ========================================================================== */

(() => {
  const root = document.documentElement;
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ── 1. Theme ─────────────────────────────────────────────────────────── */

  const toggle = document.querySelector('[data-theme-toggle]');
  const isDark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : systemDark.matches);

  const syncToggle = () => {
    if (!toggle) return;
    const dark = isDark();
    toggle.setAttribute('aria-pressed', String(dark));
    toggle.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  };

  const themeChanged = () => {
    syncToggle();
    if (window.Kit) window.Kit._emitTheme();
  };

  if (toggle) {
    toggle.addEventListener('click', () => {
      root.dataset.theme = isDark() ? 'light' : 'dark';
      try { localStorage.setItem('theme', root.dataset.theme); } catch (error) { /* storage unavailable */ }
      themeChanged();
    });
  }
  systemDark.addEventListener('change', themeChanged);
  syncToggle();

  /* ── 2. Interactive figures ───────────────────────────────────────────── */

  const figures = [...document.querySelectorAll('[data-demo]')];
  const instances = new Map();

  const boot = (fig) => {
    if (instances.has(fig)) return instances.get(fig);
    const factory = window.Demos && window.Demos.get(fig.dataset.demo);
    if (!factory) return null;
    const stage = fig.querySelector('.demo-stage');
    const controls = fig.querySelector('.demo-controls');
    const caption = fig.querySelector('figcaption');
    let api = null;
    try {
      stage.replaceChildren();
      api = factory({ fig, stage, controls, caption }, window.Kit) || {};
      fig.classList.add('is-live');
    } catch (error) {
      console.error(`[demo:${fig.dataset.demo}]`, error);
      api = {};
    }
    instances.set(fig, api);
    return api;
  };

  if ('IntersectionObserver' in window) {
    const demoObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const fig = entry.target;
        if (entry.isIntersecting) {
          const api = boot(fig);
          if (api && api.start) api.start();
        } else {
          const api = instances.get(fig);
          if (api && api.stop) api.stop();
        }
      });
    }, { rootMargin: '600px 0px' });
    figures.forEach((fig) => demoObserver.observe(fig));
  } else {
    figures.forEach(boot);
  }

  document.addEventListener('visibilitychange', () => {
    instances.forEach((api) => {
      if (document.hidden && api.stop) api.stop();
    });
  });

  /* ── 3. Scroll reveal ─────────────────────────────────────────────────── */

  const revealTargets = [...document.querySelectorAll('[data-reveal]')];

  if (reduceMotion.matches || !('IntersectionObserver' in window)) {
    revealTargets.forEach((node) => node.classList.add('is-visible'));
  } else {
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.04 });
    revealTargets.forEach((node) => revealObserver.observe(node));
  }

  /* ── 4. Active nav section ────────────────────────────────────────────── */

  const navLinks = [...document.querySelectorAll('.nav a')];
  const sections = [...document.querySelectorAll('main section[id]')];

  if ('IntersectionObserver' in window && sections.length) {
    const sectionObserver = new IntersectionObserver((entries) => {
      const current = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!current) return;
      navLinks.forEach((link) => {
        link.toggleAttribute('aria-current', false);
        if (link.hash === `#${current.target.id}`) link.setAttribute('aria-current', 'true');
      });
    }, { rootMargin: '-25% 0px -65% 0px', threshold: [0, 0.2] });
    sections.forEach((section) => sectionObserver.observe(section));
  }
})();
