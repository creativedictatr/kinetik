<h1 align="center">Kinetik</h1>

<p align="center"><strong>Motion that earns the scroll.</strong><br>
Scroll reveals, pointer effects, tickers and animated backgrounds for any website.<br>
One HTML attribute each. Nothing to build, no dependencies, free under the MIT license.</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="plugins/kinetik/skills/kinetik/references/effects.md">Effect reference</a> ·
  <a href="#use-it-with-claude">Use it with Claude</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center"><picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/gallery.png">
  <img src="media/demo.webp" alt="The gallery page: a headline sharpens word by word, cards rise one after another, a number counts up, a card tilts, backgrounds drift, scenes follow" width="720">
</picture></p>

## Quick start

1. [Download the repository](https://github.com/creativedictatr/kinetik/archive/refs/heads/main.zip) and copy the files you need from `plugins/kinetik/skills/kinetik/assets/` next to your page.
2. Load them in `<head>`.
3. Put `data-kx` on the elements that should move.

```html
<link rel="stylesheet" href="kinetik.css">
<link rel="stylesheet" href="backgrounds.css"> <!-- only for the animated backgrounds -->
<script src="kinetik.js" defer></script>
```

```html
<h1 data-kx="split">Motion that earns the scroll.</h1>
<ul data-kx="stagger"><li>…</li><li>…</li></ul>
<strong data-kx="count">1,250+</strong>
<a data-kx="magnetic" href="#start">Start</a>
<section class="kx-bg kx-bg--aurora" style="color:#fff">…</section>
```

To see everything move, open `index.html` from the download in your browser. It needs no server.

On a slow connection the text is there before the script, so a headline can be seen, vanish and come back with its effect. A [short snippet](plugins/kinetik/skills/kinetik/references/effects.md#slow-connections) for the `<head>` prevents that.

## What is inside

| | |
| --- | --- |
| **11 effects** | `split`, `stagger`, `scramble`, `count`, `draw`, `magnetic`, `tilt`, `spotlight`, `parallax`, `marquee`, `progress` |
| **6 backgrounds** | `aurora`, `mesh`, `orbit`, `horizon`, `grid`, `spotlight`, in plain CSS |
| **3 shapes** | `kx-blob`, `kx-orbit`, `kx-eq`: a soft blob, a glowing ring and level meters, for decoration |
| **12 scenes** | Finished first screens for made-up brands, one HTML file each: studio, live music, infrastructure, finance, travel, data, shop, wellness, architecture, product, restaurant, portfolio |
| **1 skill** | Tells Claude which effect fits which job, how to put it in and how to check the page |

| File | Size | With gzip |
| --- | --- | --- |
| `kinetik.js` | 57 KB | 18 KB |
| `kinetik.css` | 8.6 KB | 3.0 KB |
| `backgrounds.css` | 4.2 KB | 1.6 KB |

## What you can rely on

Each line is checked by a test in [`tests/`](tests).

- **Nothing disappears.** Content is hidden only while the script waits to reveal it. Without JavaScript, when the script fails, and on paper, everything is there, with the final numbers.
- **Reduced motion is respected**, also when a visitor turns it on while the page is open. Reveals jump to the end and loops stand still.
- **Loops can be stopped.** Every ticker brings a pause button, and any button with `data-kx-pause` stops all endless motion on the page.
- **Screen readers hear the text once**, as you wrote it: a counter as its final number, a ticker as one list.
- **Your page gets its markup back.** The pieces an effect needs exist only while it runs. `Kinetik.destroy()` leaves the HTML as it was.
- **The text in the scenes and the gallery has enough contrast** (WCAG AA), measured on the finished picture on desktop and phone. So has white text on every background except `horizon`, from 375 to 2560 px wide.
- **Nothing is loaded from elsewhere**, and the effects work under a strict content security policy.
- **The examples work.** A test runs every example of this page and of the reference as it is printed.

The tests run in Chromium, Firefox and WebKit, the engine of Safari, for every change. The contrast is measured in Chromium. Real phones are not part of it.

## Use it with Claude

With the skill installed, ask for what you want:

- "Build a landing page for my ceramics studio with a calm, editorial feel. Use Kinetik."
- "Add Kinetik to `index.html`: a split headline, feature cards that enter one by one, a magnetic sign-up button."
- "Start from the Tempo Works scene and turn it into a page for my band's spring tour."

### Claude Code

```
/plugin marketplace add creativedictatr/kinetik
/plugin install kinetik@kinetik
```

### Claude app and claude.ai

Works on every plan, with code execution switched on in **Settings → Capabilities**.

1. Get `kinetik-skill.zip` from the [releases](https://github.com/creativedictatr/kinetik/releases). No release there yet? Download the repository and compress the folder `plugins/kinetik/skills/kinetik` yourself, or run `npm run pack`.
2. Click **Plugins** in the sidebar, then **Add → Upload plugin**, and choose the ZIP file.
   If your sidebar still says **Customize**: **Customize → Skills → + → Create skill → Upload a skill**.

### By hand

Copy the folder `plugins/kinetik/skills/kinetik` to `~/.claude/skills/kinetik` for all your projects, or to `.claude/skills/kinetik` in one project.

## React, Vue and other frameworks

Load the script with `data-kx-manual`, so that it waits for you, and start it when a component is on the page:

```jsx
useEffect(() => {
  const root = ref.current;
  Kinetik.init(root);
  return () => Kinetik.destroy(root);
}, []);
```

More about this, about text that changes and about server rendering: [effect reference](plugins/kinetik/skills/kinetik/references/effects.md#frameworks).

Kinetik is not on npm.

## Work on it

```bash
npm install
npx playwright install chromium
npm test
```

[CONTRIBUTING.md](CONTRIBUTING.md) says what each test does. `npm test -- path/to/your-page.html` checks a page of your own: does everything appear, on desktop, on a phone, with reduced motion and without JavaScript, and can every loop be stopped? Security problems: see [SECURITY.md](SECURITY.md).

## Notes

- The brands, people and numbers in the scenes and the gallery are made up. Replace them before you publish.
- All effects, backgrounds and scenes were written for this project.

## License

[MIT](LICENSE). You may use Kinetik in client work, change it and ship it.
