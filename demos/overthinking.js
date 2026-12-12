(() => {
  Demos.define('overthinking', ({ stage, controls }, Kit) => {
    const W = 400, H = 282, N = 30;
    // toy accuracy humps: base + a * exp(-(n - mu)^2 / (2 s^2)), tighter on the right (overthinking)
    const INPUTS = [
      { name: 'easy input', base: 0.35, a: 0.62, mu: 4, sl: 2.5, sr: 10, seed: 11 },
      { name: 'medium input', base: 0.25, a: 0.65, mu: 11, sl: 4.5, sr: 8.5, seed: 23 },
      { name: 'hard input', base: 0.15, a: 0.6, mu: 20, sl: 6, sr: 6.5, seed: 37 }
    ];
    INPUTS.forEach((p) => {
      p.acc = []; p.rot = [];
      const r = Kit.rng(p.seed);
      for (let n = 1; n <= N; n += 1) {
        const s = n < p.mu ? p.sl : p.sr;
        const v = p.base + p.a * Math.exp(-((n - p.mu) ** 2) / (2 * s * s));
        p.acc.push(v);
        p.rot.push(v + 0.028 * Kit.gauss(r));
      }
      p.stop = p.rot.indexOf(Math.max(...p.rot)) + 1; // the unlabelled signal picks the stop
    });

    const svg = Kit.svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': '' }, stage);
    svg.style.display = 'block';
    const PW = 124, GAP = 8, X0 = 6, TOP = 36, PH = 116;
    const px = (i, n) => X0 + i * (PW + GAP) + 4 + ((n - 1) / (N - 1)) * (PW - 8);
    const py = (v) => TOP + (1 - v) * PH;
    const bottom = TOP + PH;
    const pct = (v) => `${Math.round(v * 100)}%`;
    const T = (attrs, parent) => Kit.svg('text', attrs, parent || svg);

    const panels = INPUTS.map((p, i) => {
      const g = Kit.svg('g', {}, svg);
      const x0 = X0 + i * (PW + GAP);
      Kit.svg('rect', { x: x0 + 3, y: TOP - 8 + 3, width: PW, height: PH + 16, rx: 6, class: 'f-ink' }, g);
      Kit.svg('rect', { x: x0, y: TOP - 8, width: PW, height: PH + 16, rx: 6, class: 'f-sheet k-ink', 'stroke-width': 1.5 }, g);
      T({ x: x0 + PW / 2, y: 20, 'text-anchor': 'middle', class: 't-label', style: 'font-size:13px', text: p.name }, g);
      Kit.svg('line', { x1: px(i, 1), x2: px(i, N), y1: bottom, y2: bottom, class: 'k-line', 'stroke-width': 1 }, g);
      [1, 10, 20, 30].forEach((n) => {
        Kit.svg('line', { x1: px(i, n), x2: px(i, n), y1: bottom, y2: bottom + 3, class: 'k-line', 'stroke-width': 1 }, g);
        T({ x: px(i, n), y: bottom + 16 - 1, 'text-anchor': n === 1 ? 'start' : n === 30 ? 'end' : 'middle', class: 't-mono', style: 'font-size:11px', text: n }, g);
      });
      const xs = p.acc.map((_, k) => px(i, k + 1));
      Kit.svg('path', { d: Kit.path(xs, p.rot.map((v) => py(Kit.clamp(v, 0, 1)))), class: 'f-none k-sky', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }, g);
      Kit.svg('path', { d: Kit.path(xs, p.acc.map(py)), class: 'f-none k-ink', 'stroke-width': 2, 'stroke-linejoin': 'round' }, g);
      // stop pin: dashed drop line + orange dot on the rotation curve
      const pin = Kit.svg('g', { style: 'transition:opacity .25s' }, g);
      Kit.svg('line', { x1: px(i, p.stop), x2: px(i, p.stop), y1: py(Kit.clamp(p.rot[p.stop - 1], 0, 1)), y2: bottom, class: 'k-accent dash', 'stroke-width': 1.5 }, pin);
      Kit.svg('circle', { cx: px(i, p.stop), cy: py(Kit.clamp(p.rot[p.stop - 1], 0, 1)), r: 5.5, class: 'f-accent k-ink', 'stroke-width': 1.5 }, pin);
      const scrub = Kit.svg('g', { style: 'transition:opacity .25s' }, g);
      const sl = Kit.svg('line', { y1: TOP - 2, y2: bottom, class: 'k-steel', 'stroke-width': 1.5 }, scrub);
      const sd = Kit.svg('circle', { r: 4, class: 'f-sheet k-ink', 'stroke-width': 1.8 }, scrub);
      const t1 = T({ x: x0 + PW / 2, y: bottom + 38, 'text-anchor': 'middle', class: 't-label', style: 'font-size:12px' }, g);
      const t2 = T({ x: x0 + PW / 2, y: bottom + 56, 'text-anchor': 'middle', class: 't-label', style: 'font-size:12px' }, g);
      return { p, i, pin, scrub, sl, sd, t1, t2 };
    });

    // legend
    const LY = H - 32;
    Kit.svg('line', { x1: 8, x2: 26, y1: LY - 4, y2: LY - 4, class: 'k-ink', 'stroke-width': 2 }, svg);
    T({ x: 31, y: LY, class: 't-mono', style: 'font-size:12px', text: 'accuracy' }, svg);
    Kit.svg('line', { x1: 108, x2: 126, y1: LY - 4, y2: LY - 4, class: 'k-sky', 'stroke-width': 1.8 }, svg);
    T({ x: 131, y: LY, class: 't-mono', style: 'font-size:12px', text: 'rotation signal' }, svg);
    Kit.svg('circle', { cx: 260, cy: LY - 4, r: 4.5, class: 'f-accent k-ink', 'stroke-width': 1.3 }, svg);
    T({ x: 269, y: LY, class: 't-mono', style: 'font-size:12px', text: 'stop here' }, svg);
    T({ x: 8, y: LY + 20, class: 't-mono', style: 'font-size:12px', text: 'x: iteration   y: accuracy, 0 to 100%' }, svg);

    const readout = Kit.readout(controls);
    let mode = 'fixed';
    let n = 8;

    const seg = Kit.seg(controls, {
      label: 'Stopping rule',
      options: [{ value: 'fixed', label: 'fixed n' }, { value: 'adaptive', label: 'adaptive stop' }],
      value: mode,
      onChange: (v) => { mode = v; update(); }
    });
    const slider = Kit.slider(controls, {
      label: 'fixed iterations', min: 1, max: N, step: 1, value: n,
      format: (v) => `n = ${v}`,
      onInput: (v) => { n = v; update(); }
    });
    controls.insertBefore(slider.row, seg.el);
    controls.appendChild(readout);

    function update() {
      const ad = mode === 'adaptive';
      let sumF = 0, sumA = 0;
      panels.forEach(({ p, i, pin, scrub, sl, sd, t1, t2 }) => {
        const fa = p.acc[n - 1], aa = p.acc[p.stop - 1];
        sumF += fa; sumA += aa;
        const x = px(i, n);
        sl.setAttribute('x1', x); sl.setAttribute('x2', x);
        sd.setAttribute('cx', x); sd.setAttribute('cy', py(fa));
        scrub.style.opacity = ad ? 0.22 : 1;
        pin.style.opacity = ad ? 1 : 0.4;
        t1.textContent = `n=${n}: ${pct(fa)}`;
        t2.textContent = `stop ${p.stop}: ${pct(aa)}`;
        t1.style.opacity = ad ? 0.45 : 1;
        t2.style.opacity = ad ? 1 : 0.45;
        t2.style.fill = ad ? 'var(--accent-ink)' : '';
        t1.style.fill = '';
      });
      const mf = sumF / 3, ma = sumA / 3;
      const better = ma >= mf;
      readout.innerHTML = `<span>fixed n=${n}: <b>${pct(mf)}</b></span><span>adaptive: <b class="${better ? 'good' : 'bad'}">${pct(ma)}</b></span>`;
      svg.setAttribute('aria-label', `Toy accuracy curves for an easy, a medium and a hard input. Fixed at ${n} iterations the average accuracy is ${pct(mf)}. Stopping each input at its own step, chosen by the rotation signal at iterations ${panels.map((q) => q.p.stop).join(', ')}, gives ${pct(ma)}. Mode: ${ad ? 'adaptive stop' : 'fixed n'}.`);
    }
    update();
  });
})();
