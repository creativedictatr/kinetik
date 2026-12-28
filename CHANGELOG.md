# Changelog

## 1.2.0

The attributes of 1.1.0 keep working. Read "Changed" if you style the generated markup or call `Kinetik.destroy()`.

### Added

- `Kinetik.init(element)` and `Kinetik.destroy(element)` work on one part of a page, and `destroy()` gives the markup back as it was. Both can be called again, as React does when it mounts a component twice.
- `data-kx-manual` on the script element: nothing starts before the page calls `Kinetik.init()`. For pages that are rendered on a server.
- A contrast table for white text on the six backgrounds, and the copyright line in `backgrounds.css`.
- A snippet for the `<head>` that keeps a headline from being seen, vanishing and coming back on a slow connection.
- A message in the console when an effect cannot work: a ticker without its row, a `count` without a number, a `draw` without lines, a `parallax` faster than `1`, a wrong argument for `Kinetik.init()`, `destroy()` or `reveal()`.
- The three shapes `kx-blob`, `kx-orbit` and `kx-eq` in the gallery and with an example in the reference.
- An icon and a README for the plugin, and a license file inside the skill.
- Tests that run every example of the README and the reference as printed, look at each effect, background and shape in motion, and measure the contrast of every scene. They run on GitHub for each change in Chromium, Firefox and WebKit, except for the contrast, which is measured in Chromium.

### Changed

- `kinetik.js` grew from 19 KB to 57 KB, with gzip from 6 KB to 18 KB. Most of it is for the points below and under "Fixed".
- `Kinetik.reveal(element)` also reveals what waits inside the element. It starts the effect; the reference of 1.1.0 wrongly said that it jumps to the end.
- The spans that `split`, `count` and `scramble` create exist only while the effect runs. Afterwards the element holds its own text again: searching, copying and translating the page work, and a framework finds the nodes it made.
- Elements wait with the class `kx-wait`. Whatever the script has not set up stays visible.
- `stagger` reveals each child when it comes into view. Before, all children of a long list started together, most of them where nobody could see them. The last of those that come together waits for six steps at most.
- An element is revealed as soon as any part of it is above the lowest 8 % of the screen. Before, 15 % of it, or of a tall element a quarter of the screen, had to be in view. What comes to rest in the lowest 8 %, a bar at the bottom for example, is revealed too, and so is an element that gets the keyboard focus.
- A heading with an `aria-label` of its own also gets the hidden text for screen readers. The label still counts.
- `parallax` moves by the distance from the middle of the screen, goes up to a speed of `1`, and no longer makes a page longer.
- `parallax` and `magnetic` add their way to the `translate` of the page, so centred elements stay where they are, and an element keeps its own `transform`.
- `magnetic`, `tilt` and `parallax` make an inline element, a link for example, `inline-block`, because browsers do not move inline elements.
- `split` shows a headline with a gradient in its letters, underlined text, vertical text, columns of its own and a large first letter as one piece.
- `count` reads `1.000` in the language of the page: a thousand in German or Turkish, one in English or without a `lang` attribute.
- `marquee` makes as many copies as the box needs, measures itself again when fonts or images arrive late, runs at the same speed on 60 Hz and 120 Hz screens and rests while it is off the screen. Its copies follow the row when the page changes it, and a click on a copy counts. It needs exactly one child, the row.
- The pause switch stops every endless animation of the page and no longer holds entrances.
- All twelve scenes and the gallery were reworked: readable on phones, tablets and landscape phones, one main heading each, enough contrast. The links of the gallery work; those of the scenes are placeholders.
- White text has at least 4.5:1 on every background except `horizon`, from 375 to 2560 px wide.
- The planet of the `orbit` background and the sun of `horizon` are round at every size.
- `kx-orbit` is as wide as its `width`; the ring used to stand out on both sides.
- The README no longer links to a gallery on the web. Open `index.html` from the download instead.

### Fixed

- `count` broke numbers such as `1.234,50 €`, `1 234 567`, `0.75` and `1,23,45,678` on the way up.
- Headings with emoji, accents, Arabic or Hebrew came apart in `split`.
- Letters jumped or lines broke elsewhere when a heading had finished.
- Short elements at the very end of a page, and rows in a sideways scroller, were never revealed.
- Content that had not been scrolled into view was missing on paper, and a number that was still counting was printed as it was.
- A `tilt` card flickered while the pointer rested at its edge.
- `tilt` and `spotlight` took the `position` away from absolute and sticky cards.
- `split` in the mode `blur` crashed WebKit on Linux now and then.
- `kx-eq` was invisible in a box without a height. It is 60 px high there.
- The `horizon` background showed a strip of sky below the hill in short sections.
- Turning on reduced motion did not finish a count that was running.
- A ticker in a CSS grid grew wider than its place and lost its pause button.
- In Safari, text with a reveal effect that broke over several CSS columns stayed hidden.
- With reduced motion, a ticker whose row is wider than its box can be scrolled again, and a link in it that gets the focus comes into view.
- A ticker with form fields stands still. Its copies were sent with the form and took the choice from a radio button.
- A link inside a ticker could have the keyboard focus while it was off the screen.
- Loading the script twice ran every effect twice.

## 1.1.0

First public version: 11 effects, 6 backgrounds, 12 scenes, the skill for Claude and a smoke test.
