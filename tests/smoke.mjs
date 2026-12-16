// Browser smoke test for Kinetik. Run: npm test  (needs the `playwright` package and a Chromium).
// Checks every page: no console/page errors, no outside network requests, effects reveal after scroll,
// reduced motion shows final state at once, and text stays visible with JavaScript disabled.
// Usage: node tests/smoke.mjs [page.html ...] [--shots]  (no pages = gallery + all scenes; --shots writes media/).
import { createRequire } from 'node:module';
import { readdirSync, mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sceneDir = path.join(root, 'plugins/kinetik/skills/kinetik/scenes');
// Pages to test: HTML files given on the command line, otherwise the gallery and every scene.
const given = process.argv.slice(2).filter(a => !a.startsWith('--')).map(a => path.resolve(a));
const pages = (given.length ? given : [path.join(root, 'index.html'), ...readdirSync(sceneDir).filter(f => f.endsWith('.html')).map(f => path.join(sceneDir, f))])
  .map(abs => abs.startsWith(process.cwd() + path.sep) ? path.relative(process.cwd(), abs) : abs);
const shots = process.argv.includes('--shots');
const failures = [];
const fail = (page, msg) => failures.push(`${page}: ${msg}`);

const browser = await chromium.launch();

async function open(rel, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith('file:') || url.startsWith('data:') || url.startsWith('about:')) return route.continue();
    errors.push('outside request: ' + url);
    return route.abort();
  });
  await page.goto(pathToFileURL(path.resolve(rel)).href, { waitUntil: 'load' });
  return { context, page, errors };
}

async function scrollThrough(page) {
  await page.evaluate(async () => {
    const step = innerHeight * 0.6;
    for (let y = 0; y <= document.documentElement.scrollHeight; y += step) { scrollTo({ top: y, behavior: 'instant' }); await new Promise(r => setTimeout(r, 200)); }
    scrollTo({ top: 0, behavior: 'instant' });
  });
  await page.waitForTimeout(1800);
}

for (const rel of pages) {
  // 1. normal motion
  const { context, page, errors } = await open(rel);
  await scrollThrough(page);
  const pending = await page.$$eval('[data-kx="split"],[data-kx="stagger"],[data-kx="draw"],[data-kx="count"],[data-kx="scramble"]', els => els.filter(e => !e.classList.contains('kx-in')).length);
  if (pending) fail(rel, `${pending} reveal effects never entered`);
  const hidden = await page.$$eval('[data-kx="split"] .kx-u', us => us.filter(u => getComputedStyle(u).opacity !== '1').length);
  if (hidden) fail(rel, `${hidden} split units still invisible after reveal`);
  if (shots) {
    mkdirSync(path.join(root, 'media'), { recursive: true });
    const name = path.basename(rel) === 'index.html' ? 'gallery' : 'scene-' + path.basename(rel, '.html');
    await page.screenshot({ path: path.join(root, 'media', name + '.png') });
  }
  errors.forEach(e => fail(rel, e));
  await context.close();

  // 1b. phone: blocks taller than the screen (stacked grids) must still reveal, no sideways scroll
  const ph = await open(rel, { viewport: { width: 375, height: 812 } });
  await scrollThrough(ph.page);
  const phPending = await ph.page.$$eval('[data-kx="split"],[data-kx="stagger"],[data-kx="draw"],[data-kx="count"],[data-kx="scramble"]', els => els.filter(e => !e.classList.contains('kx-in')).length);
  if (phPending) fail(rel, `phone: ${phPending} reveal effects never entered`);
  const overflow = await ph.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (overflow > 1) fail(rel, `phone: page scrolls sideways by ${overflow}px`);
  ph.errors.forEach(e => fail(rel, 'phone: ' + e));
  await ph.context.close();

  // 2. reduced motion: final state immediately, no waiting for observers
  const rm = await open(rel, { reducedMotion: 'reduce' });
  await rm.page.waitForTimeout(150);
  const rmHidden = await rm.page.$$eval('[data-kx="split"] .kx-u, [data-kx="stagger"] > *', els => els.filter(e => {
    const s = getComputedStyle(e); return s.opacity !== '1' || (s.transform !== 'none' && s.transform !== 'matrix(1, 0, 0, 1, 0, 0)');
  }).length);
  if (rmHidden) fail(rel, `reduced motion: ${rmHidden} elements not in final state`);
  rm.errors.forEach(e => fail(rel, 'reduced motion: ' + e));
  await rm.context.close();

  // 3. no JavaScript: headings must still be visible
  const nojs = await open(rel, { javaScriptEnabled: false });
  const invisible = await nojs.page.$$eval('h1,h2,strong', els => els.filter(e => getComputedStyle(e).opacity === '0' || getComputedStyle(e).visibility === 'hidden').length);
  if (invisible) fail(rel, `no-JS: ${invisible} headings invisible`);
  await nojs.context.close();
}

await browser.close();
if (failures.length) { console.error('FAIL\n' + failures.join('\n')); process.exit(1); }
console.log(`PASS ${pages.length} pages × (motion, phone, reduced motion, no-JS)`);
