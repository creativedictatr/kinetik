<h1 align="center">Kinetik</h1>

<p align="center"><strong>Motion that earns the scroll.</strong><br>
A free Claude skill that adds scroll reveals, pointer effects and animated backgrounds to any HTML page, one attribute at a time.</p>

<p align="center">
  <a href="https://creativedictatr.github.io/kinetik/">Live gallery</a> ·
  <a href="#install">Install</a> ·
  <a href="plugins/kinetik/skills/kinetik/references/effects.md">Effect reference</a>
</p>

<p align="center"><img src="media/demo.gif" alt="Kinetik gallery: split headline, effect cards, animated backgrounds and scene previews" width="720"></p>

## What's inside

- **11 effects, one attribute each.** `split` (rise, blur or letter-by-letter headlines), `stagger`, `scramble`, `count`, `draw`, `magnetic`, `tilt`, `spotlight`, `parallax`, `marquee`, `progress`.
- **6 animated backgrounds** in pure CSS: aurora, mesh, orbit, horizon, grid, spotlight.
- **12 hero scenes** with fictional brands, ready to rebrand: creative studio, live music, infrastructure, fintech, travel, data, product, e-commerce, wellness, architecture, restaurant and portfolio.
- **A skill file** that tells Claude which effect fits which job, how to wire it in, and how to check the page before calling it done.

```html
<h1 data-kx="split">Motion that earns the scroll.</h1>
<ul data-kx="stagger">…</ul>
<strong data-kx="count">+148.6%</strong>
<a class="button" data-kx="magnetic" href="#">Start</a>
<section class="kx-bg kx-bg--aurora">…</section>
```

## Why it is different

| | |
| --- | --- |
| **No dependencies** | `kinetik.js` is about 5.5 KB gzipped (17 KB raw). No GSAP, no framework, no build step. Works from `file://`. |
| **Readable without JavaScript** | Content is only hidden while the script runs. If it fails, every heading is still on the page. |
| **Reduced motion, live** | Turn on reduced motion and every reveal jumps to its final state, even on a page that is already open. |
| **Screen-reader text, tested** | Split, scrambled and counting text is read once, as written, from a hidden twin. A counter is heard as its final number, never "0". A ticker is read as a list, once. |
| **A pause button on every ticker** | Marquees pause on hover, on focus and from a built-in button (WCAG 2.2.2). `Kinetik.pause()` or any `data-kx-pause` button also stops the CSS backgrounds. |
| **One observer, one loop** | A single `IntersectionObserver` for all reveals and one `requestAnimationFrame` loop for scroll effects. |
| **Tested** | A Playwright smoke test opens every page at desktop and phone size, with reduced motion and with JavaScript off. |

## Install

### Claude Code (plugin)

```
/plugin marketplace add creativedictatr/kinetik
/plugin install kinetik@kinetik
```

### Claude.ai (Pro, Max, Team, Enterprise)

1. Download `kinetik-skill.zip` from the [latest release](https://github.com/creativedictatr/kinetik/releases/latest).
2. In Claude.ai open **Settings → Capabilities → Skills** and upload the zip.

### Manual

Copy `plugins/kinetik/skills/kinetik` to `~/.claude/skills/kinetik` (personal) or `.claude/skills/kinetik` (one project).

### Without Claude

The assets are plain files. Copy `kinetik.js`, `kinetik.css` and, if you use a background, `backgrounds.css` from `plugins/kinetik/skills/kinetik/assets/`:

```html
<link rel="stylesheet" href="kinetik.css">
<script src="kinetik.js" defer></script>
```

## Try it

Once the skill is installed, ask Claude:

- "Build a landing page for my ceramics studio with a calm, editorial feel. Use Kinetik."
- "Add Kinetik motion to `index.html`: a split hero headline, staggered feature cards and a magnetic sign-up button."
- "Start from the Tempo Works scene and turn it into a page for my band's spring tour."
- "Give this portfolio an aurora background and make the project cards tilt."

## Run the tests

```bash
npm install
npx playwright install chromium
npm test
```

`npm test` checks the gallery and every scene (or the pages you pass: `npm test -- path/to/page.html`) for: reveals that never finish, invisible text, console errors, sideways scrolling on a phone, reduced motion, no-JavaScript readability, what a screen reader hears from each text effect, and whether every marquee really stops when paused. `npm run pack` builds `dist/kinetik-skill.zip`.

## Notes

- Brands, people and numbers in the scenes are fictional placeholders. Replace them before you publish, and do not present placeholder figures as real.
- All effects, scenes and backgrounds were written for this project. No third-party prompts, templates or code are included.

## License

MIT. See [LICENSE](LICENSE).
