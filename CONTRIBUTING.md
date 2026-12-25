# Contributing

Bug reports and small fixes are welcome. For a new effect, background or scene, open an issue first: the list is short on purpose.

## Set up

You need Node 22.2 or newer.

```bash
npm install
npx playwright install chromium
npm test
```

| Command | What it does | Time |
| --- | --- | --- |
| `npm test` | Everything below | about 2 minutes |
| `npm run test:docs` | Links, file sizes, tables, versions and the ZIP file. Needs no browser | 1 s |
| `npm run test:runtime` | Behaviour of each effect on small pages: number formats, page ends, frameworks, printing, strict security policy | 20 s |
| `npm run test:contrast` | Text contrast, text size and overlaps in all scenes and the gallery, and the contrast table of the backgrounds | 30 s |
| `npm run test:smoke` | Opens the gallery and all scenes: desktop, phone, reduced motion, no JavaScript | 35 s |
| `npm test -- page.html` | The smoke test on your own page | a few seconds |
| `npm run shots` | The smoke test, and new pictures in `media/` | 35 s |
| `npm run pack` | Writes `dist/kinetik-skill.zip` | 1 s |

`KINETIK_BROWSER=firefox npm run test:runtime` (or `webkit`) runs the runtime or the smoke test in another browser, after `npx playwright install firefox webkit`. GitHub does that for every change.

## Rules

- A fix starts with a test that fails without it.
- No dependencies and no build step. `kinetik.js` is the file people use, so it stays readable.
- Content is visible unless the script is there and has set the element up.
- Every endless motion can be paused, and stands still with reduced motion.
- Scenes use made-up brands and no pictures or text from elsewhere.
- When an option, a default or a size changes, change `references/effects.md`, `SKILL.md`, `README.md` and `CHANGELOG.md` too.
- The version stands in five places. A test says when one is missing.
