(() => {
  Demos.define('denoising', ({ stage, controls }, Kit) => {
    const narrow = stage.clientWidth > 0 && stage.clientWidth < 480;
    const W = narrow ? 340 : 600, H = narrow ? 400 : 396;
    const PX0 = narrow ? 14 : 40, PX1 = W - 14;
    const Yt0 = 34, Yt1 = 168, Yb0 = 234, Yb1 = 336;
    const STEPS = 100, N = 48, NHIST = 12, TD = 24; /* true drift starts at reverse-step s = TD */
    const halo = 'paint-order:stroke;stroke:var(--sheet-2);stroke-width:4px;stroke-linejoin:round';

    /* toy world: truth, fixed noise draw n1, smooth drift shape n2 */
    const rand = Kit.rng(5);
    const truthAt = (i) => Math.sin(i * 0.3) + 0.4 * Math.sin(i * 0.85 + 1) + 0.012 * i;
    const truth = [], hist = [];
    for (let i = 0; i < N; i += 1) truth.push(truthAt(i));
    for (let i = -NHIST; i < 0; i += 1) hist.push(truthAt(i));
    const n1 = truth.map(() => Kit.gauss(rand));
    const ph = [rand() * 6.28, rand() * 6.28];
    const n2 = truth.map((_, i) => Math.sin((i / N) * 5.6 + ph[0]) + 0.5 * Math.sin((i / N) * 10.7 + ph[1]));
    const m2 = n2.reduce((a, b) => a + b, 0) / N;
    const sd2 = Math.sqrt(n2.reduce((a, b) => a + (b - m2) ** 2, 0) / N);
    for (let i = 0; i < N; i += 1) n2[i] = (n2[i] - m2) / sd2;

    const amp = (s) => 1.4 * Math.pow(s / 100, 1.4);
    const drift = (s) => (s < TD ? 0.6 * Math.pow((TD - s) / TD, 1.3) : 0);
    const predAt = (s, pilot) => truth.map((t, i) => t + amp(s) * (pilot ? pilot[i] : n1[i]) + drift(s) * n2[i]);

    /* curves indexed by r = STEPS - s (0 = pure noise, 100 = end) */
    const err = [], rmse = [];
    for (let r = 0; r <= STEPS; r += 1) {
      const p = predAt(STEPS - r);
      err.push(p.reduce((a, v, i) => a + (v - truth[i]) ** 2, 0) / N);
      rmse.push(Math.sqrt(err[r]));
    }
    const pr = Kit.rng(77);
    const pilots = [0, 1, 2, 3].map(() => truth.map(() => Kit.gauss(pr)));
    const qs = []; /* label-free: how far the pilots' predictions move per step, no truth involved */
    for (let s = 0; s < STEPS; s += 1) {
      let t = 0;
      for (const pl of pilots) { const a = predAt(s, pl), b = predAt(s + 1, pl); for (let i = 0; i < N; i += 1) t += Math.abs(a[i] - b[i]); }
      qs.push(t / (pilots.length * N));
    }
    const q = [];
    for (let r = 0; r <= STEPS; r += 1) q.push(qs[Math.min(STEPS - 1, STEPS - r)]);
    const qMin = Math.min(...q), qMax = Math.max(...q), rMax = Math.sqrt(Math.max(...rmse));
    const minR = err.indexOf(Math.min(...err));
    const minErr = err[minR];

    const xr = (r) => PX0 + (r / STEPS) * (PX1 - PX0);
    const yErr = (r) => Yb1 - 6 - (Math.sqrt(rmse[r]) / rMax) * (Yb1 - Yb0 - 16);
    const yQ = (v) => Yb1 - 6 - ((v - qMin) / (qMax - qMin)) * 0.92 * (Yb1 - Yb0 - 16);
    const xT = (i) => PX0 + ((i + NHIST) / (N + NHIST - 1)) * (PX1 - PX0);
    const VLO = -3, VHI = 3;
    const yT = (v) => Yt1 - ((v - VLO) / (VHI - VLO)) * (Yt1 - Yt0);

    let r = STEPS, fit = null, cancel = null;

    const svg = Kit.svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' }, stage);
    const clipId = `dn-clip-${Math.random().toString(36).slice(2, 7)}`;
    const cp = Kit.svg('clipPath', { id: clipId }, Kit.svg('defs', null, svg));
    Kit.svg('rect', { x: PX0, y: Yt0, width: PX1 - PX0, height: Yt1 - Yt0 }, cp);

    /* legend row */
    const lg = Kit.svg('g', null, svg);
    let lx = PX0;
    const key = (cls, dash, text, w) => {
      Kit.svg('line', { x1: lx, x2: lx + 18, y1: 15, y2: 15, class: `${cls}${dash ? ' dash' : ''}`, 'stroke-width': 2.2 }, lg);
      Kit.svg('text', { x: lx + 23, y: 19, class: 't-mono', text }, lg);
      lx += w;
    };
    key('k-ink', false, 'history', narrow ? 78 : 92);
    key('k-sky', true, 'truth', narrow ? 68 : 80);
    key('k-accent', false, 'prediction now', 0);

    /* top panel: forecast at the current step */
    Kit.svg('rect', { x: PX0, y: Yt0, width: PX1 - PX0, height: Yt1 - Yt0, class: 'f-sheet k-line', 'stroke-width': 1, opacity: 0.85 }, svg);
    const nowX = xT(0);
    Kit.svg('line', { x1: nowX, x2: nowX, y1: Yt0, y2: Yt1, class: 'k-pencil dash', 'stroke-width': 1 }, svg);
    Kit.svg('path', { class: 'k-ink f-none', 'stroke-width': 2, 'stroke-linejoin': 'round', d: Kit.path(hist.map((_, i) => xT(i - NHIST)), hist.map(yT)) }, svg);
    const gTop = Kit.svg('g', { 'clip-path': `url(#${clipId})` }, svg);
    Kit.svg('path', { class: 'k-sky f-none dash', 'stroke-width': 2.2, d: Kit.path(truth.map((_, i) => xT(i)), truth.map(yT)) }, gTop);
    const predEl = Kit.svg('path', { class: 'k-accent f-none', 'stroke-width': 2.2, 'stroke-linejoin': 'round' }, gTop);

    /* bottom panel: reverse steps */
    Kit.svg('rect', { x: PX0, y: Yb0, width: PX1 - PX0, height: Yb1 - Yb0, class: 'f-sheet k-line', 'stroke-width': 1, opacity: 0.85 }, svg);
    const rTrue = STEPS - TD;
    Kit.svg('rect', { x: xr(rTrue), y: Yb0, width: xr(STEPS) - xr(rTrue), height: Yb1 - Yb0, class: 'f-bad', opacity: 0.13 }, svg);
    Kit.svg('text', { x: (xr(rTrue) + xr(STEPS)) / 2, y: Yb0 + 15, 'text-anchor': 'middle', class: 't-label', style: 'fill:var(--bad-ink)', text: 'drift' }, svg);
    Kit.svg('text', { x: PX0, y: Yb1 + 16, class: 't-mono', text: 'noise' }, svg);
    Kit.svg('text', { x: PX1, y: Yb1 + 16, 'text-anchor': 'end', class: 't-mono', text: 'end' }, svg);
    Kit.svg('text', { x: (PX0 + PX1) / 2, y: Yb1 + 16, 'text-anchor': 'middle', class: 't-mono', text: 'reverse steps' }, svg);
    const idx = Array.from({ length: STEPS + 1 }, (_, k) => k);
    Kit.svg('path', { class: 'k-sky f-none', 'stroke-width': 2.4, 'stroke-linejoin': 'round', d: Kit.path(idx.map(xr), q.map(yQ)) }, svg);
    Kit.svg('path', { class: 'k-ink f-none', 'stroke-width': 2, 'stroke-linejoin': 'round', d: Kit.path(idx.map(xr), idx.map(yErr)) }, svg);
    const ly = Yb1 + 36;
    Kit.svg('line', { x1: PX0, x2: PX0 + 18, y1: ly - 4, y2: ly - 4, class: 'k-ink', 'stroke-width': 2 }, svg);
    Kit.svg('text', { x: PX0 + 23, y: ly, class: 't-mono', text: narrow ? 'error' : 'error vs truth (sqrt scale)' }, svg);
    const lx2 = PX0 + (narrow ? 80 : 216);
    Kit.svg('line', { x1: lx2, x2: lx2 + 18, y1: ly - 4, y2: ly - 4, class: 'k-sky', 'stroke-width': 2.4 }, svg);
    Kit.svg('text', { x: lx2 + 23, y: ly, class: 't-mono', text: narrow ? 'label-free' : 'label-free curve' }, svg);

    /* fit overlay */
    const gFit = Kit.svg('g', { visibility: 'hidden' }, svg);
    const fitL = Kit.svg('line', { class: 'k-ink dash f-none', 'stroke-width': 2 }, gFit);
    const fitR = Kit.svg('line', { class: 'k-ink dash f-none', 'stroke-width': 2 }, gFit);
    const fitMark = Kit.svg('line', { y1: Yb0, y2: Yb1, class: 'k-ink', 'stroke-width': 1, opacity: 0.55 }, gFit);
    const fitText = Kit.svg('text', { y: Yb0 + 15, 'text-anchor': 'end', class: 't-label', style: halo, text: 't_δ' }, gFit);

    /* handle */
    const hG = Kit.svg('g', { tabindex: 0, role: 'slider', 'aria-label': 'reverse step, drag to stop here', 'aria-valuemin': 0, 'aria-valuemax': STEPS }, svg);
    hG.style.cursor = 'ew-resize'; hG.style.outline = 'none'; hG.style.touchAction = 'none';
    const hit = Kit.svg('rect', { x: PX0 - 10, y: Yb0 - 28, width: PX1 - PX0 + 20, height: Yb1 - Yb0 + 28, class: 'f-none', 'pointer-events': 'all' }, hG);
    const hLine = Kit.svg('line', { y1: Yb0 - 8, y2: Yb1, class: 'k-accent', 'stroke-width': 2.5 }, hG);
    const hTab = Kit.svg('rect', { y: Yb0 - 26, width: 26, height: 20, rx: 6, class: 'f-accent k-ink', 'stroke-width': 1.5 }, hG);
    const grips = [-4, 0, 4].map((dx) => Kit.svg('line', { y1: Yb0 - 21, y2: Yb0 - 11, class: 'k-ink', 'stroke-width': 1.5, 'data-dx': dx }, hG));
    const hRing = Kit.svg('rect', { y: Yb0 - 31, width: 36, height: Yb1 - Yb0 + 35, rx: 8, class: 'f-none k-accent dash', 'stroke-width': 1.5, visibility: 'hidden' }, hG);
    const hLabel = Kit.svg('text', { y: Yb0 - 12, class: 't-label', style: halo, text: 'stop here' }, hG);
    hG.addEventListener('focus', () => hRing.setAttribute('visibility', 'visible'));
    hG.addEventListener('blur', () => hRing.setAttribute('visibility', 'hidden'));

    const setR = (v, fromUser) => {
      if (fromUser && cancel) { cancel(); cancel = null; }
      r = Kit.clamp(Math.round(v), 0, STEPS);
      render();
    };
    hG.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
      if (e.key === 'Home') { e.preventDefault(); setR(0, true); return; }
      if (e.key === 'End') { e.preventDefault(); setR(STEPS, true); return; }
      if (!d) return;
      e.preventDefault();
      setR(r + d * (e.shiftKey ? 10 : 1), true);
    });
    hG.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      hG.setPointerCapture(e.pointerId);
      hG.focus({ preventScroll: true });
      const move = (ev) => setR(((Kit.point(svg, ev).x - PX0) / (PX1 - PX0)) * STEPS, true);
      const up = () => { hG.removeEventListener('pointermove', move); hG.removeEventListener('pointerup', up); hG.removeEventListener('pointercancel', up); };
      hG.addEventListener('pointermove', move);
      hG.addEventListener('pointerup', up);
      hG.addEventListener('pointercancel', up);
      move(e);
    });

    /* controls */
    const slider = Kit.slider(controls, {
      label: 'step', min: 0, max: STEPS, step: 1, value: r, aria: 'reverse step',
      format: (v) => `${v}/${STEPS}`,
      onInput: (v) => setR(v, true)
    });
    const btn = Kit.el('button', { type: 'button', class: 'btn btn-sm', text: 'find t_δ' }, controls);
    const readout = Kit.readout(controls);

    const fitTwoLines = () => {
      const line = (a, b) => {
        let sx = 0, sy = 0, sxx = 0, sxy = 0; const n = b - a + 1;
        for (let k = a; k <= b; k += 1) { sx += k; sy += q[k]; sxx += k * k; sxy += k * q[k]; }
        const den = n * sxx - sx * sx;
        const m = den ? (n * sxy - sx * sy) / den : 0;
        const c = (sy - m * sx) / n;
        let sse = 0;
        for (let k = a; k <= b; k += 1) sse += (q[k] - (m * k + c)) ** 2;
        return { m, c, sse, a, b };
      };
      let best = null;
      for (let b = 5; b <= STEPS - 5; b += 1) {
        const L = line(0, b), R = line(b + 1, STEPS);
        if (!best || L.sse + R.sse < best.sse) best = { b, L, R, sse: L.sse + R.sse };
      }
      return best;
    };

    btn.addEventListener('click', () => {
      fit = fitTwoLines();
      if (cancel) cancel();
      const from = r, to = fit.b;
      render();
      cancel = Kit.animate(900, (p) => { r = Kit.clamp(Math.round(Kit.lerp(from, to, p)), 0, STEPS); render(); }, () => { cancel = null; });
    });

    function render() {
      const p = predAt(STEPS - r);
      predEl.setAttribute('d', Kit.path(p.map((_, i) => xT(i)), p.map(yT)));
      const x = xr(r);
      hLine.setAttribute('x1', x); hLine.setAttribute('x2', x);
      const tabX = Kit.clamp(x - 13, PX0 - 4, PX1 - 22);
      hTab.setAttribute('x', tabX);
      grips.forEach((g) => { const gx = tabX + 13 + Number(g.getAttribute('data-dx')); g.setAttribute('x1', gx); g.setAttribute('x2', gx); });
      hRing.setAttribute('x', x - 18);
      const left = x > PX0 + 100;
      hLabel.setAttribute('x', left ? tabX - 6 : tabX + 32);
      hLabel.setAttribute('text-anchor', left ? 'end' : 'start');
      hG.setAttribute('aria-valuenow', r);
      hG.setAttribute('aria-valuetext', `step ${r} of ${STEPS}`);
      slider.set(r);

      if (fit) {
        gFit.setAttribute('visibility', 'visible');
        const seg = (el, ln) => {
          el.setAttribute('x1', xr(ln.a)); el.setAttribute('x2', xr(ln.b));
          el.setAttribute('y1', yQ(ln.m * ln.a + ln.c)); el.setAttribute('y2', yQ(ln.m * ln.b + ln.c));
        };
        seg(fitL, fit.L); seg(fitR, fit.R);
        fitMark.setAttribute('x1', xr(fit.b)); fitMark.setAttribute('x2', xr(fit.b));
        fitText.setAttribute('x', xr(fit.b) - 5);
      }

      const e = err[r];
      const cls = e <= minErr * 1.35 ? 'good' : r > minR && e >= minErr * 1.6 ? 'bad' : '';
      const saved = STEPS - r;
      readout.innerHTML = `<span>step <b>${r}/${STEPS}</b></span><span>error <b class="${cls}">${e.toFixed(3)}</b></span><span>steps saved <b>${saved}%</b></span>`;
      svg.setAttribute('aria-label', `Toy reverse diffusion stopped at step ${r} of ${STEPS}. Error ${e.toFixed(3)}, lowest near step ${minR}. ${saved} percent of steps saved.${fit ? ` Fitted breakpoint at step ${fit.b}.` : ''}`);
    }

    render();
    return { start() {}, stop() { if (cancel) { cancel(); cancel = null; } } };
  });
})();
