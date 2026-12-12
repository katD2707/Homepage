/* ==========================================================================
   Ambient diffusion sky
   A page-wide toy sampler drawn as a night sky. Every star has a clean
   position x0 and a noise position n, and is pulled toward the DDIM-style
   interpolation
       x_t = sqrt(abar_t) * x0 + sqrt(1 - abar_t) * n
   Clean data is four constellations (Big Dipper, Cassiopeia, Orion,
   Southern Cross) plus a fixed field of background stars. Moving the pointer
   runs the forward process (t rises, the sky scatters); resting runs the
   reverse process (t falls, the constellations re-form around the pointer).
   Constellation lines only appear once t is low, the way structure settles
   late in a real sampling run. With no pointer (touch, or before the first
   move) it loops on its own in an empty patch of the page.
   ========================================================================== */

(() => {
  const canvas = document.querySelector('[data-ambient]');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Star charts, x right / y down, roughly in [-0.5, 0.5].
  const SKY = [
    { name: 'Big Dipper',
      pts: [[-0.5, -0.06], [-0.3, -0.13], [-0.12, -0.07], [0.04, 0.01], [0.06, 0.3], [0.42, 0.34], [0.46, 0.02]],
      edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]] },
    { name: 'Cassiopeia',
      pts: [[-0.5, -0.16], [-0.24, 0.24], [0, -0.02], [0.24, 0.3], [0.5, -0.12]],
      edges: [[0, 1], [1, 2], [2, 3], [3, 4]] },
    { name: 'Orion',
      pts: [[-0.27, -0.42], [0.27, -0.36], [-0.1, 0.0], [0.0, 0.04], [0.1, 0.08], [-0.24, 0.46], [0.29, 0.42], [0.0, -0.54]],
      edges: [[0, 7], [7, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6]] },
    { name: 'Southern Cross',
      pts: [[0.02, -0.5], [-0.02, 0.5], [-0.36, -0.02], [0.32, -0.1], [0.15, 0.2]],
      edges: [[0, 1], [2, 3]] },
  ];
  const SLOTS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

  let W = 0, H = 0, dpr = 1, small = false;
  let stars = [];
  let colors = {};
  let t = 0.9;                 // diffusion time, 1 = pure noise
  let raf = 0, running = false, lastNow = 0;
  let spread = 1;

  const anchor = { x: 0, y: 0, tx: 0, ty: 0 };
  const pointer = { x: 0, y: 0, last: -1e9, speed: 0, inside: false, used: false };
  let scrollKick = 0, lastScroll = window.scrollY;
  let autoClock = 0;

  const gauss = () => {
    const u = Math.max(1e-9, Math.random()), v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (e0, e1, x) => { const k = clamp((x - e0) / (e1 - e0), 0, 1); return k * k * (3 - 2 * k); };
  const abar = (tt) => Math.cos((tt * Math.PI) / 2) ** 2;   // cosine schedule

  const readColors = () => {
    const cs = getComputedStyle(root);
    const v = (name, fb) => (cs.getPropertyValue(name).trim() || fb);
    const dark = root.dataset.theme ? root.dataset.theme === 'dark'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
    colors = {
      dark,
      star: v('--ink', '#15161a'),
      field: v('--pencil', '#5c616d'),
      line: v('--accent', '#ff6b2c'),
      pencil: v('--pencil', '#5c616d'),
      track: v('--steel-soft', '#dde2ec'),
    };
  };

  const noisePoint = () => ({
    x: W / 2 + clamp(gauss(), -2.4, 2.4) * W * 0.36,
    y: H / 2 + clamp(gauss(), -2.4, 2.4) * H * 0.38,
  });

  const build = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    small = W < 760;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    stars = [];
    SKY.forEach((con, c) => con.pts.forEach((pt, k) => {
      const nz = noisePoint();
      stars.push({ c, k, nx: nz.x, ny: nz.y, x: nz.x, y: nz.y, vx: 0, vy: 0,
        r: (small ? 1.7 : 2.1) + Math.random() * 1.1, ph: Math.random() * 6.28, tw: 1.2 + Math.random() * 1.6 });
    }));
    const field = small ? 56 : Math.round(clamp(W / 11, 90, 170));
    for (let i = 0; i < field; i += 1) {
      const nz = noisePoint();
      stars.push({ c: -1, hx: Math.random() * W, hy: Math.random() * H, nx: nz.x, ny: nz.y, x: nz.x, y: nz.y, vx: 0, vy: 0,
        r: 0.6 + Math.random() * 1.1, ph: Math.random() * 6.28, tw: 0.8 + Math.random() * 2.2 });
    }
    if (!pointer.inside) setAutoAnchor();
    anchor.x = anchor.tx; anchor.y = anchor.ty;
  };

  // Without a pointer, park the constellations where the paper is empty:
  // next to the name in the hero, else in a wide side margin.
  const setAutoAnchor = () => {
    spread = 1;
    const h1 = document.querySelector('.hero h1');
    const card = document.querySelector('.spec-card');
    if (h1 && card && !small) {
      const range = document.createRange();
      range.selectNodeContents(h1);
      const tr = range.getBoundingClientRect();
      const cr = card.getBoundingClientRect();
      const gap = cr.left - tr.right;
      // Fit the 2x2 star chart (readout above, names below) between the top bar
      // and the lead paragraph, to the right of the name.
      const bar = document.querySelector('.topbar');
      const lead = document.querySelector('.hero .lead');
      const top = (bar ? bar.getBoundingClientRect().bottom : 64) + 6;
      const bottom = lead ? lead.getBoundingClientRect().top - 4 : tr.bottom + 40;
      const fit = Math.min(1, (gap - 20) / 253, (bottom - top - 36) / 231);
      if (fit > 0.5 && tr.top > 40 && bottom < H) {
        spread = fit;
        const size = 96 * fit;
        anchor.tx = (tr.right + cr.left) / 2;
        anchor.ty = top + 32 + size * 0.62 + size * 0.55;
        return;
      }
    }
    const wrap = document.querySelector('.hero .wrap');
    const margin = wrap ? (W - wrap.getBoundingClientRect().right) : 0;
    if (margin > 230) { anchor.tx = W - margin / 2; anchor.ty = H * 0.55; spread = Math.min(1, (margin - 40) / 230); return; }
    anchor.tx = small ? W * 0.5 : W * 0.74;
    anchor.ty = small ? H * 0.7 : H * 0.42;
  };

  const resampleNoise = (share) => {
    for (const s of stars) {
      if (Math.random() < share) { const nz = noisePoint(); s.nx = nz.x; s.ny = nz.y; }
    }
  };

  // Clean position x0 of a star.
  const layout = () => {
    const size = (small ? 62 : 96) * spread;
    return { size, gx: size * 0.82, gy: size * 0.62,
      ax: clamp(anchor.x, 100, W - 100), ay: clamp(anchor.y, 90, H - 90) };
  };
  const cleanOf = (s, L) => {
    if (s.c < 0) return [s.hx, s.hy];
    const pt = SKY[s.c].pts[s.k], slot = SLOTS[s.c];
    return [L.ax + slot[0] * L.gx + pt[0] * L.size, L.ay + slot[1] * L.gy + pt[1] * L.size * 0.85];
  };

  /* ── input ─────────────────────────────────────────────────────────── */

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const now = performance.now();
    const dt = Math.max(8, now - pointer.last);
    const d = Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y);
    pointer.speed = pointer.inside ? d / dt : 0;
    pointer.x = e.clientX; pointer.y = e.clientY;
    pointer.last = now; pointer.inside = true; pointer.used = true;
    anchor.tx = e.clientX; anchor.ty = e.clientY; spread = 1;
  }, { passive: true });

  const leave = () => { pointer.inside = false; pointer.speed = 0; setAutoAnchor(); autoClock = 0; };
  document.documentElement.addEventListener('pointerleave', leave);
  window.addEventListener('blur', leave);

  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    scrollKick = Math.min(1, scrollKick + Math.abs(y - lastScroll) / 900);
    lastScroll = y;
    if (!pointer.inside) setAutoAnchor();
  }, { passive: true });

  /* ── simulation ────────────────────────────────────────────────────── */

  // Autonomous loop: hold noise, denoise, hold clean, re-noise.
  const AUTO = [['hold', 1.6, 1], ['reverse', 3.4, null], ['hold', 3.2, 0], ['forward', 1.8, null]];
  const AUTO_LEN = AUTO.reduce((s, a) => s + a[1], 0);
  let autoPhase = 'reverse';

  const stepTime = (dt, now) => {
    const resting = now - pointer.last > 220;
    let phase;
    if (pointer.inside) {
      if (!resting) {
        t = Math.min(1, t + dt * (0.35 + Math.min(pointer.speed, 3) * 1.1));
        phase = 'forward';
      } else {
        t = Math.max(0, t - dt / 2.2);
        phase = t > 0.001 ? 'reverse' : 'sample';
      }
    } else {
      autoClock = (autoClock + dt) % AUTO_LEN;
      let acc = 0, seg = AUTO[0];
      for (const a of AUTO) { if (autoClock < acc + a[1]) { seg = a; break; } acc += a[1]; }
      const k = (autoClock - acc) / seg[1];
      if (seg[0] === 'hold') { t += (seg[2] - t) * Math.min(1, dt * 4); phase = seg[2] ? 'noise' : 'sample'; }
      else if (seg[0] === 'reverse') { t = Math.min(t, 1 - k); phase = 'reverse'; }
      else { t = Math.max(t, k); phase = 'forward'; }
      if (seg[0] !== autoPhase && seg[0] === 'reverse') resampleNoise(1);
      autoPhase = seg[0];
    }
    if (scrollKick > 0.001) {
      t = Math.min(1, t + scrollKick * 0.5);
      scrollKick *= Math.pow(0.02, dt);
      phase = 'forward';
    }
    // Fresh noise while it sits at high t, so every reverse run is a new sample.
    if (t > 0.92) resampleNoise(dt * 0.6);
    return phase;
  };

  const drawStar = (x, y, r, alpha, color, sparkle) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (sparkle > 0.02) {
      const L = r * (2.2 + 1.6 * sparkle);
      ctx.globalAlpha = alpha * 0.55 * sparkle;
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x - L, y); ctx.lineTo(x + L, y);
      ctx.moveTo(x, y - L); ctx.lineTo(x, y + L);
      ctx.stroke();
    }
  };

  const frame = (now) => {
    const dt = Math.min(0.05, (now - (lastNow || now)) / 1000);
    lastNow = now;
    const phase = stepTime(dt, now);

    anchor.x += (anchor.tx - anchor.x) * Math.min(1, dt * 6);
    anchor.y += (anchor.ty - anchor.y) * Math.min(1, dt * 6);

    const a = abar(t), sa = Math.sqrt(a), sn = Math.sqrt(1 - a);
    const reveal = 1 - smooth(0.2, 0.6, t);           // structure settles late in the run
    const jitter = sn * (small ? 0.9 : 1.3);
    const L = layout();
    const dim = pointer.inside || small ? 0.6 : 1;     // quieter when it sits under text
    const starA = (colors.dark ? 0.85 : 0.55) * dim;
    const fieldA = colors.dark ? 0.42 : 0.2;

    ctx.clearRect(0, 0, W, H);

    // Spring toward x_t, integrated in fixed 1/60 s steps so speed does not depend on frame rate.
    const steps = Math.max(1, Math.round(dt * 60));
    for (const s of stars) {
      s.ph += dt * s.tw;
      const [cx, cy] = cleanOf(s, L);
      s.cx = cx; s.cy = cy;
      const tx = sa * cx + sn * s.nx;
      const ty = sa * cy + sn * s.ny;
      for (let i = 0; i < steps; i += 1) {
        s.vx += (tx - s.x) * 0.045 + gauss() * jitter * 0.35;
        s.vy += (ty - s.y) * 0.045 + gauss() * jitter * 0.35;
        s.vx *= 0.8; s.vy *= 0.8;
        s.x += s.vx; s.y += s.vy;
      }
    }

    // Constellation lines, drawn under the stars once the sample has settled.
    if (reveal > 0.01) {
      ctx.strokeStyle = colors.line;
      ctx.lineWidth = 1;
      const lineA = (colors.dark ? 0.5 : 0.42) * reveal * dim;
      let base = 0;
      SKY.forEach((con) => {
        con.edges.forEach(([i, j]) => {
          const p = stars[base + i], q = stars[base + j];
          // A line only shows once both ends are close to where they belong.
          const off = Math.hypot(p.x - p.cx, p.y - p.cy) + Math.hypot(q.x - q.cx, q.y - q.cy);
          const k = clamp(1 - off / (L.size * 0.5), 0, 1);
          if (k <= 0) return;
          ctx.globalAlpha = lineA * k;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
        });
        base += con.pts.length;
      });
    }

    for (const s of stars) {
      const twinkle = 0.72 + 0.28 * Math.sin(s.ph);
      if (s.c < 0) {
        drawStar(s.x, s.y, s.r, fieldA * twinkle, colors.field, 0);
      } else {
        const r = s.r * (0.8 + 0.35 * reveal);
        const alpha = (fieldA + (starA - fieldA) * reveal) * twinkle;
        drawStar(s.x, s.y, r, alpha, reveal > 0.5 ? colors.star : colors.field, reveal * (0.5 + 0.5 * Math.sin(s.ph * 0.7)));
      }
    }

    // Labels and the t readout, only when parked in empty space.
    if (!small && !pointer.inside) {
      ctx.font = '500 10.5px "Geist Mono", ui-monospace, monospace';
      ctx.fillStyle = colors.pencil;
      if (reveal > 0.6) {
        ctx.globalAlpha = (reveal - 0.6) / 0.4 * (colors.dark ? 0.7 : 0.6);
        SKY.forEach((con, c) => {
          const slot = SLOTS[c];
          const lx = L.ax + slot[0] * L.gx - L.size * 0.45;
          const ly = L.ay + slot[1] * L.gy + (slot[1] < 0 ? -L.size * 0.55 : L.size * 0.62);
          ctx.fillText(con.name.toLowerCase(), lx, ly);
        });
      }
      const label = phase === 'forward' ? 'adding noise' : phase === 'reverse' ? 'denoising'
        : phase === 'noise' ? 'pure noise' : 'clean sample';
      const text = `t = ${t.toFixed(2)}  ${label}`;
      const tw = ctx.measureText(text).width;
      const rx = L.ax - (tw + 60) / 2, ry = L.ay - L.gy - L.size * 0.55 - 22;
      ctx.globalAlpha = colors.dark ? 0.75 : 0.7;
      ctx.fillText(text, rx, ry);
      ctx.fillStyle = colors.track; ctx.fillRect(rx + tw + 10, ry - 5, 50, 3);
      ctx.fillStyle = colors.line; ctx.fillRect(rx + tw + 10, ry - 5, 50 * t, 3);
    }
    ctx.globalAlpha = 1;

    if (running) raf = requestAnimationFrame(frame);
  };

  const start = () => {
    if (running || reduceMotion.matches) return;
    running = true; lastNow = 0;
    raf = requestAnimationFrame(frame);
  };
  const stop = () => { running = false; cancelAnimationFrame(raf); };

  const staticFrame = () => {
    // Reduced motion: one still frame of the finished sky.
    t = 0; pointer.inside = false; autoClock = 5.5;   // inside the clean hold
    const L = layout();
    for (const s of stars) { const [cx, cy] = cleanOf(s, L); s.x = cx; s.y = cy; s.vx = 0; s.vy = 0; }
    running = false;
    lastNow = performance.now();
    frame(lastNow);
  };

  readColors();
  build();
  if (reduceMotion.matches) staticFrame(); else start();

  window.addEventListener('resize', () => { build(); if (!running) staticFrame(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop(); else if (!reduceMotion.matches) start();
  });
  reduceMotion.addEventListener('change', () => { if (reduceMotion.matches) { stop(); staticFrame(); } else start(); });

  const recolor = () => { readColors(); if (!running) staticFrame(); };
  if (window.Kit && window.Kit.onTheme) window.Kit.onTheme(recolor);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor);
  new MutationObserver(recolor).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
})();
