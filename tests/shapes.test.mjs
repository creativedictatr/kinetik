// The six backgrounds and the three shapes: does each one show up, move, stay behind the content, fill its box and stand
// still when it should? Looks at the picture, not at the style sheet. Run: npm run test:shapes
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const browserType = createRequire(import.meta.url)('playwright')[process.env.KINETIK_BROWSER || 'chromium'];   // or firefox, webkit
const assets = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../plugins/kinetik/skills/kinetik/assets');
const [CSS, BACKGROUNDS, JS] = ['kinetik.css', 'backgrounds.css', 'kinetik.js'].map(f => readFileSync(path.join(assets, f), 'utf8'));
const NAMES = [...BACKGROUNDS.matchAll(/^\.kx-bg--(\w+) \{/gm)].map(m => m[1]);
const LEVELS = [60, 90, 40, 75, 55];
const BARS = LEVELS.map((h, i) => `<span style="--h:${h}%; --i:${i}"></span>`).join('');
const SHAPES = `<div class="kx-blob" style="width:120px"></div><div class="kx-orbit" style="width:120px"></div><div class="kx-eq" style="width:120px">${BARS}</div>`;
let browser, lab;
before(async () => { browser = await browserType.launch(); lab = await browser.newPage(); });
after(() => browser.close());

async function open(t, body, { width = 1440, height = 900, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, ...options }), page = await context.newPage();
  t.after(() => context.close());
  page.setDefaultTimeout(15000);
  await page.setContent(`<!doctype html><html lang="en"><head><style>${CSS}${BACKGROUNDS} body { margin: 0; background: #111; }</style></head><body>${body}</body></html>`);
  return page;
}
const section = (name, height, content = '') => `<section class="kx-bg kx-bg--${name}" style="height:${height}px">${content}</section>`;
// Puts every endless animation at a part of its way and holds it there, so a picture does not depend on the clock.
const freeze = (page, part) => page.evaluate(p => document.getAnimations().forEach(a => { a.pause(); a.currentTime = a.effect.getComputedTiming().duration * p; }), part);
const running = page => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length);
// Runs `look` on the pixels of a screenshot: { data, width, height }.
const pixels = (png, look) => lab.evaluate(async ([b64, look]) => {
  const image = new Image(); image.src = 'data:image/png;base64,' + b64; await image.decode();
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d'); canvas.width = image.width; canvas.height = image.height; c.drawImage(image, 0, 0);
  return new Function('return ' + look)()(c.getImageData(0, 0, image.width, image.height));
}, [png.toString('base64'), String(look)]);

test('both layers of every background are drawn and move, on desktop and phone', async t => {
  assert.equal(NAMES.length, 6);
  for (const width of [1440, 375]) {
    const page = await open(t, NAMES.map(n => section(n, 300)).join(''), { width, height: 1800 });
    for (const [layer, other] of [['before', 'after'], ['after', 'before']]) {
      const alone = await page.addStyleTag({ content: `.kx-bg::${other} { visibility: hidden !important; }` });
      for (const name of NAMES) {
        const part = page.locator('.kx-bg--' + name), shoot = async at => { await freeze(page, at); return part.screenshot(); };
        const [start, again, later] = [await shoot(0), await shoot(0), await shoot(0.3)];
        assert.ok(start.equals(again), `${name}: two pictures of the same moment differ, so this test proves nothing`);
        assert.ok(!start.equals(later), `${name} ${width}px: ::${layer} does not move`);
      }
      await alone.evaluate(e => e.remove());
    }
  }
});

test('every background lies behind the content and inside its section', async t => {
  const page = await open(t, NAMES.map(n => section(n, 200, '<div style="height:100%;background:#0f0"></div>') + '<div class="next" style="height:20px;background:#00f"></div>').join(''), { height: 1400 });
  await freeze(page, 0.5);
  const others = c => { const found = new Set(); for (let i = 0; i < c.data.length; i += 4) found.add([c.data[i], c.data[i + 1], c.data[i + 2]].join()); return [...found]; };
  for (const name of NAMES) assert.deepEqual(await pixels(await page.locator('.kx-bg--' + name).screenshot(), others), ['0,255,0'], `${name} is painted over the content`);
  for (const next of await page.locator('.next').all()) assert.deepEqual(await pixels(await next.screenshot(), others), ['0,0,255'], 'a background reaches out of its section');
});

test('horizon: there is no sky under the hill in short, wide and tall sections, at any moment', async t => {
  for (const [width, height] of [[1440, 300], [1920, 200], [2560, 300], [1440, 900], [375, 250], [375, 812]]) {
    const page = await open(t, section('horizon', height), { width, height });
    await page.addStyleTag({ content: '.kx-bg--horizon { background: #f00 !important; } .kx-bg--horizon::before { visibility: hidden; }' });   // a red sky and no sun: what is not red is hill
    for (const part of [0, 0.25, 0.5, 0.75, 1]) {
      await freeze(page, part);
      const { bad, hill } = await pixels(await page.locator('section').screenshot(), c => {
        const red = (x, y) => c.data[(y * c.width + x) * 4] > 200;
        let bad = 0, hill = 0;
        for (let x = 0; x < c.width; x++) {
          let y = 0;
          while (y < c.height && red(x, y)) y++;
          if (y < c.height) hill++;
          while (y < c.height && !red(x, y)) y++;
          if (y < c.height) bad++;
        }
        return { bad, hill: hill / c.width };
      });
      assert.ok(hill > 0.5, `${width}×${height} at ${part}: a hill on ${Math.round(hill * 100)}% of the width only`);
      assert.equal(bad, 0, `${width}×${height} at ${part}: sky under the hill on ${Math.round(bad / width * 100)}% of the width`);
    }
    await page.context().close();
  }
});

test('the shapes need nothing but a width, and every bar has its own height', async t => {
  for (const width of [1440, 375]) {
    const page = await open(t, SHAPES + `<div style="height:80px"><div class="kx-eq" style="width:120px">${BARS}</div></div><div style="height:24px;width:200px"><div class="kx-eq">${BARS}</div></div>`, { width });
    const sizes = await page.$$eval('.kx-blob, .kx-orbit, .kx-eq', els => els.map(e => ({ name: e.className, width: e.offsetWidth, height: e.offsetHeight, bars: [...e.children].map(b => b.offsetHeight) })));
    const [blob, orbit, eq, boxed, small] = sizes;
    assert.deepEqual([blob.width, blob.height, orbit.width, orbit.height], [120, 120, 120, 120]);
    assert.equal(eq.width, 120);
    assert.equal(eq.height, 60, 'level meters in a box without a height');
    assert.deepEqual([boxed.height, small.height, small.width], [80, 24, 200], 'in a box with a height they fill it');
    for (const meter of [eq, boxed, small]) meter.bars.forEach((bar, i) => assert.ok(Math.abs(bar - meter.height * LEVELS[i] / 100) <= 1, `bar ${i} is ${bar}px of ${meter.height}px, --h says ${LEVELS[i]}%`));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px: the page scrolls sideways`);
  }
});

test('every shape is drawn and moves, each bar for itself', async t => {
  const page = await open(t, SHAPES, { width: 375 });
  const shoot = async (part, at) => { await freeze(page, at); return part.screenshot(); };
  for (const part of await page.locator('.kx-blob, .kx-orbit, .kx-eq > span').all()) {
    const name = await part.evaluate(e => e.className || 'bar ' + e.style.getPropertyValue('--i'));
    const [start, later] = [await shoot(part, 0), await shoot(part, 1)];
    assert.ok(!start.equals(later), name + ' does not move');
    assert.ok(await pixels(start, c => { const first = c.data.slice(0, 3).join(); for (let i = 0; i < c.data.length; i += 4) if (c.data.slice(i, i + 3).join() !== first) return true; return false; }), name + ' is one flat colour');
  }
});

test('with reduced motion the backgrounds and shapes are there and stand still', async t => {
  const page = await open(t, SHAPES + NAMES.map(n => section(n, 100)).join(''), { reducedMotion: 'reduce' });
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
  const heights = await page.$$eval('.kx-blob, .kx-orbit, .kx-eq > span', els => els.map(e => e.getBoundingClientRect().height));
  assert.ok(heights.every(h => h > 10), heights.join());
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => document.getAnimations().length > 0);   // otherwise nothing would have moved anyway
});

test('pause holds every background and shape, play lets them go on', async t => {
  const page = await open(t, SHAPES + NAMES.map(n => section(n, 100)).join(''));
  await page.addScriptTag({ content: JS });
  const all = NAMES.length * 2 + 2 + LEVELS.length;
  await page.waitForFunction(n => window.Kinetik && document.getAnimations().filter(a => a.playState === 'running').length === n, all);
  await page.evaluate(() => Kinetik.pause());
  assert.equal(await running(page), 0);
  await page.evaluate(() => Kinetik.play());
  assert.equal(await running(page), all);
});
