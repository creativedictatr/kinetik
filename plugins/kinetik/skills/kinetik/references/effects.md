# Kinetik effect reference

Markup, options and styles for every effect. Options are read when the element is set up or, for reveals, when the effect starts.

## Reveals: split, stagger, scramble, count, draw

- They wait with the class `kx-wait` until the element comes into view. While the page scrolls, the lowest 8 % of the screen does not count, so that an effect starts where it can be seen. What comes to rest there is revealed a moment later: a bar at the bottom, a message, the end of the page. An element that gets the keyboard focus is revealed at once.
- Then the class is `kx-in`, and `kx-done` when the effect has finished. An element is revealed once and never hidden again.
- `--kx-dur` (default `900ms`) and `--kx-ease` (default `cubic-bezier(.22, 1, .36, 1)`) set the length and the curve of `split` and `stagger`. Set them on `:root` or on any element.
- `Kinetik.reveal(element)` starts the reveals in an element at once, for example in a tab or a dialog that opens.
- Printing finishes every effect first, so the paper shows the whole text and the final numbers.
- The pieces an effect needs are taken away when it ends. The element then holds the text you wrote.

### split

```html
<h1 data-kx="split">Motion that <em>earns</em> the scroll.</h1>
<h2 data-kx="split" data-kx-mode="blur" data-kx-stagger="80">Focus, word by word.</h2>
<p data-kx="split" data-kx-mode="chars">KINETIK</p>
```

| Option | Default | |
| --- | --- | --- |
| `data-kx-mode` | `rise` | `rise`: words slide up out of the line. `blur`: words sharpen. `chars`: letter by letter, for one or two short words |
| `data-kx-stagger` | `60`, with `chars` `22` | milliseconds from one piece to the next |

- `<em>`, `<strong>`, `<br>` and links inside the heading keep working.
- Emoji, accented letters, joined scripts such as Arabic, and words with a no-break space stay whole.
- A headline with a gradient in its letters (`background-clip: text`), underlined text, vertical text, a headline with CSS columns of its own and a headline with a large `::first-letter` appear as one piece, because the look would not survive the cutting. If the gradient belongs to an element around the headline, the headline is simply there.
- One heading or one short line per element, not a paragraph.

### stagger

```html
<ul data-kx="stagger" data-kx-stagger="70">
  <li>…</li><li>…</li><li>…</li>
</ul>
```

The direct children fade in and rise, each one when it comes into view. Those that come together follow each other in order, `data-kx-stagger` (`80`) milliseconds apart. With more than seven at once the steps get shorter, so the last one never waits for more than six steps.

### scramble

```html
<span data-kx="scramble">A free motion library</span>
<a href="/work" data-kx="scramble" data-kx-hover>See the work</a>
```

`data-kx-duration` is `900` milliseconds by default. With `data-kx-hover` the effect repeats whenever the pointer enters. For short labels, not for sentences. Letters have different widths, so a label in a proportional font moves a little; use a monospaced font where that matters.

### count

```html
<strong data-kx="count">+148.6%</strong>
<span data-kx="count" data-kx-duration="2000">1.234,50 €</span>
```

Counts the first number in the text up from zero and ends with the text exactly as you wrote it. `data-kx-duration` is `1400` milliseconds by default. It understands `12,400`, `1.234.567`, `1 234,5`, `1'234'567`, `1,23,45,678`, `0.75`, and signs and units around them. Numbers with more than 15 digits, and those written with other digits than 0 to 9, are left alone. Use it only for real figures.

`1.000` is a thousand in German and one in English. A single dot before exactly three digits is therefore read in the language of the page, from the `lang` attribute; without one, as in English. A single comma before three digits always separates thousands. This only matters on the way up: the end is always the text you wrote.

### draw

```html
<svg data-kx="draw" viewBox="0 0 200 60" fill="none" stroke="currentColor" stroke-width="2">
  <polyline points="0,50 40,30 80,40 120,10 200,20"/>
</svg>
```

Draws every `path`, `line`, `polyline`, `polygon`, `circle`, `rect` and `ellipse` in the SVG, one after another. The shapes need a `stroke`, and usually `fill="none"`, because a fill is there from the start. Each line takes 1.6 seconds; `data-kx-stagger` (default `120`) is the time from one line to the next. A dashed line gets its own dashes back at the end.

## Pointer: magnetic, tilt, spotlight

They work with a mouse or trackpad. On touch screens nothing happens.

### magnetic

```html
<a class="button" href="#install" data-kx="magnetic" data-kx-strength="0.3">Install</a>
```

The element follows the pointer by a share of its distance from the middle: `0.35` by default, `0` is none, `1` sticks to the pointer. The way is added to the place your page gives the element, so your own `translate`, `transform` and `transition` stay.

A browser does not move elements that are `display: inline`, as links are. Kinetik makes such an element `inline-block`; `tilt` and `parallax` do the same. A link with a vertical `padding` then takes more room in its line, so give it `display: inline-block` in your own CSS and nothing moves when the script starts.

### tilt

```html
<article class="card" data-kx="tilt" data-kx-max="8">…</article>
```

Turns the card by up to `data-kx-max` degrees (default `10`) and shows a glare. The effect uses the `transform`, the `transition` and the `::after` of the element, so put your own on an element inside. Your own `position`, `absolute` or `sticky` for example, stays. Give the card a `border-radius` if the glare should follow it.

### spotlight

```html
<article class="card" data-kx="spotlight" style="--kx-spot: rgba(200,255,100,.16); --kx-spot-size: 420px">…</article>
```

The light uses the `::before` of the element and lies between its background and its content. The card needs a dark or coloured background, or nobody sees it. `--kx-spot` is `rgba(255,255,255,.14)` and `--kx-spot-size` is `360px` by default.

## Scroll: parallax, progress

### parallax

```html
<img src="shape.svg" alt="" data-kx="parallax" data-kx-speed="0.2">
```

Moves the element by its distance from the middle of the screen × speed. In the middle of the screen it stands where your layout puts it. A positive speed (default `0.2`) scrolls slower than the page, a negative one faster. `1` is the highest: the element stays in the middle of the screen, and a higher number does the same, with a note in the console. The page never gets longer. Your own `translate` and `transform` stay. The box around it needs some room or `overflow: hidden`. For decoration, not for text.

### progress

```html
<div class="bar" data-kx="progress" aria-hidden="true"></div>
<style>.bar { position: fixed; inset: 0 0 auto; height: 3px; background: #c8ff6a; }</style>
```

The bar grows from left to right with the scroll position. The position is also in the variable `--kx-p`, from `0` to `1`, if you want to build something else with it.

## marquee

```html
<div data-kx="marquee" data-kx-speed="50">
  <div><span>Split</span><span>Stagger</span><span>Scramble</span></div>
</div>
<style>[data-kx="marquee"] span { padding-right: 2em; }</style>
```

The box has exactly one child, the row with the items. The row is copied until the box is full and moves without a seam. With no child or several nothing moves, and the console says why. Put the space between items into the items, as above, so that it is also there between the last and the first.

| Option | Default | |
| --- | --- | --- |
| `data-kx-speed` | `60` | pixels per second; scrolling the page adds to it for a moment |
| `data-kx-direction` | `left` | or `right` |
| `data-kx-copies` | `2` | least number of rows, the original included. Only for special layouts; the script adds what is missing |
| `data-kx-controls` | on | `off` leaves the pause button out. Only when the page has its own `data-kx-pause` button |

- It stops while the pointer is over it or something in it has the focus, and rests off the screen. The pointer on the pause button does not count, so that Play works at once.
- The copies follow the original: when the page changes the row, a price for example, they show the new one, and a click on a copy counts as a click on the original. Only a listener in the capture phase further up, on `document` for example, hears both.
- A row with form fields stands still, and the console says why: text typed into a copy would be lost. What does not fit can be scrolled. Better put the form next to the ticker, above all one inside a web component, which may draw its fields when the script no longer looks. Buttons and links are fine.
- The pause button is called "Pause motion" for screen readers. On a page in another language use your own button. The row fades out in front of it, unless the box has a background or a border or is lower than 32 px.
- A row with text only is read as one list. A row with links, images or buttons is read as it is, once, and a link that gets the focus is brought into view.
- Without JavaScript, and with reduced motion, the row stands still. A long line wraps, and one that cannot wrap can be scrolled sideways.

## Pause

```html
<button type="button" data-kx-pause>Pause motion</button>
```

Every button with this attribute stops and starts all endless motion on the page: tickers, backgrounds and your own CSS animations with `infinite`. Animations that end, such as a message that fades in, go on. The script sets `aria-pressed`, so the button keeps one name in both states. `Kinetik.pause()` and `Kinetik.play()` do the same from a script. WCAG 2.2.2 asks for such a control wherever something moves by itself for more than five seconds.

## Backgrounds

```html
<link rel="stylesheet" href="backgrounds.css">
<section class="kx-bg kx-bg--aurora" style="color:#fff">…</section>
```

They need `backgrounds.css` only, no script. The section keeps your content in front (`isolation: isolate`) and cuts off what stands out (`overflow: hidden`). It has no height or padding of its own. With reduced motion the background stands still.

The table gives the lowest contrast of white text at the brightest point, over the whole movement, in sections from 375 to 2560 px wide and from 300 to 2000 px high. Normal text needs 4.5:1, large text (24 px, or bold from 19 px) 3:1.

| Background | White text, at least |
| --- | --- |
| `aurora` | 4.6:1 |
| `mesh` | 4.6:1 |
| `orbit` | 4.6:1 |
| `horizon` | 1.2:1 |
| `grid` | 8:1 |
| `spotlight` | 11.5:1 |

On `horizon` the brightest point is the sun. Put the text on a dark box of its own, for example `background: #101b30cc`. On `aurora`, `mesh` and `orbit` use pure white for normal text; grey is too faint there.

## Shapes

`kinetik.css` also has three shapes for decoration. They need a width and no script:

```html
<div class="kx-blob" style="width: 160px" aria-hidden="true"></div>
<div class="kx-orbit" style="width: 160px" aria-hidden="true"></div>
<div class="kx-eq" style="width: 160px" aria-hidden="true">
  <span style="--h: 60%; --i: 0"></span>
  <span style="--h: 90%; --i: 1"></span>
  <span style="--h: 40%; --i: 2"></span>
  <span style="--h: 75%; --i: 3"></span>
</div>
```

- `.kx-blob`: a soft blob that changes its form. `.kx-orbit`: a glowing ring that sways. Both are as high as they are wide.
- `.kx-eq`: level meters. `--h` is the height of a bar (default `50%`), `--i` its number, so that the bars do not move together. The row fills the height of the box around it; where that box has no height, it is 60 px high.
- They move without end, so the page needs a pause button. With reduced motion they stand still.

## Frameworks

Load the script once, with `data-kx-manual`, and call it when the component is on the page:

```html
<script src="/kinetik.js" data-kx-manual defer></script>
```

```jsx
function Hero({ title }) {
  const ref = useRef(null);
  useEffect(() => {
    const root = ref.current;
    window.Kinetik?.init(root);
    return () => window.Kinetik?.destroy(root);
  }, [title]);
  return <header ref={ref}><h1 key={title} data-kx="split">{title}</h1></header>;
}
```

- `init(element)` sets up the element and everything in it. Calling it again is safe: what is running is left alone. Pass the element, `ref.current`, not the ref.
- `destroy(element)` stops the effects in it and gives back the markup as it was. `init` works again afterwards, as in React's strict mode. Keep the element in a variable, as above: at the end `ref.current` is `null`, and nothing would be stopped.
- On a page rendered on a server, `init` has to run after hydration. `data-kx-manual` together with an effect hook does that.
- The `key` makes a new element for a new text, and `[title]` runs `init` for it. Together they reveal the new text again. Without them a new text is simply there.
- The page may change, add and remove content while an effect runs. What it writes stays.
- If the script may arrive after the component, call `init` from the `onload` of the script too.
- A carousel that copies its slides copies them as plain, visible content.

## JavaScript

```js
Kinetik.init(element)      // set up everything inside element (default: the whole page)
Kinetik.destroy(element)   // stop it and give back the markup (default: the whole page)
Kinetik.reveal(element)    // start the reveals that wait in element now
Kinetik.pause()            // stop all endless motion; Kinetik.play() goes on
Kinetik.version            // "1.2.0"
```

Without an argument `init`, `destroy` and `reveal` mean the whole page. `null` does not: it changes nothing and the console says so.

The console says so, once for each element, when an effect cannot work: a name that does not exist, a ticker without its row, a `count` without a number, a `draw` without lines, a text effect without text. The element then stays as it is, readable. It also names a `data-kx-mode` that does not exist; `rise` is used instead.

## Slow connections

The browser shows the text before the script has arrived. On a slow connection a visitor therefore sees the headline, sees it vanish when Kinetik starts, and sees it come back with its effect. To avoid that, put this at the start of `<head>`:

```html
<style>
  @media screen and (prefers-reduced-motion: no-preference) {
    .kx-early:not(.kx-js) :is([data-kx="split"], [data-kx="stagger"] > *, [data-kx="scramble"], [data-kx="count"], [data-kx="draw"]) { opacity: 0; }
  }
</style>
<script>
  document.documentElement.classList.add('kx-early');
  setTimeout(function () { document.documentElement.classList.remove('kx-early'); }, 3000);
</script>
```

It hides what is going to be revealed until Kinetik takes over, for 3 seconds at most. If the script never arrives, everything is visible after that; if it arrives later still, the text vanishes once, as without the snippet. Without JavaScript and with reduced motion everything is visible at once. The price: on a slow connection people see the headline later, and measurements of the loading time (LCP) count that. Under a strict content security policy both elements need a hash or a nonce.

## Browsers

Kinetik works in current Chrome, Edge, Firefox and Safari. Every change is tested in Chromium, Firefox and WebKit, the engine of Safari. The scenes need container queries (Chrome 105, Firefox 110, Safari 16 or newer). In an older browser the content is still there, without the effect.
