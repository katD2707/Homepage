(() => {
  Demos.define('scenariodiff', ({ stage, controls }, Kit) => {
    const narrow = stage.clientWidth > 0 && stage.clientWidth < 480;
    const W = narrow ? 340 : 600, H = narrow ? 350 : 376;
    const X0 = narrow ? 36 : 46, X1 = W - (narrow ? 10 : 16), Y0 = 66, Y1 = H - 54;
    const VMIN = 60, VMAX = 104;
    const NH = 28, NF = 30, NP = 24, TAU = 3.2;
    const NI = NH - 1 + NF;
    const xOf = (i) => X0 + (i * (X1 - X0)) / NI;
    const xF = (t) => xOf(NH - 1 + t);
    const yOf = (v) => Y1 - ((v - VMIN) / (VMAX - VMIN)) * (Y1 - Y0);
    const vOf = (y) => VMIN + ((Y1 - y) / (Y1 - Y0)) * (VMAX - VMIN);

    /* data: a made-up price history and a seeded fan of base futures */
    const rand = Kit.rng(11);
    const hist = [];
    let h = 76;
    for (let i = 0; i < NH; i += 1) { h += 0.9 * Kit.gauss(rand) + 0.06 * (80 - h); hist.push(h); }
    const shift0 = 80 - hist[NH - 1];
    for (let i = 0; i < NH; i += 1) hist[i] += shift0;
    const P0 = hist[NH - 1];

    const base = [];
    for (let k = 0; k < NP; k += 1) {
      const arr = [P0];
      let e = 0, x = P0;
      for (let t = 1; t <= NF; t += 1) { e = 0.35 * e + 0.55 * Kit.gauss(rand); x += 0.04 + e; arr.push(x); }
      base.push(arr);
    }
    const baseMed = [];
    for (let t = 0; t <= NF; t += 1) baseMed.push(base.reduce((s, a) => s + a[t], 0) / NP);

    const SCN = {
      escalation: { off: [5, 9, 12], text: 'Strait disrupted; supply cut, prices up.' },
      baseline: { off: [0, 0, 0], text: 'No major shock; trend continues.' },
      ceasefire: { off: [-5, -8, -11], text: 'Ceasefire signed; supply returns.' }
    };
    const anchors = [
      { t: 8, half: 2.0 }, { t: 17, half: 2.6 }, { t: 26, half: 3.4 }
    ];
    const centresFor = (name) => anchors.map((a, j) => baseMed[a.t] + SCN[name].off[j]);

    let scenario = 'escalation';
    let lambda = 0.8;
    let centres = centresFor(scenario);
    let cancel = null;

    /* svg */
    const svg = Kit.svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' }, stage);
    const gGrid = Kit.svg('g', null, svg);
    for (const v of [70, 80, 90, 100]) {
      Kit.svg('line', { x1: X0, x2: X1, y1: yOf(v), y2: yOf(v), class: 'k-line', 'stroke-width': 1, opacity: 0.5 }, gGrid);
      Kit.svg('text', { x: X0 - 6, y: yOf(v) + 4, 'text-anchor': 'end', class: 't-mono', text: v }, gGrid);
    }
    const nowX = xF(0);
    Kit.svg('line', { x1: nowX, x2: nowX, y1: Y0 - 10, y2: Y1 + 4, class: 'k-pencil dash', 'stroke-width': 1.2 }, svg);
    Kit.svg('text', { x: nowX - 6, y: Y1 + 18, 'text-anchor': 'end', class: 't-mono', text: 'history' }, svg);
    Kit.svg('text', { x: nowX + 6, y: Y1 + 18, class: 't-mono', text: narrow ? 'next 30 days' : 'forecast, next 30 days' }, svg);

    const gBands = Kit.svg('g', null, svg);
    const gPaths = Kit.svg('g', { fill: 'none' }, svg);
    const pathEls = base.map(() => Kit.svg('path', { class: 'k-steel', 'stroke-width': 1, opacity: 0.4, fill: 'none' }, gPaths));
    Kit.svg('path', { class: 'k-ink', 'stroke-width': 2, fill: 'none', d: Kit.path(hist.map((_, i) => xOf(i)), hist.map(yOf)), 'stroke-linejoin': 'round' }, svg);
    const baseMedEl = Kit.svg('path', { class: 'k-pencil dash', 'stroke-width': 1.5, fill: 'none', d: Kit.path(baseMed.map((_, t) => xF(t)), baseMed.map(yOf)) }, svg);
    const medEl = Kit.svg('path', { class: 'k-accent', 'stroke-width': 3, fill: 'none', 'stroke-linejoin': 'round' }, svg);
    const gTicks = Kit.svg('g', null, svg);
    const tickEls = [];
    for (let i = 0; i < NP * anchors.length; i += 1) tickEls.push(Kit.svg('line', { class: 'k-bad', 'stroke-width': 2.5, 'stroke-linecap': 'round', visibility: 'hidden' }, gTicks));

    /* anchor bands (draggable, keyboard-focusable sliders) */
    const BW = 16;
    const bandEls = anchors.map((a, j) => {
      const g = Kit.svg('g', { tabindex: 0, role: 'slider', 'aria-orientation': 'vertical', 'aria-label': `anchor at day ${a.t}`, 'aria-valuemin': VMIN, 'aria-valuemax': VMAX }, svg);
      g.style.cursor = 'ns-resize';
      g.style.outline = 'none';
      g.style.touchAction = 'none';
      const rect = Kit.svg('rect', { x: xF(a.t) - BW / 2, width: BW, rx: 3, class: 'f-accent k-ink', 'fill-opacity': 0.3, 'stroke-width': 1.5 }, g);
      const ring = Kit.svg('rect', { x: xF(a.t) - BW / 2 - 4, width: BW + 8, rx: 5, class: 'f-none k-accent dash', 'stroke-width': 2, visibility: 'hidden' }, g);
      const label = Kit.svg('text', { class: 't-label', style: 'paint-order:stroke;stroke:var(--sheet-2);stroke-width:4px;stroke-linejoin:round', 'text-anchor': j === anchors.length - 1 ? 'end' : 'middle' }, g);
      const hit = Kit.svg('rect', { x: xF(a.t) - 17, width: 34, class: 'f-none', 'pointer-events': 'all' }, g);
      g.addEventListener('focus', () => ring.setAttribute('visibility', 'visible'));
      g.addEventListener('blur', () => ring.setAttribute('visibility', 'hidden'));
      g.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        if (cancel) cancel();
        centres[j] = Kit.clamp(centres[j] + d * (e.shiftKey ? 2 : 0.5), VMIN + 4, VMAX - 4);
        render();
      });
      g.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        g.setPointerCapture(e.pointerId);
        g.focus({ preventScroll: true });
        if (cancel) cancel();
        const move = (ev) => {
          centres[j] = Kit.clamp(vOf(Kit.point(svg, ev).y), VMIN + 4, VMAX - 4);
          render();
        };
        const up = () => { g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); };
        g.addEventListener('pointermove', move);
        g.addEventListener('pointerup', up);
        g.addEventListener('pointercancel', up);
        move(e);
      });
      return { g, rect, hit, label, ring };
    });

    /* news card */
    const CX = narrow ? 8 : 250, CY = 6, CW = W - CX - 6, CH = 40;
    const gCard = Kit.svg('g', null, svg);
    Kit.svg('rect', { x: CX + 3, y: CY + 3, width: CW, height: CH, rx: 6, class: 'f-ink' }, gCard);
    Kit.svg('rect', { x: CX, y: CY, width: CW, height: CH, rx: 6, class: 'f-sheet k-ink', 'stroke-width': 1.5 }, gCard);
    Kit.svg('text', { x: CX + 10, y: CY + 16, class: 't-mono', text: 'news, read by the agents' }, gCard);
    const newsEl = Kit.svg('text', { x: CX + 10, y: CY + 32, class: 't-label' }, gCard);

    const legendY = H - 8;
    Kit.svg('line', { x1: X0, x2: X0 + 22, y1: legendY - 4, y2: legendY - 4, class: 'k-accent', 'stroke-width': 3 }, svg);
    Kit.svg('text', { x: X0 + 28, y: legendY, class: 't-mono', text: 'guided median' }, svg);
    Kit.svg('line', { x1: X0 + 128, x2: X0 + 150, y1: legendY - 4, y2: legendY - 4, class: 'k-pencil dash', 'stroke-width': 1.5 }, svg);
    Kit.svg('text', { x: X0 + 156, y: legendY, class: 't-mono', text: 'no guidance' }, svg);

    /* controls */
    const seg = Kit.seg(controls, {
      label: 'scenario',
      options: [{ value: 'escalation', label: 'escalation' }, { value: 'baseline', label: 'baseline' }, { value: 'ceasefire', label: 'ceasefire' }],
      value: scenario,
      onChange: (v) => {
        scenario = v;
        const from = centres.slice();
        const to = centresFor(v);
        if (cancel) cancel();
        cancel = Kit.animate(700, (p) => {
          for (let j = 0; j < anchors.length; j += 1) centres[j] = Kit.lerp(from[j], to[j], p);
          render();
        });
      }
    });
    const slider = Kit.slider(controls, {
      label: 'guidance', min: 0, max: 1, step: 0.01, value: lambda,
      format: (v) => v.toFixed(2),
      onInput: (v) => { lambda = v; render(); }
    });
    const readout = Kit.readout(controls);

    /* guided samples */
    const ys = base.map(() => new Array(NF + 1));
    const med = new Array(NF + 1);
    const col = new Array(NP);

    function render() {
      const bands = anchors.map((a, j) => ({ t: a.t, l: centres[j] - a.half, u: centres[j] + a.half, c: centres[j], w: Kit.clamp(0.9 + (6 - 2 * a.half) / 30, 0.9, 1) }));
      const shifts = base.map((arr) => bands.map((b) => {
        const v = arr[b.t];
        if (v >= b.l && v <= b.u) return 0;
        const edge = v < b.l ? b.l : b.u;
        return edge - v + 0.5 * (b.c - edge);
      }));
      let inside = 0, viol = 0, tk = 0;
      const eff = Math.min(1, lambda * 1.2);
      base.forEach((arr, k) => {
        let ok = true;
        for (let t = 0; t <= NF; t += 1) {
          let y = arr[t];
          for (let j = 0; j < bands.length; j += 1) {
            const s = shifts[k][j];
            if (s !== 0) { const d = (t - bands[j].t) / TAU; y += eff * bands[j].w * Math.exp(-d * d) * s; }
          }
          ys[k][t] = y;
        }
        bands.forEach((b) => {
          const v = ys[k][b.t];
          if (v < b.l - 1e-6 || v > b.u + 1e-6) {
            ok = false; viol += 1;
            const el = tickEls[tk]; tk += 1;
            el.setAttribute('x1', xF(b.t) - 8); el.setAttribute('x2', xF(b.t) + 8);
            el.setAttribute('y1', yOf(v)); el.setAttribute('y2', yOf(v));
            el.setAttribute('visibility', 'visible');
          }
        });
        if (ok) inside += 1;
        const xs = ys[k].map((_, t) => xF(t));
        pathEls[k].setAttribute('d', Kit.path(xs, ys[k].map(yOf)));
      });
      for (; tk < tickEls.length; tk += 1) tickEls[tk].setAttribute('visibility', 'hidden');
      for (let t = 0; t <= NF; t += 1) {
        for (let k = 0; k < NP; k += 1) col[k] = ys[k][t];
        col.sort((a, b) => a - b);
        med[t] = (col[NP / 2 - 1] + col[NP / 2]) / 2;
      }
      medEl.setAttribute('d', Kit.path(med.map((_, t) => xF(t)), med.map(yOf)));

      bands.forEach((b, j) => {
        const e = bandEls[j];
        const top = yOf(b.u), bot = yOf(b.l);
        e.rect.setAttribute('y', top); e.rect.setAttribute('height', bot - top);
        e.ring.setAttribute('y', top - 4); e.ring.setAttribute('height', bot - top + 8);
        e.hit.setAttribute('y', top - 12); e.hit.setAttribute('height', bot - top + 24);
        const lx = xF(b.t) + (j === bands.length - 1 ? BW / 2 + 2 : 0);
        e.label.setAttribute('x', lx); e.label.setAttribute('y', top - 7);
        e.label.textContent = `${narrow ? '' : `d${b.t} · `}${Math.round(b.l)}–${Math.round(b.u)}`;
        e.g.setAttribute('aria-valuenow', b.c.toFixed(1));
        e.g.setAttribute('aria-valuetext', `range ${b.l.toFixed(0)} to ${b.u.toFixed(0)}`);
      });

      newsEl.textContent = SCN[scenario].text;
      const cls = inside >= NP - 2 ? 'good' : inside < NP / 2 ? 'bad' : '';
      readout.innerHTML = `<span>paths inside every band: <b class="${cls}">${inside}/${NP}</b></span><span>violations: <b>${viol}</b></span>`;
      svg.setAttribute('aria-label', `Toy price forecast, scenario ${scenario}, guidance ${lambda.toFixed(2)}. ${inside} of ${NP} sampled paths pass through all three anchor bands.`);
    }

    slider.input.setAttribute('aria-label', 'guidance strength');
    render();
    return { start() {}, stop() { if (cancel) { cancel(); cancel = null; } } };
  });
})();
