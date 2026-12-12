/* Fig. 1 · One sampler, three kinds of data.
   Three lanes share one reverse-diffusion timeline (pure noise at t = T on the
   left, the end at t = 0 on the right). Each lane uses the data type of its paper:
   text tokens (FastDiSS), class-conditional images (SBDC) and a forecast (When
   Denoising Hurts). Each switch turns on one paper's fix. All toy, closed form. */
(() => {
  Demos.define('trajectory', ({ stage, controls }, Kit) => {
    const T_DELTA = 0.2;
    const WIN = [0.75, 0.35];

    /* ── data ───────────────────────────────────────────────────────────── */

    // text: target sentence; plain few-step decoding collapses words 1 and 2 onto "the"
    const WORDS = ['a', 'small', 'bird', 'sings'];
    const COLLAPSE = [false, true, true, false];
    const ALPHA = 'abcdefghijklmnopqrstuvwxyz';

    // images: 10x10 glyphs for the requested class "3" and the confusable class "8"
    const G3 = [
      '..######..', '.##....##.', '.......##.', '.......##.', '...#####..',
      '.......##.', '.......##.', '.##....##.', '..######..', '..........'];
    const G8 = [
      '..######..', '.##....##.', '.##....##.', '.##....##.', '..######..',
      '.##....##.', '.##....##.', '.##....##.', '..######..', '..........'];
    const bits = (g) => g.join('').split('').map((c) => (c === '#' ? 1 : 0));
    const B3 = bits(G3);
    const B8 = bits(G8);
    const VICTIM = [false, true, false, true];          // samples hurt by label noise
    const rand = Kit.rng(2707);
    const pixNoise = Array.from({ length: 4 }, () => Array.from({ length: 100 }, () => Kit.gauss(rand)));

    // series: low-frequency shape + high-frequency detail
    const HIST = 40;
    const HOR = 44;
    const low = (i) => 0.55 * Math.sin(i * 0.085 + 0.4) + i * 0.004;
    const high = (i) => 0.16 * Math.sin(i * 0.9) + 0.08 * Math.sin(i * 1.7 + 1);
    const history = Array.from({ length: HIST }, (_, i) => low(i) + high(i) + 0.03 * Kit.gauss(rand));
    const truthLow = Array.from({ length: HOR }, (_, j) => low(HIST + j));
    const truthHigh = Array.from({ length: HOR }, (_, j) => high(HIST + j));
    const truth = truthLow.map((v, j) => v + truthHigh[j]);
    const white = Array.from({ length: HOR }, () => Kit.gauss(rand));
    const lowDrift = Array.from({ length: HOR }, (_, j) => 0.12 + 0.012 * j);

    const RANGE = (() => {
      const end = truth.map((_, j) => truthLow[j] + 0.75 * truthHigh[j] + lowDrift[j]);
      const all = [...history, ...truth, ...end];
      return [Math.min(...all) - 0.2, Math.max(...all) + 0.15];
    })();

    const state = { t: 1, few: false, guide: false, stop: false, played: false };
    let cancelRun = () => {};

    /* ── toy dynamics ───────────────────────────────────────────────────── */

    const steps = () => (state.few ? 5 : 50);
    const minT = () => 0;
    const serT = (t) => (state.stop ? Math.max(t, T_DELTA) : t);
    const snap = (t) => Math.max(minT(), Math.round(t * steps()) / steps());
    const phase = (t) => (t >= WIN[0] ? 0 : t <= WIN[1] ? 1 : Kit.smooth((WIN[0] - t) / (WIN[0] - WIN[1])));

    // text: fraction of characters still noisy; word shown for a model
    const textNoise = (t) => Math.pow(Kit.clamp((t - 0.06) / 0.86, 0, 1), 0.9);
    const wordAt = (i, t, plain) => {
      const target = plain && state.few && COLLAPSE[i] ? 'the' : WORDS[i];
      const r = Kit.rng(97 + i * 13 + Math.round(t * 20) * 7);
      const level = textNoise(t);
      let out = '';
      const len = Math.max(target.length, 3);
      for (let c = 0; c < len; c += 1) {
        const keep = r() > level;
        const ch = target[c] || '';
        out += keep ? ch : ALPHA[Math.floor(r() * 26)];
      }
      return { text: out.trim(), done: level < 0.04, wrong: target !== WORDS[i] };
    };

    // images: class mix w (0 = "3", 1 = "8") and pixel values at t
    const classMix = (i, t) => {
      if (!VICTIM[i]) return 0;
      const end = state.guide ? 0 : 1;
      return Kit.lerp(0.5, end, phase(t));
    };
    const pixels = (i, t) => {
      const w = classMix(i, t);
      const a = 1 - t;
      const s = 0.95 * t;
      return B3.map((v, k) => Kit.clamp(a * ((1 - w) * v + w * B8[k]) + s * 0.6 * pixNoise[i][k] + s * 0.35, 0, 1));
    };

    // series: high-frequency detail is filled in late; past tδ the low-frequency part drifts
    const sigma = (t) => 1.4 * Math.pow(t, 1.6);
    const hfFill = (t) => Kit.clamp(1 - t / 0.45, 0, 1);
    const drift = (t) => (t < T_DELTA ? Math.pow((T_DELTA - t) / T_DELTA, 1.2) : 0);
    const series = (t) => truth.map((_, j) =>
      truthLow[j] + 0.75 * hfFill(t) * truthHigh[j] + drift(t) * lowDrift[j] + sigma(t) * 0.45 * white[j]);
    const seriesError = (t) => {
      const ts = serT(t);
      const x = series(ts);
      let s = 0;
      for (let j = 0; j < HOR; j += 1) s += (x[j] - truth[j]) ** 2;
      return Math.sqrt(s / HOR);
    };

    /* ── layout ─────────────────────────────────────────────────────────── */

    const svg = Kit.svg('svg', { role: 'img', 'aria-label': '' }, stage);
    const N = {};
    let L = null;

    const build = (narrow) => {
      L = narrow
        ? { W: 420, fs: 13, lab: 'top', x0: 14, x1: 406, lanes: [[30, 150], [226, 70], [356, 118]], ty: 540, H: 600 }
        : { W: 1000, fs: 12, lab: 'left', x0: 190, x1: 970, lanes: [[24, 112], [156, 96], [272, 120]], ty: 438, H: 500 };
      svg.replaceChildren();
      svg.setAttribute('viewBox', `0 0 ${L.W} ${L.H}`);
      const txt = (x, y, s, cls = 't-mono', anchor = 'start', fs = L.fs) =>
        Kit.svg('text', { x, y, class: `${cls} halo`, 'text-anchor': anchor, 'font-size': fs, text: s }, svg);

      const laneHead = (k, kind, paper, color) => {
        const [y] = L.lanes[k];
        if (L.lab === 'left') {
          Kit.svg('circle', { cx: 24, cy: y + 8, r: 5, style: `fill:${color}`, class: 'k-ink', 'stroke-width': 1.3 }, svg);
          txt(36, y + 13, kind, 't-display', 'start', 17);
          txt(24, y + 34, paper);
        } else {
          Kit.svg('circle', { cx: L.x0 + 5, cy: y - 6, r: 5, style: `fill:${color}`, class: 'k-ink', 'stroke-width': 1.3 }, svg);
          txt(L.x0 + 16, y - 1, kind, 't-display', 'start', 16);
          txt(L.x1, y - 1, paper, 't-mono', 'end');
        }
      };
      laneHead(0, 'Text', 'FastDiSS', 'var(--accent)');
      laneHead(1, 'Images', L.lab === 'left' ? 'SBDC' : 'SBDC · asked for "3"', 'var(--sky-ink)');
      laneHead(2, 'Time series', 'When Denoising Hurts', 'var(--bad)');
      for (let k = 1; k < 3; k += 1) {
        const y = L.lanes[k][0] - (L.lab === 'left' ? 14 : 26);
        Kit.svg('line', { x1: 14, x2: L.W - 14, y1: y, y2: y, class: 'k-line dash', 'stroke-width': 1 }, svg);
      }

      /* text lane: two rows of four token boxes */
      const [ty0, th] = L.lanes[0];
      const rowH = (th - 12) / 2;
      const tokW = (L.x1 - L.x0 - (L.lab === 'left' ? 96 : 70) - 3 * 8) / 4;
      const tx0 = L.x0 + (L.lab === 'left' ? 96 : 70);
      N.tokens = [[], []];
      ['plain', 'FastDiSS'].forEach((name, r) => {
        const y = ty0 + r * (rowH + 12);
        txt(L.x0, y + rowH / 2 + 4, r === 0 ? 'plain' : 'fastdiss', 't-label');
        for (let i = 0; i < 4; i += 1) {
          const x = tx0 + i * (tokW + 8);
          const box = Kit.svg('rect', { x, y, width: tokW, height: rowH, rx: 7, class: 'f-sheet k-ink', 'stroke-width': 1.5 }, svg);
          const word = Kit.svg('text', { x: x + tokW / 2, y: y + rowH / 2 + 7, 'text-anchor': 'middle', class: 't-display', 'font-size': L.fs + 7 }, svg);
          N.tokens[r].push({ box, word });
        }
      });

      /* image lane: four thumbnails asked for "3" */
      const [iy0, ih] = L.lanes[1];
      const px = Math.floor((ih - 8) / 10);
      const thumb = px * 10;
      const gap = L.lab === 'left' ? 34 : 14;
      const ix0 = L.lab === 'left' ? L.x0 + 96 : L.x0 + (L.x1 - L.x0 - (4 * thumb + 3 * gap)) / 2;
      if (L.lab === 'left') txt(L.x0, iy0 + ih / 2 + 4, 'asked for "3"', 't-label');
      N.thumbs = [];
      for (let i = 0; i < 4; i += 1) {
        const x = ix0 + i * (thumb + gap);
        const g = Kit.svg('g', null, svg);
        Kit.svg('rect', { x: x + 3, y: iy0 + 3, width: thumb, height: thumb, rx: 5, class: 'f-ink' }, g);
        Kit.svg('rect', { x, y: iy0, width: thumb, height: thumb, rx: 5, class: 'f-sheet' }, g);
        const cells = [];
        for (let k = 0; k < 100; k += 1) {
          cells.push(Kit.svg('rect', { x: x + (k % 10) * px, y: iy0 + Math.floor(k / 10) * px, width: px + 0.3, height: px + 0.3, class: 'f-ink' }, g));
        }
        const frame = Kit.svg('rect', { x, y: iy0, width: thumb, height: thumb, rx: 5, class: 'f-none k-ink', 'stroke-width': 1.5 }, g);
        const tag = Kit.svg('text', { x: x + thumb + 6, y: iy0 + thumb - 4, class: 't-label', 'font-size': L.fs + 1 }, svg);
        if (L.lab !== 'left') { tag.setAttribute('x', x + thumb / 2); tag.setAttribute('y', iy0 + thumb + 18); tag.setAttribute('text-anchor', 'middle'); }
        N.thumbs.push({ cells, frame, tag });
      }

      /* series lane */
      const [sy0, sh] = L.lanes[2];
      L.sy0 = sy0; L.sy1 = sy0 + sh;
      L.now = L.x0 + (L.x1 - L.x0) * 0.36;
      Kit.svg('line', { x1: L.now, x2: L.now, y1: sy0, y2: sy0 + sh, class: 'k-pencil dash', 'stroke-width': 1 }, svg);
      N.hist = Kit.svg('path', { class: 'k-ink f-none', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }, svg);
      N.truth = Kit.svg('path', { class: 'k-sky f-none dash', 'stroke-width': 1.8 }, svg);
      N.cur = Kit.svg('path', { class: 'k-accent f-none', 'stroke-width': 2.4, 'stroke-linejoin': 'round' }, svg);
      txt(L.now + 8, sy0 + sh + 2, 'forecast', 't-mono');
      txt(L.now - 8, sy0 + sh + 2, 'history', 't-mono', 'end');

      /* shared timeline */
      const tx = (t) => L.x0 + (1 - t) * (L.x1 - L.x0);
      L.tx = tx;
      const zy = L.ty - 34;
      Kit.svg('rect', { x: tx(WIN[0]), width: tx(WIN[1]) - tx(WIN[0]), y: zy, height: 22, rx: 5, class: 'f-sky', opacity: 0.25 }, svg);
      txt((tx(WIN[0]) + tx(WIN[1])) / 2, zy + 15, 'SBDC guides here', 't-label', 'middle', L.fs - (L.lab === 'left' ? 0 : 1));
      Kit.svg('rect', { x: tx(T_DELTA), width: tx(0) - tx(T_DELTA), y: zy, height: 22, rx: 5, class: 'f-bad', opacity: 0.16 }, svg);
      N.driftLabel = txt((tx(T_DELTA) + tx(0)) / 2, zy + 15, 'series drifts', 't-label', 'middle');
      Kit.svg('line', { x1: tx(T_DELTA), x2: tx(T_DELTA), y1: zy - 4, y2: L.ty + 8, class: 'k-accent dash', 'stroke-width': 1.5 }, svg);
      Kit.svg('line', { x1: L.x0, x2: L.x1, y1: L.ty, y2: L.ty, class: 'k-ink', 'stroke-width': 1.5 }, svg);
      N.ticks = Kit.svg('g', null, svg);
      N.trail = Kit.svg('line', { y1: L.ty, y2: L.ty, x1: L.x0, class: 'k-accent', 'stroke-width': 4, 'stroke-linecap': 'round' }, svg);
      txt(L.x0, L.ty + 28, 'noise');
      txt(tx(T_DELTA), L.ty + 28, 'tδ', 't-label', 'middle');
      txt(L.x1, L.ty + 28, 'end', 't-mono', 'end');
      N.play = Kit.svg('line', { y1: 14, y2: L.ty, class: 'k-accent', 'stroke-width': 1, opacity: 0.35 }, svg);

      const knob = Kit.svg('g', { tabindex: 0, role: 'slider', 'aria-label': 'Sampler position', 'aria-valuemin': 0, 'aria-valuemax': 100, style: 'cursor:grab;outline:none' }, svg);
      Kit.svg('rect', { x: -22, y: -22, width: 44, height: 44, fill: 'transparent' }, knob);
      Kit.svg('rect', { x: -15, y: -17, width: 31, height: 35, rx: 8, class: 'f-none k-accent knob-focus', 'stroke-width': 2 }, knob);
      Kit.svg('rect', { x: -9, y: -11, width: 18, height: 22, rx: 5, class: 'f-ink', transform: 'translate(2.5 2.5)' }, knob);
      Kit.svg('rect', { x: -9, y: -11, width: 18, height: 22, rx: 5, class: 'f-accent k-ink', 'stroke-width': 1.5 }, knob);
      Kit.svg('line', { x1: -2.5, x2: -2.5, y1: -5, y2: 5, class: 'k-ink', 'stroke-width': 1.3 }, knob);
      Kit.svg('line', { x1: 2.5, x2: 2.5, y1: -5, y2: 5, class: 'k-ink', 'stroke-width': 1.3 }, knob);
      N.knob = knob;

      const fromEvent = (e) => Kit.clamp(1 - (Kit.point(svg, e).x - L.x0) / (L.x1 - L.x0), 0, 1);
      knob.addEventListener('pointerdown', (e) => {
        cancelRun();
        knob.setPointerCapture(e.pointerId);
        const move = (ev) => { state.t = snap(fromEvent(ev)); render(); };
        const up = () => { knob.removeEventListener('pointermove', move); knob.removeEventListener('pointerup', up); };
        knob.addEventListener('pointermove', move);
        knob.addEventListener('pointerup', up);
      });
      knob.addEventListener('keydown', (e) => {
        const d = { ArrowRight: -1, ArrowUp: -1, ArrowLeft: 1, ArrowDown: 1 }[e.key];
        if (!d) return;
        e.preventDefault();
        cancelRun();
        state.t = snap(Kit.clamp(state.t + d / steps(), minT(), 1));
        render();
      });
      svg.addEventListener('pointerdown', (e) => {
        if (e.target.closest && e.target.closest('[role="slider"]')) return;
        const p = Kit.point(svg, e);
        if (p.y < L.ty - 44 || p.y > L.ty + 24) return;
        cancelRun();
        state.t = snap(fromEvent(e));
        render();
      });
      render();
    };

    /* ── render ─────────────────────────────────────────────────────────── */

    function render() {
      if (!L) return;
      const t = state.t;
      const end = t <= minT() + 1e-6;

      // text
      const sentences = [[], []];
      [true, false].forEach((plain, r) => {
        N.tokens[r].forEach((tok, i) => {
          const w = wordAt(i, t, plain);
          tok.word.textContent = w.text;
          const bad = w.done && w.wrong;
          tok.word.style.fill = bad ? 'var(--bad-ink)' : '';
          tok.word.style.opacity = w.done ? 1 : 0.55;
          tok.box.setAttribute('class', `f-sheet ${bad ? 'k-bad' : 'k-ink'}`);
          sentences[r].push(w.done ? (w.wrong ? 'the' : WORDS[i]) : '…');
        });
      });

      // images
      let wrongImgs = 0;
      N.thumbs.forEach((th, i) => {
        const p = pixels(i, t);
        th.cells.forEach((c, k) => c.setAttribute('fill-opacity', p[k].toFixed(2)));
        const settled = t < 0.3;
        const is8 = classMix(i, t) > 0.5;
        if (settled && is8) wrongImgs += 1;
        th.tag.textContent = settled ? (is8 ? '8 ✗' : '3 ✓') : '';
        th.tag.setAttribute('class', `t-label ${is8 ? 'f-bad' : ''}`);
        th.frame.setAttribute('class', `f-none ${settled && is8 ? 'k-bad' : 'k-ink'}`);
        th.frame.setAttribute('stroke-width', settled && is8 ? 2.5 : 1.5);
      });

      // series
      const ts = serT(t);
      const x = series(ts);
      const lo = RANGE[0];
      const hi = RANGE[1];
      const y = (v) => L.sy1 - ((Kit.clamp(v, lo, hi) - lo) / (hi - lo)) * (L.sy1 - L.sy0);
      const hx = (i) => L.x0 + (i / (HIST - 1)) * (L.now - L.x0);
      const fx = (j) => L.now + ((j + 1) / HOR) * (L.x1 - L.now);
      const start = `M${hx(HIST - 1)} ${y(history[HIST - 1])}`;
      N.hist.setAttribute('d', Kit.path(history.map((_, i) => hx(i)), history.map(y)));
      N.truth.setAttribute('d', start + Kit.path(truth.map((_, j) => fx(j)), truth.map(y)).replace(/^M/, 'L'));
      N.cur.setAttribute('d', start + Kit.path(x.map((_, j) => fx(j)), x.map(y)).replace(/^M/, 'L'));

      // timeline
      const k = steps();
      N.ticks.replaceChildren();
      for (let i = 0; i <= k; i += 1) {
        const tt = 1 - i / k;
        Kit.svg('line', {
          x1: L.tx(tt), x2: L.tx(tt), y1: L.ty - (state.few ? 9 : 5), y2: L.ty + (state.few ? 9 : 5),
          class: 'k-ink', 'stroke-width': state.few ? 2 : 1
        }, N.ticks);
      }
      const kx = L.tx(t);
      N.trail.setAttribute('x2', kx);
      N.knob.setAttribute('transform', `translate(${kx} ${L.ty})`);
      N.knob.setAttribute('aria-valuenow', Math.round((1 - t) * 100));
      N.play.setAttribute('x1', kx);
      N.play.setAttribute('x2', kx);
      slider.set(Math.round((1 - t) * 1000));
      N.driftLabel.textContent = state.stop ? 'series skips' : 'series drifts';

      // readout, one line per lane
      const err = seriesError(serT(t));
      const plainOk = sentences[0].every((w, i) => w === WORDS[i]);
      const txtLine = end
        ? (plainOk ? '<span class="good">text: both models get the sentence</span>'
          : `<span class="bad">text: plain says "${sentences[0].join(' ')}"</span>`)
        : `text: ${k} network calls in total`;
      const imgLine = t < 0.3
        ? (wrongImgs ? `<span class="bad">images: ${wrongImgs} of 4 came out as "8"</span>` : '<span class="good">images: all 4 are "3"</span>')
        : 'images: class not decided yet';
      const saved = Math.round(T_DELTA * 100);
      const serLine = `series: error <b>${err.toFixed(2)}</b>${state.stop && t <= T_DELTA ? ` <span class="good">(stopped at tδ, last ${saved}% of steps skipped)</span>` : end ? ' <span class="bad">(the last steps drifted)</span>' : ''}`;
      readout.innerHTML = `<span>${txtLine}</span><span>${imgLine}</span><span>${serLine}</span>`;
      svg.setAttribute('aria-label', `Toy sampler at ${Math.round((1 - t) * 100)} percent. ${txtLine.replace(/<[^>]+>/g, '')}. ${imgLine.replace(/<[^>]+>/g, '')}. Series error ${err.toFixed(2)}.`);
    }

    /* ── controls ───────────────────────────────────────────────────────── */

    const slider = Kit.slider(controls, {
      label: 'sampler', min: 0, max: 1000, step: 1, value: 0,
      format: (v) => `${Math.round(v / 10)}%`,
      aria: 'Sampler position from noise to end',
      onInput: (v) => { cancelRun(); state.t = snap(Kit.clamp(1 - v / 1000, minT(), 1)); render(); }
    });

    const legend = Kit.el('div', { class: 'legend', role: 'group', 'aria-label': 'Turn on a paper' }, controls);
    [
      { key: 'few', label: 'only 5 steps', dot: 'var(--accent)' },
      { key: 'guide', label: 'discriminator guidance', dot: 'var(--sky-ink)' },
      { key: 'stop', label: 'stop at tδ', dot: 'var(--bad)' }
    ].forEach((d) => {
      const b = Kit.el('button', { type: 'button', 'aria-pressed': 'false' }, legend);
      Kit.el('span', { class: 'dot', style: `background:${d.dot}` }, b);
      Kit.el('span', { text: d.label }, b);
      b.addEventListener('click', () => {
        state[d.key] = !state[d.key];
        b.setAttribute('aria-pressed', String(state[d.key]));
        b.style.background = state[d.key] ? 'var(--accent-soft)' : '';
        run();
      });
    });

    const readout = Kit.readout(controls);
    readout.style.flexBasis = '100%';
    readout.style.flexDirection = 'column';
    readout.style.gap = '2px';

    function run() {
      cancelRun();
      const end = minT();
      const k = steps();
      cancelRun = Kit.animate(state.few ? 1500 : 2400, (p) => {
        const raw = 1 - p * (1 - end);
        state.t = p >= 1 ? end : (state.few ? Math.max(end, Math.ceil(raw * k - 1e-9) / k) : raw);
        render();
      });
    }

    let narrow = null;
    new ResizeObserver(([entry]) => {
      const n = entry.contentRect.width < 640;
      if (n !== narrow) { narrow = n; build(n); }
    }).observe(stage);

    return {
      start() {
        if (state.played) return;
        state.played = true;
        if (Kit.reduced) { state.t = 0; render(); return; }
        setTimeout(run, 350);
      },
      stop() { cancelRun(); }
    };
  });
})();
