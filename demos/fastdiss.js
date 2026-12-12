(() => {
  Demos.define('fastdiss', ({ stage, controls }, Kit) => {
    const W = 400, H = 338;
    const CALLS = [1, 2, 3, 5, 10, 20, 50];
    const TARGET = ['a', 'small', 'bird', 'sings'];
    // shared toy vocabulary in a 2-D embedding space, [-1, 1]
    const VOCAB = [
      { w: 'the', x: 0.0, y: 0.02 }, { w: 'a', x: -0.62, y: 0.5 }, { w: 'small', x: 0.7, y: 0.42 },
      { w: 'bird', x: -0.3, y: -0.72 }, { w: 'sings', x: 0.6, y: -0.58 }, { w: 'dog', x: -0.95, y: -0.02 },
      { w: 'runs', x: 0.12, y: 0.88 }, { w: 'big', x: 0.97, y: -0.08 }, { w: 'sky', x: -0.7, y: -0.5 }
    ];
    const ATTR = VOCAB[0];
    const idx = TARGET.map((w) => VOCAB.findIndex((v) => v.w === w));
    // how strongly plain self-conditioning drags each word toward "the" per 1/K
    const PULL = [0.8, 1.4, 3.0, 2.4];
    const MAXH = 10;

    const nearest = (x, y) => {
      let best = 0, bd = 1e9;
      VOCAB.forEach((v, i) => { const d = (v.x - x) ** 2 + (v.y - y) ** 2; if (d < bd) { bd = d; best = i; } });
      return best;
    };

    // path of K hops for card c in mode m (0 plain, 1 fastdiss)
    const simulate = (c, m, K) => {
      const e = VOCAB[idx[c]];
      const r0 = Kit.rng(77 + c * 13);
      let z = [Kit.clamp(Kit.gauss(r0) * 0.8, -1.05, 1.05), Kit.clamp(Kit.gauss(r0) * 0.8, -1.05, 1.05)];
      const pts = [z.slice()];
      const r = Kit.rng(1000 * K + c * 10 + m + 5);
      const pull = Math.min(0.95, PULL[c] / K);
      const bd = [Kit.gauss(r), Kit.gauss(r)];
      for (let k = 0; k < K; k += 1) {
        let g;
        if (m === 0) {
          const s = 0.15 / Math.sqrt(K);
          g = [e.x + pull * (ATTR.x - e.x) + s * Kit.gauss(r), e.y + pull * (ATTR.y - e.y) + s * Kit.gauss(r)];
        } else {
          const b = 0.12 / Math.sqrt(K), s = 0.22 / Math.sqrt(K);
          g = [e.x + b * bd[0] + s * Kit.gauss(r), e.y + b * bd[1] + s * Kit.gauss(r)];
        }
        const f = 1 / (K - k);
        z = [z[0] + (g[0] - z[0]) * f, z[1] + (g[1] - z[1]) * f];
        pts.push(z.slice());
      }
      return { pts, word: VOCAB[nearest(z[0], z[1])].w };
    };

    const svg = Kit.svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': '' }, stage);
    svg.style.display = 'block';
    const CW = 90, CH = 84, GAP = 8, X0 = 8;
    const ROWS = [
      { name: 'plain self-conditioning', y: 80 },
      { name: 'fastdiss', y: 224 }
    ];
    const cardX = (c) => X0 + c * (CW + GAP);
    const PAD = 9;
    const sx = (c, x) => cardX(c) + PAD + ((x + 1.1) / 2.2) * (CW - 2 * PAD);
    const sy = (row, y) => ROWS[row].y + PAD + ((1.1 - y) / 2.2) * (CH - 2 * PAD);

    // source sentence and arrow to the two output rows
    Kit.svg('text', { x: W / 2, y: 13, 'text-anchor': 'middle', class: 't-label', style: 'font-size:12.5px', text: 'source (de): ein kleiner Vogel singt' }, svg);
    Kit.svg('path', { d: `M${W / 2} 19V29M${W / 2 - 4} 25L${W / 2} 29L${W / 2 + 4} 25`, class: 'f-none k-ink', 'stroke-width': 1.5 }, svg);
    Kit.svg('text', { x: W / 2 + 10, y: 28, class: 't-mono', style: 'font-size:11px', text: 'translate to en' }, svg);
    TARGET.forEach((w, c) => {
      Kit.svg('text', { x: cardX(c) + CW / 2, y: 43, 'text-anchor': 'middle', class: 't-label', style: 'font-size:13.5px', text: w }, svg);
    });
    Kit.svg('text', { x: W - X0, y: 74, 'text-anchor': 'end', class: 't-mono', style: 'font-size:11px', text: 'card: one token embedding' }, svg);
    Kit.svg('text', { x: W - X0, y: 218, 'text-anchor': 'end', class: 't-mono', style: 'font-size:11px', text: 'ring: target word' }, svg);

    const cards = [];
    ROWS.forEach((row, m) => {
      Kit.svg('text', { x: X0, y: row.y - 6, class: 't-label', style: 'font-size:12px', text: row.name }, svg);
      TARGET.forEach((tw, c) => {
        const g = Kit.svg('g', {}, svg);
        Kit.svg('rect', { x: cardX(c) + 3, y: row.y + 3, width: CW, height: CH, rx: 6, class: 'f-ink' }, g);
        const box = Kit.svg('rect', { x: cardX(c), y: row.y, width: CW, height: CH, rx: 6, class: 'f-sheet k-ink', 'stroke-width': 1.5 }, g);
        VOCAB.forEach((v, i) => {
          if (i === idx[c]) return;
          Kit.svg('circle', { cx: sx(c, v.x), cy: sy(m, v.y), r: i === 0 ? 4 : 2.6, class: 'f-steel' }, g);
        });
        Kit.svg('text', { x: sx(c, ATTR.x), y: sy(m, ATTR.y) + 17, 'text-anchor': 'middle', class: 't-mono', style: 'font-size:12px', text: 'the' }, g);
        const t = VOCAB[idx[c]];
        Kit.svg('circle', { cx: sx(c, t.x), cy: sy(m, t.y), r: 6.5, class: 'f-none k-ink', 'stroke-width': 1.5 }, g);
        Kit.svg('circle', { cx: sx(c, t.x), cy: sy(m, t.y), r: 2.6, class: 'f-ink' }, g);
        const path = Kit.svg('path', { class: 'f-none k-accent dash', 'stroke-width': 1.5, d: '' }, g);
        const hops = [];
        for (let i = 0; i < MAXH; i += 1) hops.push(Kit.svg('circle', { r: 1.9, class: 'f-accent', opacity: 0.55, display: 'none' }, g));
        const start = Kit.svg('circle', { r: 3, class: 'f-none k-accent', 'stroke-width': 1.2, cx: 0, cy: 0 }, g);
        const guess = Kit.svg('circle', { r: 4.6, class: 'f-accent k-ink', 'stroke-width': 1.2, cx: 0, cy: 0 }, g);
        const word = Kit.svg('text', { x: cardX(c) + CW / 2, y: row.y + CH + 20, 'text-anchor': 'middle', class: 't-label', style: 'font-size:14px', text: '' }, g);
        cards.push({ c, m, box, path, hops, start, guess, word, pts: [], decoded: '' });
      });
    });

    const readout = Kit.readout(controls);
    const slider = Kit.slider(controls, {
      label: 'network calls', min: 0, max: CALLS.length - 1, step: 1, value: 1,
      format: (v) => `${CALLS[v]} call${CALLS[v] === 1 ? '' : 's'}`,
      aria: 'Number of network calls',
      onInput: (v) => go(CALLS[v])
    });
    controls.insertBefore(slider.row, readout);

    let K = 0, cancel = null, alive = true, prevK = 0;

    const draw = (p) => {
      cards.forEach((cd) => {
        const t = Kit.clamp(p, 0, 1) * K;
        const full = Math.min(K, Math.floor(t));
        const P = cd.pts.map((q) => [sx(cd.c, q[0]), sy(cd.m, q[1])]);
        const shown = P.slice(0, full + 1);
        if (full < K) {
          const a = P[full], b = P[full + 1], f = t - full;
          shown.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
        }
        cd.path.setAttribute('d', Kit.path(shown.map((q) => q[0]), shown.map((q) => q[1])));
        const last = shown[shown.length - 1];
        cd.guess.setAttribute('cx', last[0]); cd.guess.setAttribute('cy', last[1]);
        cd.start.setAttribute('cx', P[0][0]); cd.start.setAttribute('cy', P[0][1]);
        cd.hops.forEach((h, i) => {
          const on = K <= MAXH && i + 1 < K && i + 1 <= full;
          h.setAttribute('display', on ? '' : 'none');
          if (on) { h.setAttribute('cx', P[i + 1][0]); h.setAttribute('cy', P[i + 1][1]); }
        });
      });
    };

    const finish = () => {
      const sent = [[], []];
      cards.forEach((cd) => {
        const ok = cd.decoded === TARGET[cd.c];
        cd.word.textContent = cd.decoded;
        cd.word.style.fill = ok ? 'var(--ok-ink)' : 'var(--bad-ink)';
        cd.word.setAttribute('opacity', 1);
        cd.box.style.stroke = ok ? '' : 'var(--bad-ink)';
        sent[cd.m].push(cd.decoded);
      });
      const fmt = (s) => s.map((w, i) => (w === TARGET[i] ? w : `<span class="bad">${w}</span>`)).join(' ');
      const cls = (s) => (s.every((w, i) => w === TARGET[i]) ? 'good' : 'bad');
      readout.innerHTML = `<span>plain: <b class="${cls(sent[0]) === 'good' ? 'good' : ''}">${fmt(sent[0])}</b></span><span>fastdiss: <b class="${cls(sent[1]) === 'good' ? 'good' : ''}">${fmt(sent[1])}</b></span>`;
      svg.setAttribute('aria-label', `With ${K} network call${K === 1 ? '' : 's'}, plain self-conditioning decodes "${sent[0].join(' ')}" and the fastdiss-style model decodes "${sent[1].join(' ')}". Translating the German source "ein kleiner Vogel singt", the target is "${TARGET.join(' ')}". Each card shows one output token embedding.`);
    };

    function go(k) {
      if (cancel) cancel();
      prevK = K; K = k;
      cards.forEach((cd) => {
        const s = simulate(cd.c, cd.m, K);
        cd.pts = s.pts; cd.decoded = s.word;
        cd.word.setAttribute('opacity', 0.3);
      });
      if (!alive) { draw(1); finish(); return; }
      cancel = Kit.animate(650, draw, finish);
    }

    go(CALLS[1]);

    return {
      start() { alive = true; },
      stop() { alive = false; if (cancel) { cancel(); cancel = null; draw(1); finish(); } }
    };
  });
})();
