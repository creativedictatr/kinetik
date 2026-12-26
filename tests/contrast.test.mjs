// Can the text be read? Measures the contrast (WCAG 2.2, 1.4.3) between each letter and the pixels that are really behind
// it, in every scene and in the gallery, on desktop and phone, and at several moments of a moving picture.
// Also measures the six backgrounds and compares them with the table in references/effects.md.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skill = path.join(root, 'plugins/kinetik/skills/kinetik');
const scenes = readdirSync(path.join(skill, 'scenes')).filter(f => f.endsWith('.html'));
let browser, lab;
before(async () => { browser = await chromium.launch(); lab = await browser.newPage(); });
after(() => browser.close());

// Text in one colour, then without colour: where the two pictures differ there are letters, and the second one shows what
// is behind them. Returns the texts whose letters are too faint in more than 1 of 100 pixels.
async function faintTexts(page, fullPage = false) {
  const texts = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), out = [], range = document.createRange();
    while (walker.nextNode()) {
      const node = walker.currentNode, el = node.parentElement, style = getComputedStyle(el);
      if (!node.nodeValue.trim() || el.closest('.kx-sr, .kx-copy, script, style, [aria-hidden="true"]') || style.visibility === 'hidden') continue;
      range.selectNodeContents(node);
      const size = parseFloat(style.fontSize), large = size >= 24 || (size >= 18.66 && parseInt(style.fontWeight) >= 700);
      for (const r of range.getClientRects()) if (r.width > 1) out.push({ text: node.nodeValue.trim().slice(0, 40), color: style.color, need: large ? 3 : 4.5, x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height, size });
    }
    return out;
  });
  assert.ok(texts.length > 0);
  const shot = async css => { const tag = await page.addStyleTag({ content: css }); const png = await page.screenshot({ fullPage }); await tag.evaluate(t => t.remove()); return png.toString('base64'); };
  const clean = '*,*::before,*::after{text-shadow:none !important;-webkit-text-fill-color:';
  const [inked, bare] = [await shot(clean + '#f0f !important}'), await shot(clean + 'transparent !important}')];
  return lab.evaluate(async ({ inked, bare, texts }) => {
    const pixels = async b64 => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
      const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true });
      c.drawImage(bitmap, 0, 0); return c.getImageData(0, 0, bitmap.width, bitmap.height);
    };
    const a = await pixels(inked), b = await pixels(bare), light = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const lum = (r, g, bl) => 0.2126 * light(r) + 0.7152 * light(g) + 0.0722 * light(bl);
    return texts.flatMap(t => {
      const [r, g, bl, alpha = 1] = t.color.match(/[\d.]+/g).map(Number), ratios = [];
      for (let y = Math.max(0, Math.floor(t.y)); y < Math.min(b.height, t.y + t.h); y++) for (let x = Math.max(0, Math.floor(t.x)); x < Math.min(b.width, t.x + t.w); x++) {
        const i = (y * b.width + x) * 4, d = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
        if (d < 90) continue;
        const [R, G, B] = [b.data[i], b.data[i + 1], b.data[i + 2]], mix = (f, k) => f * alpha + k * (1 - alpha);
        const one = lum(mix(r, R), mix(g, G), mix(bl, B)) + 0.05, two = lum(R, G, B) + 0.05;
        ratios.push(Math.max(one, two) / Math.min(one, two));
      }
      ratios.sort((p, q) => p - q);
      const worst = ratios[Math.floor(ratios.length / 100)];
      return ratios.length && worst < t.need ? [`"${t.text}" ${worst.toFixed(2)}:1 instead of ${t.need}:1`] : [];
    });
  }, { inked, bare, texts });
}
// Puts every endless animation at a part of its round trip, so that the picture is not only good at the start.
const freeze = (page, part) => page.evaluate(p => document.getAnimations().forEach(a => { a.pause(); a.currentTime = a.effect.getComputedTiming().duration * p; }), part);

test('the text of every scene can be read, on desktop and phone, at any moment', { concurrency: 4 }, async t => {
  await Promise.all(scenes.flatMap(file => [[1440, 900], [375, 812], [844, 390]].map(([width, height]) => t.test(`${file} ${width}×${height}`, async () => {
    const context = await browser.newContext({ viewport: { width, height } }), page = await context.newPage();
    await page.goto(pathToFileURL(path.join(skill, 'scenes', file)).href);
    await page.waitForFunction(() => [...document.querySelectorAll('[data-kx="split"]')].every(e => e.classList.contains('kx-done')));
    const faint = new Set(), moves = await page.evaluate(() => document.getAnimations().length);
    for (const part of moves ? [0, 0.5, 1] : [0]) { await freeze(page, part); (await faintTexts(page, true)).forEach(f => faint.add(f)); }
    await context.close();
    assert.deepEqual([...faint], []);
  }))));
});

test('no text of a scene is smaller than 12px, and none lies on another', { concurrency: 4 }, async t => {
  await Promise.all(scenes.flatMap(file => [[1440, 900], [768, 1024], [375, 812], [320, 568], [844, 390]].map(([width, height]) => t.test(`${file} ${width}×${height}`, async () => {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }), page = await context.newPage();
    await page.goto(pathToFileURL(path.join(skill, 'scenes', file)).href);
    const bad = await page.evaluate(() => {
      const box = e => { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, e }; };
      const blocks = [...document.querySelectorAll('main p, main h1, main a, main .pv-top span, main .pv-footer > span, main button')].filter(e => e.getClientRects().length).map(box), out = [];
      blocks.forEach((a, i) => blocks.slice(i + 1).forEach(b => { if (!a.e.contains(b.e) && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1) out.push(`"${a.e.textContent.trim()}" lies on "${b.e.textContent.trim()}"`); }));
      for (const e of document.querySelectorAll('main *')) if ([...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12) out.push(`"${e.textContent.trim().slice(0, 30)}" is ${getComputedStyle(e).fontSize}`);
      if (document.documentElement.scrollWidth > innerWidth) out.push('sideways scrolling');
      return out;
    });
    await context.close();
    assert.deepEqual(bad, []);
  }))));
});

test('the text of the gallery can be read', async t => {
  await Promise.all([[1440, 900], [375, 812]].map(([width, height]) => t.test(`${width}×${height}`, async () => {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }), page = await context.newPage();
    await page.goto(pathToFileURL(path.join(root, 'index.html')).href);
    const faint = await faintTexts(page, true);
    await context.close();
    assert.deepEqual(faint, []);
  })));
});

// Phone, laptop, desktop and a big screen, and two sections that are much taller or much flatter than a screen.
const SIZES = [[375, 812], [1280, 720], [1920, 1080], [2560, 1440], [375, 2000], [1440, 300]];
test('white text can be read on every background at every size, and the table gives the lowest contrast', { concurrency: 3 }, async t => {
  const css = readFileSync(path.join(skill, 'assets/backgrounds.css'), 'utf8');
  const table = Object.fromEntries([...readFileSync(path.join(skill, 'references/effects.md'), 'utf8').matchAll(/^\| `(\w+)` \| ([\d.]+):1 \|/gm)].map(m => [m[1], Number(m[2])]));
  const names = [...css.matchAll(/^\.kx-bg--(\w+) \{/gm)].map(m => m[1]);
  assert.deepEqual(Object.keys(table).sort(), [...names].sort());
  await Promise.all(names.map(name => t.test(name, async () => {
    const context = await browser.newContext(), page = await context.newPage(), found = {};
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.setContent(`<!doctype html><style>${css} body{margin:0} section{height:100vh}</style><section class="kx-bg kx-bg--${name}"></section>`);
      let least = 21;
      for (const part of [0, 0.25, 0.5, 0.75, 1, 1.5]) {
        await freeze(page, part);
        least = Math.min(least, await lab.evaluate(async b64 => {
          const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()), c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
          c.drawImage(bitmap, 0, 0);
          const d = c.getImageData(0, 0, bitmap.width, bitmap.height).data, light = Array.from({ length: 256 }, (_, v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
          let top = 0; for (let i = 0; i < d.length; i += 4) top = Math.max(top, 0.2126 * light[d[i]] + 0.7152 * light[d[i + 1]] + 0.0722 * light[d[i + 2]]);
          return 1.05 / (top + 0.05);
        }, (await page.screenshot()).toString('base64')));
      }
      found[`${width}×${height}`] = Number(least.toFixed(2));
    }
    await context.close();
    const least = Math.min(...Object.values(found));
    if (name !== 'horizon') assert.ok(least >= 4.5, `too bright for normal white text, 4.5:1 is needed: ${JSON.stringify(found)}`);   // horizon has a sun; the reference says what to do
    assert.ok(least >= table[name], `the table promises at least ${table[name]}:1: ${JSON.stringify(found)}`);
    assert.ok(least - table[name] < 0.4, `the table is out of date, it says ${table[name]}:1: ${JSON.stringify(found)}`);
  })));
});
