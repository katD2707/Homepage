/* ==========================================================================
   Kit: tiny shared helpers for the interactive figures.
   Every demo file calls Demos.define(name, factory). script.js finds each
   <figure data-demo="name">, waits until it is near the viewport, then calls
   factory({ fig, stage, controls, caption }, Kit) once. The factory may
   return { start(), stop() }; they are called as the figure enters and
   leaves the viewport, so nothing animates offscreen.
   ========================================================================== */

(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const themeListeners = new Set();

  const setAttrs = (node, attrs) => {
    if (!attrs) return node;
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'text') node.textContent = value;
      else if (key === 'class') node.setAttribute('class', value);
      else node.setAttribute(key, value === true ? '' : value);
    }
    return node;
  };

  const Kit = {
    get reduced() { return reducedQuery.matches; },

    /** Create an SVG element. `text` in attrs sets textContent. */
    svg(tag, attrs, parent) {
      const node = setAttrs(document.createElementNS(SVG_NS, tag), attrs);
      if (parent) parent.appendChild(node);
      return node;
    },

    /** Create an HTML element. */
    el(tag, attrs, parent) {
      const node = setAttrs(document.createElement(tag), attrs);
      if (parent) parent.appendChild(node);
      return node;
    },

    /** Seeded PRNG (mulberry32): same picture on every visit. */
    rng(seed = 1) {
      let a = seed >>> 0;
      return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },

    /** Standard normal draw from a uniform generator. */
    gauss(rand) {
      const u = Math.max(1e-9, rand());
      const v = rand();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },

    clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
    lerp: (a, b, t) => a + (b - a) * t,
    smooth: (t) => t * t * (3 - 2 * t),
    ease: (t) => 1 - Math.pow(1 - t, 3),

    /** Read a CSS custom property from :root, e.g. Kit.color('--accent'). */
    color(name) {
      return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    },

    /** Called after a theme switch (manual or system). For canvas redraws. */
    onTheme(fn) { themeListeners.add(fn); return () => themeListeners.delete(fn); },
    _emitTheme() { themeListeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } }); },

    /**
     * Labelled range slider inside `.ctl`. Returns { input, output, set, get }.
     * opts: { label, min, max, step, value, format(v), onInput(v), aria }
     */
    slider(parent, opts) {
      const id = `ctl-${Math.random().toString(36).slice(2, 8)}`;
      const row = Kit.el('div', { class: 'ctl' }, parent);
      Kit.el('label', { for: id, text: opts.label }, row);
      const input = Kit.el('input', {
        id, type: 'range',
        min: opts.min, max: opts.max, step: opts.step ?? 1, value: opts.value,
        'aria-label': opts.aria || opts.label
      }, row);
      const output = Kit.el('output', { for: id, 'aria-live': 'polite' }, row);
      const format = opts.format || ((v) => String(v));
      const paint = () => {
        const v = Number(input.value);
        const pct = ((v - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100;
        input.style.setProperty('--fill', `${pct}%`);
        output.textContent = format(v);
        input.setAttribute('aria-valuetext', format(v));
      };
      input.addEventListener('input', () => { paint(); opts.onInput && opts.onInput(Number(input.value)); });
      paint();
      return {
        input, output, row,
        get: () => Number(input.value),
        set(v, fire = false) { input.value = v; paint(); if (fire && opts.onInput) opts.onInput(Number(input.value)); }
      };
    },

    /**
     * Segmented toggle. opts: { label (aria), options: [{ value, label }], value, onChange(v) }
     */
    seg(parent, opts) {
      const group = Kit.el('div', { class: 'seg', role: 'group', 'aria-label': opts.label }, parent);
      let current = opts.value;
      const buttons = opts.options.map((option) => {
        const b = Kit.el('button', { type: 'button', text: option.label, 'aria-pressed': String(option.value === current) }, group);
        b.addEventListener('click', () => api.set(option.value, true));
        return { b, value: option.value };
      });
      const api = {
        el: group,
        get: () => current,
        set(v, fire = false) {
          current = v;
          buttons.forEach(({ b, value }) => b.setAttribute('aria-pressed', String(value === v)));
          if (fire && opts.onChange) opts.onChange(v);
        }
      };
      return api;
    },

    /** A mono readout line. Set .innerHTML with <b>, <span class="good|bad">. */
    readout(parent) {
      return Kit.el('div', { class: 'readout', 'aria-live': 'polite' }, parent);
    },

    /**
     * Tween helper. Calls fn(p) with eased p in [0,1] for `ms`. Returns a cancel
     * function. With reduced motion it jumps straight to fn(1).
     */
    animate(ms, fn, done) {
      if (Kit.reduced || ms <= 0) { fn(1); done && done(); return () => {}; }
      let raf = 0;
      const t0 = performance.now();
      const tick = (now) => {
        const p = Math.min(1, Math.max(0, (now - t0) / ms));
        fn(Kit.ease(p));
        if (p < 1) raf = requestAnimationFrame(tick);
        else if (done) done();
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    },

    /** Pointer position in an SVG's viewBox coordinates. */
    point(svgEl, event) {
      const pt = svgEl.createSVGPoint();
      pt.x = event.clientX;
      pt.y = event.clientY;
      const m = svgEl.getScreenCTM();
      return m ? pt.matrixTransform(m.inverse()) : { x: 0, y: 0 };
    },

    /** Build an SVG path "d" from arrays of x and y. */
    path(xs, ys) {
      let d = '';
      for (let i = 0; i < xs.length; i += 1) d += `${i ? 'L' : 'M'}${xs[i].toFixed(1)} ${ys[i].toFixed(1)}`;
      return d;
    }
  };

  const registry = new Map();
  const Demos = {
    define(name, factory) { registry.set(name, factory); },
    get(name) { return registry.get(name); }
  };

  window.Kit = Kit;
  window.Demos = Demos;
})();
