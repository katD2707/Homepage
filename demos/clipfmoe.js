(() => {
  Demos.define('clipfmoe', ({ stage, controls }, Kit) => {
    const W = 600, HT = 400;
    const NC = 4, PER = 16, NPTS = NC * PER;
    const BOX_X = 214, BOX_W = 160, BOX_H = 60, BOX_Y = [40, 108, 176, 244];
    const SLOT_X = 426, SLOT_W = 84, ROUTER_X = 538;
    const TXT = 'font-size:19px';

    // ---- cluster styles: shape + colour; filled = sub-cluster 1, hollow = sub-cluster 2
    const SHAPES = [
      'M-4.4 0a4.4 4.4 0 1 0 8.8 0a4.4 4.4 0 1 0-8.8 0Z',
      'M-4 -4H4V4H-4Z',
      'M0 -5.8L5.8 0L0 5.8L-5.8 0Z',
      'M0 -5.4L5.2 4L-5.2 4Z'
    ];
    const FILLED = ['f-accent k-ink', 'f-sky k-ink', 'f-steel k-ink', 'f-ink k-ink'];
    const HOLLOW = ['f-sheet k-accent', 'f-sheet k-sky', 'f-sheet k-steel', 'f-sheet k-ink'];
    const NEUTRAL = 'f-steel-soft k-pencil';

    // ---- toy embeddings (2-D) in 4 clusters x 2 sub-clusters
    const rd = Kit.rng(11);
    const centres = [[-0.9, 0.9], [0.9, 0.9], [-0.9, -0.9], [0.9, -0.9]];
    const emb = [], cl = [], sub = [];
    centres.forEach(([u, v], c) => {
      const n = Math.hypot(u, v), tx = -v / n, ty = u / n;
      for (let i = 0; i < PER; i += 1) {
        const s = i < PER / 2 ? 0 : 1, off = s ? 0.3 : -0.3;
        emb.push([u + tx * off + 0.2 * Kit.gauss(rd), v + ty * off + 0.2 * Kit.gauss(rd)]);
        cl.push(c); sub.push(s);
      }
    });
    // image-caption pairs: 4 semantic clusters; first 8 = sub-cluster 1, last 8 = sub-cluster 2
    const NAMES = ['animals', 'vehicles', 'food', 'scenes'];
    const CAPS = [
      ['a dog on grass', 'a puppy in snow', 'a dog by a lake', 'a husky running', 'a pug asleep', 'a dog with ball', 'a corgi on sofa', 'a lab swimming',
        'a tabby cat', 'a cat on a sofa', 'a black cat', 'a kitten asleep', 'a cat in a box', 'a cat on a wall', 'two cats play', 'a cat at window'],
      ['a red car', 'a car at night', 'a taxi in rain', 'a sports car', 'a parked van', 'a blue truck', 'a bus in town', 'a car on a road',
        'a bike on trail', 'a road cyclist', 'a bike by a wall', 'a motorbike', 'a parked bike', 'a kid on a bike', 'a bike in snow', 'a tandem bike'],
      ['a bowl of fruit', 'ripe red apples', 'a lemon slice', 'fresh salad', 'fresh tomatoes', 'sliced mango', 'green grapes', 'a pumpkin',
        'a pizza slice', 'a bowl of ramen', 'a cup of coffee', 'chocolate cake', 'sushi on a tray', 'a bowl of soup', 'a pasta dish', 'a burger'],
      ['a mountain lake', 'a sunset beach', 'a snowy forest', 'a city skyline', 'a desert dune', 'a foggy field', 'a river valley', 'a night street',
        'a tidy kitchen', 'a sunny bedroom', 'a busy cafe', 'a library', 'a living room', 'an empty office', 'a lit hallway', 'a classroom']
    ];
    const cosine = (a, b) => (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b));

    // ---- layouts: 0 mixed blob, 1 clusters, 2 inside expert boxes
    const blob = emb.map(() => [105 + Kit.clamp(Kit.gauss(rd) * 30, -62, 62), 172 + Kit.clamp(Kit.gauss(rd) * 46, -95, 95)]);
    const clus = emb.map(([u, v]) => [105 + u * 62, 172 - v * 74]);
    const boxed = emb.map((_, i) => {
      const k = i % PER, s = k < PER / 2 ? 0 : 1, j = k % (PER / 2);
      return [BOX_X + 24 + s * 66 + (j % 4) * 14, BOX_Y[cl[i]] + 39 + Math.floor(j / 4) * 14];
    });
    const LAYOUT = [blob, clus, boxed, blob];
    // opacity of: boxes, moe, batch rings + meter
    const VIS = { boxes: [0, 0.14, 1, 1], lab: [0, 0.6, 1, 1], names: [0, 1, 0, 0], moe: [0, 0, 0.2, 1], batch: [0, 0, 1, 0], tag: [0, 0, 0, 1] };

    // ---- svg
    const svg = Kit.svg('svg', { viewBox: `0 0 ${W} ${HT}`, role: 'img', width: '100%' }, stage);
    const T = (x, y, text, extra, parent) => Kit.svg('text', { x, y, class: 't-mono f-pencil', style: TXT, text, ...extra }, parent || svg);
    const gBoxes = Kit.svg('g', null, svg);
    const gLab = Kit.svg('g', null, svg);
    const gNames = Kit.svg('g', null, svg);
    const gMoe = Kit.svg('g', null, svg);
    const gLead = Kit.svg('g', null, gMoe);
    const hData = T(105, 26, 'data', { 'text-anchor': 'middle' });
    const hExp = T(BOX_X + BOX_W / 2, 26, 'experts', { 'text-anchor': 'middle' }, gLab);
    T(504, 26, 'moe layer', { 'text-anchor': 'middle' }, gMoe);
    void hExp;

    BOX_Y.forEach((y, k) => {
      Kit.svg('rect', { x: BOX_X + 3, y: y + 3, width: BOX_W, height: BOX_H, rx: 6, class: 'f-ink' }, gBoxes);
      Kit.svg('rect', { x: BOX_X, y, width: BOX_W, height: BOX_H, rx: 6, class: 'f-sheet k-ink', 'stroke-width': 1.5 }, gBoxes);
      T(BOX_X + 9, y + 21, `E${k + 1} \u00b7 ${NAMES[k]}`, { class: 't-label', style: 'font-size:17px' }, gLab);
      // slot + leader
      Kit.svg('line', { x1: BOX_X + BOX_W, y1: y + 30, x2: SLOT_X, y2: y + 30, class: 'dash k-ink', 'stroke-width': 1.5 }, gLead);
      T(BOX_X + BOX_W + 26, y + 22, 'init', { 'text-anchor': 'middle', style: 'font-size:16px' }, gLead);
      Kit.svg('rect', { x: SLOT_X, y: y + 6, width: SLOT_W, height: BOX_H - 12, rx: 5, class: 'f-sheet k-ink', 'stroke-width': 1.5 }, gMoe);
      Kit.svg('path', { d: SHAPES[k], transform: `translate(${SLOT_X + 18} ${y + 30})`, class: `${FILLED[k]}`, 'stroke-width': 1.5 }, gMoe);
      T(SLOT_X + 34, y + 36, `E${k + 1}`, {}, gMoe);
      Kit.svg('line', { x1: ROUTER_X, y1: 172, x2: SLOT_X + SLOT_W, y2: y + 30, class: 'k-pencil', 'stroke-width': 1.3 }, gMoe);
    });
    Kit.svg('rect', { x: 414, y: 34, width: 180, height: 276, rx: 8, class: 'f-none dash k-line', 'stroke-width': 1.5 }, gMoe);
    Kit.svg('rect', { x: ROUTER_X, y: 118, width: 46, height: 108, rx: 6, class: 'f-accent-soft k-accent', 'stroke-width': 1.8 }, gMoe);
    T(0, 0, 'router', { 'text-anchor': 'middle', transform: `translate(${ROUTER_X + 29} 172) rotate(-90)`, class: 't-label' }, gMoe);

    // cluster names, placed beside each cluster in the cluster stage
    NAMES.forEach((n, k) => {
      const top = k < 2;
      T(105 + centres[k][0] * 62, top ? 54 : 308, n, { 'text-anchor': 'middle', class: 't-label', style: 'font-size:17px' }, gNames);
    });
    const gBatch = Kit.svg('g', null, svg);   // meter
    T(BOX_X, 334, 'negatives hardness', {}, gBatch);
    Kit.svg('rect', { x: BOX_X, y: 346, width: 200, height: 16, rx: 4, class: 'f-sheet k-ink', 'stroke-width': 1.5 }, gBatch);
    const capRows = Array.from({ length: 8 }, (_, k) => {
      Kit.svg('circle', { cx: 16, cy: 60 + k * 28 - 6, r: 6, class: 'f-none k-ink', 'stroke-width': 2, 'stroke-dasharray': '3 2.5' }, gBatch);
      return T(30, 60 + k * 28, '', { style: 'font-size:17px' }, gBatch);
    });
    const meterFill = Kit.svg('rect', { x: BOX_X + 1.5, y: 347.5, width: 0, height: 13, rx: 3, class: 'f-accent' }, gBatch);
    const meterTxt = T(BOX_X + 210, 360, '', { class: 't-label' }, gBatch);

    const dots = emb.map((_, i) => Kit.svg('path', { d: SHAPES[0], 'stroke-width': 1.5, class: NEUTRAL }, svg));
    const rings = Array.from({ length: 8 }, () => Kit.svg('circle', { r: 8.5, class: 'f-none k-ink', 'stroke-width': 2, 'stroke-dasharray': '3 2.5' }, svg));
    const tag = T(300, 392, 'trained on all data, normal sampler', { 'text-anchor': 'middle', class: 't-label' });

    // ---- state
    const state = { stage: 1, mode: 'constrained', batchN: 0 };
    const view = { from: 1, to: 1, p: 1 };
    let batch = [], hardness = 0, cancel = null;

    const pickBatch = () => {
      const r = Kit.rng(100 + state.batchN * 7919 + (state.mode === 'random' ? 1 : 0));
      let pool = emb.map((_, i) => i);
      if (state.mode === 'constrained') pool = pool.filter((i) => cl[i] === state.batchN % NC);
      for (let i = pool.length - 1; i > 0; i -= 1) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      batch = pool.slice(0, 8);
      let sum = 0, n = 0;
      for (let a = 0; a < 8; a += 1) for (let b = a + 1; b < 8; b += 1) { sum += cosine(emb[batch[a]], emb[batch[b]]); n += 1; }
      hardness = Math.round(50 * (sum / n + 1));
    };

    const NOTES = {
      0: '64 image-caption pairs, each drawn as one 2-D point.',
      1: 'two-level clustering of image-caption pairs: animals (dogs / cats), vehicles (cars / bikes), food (fruit / dishes), scenes (outdoor / indoor).'
    };
    const readout = Kit.readout(controls);

    const dotStyle = (st) => {
      dots.forEach((d, i) => {
        if (st === 0) { d.setAttribute('d', SHAPES[0]); d.setAttribute('class', NEUTRAL); return; }
        d.setAttribute('d', SHAPES[cl[i]]);
        d.setAttribute('class', sub[i] ? HOLLOW[cl[i]] : FILLED[cl[i]]);
        d.setAttribute('stroke-width', sub[i] ? 2 : 1.5);
      });
    };

    const render = () => {
      const { from, to, p } = view;
      const A = LAYOUT[from], B = LAYOUT[to];
      const xy = emb.map((_, i) => [Kit.lerp(A[i][0], B[i][0], p), Kit.lerp(A[i][1], B[i][1], p)]);
      dots.forEach((d, i) => d.setAttribute('transform', `translate(${xy[i][0].toFixed(1)} ${xy[i][1].toFixed(1)})`));
      rings.forEach((r, k) => {
        const i = batch[k];
        r.setAttribute('cx', xy[i][0].toFixed(1)); r.setAttribute('cy', xy[i][1].toFixed(1));
      });
      const op = (a) => Kit.lerp(a[from], a[to], p);
      gBoxes.setAttribute('opacity', op(VIS.boxes).toFixed(2));
      gLab.setAttribute('opacity', op(VIS.lab).toFixed(2));
      gNames.setAttribute('opacity', op(VIS.names).toFixed(2));
      gMoe.setAttribute('opacity', op(VIS.moe).toFixed(2));
      gLead.setAttribute('opacity', Math.max(0, (op(VIS.moe) - 0.2) / 0.8).toFixed(2));
      const b = op(VIS.batch).toFixed(2);
      gBatch.setAttribute('opacity', b);
      rings.forEach((r) => r.setAttribute('opacity', b));
      tag.setAttribute('opacity', op(VIS.tag).toFixed(2));
    };

    const describe = () => {
      let note = NOTES[state.stage];
      if (state.stage === 2) {
        note = state.mode === 'constrained'
          ? `constrained sampler: all 8 pairs come from one cluster (E${(state.batchN % NC) + 1}, ${NAMES[state.batchN % NC]}). Hardness ${hardness}%.`
          : `random sampler: 8 pairs drawn from all clusters. Hardness ${hardness}%.`;
      }
      if (state.stage === 3) note = 'each expert initialises one MoE slot; the router and slots train on all the data.';
      readout.textContent = note;
      svg.setAttribute('aria-label', `Toy diagram, stage ${state.stage}. ${note}`);
      hData.textContent = state.stage === 2 ? 'batch of 8 pairs' : 'data';
      capRows.forEach((t, k) => { t.textContent = CAPS[cl[batch[k]]][batch[k] % PER]; });
      meterFill.setAttribute('width', (197 * hardness / 100).toFixed(1));
      meterTxt.textContent = `${hardness}%`;
    };

    const go = (to, animate = true) => {
      if (cancel) { cancel(); cancel = null; }
      const from = view.p >= 1 ? view.to : (view.p < 0.5 ? view.from : view.to);
      state.stage = to;
      pickBatch();
      dotStyle(to);
      batchRow.style.display = to === 2 ? 'flex' : 'none';
      describe();
      if (!animate || Kit.reduced || from === to) { Object.assign(view, { from: to, to, p: 1 }); render(); return; }
      Object.assign(view, { from, to, p: 0 });
      cancel = Kit.animate(600, (p) => { view.p = p; render(); }, () => { view.p = 1; render(); });
    };
    const rebatch = () => { pickBatch(); describe(); render(); };

    const segStage = Kit.seg(controls, {
      label: 'Recipe stage', value: 1,
      options: [{ value: 0, label: 'data' }, { value: 1, label: '1 · cluster' }, { value: 2, label: '2 · experts' }, { value: 3, label: '3 · fuse' }],
      onChange: (v) => go(v)
    });
    void segStage;
    const batchRow = Kit.el('div', { class: 'ctl-row', style: 'display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center' }, controls);
    batchRow.style.display = 'none';
    Kit.seg(batchRow, {
      label: 'Batch sampler', value: state.mode,
      options: [{ value: 'constrained', label: 'constrained batch' }, { value: 'random', label: 'random batch' }],
      onChange: (v) => { state.mode = v; rebatch(); }
    });
    const nb = Kit.el('button', { type: 'button', class: 'btn btn-sm', text: 'new batch' }, batchRow);
    nb.addEventListener('click', () => { state.batchN += 1; rebatch(); });
    controls.appendChild(readout);

    dotStyle(1);
    pickBatch();
    describe();
    render();
    batchRow.style.display = 'none';

    return {
      start() {},
      stop() { if (cancel) { cancel(); cancel = null; Object.assign(view, { from: state.stage, to: state.stage, p: 1 }); render(); } }
    };
  });
})();
