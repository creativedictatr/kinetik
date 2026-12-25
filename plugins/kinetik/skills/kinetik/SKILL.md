---
name: kinetik
description: Adds scroll and pointer motion to HTML pages with one data attribute per effect (split headlines, stagger, scramble, count-up, SVG draw, magnetic buttons, tilt cards, spotlight, parallax, marquee, scroll progress), six CSS animated backgrounds and twelve ready hero scenes. Use when someone asks for a landing page, hero, portfolio or site section that should feel animated, premium, "award-style" or alive, or asks to add motion, scroll animation or micro-interactions to existing HTML or a React, Vue, Svelte or Astro site. No dependencies, works on file://, respects prefers-reduced-motion.
license: MIT
---

# Kinetik

Kinetik is a small motion layer for plain HTML. One attribute, `data-kx="<effect>"`, turns an effect on, and deleting the attribute turns it off. The files are `assets/kinetik.js` (36 KB, 12 KB with gzip), `assets/kinetik.css` and, for backgrounds, `assets/backgrounds.css`.

Motion should help a reader notice the right thing in the right order. A page where everything moves is worse than a page where nothing does.

Use it for marketing pages, product heroes, portfolios, launch pages and editorial sections. Leave it out of dashboards, forms, documentation and anything people use for hours: there it costs attention and gives nothing back.

## Set up

1. Copy the files from `assets/` next to the page or into its static folder.
2. Add them to `<head>`:

```html
<link rel="stylesheet" href="kinetik.css">
<link rel="stylesheet" href="backgrounds.css"> <!-- only if a background is used -->
<script src="kinetik.js" defer></script>
```

3. Put `data-kx` on elements. The script starts by itself when the page has loaded. For content that is added later call `Kinetik.init(container)`.

On a slow connection the text appears before the script does, so a headline can be seen, vanish and come back with its effect. Where that matters, add the snippet under "Slow connections" in `references/effects.md`.

In React, Vue, Svelte, Astro or any page rendered on a server: load the script with the attribute `data-kx-manual`, call `Kinetik.init(element)` when the component is on the page and `Kinetik.destroy(element)` when it leaves. Read "Frameworks" in `references/effects.md` first.

## Effects

| `data-kx` | What it does | Options (`data-kx-…`) and defaults |
| --- | --- | --- |
| `split` | A headline appears word by word or letter by letter | `mode` `rise`, `blur` or `chars` (`rise`); `stagger` ms (60, `chars` 22) |
| `stagger` | The direct children enter one after another | `stagger` ms (80) |
| `scramble` | The text decodes from random characters | `duration` ms (900); `hover` repeats it when the pointer enters |
| `count` | The first number in the text counts up from zero | `duration` ms (1400) |
| `draw` | The lines of an inline SVG are drawn | `stagger` ms between lines (120) |
| `magnetic` | A button leans toward the pointer | `strength` 0 to 1 (0.35) |
| `tilt` | A card turns in 3D under the pointer, with a glare | `max` degrees (10) |
| `spotlight` | A soft light follows the pointer inside a card | colour and size as CSS variables |
| `parallax` | An element scrolls slower or faster than the page | `speed` (0.2; negative is faster, 1 is the highest) |
| `marquee` | An endless ticker that speeds up while the page scrolls | `speed` px per second (60); `direction` `left` or `right` (`left`); `controls="off"` |
| `progress` | A bar that shows how far the page is scrolled | none |

- One effect per element. To combine two, nest two elements.
- `magnetic`, `tilt` and `spotlight` need a mouse or trackpad. On touch screens the element simply stands still, so nothing important may depend on them.
- `draw`, `marquee`, `tilt`, `spotlight` and `progress` need certain markup or styles: read `references/effects.md` before you use them. When an effect cannot work, the console says why and the element stays as it is.

## Backgrounds

`class="kx-bg kx-bg--<name>"` on a section: `aurora`, `mesh`, `orbit`, `horizon`, `grid`, `spotlight`. They lie behind the content and set no text colour, so set one: `style="color:#fff"`. White text is readable on all of them except `horizon`; the measured contrasts are in `references/effects.md`.

`kinetik.css` also has three shapes for decoration: `kx-blob`, `kx-orbit` and `kx-eq`. Give them a width and `aria-hidden="true"`; the markup is under "Shapes" in the reference.

Backgrounds and shapes move without end. A page that uses one needs a pause button:

```html
<button type="button" data-kx-pause>Pause motion</button>
```

## Scenes

`scenes/` holds twelve first screens for made-up brands, one file each. Take one when its mood fits, copy it next to `kinetik.css` and `kinetik.js` and correct the two `../assets/` paths.

| File | Subject | Look |
| --- | --- | --- |
| `atlas-studio` | creative studio | dark, a glowing ring around a centred headline |
| `tempo-works` | live music | dark red, level meters behind a centred headline |
| `stellar-systems` | infrastructure | night blue, a planet with a ring |
| `real-time-form` | portfolio | pale blue, orange and teal squares |
| `finch-capital` | finance | light green, a card with a balance and bars |
| `northstar-intel` | data | dark, a tilted card with a line chart |
| `orbit-commerce` | online shop | near black, one metal object |
| `object-study` | product | sand, one copper object |
| `quiet-form` | wellness | pale green, a soft pebble that changes slowly |
| `marble-index` | architecture | stone grey, tilted slabs |
| `blue-distance` | travel | sky, sun and mountains, centred headline |
| `terracotta-table` | restaurant | terracotta, a plate from above |

Replace, in this order: title and description, brand name, headline (two short lines work best), the other words, every number, the `href="#"` links, the three colours in `.pv-scene`, and what stands inside `.pv-art`.

## Choose motion

1. One `split` headline per screen, usually the hero. Two next to each other compete.
2. `stagger` for lists and grids of comparable things: features, logos, cards.
3. `count` only for a number the user gave you. No real figure, no counter.
4. `magnetic` on one or two main buttons, not on every link.
5. `tilt` or `spotlight` on cards people should explore, not on cards full of text.
6. `parallax` for decoration only. Text that scrolls at another speed is hard to read.
7. `marquee` for logos and short phrases. They must also make sense while they stand still.

## Rules

- Do not hide `[data-kx]` elements in your own CSS, apart from the snippet for slow connections. The script hides what it is going to reveal, and nothing else; without it everything is visible.
- Do not fight reduced motion with `!important` animations of your own. Kinetik stops its motion when the visitor asks for that, also while the page is open.
- Do not add `aria-label` to text for screen readers. Every text effect takes care of that itself. Keep real headings, `h1` to `h3`, and one `h1` per page.
- A ticker brings its own pause button, labelled in English. On a page in another language, or when one button should stop everything, put your own `<button type="button" data-kx-pause>` on the page and `data-kx-controls="off"` on the ticker. Never remove the last pause button.
- Do not invent proof: no testimonials, client logos, awards, user numbers or statistics the user did not give you, and none of the placeholder figures from the scenes.

## Check the page

Look at it, do not only read the code:

1. Desktop (1440×900) and phone (375×812): scroll from top to bottom. Every heading and card has to end up visible, and nothing may scroll sideways.
2. Reduced motion (browser devtools, rendering panel): everything stands in its final place at once.
3. JavaScript off: all text is there.
4. No errors in the console.
5. The pause button stops everything that runs without end.

`tests/smoke.mjs` in the [repository](https://github.com/creativedictatr/kinetik) does all five for your own page: `npm test -- path/to/page.html`.
