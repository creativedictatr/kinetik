# Changelog

## 1.2.0

The attributes of 1.1.0 keep working. Read "Changed" if you style the generated markup or call `Kinetik.destroy()`.

### Added

- `Kinetik.init(element)` and `Kinetik.destroy(element)` work on one part of a page, and `destroy()` gives the markup back as it was. Both can be called again, as React does when it mounts a component twice.
- `data-kx-manual` on the script element: nothing starts before the page calls `Kinetik.init()`. For pages that are rendered on a server.
- A contrast table for white text on the six backgrounds, and the copyright line in `backgrounds.css`.
- An icon for the plugin, a license file inside the skill, tests for the behaviour of every effect and for the contrast of every scene, and a check that runs on GitHub for each change.

### Changed

- The spans that `split`, `count` and `scramble` create exist only while the effect runs. Afterwards the element holds its own text again: searching, copying and translating the page work, and a framework finds the nodes it made.
- Elements wait with the class `kx-wait`. Whatever the script has not set up stays visible.
- `parallax` moves by the distance from the middle of the screen, uses the CSS property `translate`, and no longer makes a page longer.
- `magnetic` uses `translate` too, so an element keeps its own `transform`.
- `marquee` makes as many copies as the box needs, measures itself again when fonts or images arrive late, runs at the same speed on 60 Hz and 120 Hz screens and rests while it is off the screen.
- The pause switch stops every endless animation of the page and no longer holds entrances.
- All twelve scenes and the gallery were reworked: readable on phones, tablets and landscape phones, one main heading each, enough contrast, working links.
- The planet of the `orbit` background and the sun of `horizon` are round at every size.

### Fixed

- `count` broke numbers such as `1.234,50 €`, `1 234 567`, `0.75` and `1,23,45,678` on the way up.
- Headings with emoji, accents, Arabic or Hebrew came apart in `split`.
- Letters jumped or lines broke elsewhere when a heading had finished.
- Short elements at the very end of a page, and rows in a sideways scroller, were never revealed.
- Content that had not been scrolled into view was missing on paper.
- Turning on reduced motion did not finish a count that was running.
- A ticker in a CSS grid grew wider than its place and lost its pause button.
- A link inside a ticker could have the keyboard focus while it was off the screen.
- Loading the script twice ran every effect twice.

## 1.1.0

First public version: 11 effects, 6 backgrounds, 12 scenes, the skill for Claude and a smoke test.
