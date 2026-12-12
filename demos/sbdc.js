(() => {
  Demos.define('sbdc', ({ stage, controls }, Kit) => {
    const S = 12, D = S * S;           // 12x12 grayscale images
    const N = 20, NS = 16, NV = 24;    // sampler steps, samples shown, variants per class
    const ETA = 0.4, H = 0.15;         // label flip rate, KDE bandwidth
    const WINDOWS = { early: [0, 5], middle: [6, 13], late: [14, 19] };

    // ---- toy dataset: two glyphs that share their right-hand strokes
    const G3 = ['..########..', '.##########.', '.........##.', '.........##.', '.........##.', '...#######..',
      '...#######..', '.........##.', '.........##.', '.........##.', '.##########.', '..########..'];
    const G8 = ['..########..', '.##########.', '.##......##.', '.##......##.', '.##......##.', '..########..',
      '..########..', '.##......##.', '.##......##.', '.##......##.', '.##########.', '..########..'];
    const bits = (g) => g.map((r) => [...r].map((c) => (c === '#' ? 1 : 0)));
    const variant = (g, r) => {
      const b = bits(g), dx = Math.floor(r() * 3) - 1, dy = Math.floor(r() * 3) - 1;
      const o = new Float64Array(D);
      for (let y = 0; y < S; y += 1) {
        for (let x = 0; x < S; x += 1) {
          const sx = x - dx, sy = y - dy, ins = sx >= 0 && sx < S && sy >= 0 && sy < S;
          let v = ins ? b[sy][sx] : 0, nb = 0;
          for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const px = sx + ax, py = sy + ay;
            if (px >= 0 && px < S && py >= 0 && py < S) nb += b[py][px];
          }
          if (v === 1 && nb < 4 && r() < 0.2) v = 0.35;        // thinner stroke
          else if (v === 0 && nb > 0 && r() < 0.12) v = 0.5;   // thicker stroke
          o[y * S + x] = Kit.clamp(v + 0.06 * Kit.gauss(r), 0, 1);
        }
      }
      return o;
    };
    const rd = Kit.rng(11);
    const data = [];
    for (let c = 0; c < 2; c += 1) for (let i = 0; i < NV; i += 1) data.push({ x: variant(c ? G8 : G3, rd), c });
    const M = data.length;
    // class A = "3". Learned (noisy-label) conditional: 60% of its mass on 3s, 40% on 8s.
    const LW_NOISY = data.map((d) => Math.log((d.c === 0 ? 1 - ETA : ETA) / NV));
    const LW_CLEAN = data.map((d) => (d.c === 0 ? Math.log(1 / NV) : -Infinity));

    const SMAX = 8, SMIN = 0.03;
    const sig = [];
    for (let i = 0; i < N; i += 1) sig.push(SMAX * Math.pow(SMIN / SMAX, i / (N - 1)));
    sig.push(0);

    // score of a Gaussian KDE (variance H^2 + sigma^2), log-sum-exp
    const lg = new Float64Array(M), wt = new Float64Array(M);
    const score = (x, s, lw, out) => {
      const v = H * H + s * s;
      let m = -Infinity;
      for (let i = 0; i < M; i += 1) {
        if (lw[i] === -Infinity) { lg[i] = -Infinity; continue; }
        const p = data[i].x;
        let d = 0;
        for (let j = 0; j < D; j += 1) { const t = x[j] - p[j]; d += t * t; }
        lg[i] = lw[i] - d / (2 * v);
        if (lg[i] > m) m = lg[i];
      }
      let z = 0;
      for (let i = 0; i < M; i += 1) { wt[i] = lg[i] === -Infinity ? 0 : Math.exp(lg[i] - m); z += wt[i]; }
      out.fill(0);
      for (let i = 0; i < M; i += 1) {
        const e = wt[i] / z / v;
        if (!e) continue;
        const p = data[i].x;
        for (let j = 0; j < D; j += 1) out[j] += e * (p[j] - x[j]);
      }
    };
    const isThree = (x) => {
      let da = Infinity, db = Infinity;
      for (const p of data) {
        let d = 0;
        for (let j = 0; j < D; j += 1) { const t = x[j] - p.x[j]; d += t * t; }
        if (p.c) db = Math.min(db, d); else da = Math.min(da, d);
      }
      return da < db;
    };

    // probability-flow Euler from seeded Gaussian starts; returns { traj[k][step] (Float32Array), ok[k] }
    const run = (gamma, win) => {
      const r = Kit.rng(4), a = new Float64Array(D), b = new Float64Array(D);
      const traj = [], ok = [];
      for (let k = 0; k < NS; k += 1) {
        const x = new Float64Array(D), tr = [];
        for (let j = 0; j < D; j += 1) x[j] = sig[0] * Kit.gauss(r);
        tr.push(Float32Array.from(x));
        for (let i = 0; i < N; i += 1) {
          const s = sig[i];
          score(x, s, LW_NOISY, a);
          if (gamma > 0 && win && i >= win[0] && i <= win[1]) {
            score(x, s, LW_CLEAN, b);               // exact discriminator term: score_clean - score_noisy
            for (let j = 0; j < D; j += 1) a[j] += gamma * (b[j] - a[j]);
          }
          const d = (s - sig[i + 1]) * s;
          for (let j = 0; j < D; j += 1) x[j] += d * a[j];
          tr.push(Float32Array.from(x));
        }
        traj.push(tr); ok.push(isThree(x));
      }
      return { traj, ok, n: ok.filter(Boolean).length };
    };

    // ---- svg
    const W = 600, HT = 424;
    const svg = Kit.svg('svg', { viewBox: `0 0 ${W} ${HT}`, role: 'img', width: '100%' }, stage);
    const FS = 'font-size:19px';
    const TW = 78, PXS = TW / S, GX = 222, GY = 12, CG = 14, RG = 12;

    // left panel: what was asked for
    Kit.svg('text', { x: 12, y: 30, class: 't-label', style: FS, text: 'asked for: 3' }, svg);
    const drawGlyph = (g, ox, oy, u) => {
      g.forEach((row, y) => [...row].forEach((c, x) => {
        if (c === '#') Kit.svg('rect', { x: ox + x * u, y: oy + y * u, width: u + 0.4, height: u + 0.4, class: 'f-ink' }, svg);
      }));
    };
    Kit.svg('rect', { x: 12, y: 44, width: 144, height: 144, class: 'f-sheet k-ink', 'stroke-width': 1.5 }, svg);
    drawGlyph(G3, 12, 44, 12);
    Kit.svg('text', { x: 12, y: 222, class: 't-mono', style: FS, text: 'trained with' }, svg);
    Kit.svg('text', { x: 12, y: 246, class: 't-mono', style: FS, text: '40% of labels' }, svg);
    Kit.svg('text', { x: 12, y: 270, class: 't-mono', style: FS, text: 'flipped, so some' }, svg);
    Kit.svg('text', { x: 12, y: 294, class: 't-mono', style: FS, text: '3s come out 8' }, svg);

    // thumbnails
    const thumbs = [];
    for (let k = 0; k < NS; k += 1) {
      const tx = GX + (k % 4) * (TW + CG), ty = GY + Math.floor(k / 4) * (TW + RG);
      const px = [];
      Kit.svg('rect', { x: tx, y: ty, width: TW, height: TW, class: 'f-sheet' }, svg);
      for (let j = 0; j < D; j += 1) {
        px.push(Kit.svg('rect', {
          x: (tx + (j % S) * PXS).toFixed(2), y: (ty + Math.floor(j / S) * PXS).toFixed(2),
          width: (PXS + 0.3).toFixed(2), height: (PXS + 0.3).toFixed(2), class: 'f-ink', 'fill-opacity': 0
        }, svg));
      }
      const frame = Kit.svg('rect', { x: tx, y: ty, width: TW, height: TW, class: 'f-none k-ink', 'stroke-width': 1.5 }, svg);
      const tag = Kit.svg('g', { visibility: 'hidden' }, svg);
      const disc = Kit.svg('circle', { cx: tx + TW, cy: ty, r: 10, 'stroke-width': 1.5, class: 'k-ink' }, tag);
      const mark = Kit.svg('path', { d: `M${tx + TW - 5} ${ty} L${tx + TW - 1.5} ${ty + 3.5} L${tx + TW + 5} ${ty - 4}`, class: 'f-none', style: 'stroke:var(--sheet)', 'stroke-width': 2.2 }, tag);
      const eight = Kit.svg('text', { x: tx + TW, y: ty + 5, 'text-anchor': 'middle', class: 't-label', style: 'font-size:15px;fill:var(--sheet)', text: '8' }, tag);
      thumbs.push({ px, frame, tag, disc, mark, eight, last: new Array(D).fill(-1) });
    }

    // step strip
    const SX0 = 76, SW = 22;
    const ticks = [];
    for (let i = 0; i < N; i += 1) {
      ticks.push(Kit.svg('rect', { x: SX0 + i * SW + 2, y: 372, width: SW - 4, height: 20, rx: 3, 'stroke-width': 1.2, class: 'k-ink' }, svg));
    }
    const head = Kit.svg('path', { d: 'M0 0 L-6 -9 L6 -9 Z', class: 'f-ink', visibility: 'hidden' }, svg);
    Kit.svg('text', { x: 12, y: 388, class: 't-mono', style: FS, text: 'noise' }, svg);
    Kit.svg('text', { x: SX0 + N * SW + 6, y: 388, class: 't-mono', style: FS, text: 'clean' }, svg);
    const guideLbl = Kit.svg('text', { x: 300, y: 416, class: 't-mono', style: FS, 'text-anchor': 'middle' }, svg);

    // ---- state
    let gamma = 1, winKey = 'middle', cancel = null, alive = true;
    const base = run(0, null);
    const cache = new Map();

    const on = () => gamma > 0 && winKey !== 'off';
    const paintTicks = () => {
      const w = WINDOWS[winKey] || [0, -1];
      ticks.forEach((t, i) => t.setAttribute('class', `k-ink ${on() && i >= w[0] && i <= w[1] ? 'f-accent' : 'f-sheet'}`));
      guideLbl.textContent = on() ? `guidance on: steps ${w[0] + 1} to ${w[1] + 1} of ${N}` : 'guidance off';
    };

    const draw = (res, f) => {
      const i = Math.min(N - 1, Math.floor(f)), t = f - i;
      const sg = Kit.lerp(sig[i], sig[i + 1], t), sc = 1 / Math.sqrt(1 + sg * sg);
      for (let k = 0; k < NS; k += 1) {
        const A = res.traj[k][i], B = res.traj[k][i + 1], th = thumbs[k];
        for (let j = 0; j < D; j += 1) {
          const v = Math.round(Kit.clamp((A[j] + (B[j] - A[j]) * t) * sc, 0, 1) * 40) / 40;
          if (v !== th.last[j]) { th.last[j] = v; th.px[j].setAttribute('fill-opacity', v); }
        }
      }
    };

    const showVerdicts = (res, on) => {
      thumbs.forEach((th, k) => {
        const good = res.ok[k];
        th.tag.setAttribute('visibility', on ? 'visible' : 'hidden');
        th.disc.setAttribute('class', good ? 'f-ok k-ink' : 'f-bad k-ink');
        th.mark.setAttribute('visibility', good ? 'visible' : 'hidden');
        th.eight.setAttribute('visibility', good ? 'hidden' : 'visible');
        th.frame.setAttribute('class', `f-none ${on && !good ? 'k-bad' : 'k-ink'}`);
        th.frame.setAttribute('stroke-width', on && !good ? 3 : 1.5);
      });
    };

    const readout = Kit.readout(controls);
    const finish = (res) => {
      draw(res, N - 0.0001);
      showVerdicts(res, true);
      head.setAttribute('visibility', 'hidden');
      const cls = res.n > base.n ? 'good' : res.n < base.n ? 'bad' : '';
      readout.innerHTML = `right class: <b class="${cls}">${res.n}/${NS}</b> &nbsp;·&nbsp; without guidance: ${base.n}/${NS}`;
      svg.setAttribute('aria-label',
        `${NS} tiny generated images, all requested as the digit 3 from a model trained with 40 percent flipped labels. ` +
        `${on() ? `Guidance ${gamma.toFixed(1)} in the ${winKey} steps` : 'No guidance'}: ${res.n} of ${NS} are a 3; without guidance ${base.n} of ${NS}. Wrong ones are marked with an 8.`);
    };

    const update = (animate) => {
      if (cancel) { cancel(); cancel = null; }
      paintTicks();
      const key = `${gamma}|${winKey}`;
      if (!cache.has(key)) cache.set(key, on() ? run(gamma, WINDOWS[winKey]) : base);
      const res = cache.get(key);
      if (!animate || Kit.reduced || !alive) { finish(res); return; }
      showVerdicts(res, false);
      cancel = Kit.animate(1200, (p) => {
        const f = Kit.clamp(p * N, 0, N - 0.0001);
        draw(res, f);
        head.setAttribute('visibility', 'visible');
        head.setAttribute('transform', `translate(${SX0 + p * N * SW} 369)`);
      }, () => { cancel = null; finish(res); });
    };

    Kit.slider(controls, {
      label: 'guidance', min: 0, max: 3, step: 0.1, value: gamma,
      format: (v) => v.toFixed(1), aria: 'Guidance strength gamma',
      onInput: (v) => { gamma = v; update(true); }
    });
    Kit.seg(controls, {
      label: 'Guidance window', value: winKey,
      options: [{ value: 'off', label: 'off' }, { value: 'early', label: 'early' }, { value: 'middle', label: 'middle' }, { value: 'late', label: 'late' }],
      onChange: (v) => { winKey = v; update(true); }
    });
    controls.insertBefore(readout, controls.firstChild);
    update(false);

    return {
      start() { alive = true; },
      stop() { alive = false; if (cancel) { cancel(); cancel = null; update(false); } }
    };
  });
})();
