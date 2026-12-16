---
name: kinetik
description: Adds scroll and pointer motion to HTML pages with one data attribute per effect (split headlines, stagger, scramble, count-up, SVG draw, magnetic buttons, tilt cards, spotlight, parallax, marquee, scroll progress), six CSS animated backgrounds and twelve ready hero scenes. Use when someone asks for a landing page, hero, portfolio or site section that should feel animated, premium, "award-style" or alive, or asks to add motion, scroll animation or micro-interactions to existing HTML. Dependency-free, works on file://, respects prefers-reduced-motion.
license: MIT
---

# Kinetik

Kinetik is a small motion layer for plain HTML: `assets/kinetik.js` (about 14 KB unminified, no dependencies), `assets/kinetik.css`, and `assets/backgrounds.css`. Each effect is turned on by one attribute, `data-kx="<effect>"`, so the page stays readable HTML and the motion can be removed by deleting attributes.

The goal is motion that helps a reader notice the right thing in the right order. A page where everything moves is worse than a page where nothing does.

## When to use it

Use it for marketing pages, product heroes, portfolios, launch pages and editorial sections that need movement. Skip it for dashboards, forms, documentation and anything a person uses for long sessions: motion there costs attention and gives nothing back.

## Setup

1. Copy the three files from `assets/` next to the page (or into its static folder). Keep the relative paths the page uses.
2. Add to `<head>`:

```html
<link rel="stylesheet" href="kinetik.css">
<link rel="stylesheet" href="backgrounds.css"> <!-- only if a background is used -->
<script src="kinetik.js" defer></script>
```

3. Put `data-kx` attributes on elements. `kinetik.js` initialises itself on `DOMContentLoaded`. For content added later call `Kinetik.init(container)`; to remove every listener and observer call `Kinetik.destroy()`.

In frameworks (React, Vue, Svelte, Astro) load the script once and call `Kinetik.init(ref)` after the component mounts. The attributes are plain DOM, so server-rendered HTML works unchanged.

## Effects

| `data-kx` | What it does | Options (`data-kx-*`) |
| --- | --- | --- |
| `split` | Splits a heading into words (or letters) that rise, blur in or type in when it scrolls into view | `mode` = `rise` (default), `blur`, `chars`; `stagger` ms |
| `stagger` | Reveals the element's direct children one after another | `stagger` ms (default 80) |
| `scramble` | Decodes the text from random glyphs | `duration` ms; `hover` replays it on pointer enter |
| `count` | Counts the first number in the text up from zero, keeping prefix, suffix, separators and decimals | `duration` ms |
| `draw` | Draws the strokes of an inline SVG | `stagger` ms between paths |
| `magnetic` | Pulls a button toward the pointer (fine pointers only) | `strength` 0–1 (default 0.35) |
| `tilt` | 3D tilt with a moving glare | `max` degrees (default 10) |
| `spotlight` | A soft light that follows the pointer inside a card | — |
| `parallax` | Moves an element at a different speed while scrolling | `speed` (default 0.2, negative moves the other way) |
| `marquee` | Endless ticker from the first child; speeds up with scroll velocity | `speed` px/s (default 60), `direction` = `left` or `right`, `copies` (default 2) |
| `progress` | Exposes page scroll as `--kx-p` (0–1), for a reading bar | — |

Exact markup for each effect, CSS variables you can style, and gotchas are in `references/effects.md`. Read it before using `draw`, `marquee`, `tilt` or `spotlight`, which need specific markup.

## Backgrounds

Add `class="kx-bg kx-bg--<name>"` to a section: `aurora`, `mesh`, `orbit`, `horizon`, `grid`, `spotlight`. They are pure CSS, sit behind the content (`isolation: isolate`, pseudo-elements at `z-index: -1`) and stop animating under reduced motion. Check text contrast on top of them: the brightest point of the background is what the text must survive.

## Scenes

`scenes/` holds twelve single-file hero compositions with fictional brands: `atlas-studio`, `blue-distance`, `finch-capital`, `marble-index`, `northstar-intel`, `object-study`, `orbit-commerce`, `quiet-form`, `real-time-form`, `stellar-systems`, `tempo-works`, `terracotta-table`. Use one as a starting layout when the request matches its mood, then replace brand name, copy, colours and imagery with the user's. Never ship a scene with its fictional brand or its placeholder numbers (for example `$48,590` or `+148.6%`) presented as real.

## Choosing motion

Pick by what the reader should notice, not by what looks impressive:

1. One `split` headline per screen, usually the hero. Two split headlines next to each other compete.
2. `stagger` for lists and grids of comparable items (features, logos, cards).
3. `count` only for a number the user actually supplied. If the user has no real figure, leave the number out rather than inventing one.
4. `magnetic` on one or two primary calls to action, not on every link.
5. `tilt` and `spotlight` on cards a person is meant to explore; not both on a card that also holds dense text.
6. `parallax` on decoration only. Text that moves at a different speed from the scroll is harder to read.
7. `marquee` for logos or short phrases. Make the content still meaningful when it is static (reduced motion stops it).

## Rules that keep it working

- **Readable without JavaScript.** Content is only hidden under `html.kx-js`, which the script sets. If the script fails, every heading and card is visible. Do not add CSS that hides `[data-kx]` elements by default.
- **Reduced motion.** When the system asks for reduced motion (now, or later while the page is open) every reveal jumps to its final state and ambient loops stop. Do not override this with `!important` animations of your own.
- **Accessibility.** Split, scramble, count and marquee text is copied into a visually hidden `<kx-sr>` twin and the animated pieces are `aria-hidden`, so screen readers hear the real text once. Do not add `aria-label` to a `span`, `div` or `p`: ARIA 1.2 forbids it and readers ignore it. Every marquee gets a pause button; if the page has its own pause control, mark it `data-kx-pause` and set `data-kx-controls="off"` on the marquee. Pages with looping CSS backgrounds should offer a `data-kx-pause` button too. Keep real headings as `h1`–`h3`; do not split a link's text.
- **Host CSS.** Split creates `<kx-w>` and `<kx-u>` custom elements, not `span`s, so rules like `h1 span { display:block }` in the page cannot break the line layout.
- **Performance.** One `IntersectionObserver` for all reveals and one `requestAnimationFrame` loop for scroll effects, started only if a scroll effect exists. Animate `transform` and `opacity`; avoid adding `filter: blur` to large areas yourself.
- **No made-up proof.** Do not add testimonials, client logos, award badges, user counts or statistics the user did not give you.

## Checking the result

Before calling a page done, look at it, do not only read the code:

1. Open it at desktop width (1440×900) and phone width (375×812) and scroll from top to bottom. Every heading and card must end up visible, and the page must not scroll sideways.
2. Turn on reduced motion (browser devtools, rendering panel, `prefers-reduced-motion: reduce`) and reload: everything must be in its final position immediately.
3. Disable JavaScript and reload: all text must still be visible.
4. Watch the console for errors.

The repository ships `tests/smoke.mjs`, a Playwright script that runs these checks: `node tests/smoke.mjs your-page.html` (with no argument it tests the bundled gallery and scenes).
