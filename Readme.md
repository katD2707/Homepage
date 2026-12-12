# Nguyen Cong Dat · Personal Homepage

A zero-build research homepage: one HTML file, one stylesheet, and a few small
vanilla JavaScript files. No dependencies and no build step. It deploys straight
to GitHub Pages.

## Local preview

Open `index.html` directly, or serve the folder:

```bash
python -m http.server 8000
```

## Design

The page is laid out like a set of assembly instructions, a style borrowed from
[gitmanual](https://gitmanual.com): cool grey paper, white sheets with 1.5px ink
outlines, hard offset shadows, one orange accent, numbered steps and spec tables.
Each paper is a "manual" with the same parts: a one-line takeaway, the problem,
the fix in three steps, a result table quoting the paper's own numbers, and an
interactive figure that uses the paper's own kind of data (text, images or time
series).

Tokens live in `:root` at the top of `style.css`, with a dark override under
`:root[data-theme="dark"]` and a matching `prefers-color-scheme` block.

| Token | Use |
| --- | --- |
| `--paper`, `--sheet`, `--sheet-2` | page, cards, figure stage |
| `--ink`, `--pencil`, `--faint` | text and outlines |
| `--edge`, `--shadow` | outline and hard-shadow colour (they differ in dark mode) |
| `--accent`, `--accent-ink` | the orange; `--accent-ink` is the AA-safe text version |
| `--sky`, `--steel` | secondary series, neutral |
| `--ok`, `--warn`, `--bad` | verdicts only (accepted, under review, wrong) |
| `--display`, `--sans`, `--mono` | Bricolage Grotesque / Geist / Geist Mono |

## Interactive figures

```
demos/kit.js           shared helpers: SVG builder, seeded RNG, slider, toggle, tween
demos/trajectory.js    Fig. 1, the whole research thread on one toy sampler
demos/fastdiss.js      Fig. 2, few-step decoding with and without the fix
demos/sbdc.js          Fig. 3, discriminator guidance on two moons with flipped labels
demos/scenariodiff.js  Fig. 4, anchor bands bending a forecast fan
demos/denoising.js     Fig. 5, the terminal-step drift and the label-free stop point
demos/clipfmoe.js      Fig. 6, clustering, cluster experts, fused MoE
demos/overthinking.js  Fig. 7, per-input stopping for recurrent nets
```

Each file calls `Demos.define(name, factory)`. `script.js` finds every
`<figure data-demo="name">`, builds it the first time it comes near the
viewport, and pauses it when it leaves. Before JavaScript runs, each figure shows
a short text description, so the page reads fine without scripts.

All figures are toys computed from closed-form formulas with seeded randomness.
They illustrate the method; they never reproduce paper results. Real numbers
only appear in the spec tables, quoted from the papers.

Rules for a new figure: colours through the `k-*` / `f-*` classes (never hex),
one short animation per interaction, nothing animating offscreen, a jump to the
end state under `prefers-reduced-motion`, an `aria-label` on the SVG that
describes the current state, and legible labels at 360px wide.

## Updating content

- **CV**: replace `assets/Nguyen-Cong-Dat-CV.pdf`.
- **A paper**: copy one `<article class="manual">` block. The sticker is green for
  accepted (`.sticker`) and amber for under review (`.sticker-warn`).
- **Preprints**: `<li>` entries in `.minor-list`.
- **News**: `<li>` entries in `.log`.
