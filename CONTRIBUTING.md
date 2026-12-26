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
| `npm test` | All tests below | about 3 minutes |
| `npm run lint` | Looks for mistakes in all scripts, with ESLint. It is fetched when you run this, not installed | 5 s |
| `npm run test:docs` | Links, file sizes, tables, versions and the ZIP file. Needs no browser | 1 s |
| `npm run test:runtime` | Behaviour of each effect on small pages: number formats, page ends, frameworks, printing, strict security policy | 20 s |
| `npm run test:examples` | Every example in the documents, exactly as printed: does it do what the text says? | 15 s |
| `npm run test:shapes` | The backgrounds and shapes: drawn, moving, behind the content, still when they should be | 20 s |
| `npm run test:contrast` | Text contrast, text size and overlaps in all scenes and the gallery, and white text on every background at six sizes | 60 s |
| `npm run test:smoke` | Opens the gallery and all scenes: desktop, phone, reduced motion, no JavaScript | 35 s |
| `npm test -- page.html` | The smoke test on your own page | a few seconds |
| `npm run shots` | The smoke test, and new pictures in `media/` | 35 s |
| `npm run pack` | Writes `dist/kinetik-skill.zip` | 1 s |

`KINETIK_BROWSER=firefox npm run test:runtime` (or `webkit`) runs a test in another browser, after `npx playwright install firefox webkit`. GitHub does that for every change, except for the contrast.

## Rules

- A fix starts with a test that fails without it.
- No dependencies and no build step. `kinetik.js` is the file people use, so it stays readable.
- Content is visible unless the script is there and has set the element up.
- Every endless motion can be paused, and stands still with reduced motion.
- Scenes use made-up brands and no pictures or text from elsewhere.
- When an option, a default or a size changes, change `references/effects.md`, `SKILL.md`, `README.md` and `CHANGELOG.md` too.
- An example in a document needs a test in `tests/examples.test.mjs`. A test says when it is missing.
- The version stands in several files. `npm run test:docs` names those that differ.
