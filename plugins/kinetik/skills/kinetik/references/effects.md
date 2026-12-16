# Kinetik effect reference

Markup, options and styling hooks for every `data-kx` effect. Options are read once, when `Kinetik.init()` first sees the element.

Global CSS variables (set on `:root` or any ancestor):

- `--kx-dur` reveal duration, default `900ms`.
- `--kx-ease` reveal easing, default `cubic-bezier(.22, 1, .36, 1)`.

Every reveal effect (`split`, `stagger`, `scramble`, `count`, `draw`) gets the class `kx-in` when it scrolls into view and is never hidden again. An element counts as seen when 15% of it, or a quarter of the viewport's height of it, is on screen, so very tall grids on phones still reveal.

## split

```html
<h1 data-kx="split">Motion that <em>earns</em> the scroll.</h1>
<h2 data-kx="split" data-kx-mode="blur" data-kx-stagger="80">Focus, word by word.</h2>
<p class="logo" data-kx="split" data-kx-mode="chars">KINETIK</p>
```

- Modes: `rise` (words slide up out of a mask), `blur` (words sharpen in), `chars` (letters rise one by one; best for one or two short words).
- Inline markup inside the heading (`em`, `strong`, `br`) is preserved. Do not put a link inside a split heading: its words would be `aria-hidden` and the link would lose its accessible name. Keep links outside.
- The full text goes into a visually hidden `<kx-sr>` twin; the generated `<kx-w>`/`<kx-u>` pieces are `aria-hidden`. A host `aria-label` on a heading is kept and no twin is added.
- After the last word lands the class `kx-done` is added and the mask is lifted, so `text-shadow` and descenders are not clipped.
- Do not split very long paragraphs: one heading or one short line per element.

## stagger

```html
<ul data-kx="stagger" data-kx-stagger="70">
  <li>…</li><li>…</li><li>…</li>
</ul>
```

Direct children fade and rise in order. Works for grids of any length; the delay grows with the child index, so keep lists under about 12 items or lower the stagger.

## scramble

```html
<span data-kx="scramble" data-kx-duration="900">A free motion skill</span>
<a href="#" data-kx="scramble" data-kx-hover>Decode on hover</a>
```

Text decodes from random glyphs on reveal; with `data-kx-hover` it replays on pointer enter. Uses tabular figures so the width stays stable. Best for short labels, eyebrows and codes, not sentences.

## count

```html
<strong data-kx="count" data-kx-duration="1400">+148.6%</strong>
<span data-kx="count">$12,400</span>
```

Counts the first number in the text up from zero and keeps the prefix, suffix, thousands separators and decimals. Only use figures the user supplied.

## draw

```html
<svg data-kx="draw" data-kx-stagger="150" viewBox="0 0 200 60" fill="none" stroke="currentColor" stroke-width="2">
  <polyline points="0,50 40,30 80,40 120,10 200,20"/>
</svg>
```

Every `path`, `line`, `polyline`, `polygon`, `circle`, `rect` and `ellipse` inside is drawn as a stroke. The shapes need a visible `stroke` and usually `fill="none"`.

## magnetic

```html
<a class="button" href="#install" data-kx="magnetic" data-kx-strength="0.3">Install</a>
```

The element moves toward the pointer and springs back on leave. It only runs for fine pointers (mouse, trackpad), not touch. It writes `--kx-mx`/`--kx-my`; the transform is applied by `kinetik.css`.

## tilt

```html
<article class="card" data-kx="tilt" data-kx-max="8">…</article>
```

3D rotation toward the pointer with a glare drawn by `::after` at `--kx-gx`/`--kx-gy`. The element must not use its own `::after`, and needs a `border-radius` if the glare should follow rounded corners. While the pointer is over it the class `kx-tilting` is present.

## spotlight

```html
<article class="card" data-kx="spotlight" style="--kx-spot: rgba(200,255,100,.16); --kx-spot-size: 420px">…</article>
```

A radial light follows the pointer, drawn by `::before` behind the content (`z-index: -1` inside an isolated stacking context). The card needs a background of its own for the light to show on. Class `kx-lit` is present while lit.

## parallax

```html
<img class="decor" src="shape.svg" alt="" data-kx="parallax" data-kx-speed="-0.15">
```

Translates the element by `scroll offset × speed`. Positive values move it slower than the page, negative faster. Use for decoration, not text.

## marquee

```html
<div class="ticker" data-kx="marquee" data-kx-speed="50" data-kx-direction="left">
  <p>Split · Stagger · Scramble · Count · Draw · </p>
</div>
```

The first child is the track; it is cloned (`data-kx-copies`, default 2) and the clones are `aria-hidden`. The track and clones are `aria-hidden`; a `<kx-sr>` twin reads the items once as a list. It pauses on hover and focus, and a pause button is added (`data-kx-controls="off"` removes it when the page has its own `data-kx-pause` control). Scrolling the page speeds it up briefly. Make the track at least as wide as the container, or raise `copies`.

## progress

```html
<div class="bar" data-kx="progress"></div>
<style>.bar { position: fixed; inset: 0 0 auto; height: 3px; background: #c8ff5a; transform-origin: left; transform: scaleX(var(--kx-p, 0)); }</style>
```

Writes page scroll progress (0 to 1) to `--kx-p` on the element. Style it however you like.

## Ambient shapes

`kinetik.css` also includes three decorative shapes that loop gently and stop under reduced motion:

- `.kx-blob` a morphing conic-gradient blob (set a width).
- `.kx-orbit` a glowing ring (set a width).
- `.kx-eq` an equaliser: a flex row of `<span style="--h:60%; --i:3">` bars.

## Backgrounds

`backgrounds.css`: `<section class="kx-bg kx-bg--aurora">`, with `aurora`, `mesh`, `orbit`, `horizon`, `grid`, `spotlight`. The section becomes `position: relative; isolation: isolate; overflow: hidden`, and the layers sit behind its content.

## JavaScript API

```js
Kinetik.init(rootElement)   // set up data-kx elements inside root (default: document); safe to call again
Kinetik.reveal(element)     // force a reveal effect to its final state now
Kinetik.destroy()           // remove observers, listeners and the animation loop
Kinetik.pause()             // stops marquees and every CSS animation on the page (loaders too); Kinetik.play() resumes
Kinetik.version             // "1.1.0"
```
