// Browser smoke test for the shipped pages. Run: npm test  (needs the `playwright` package and a Chromium).
// Checks every page: no errors and no warnings of Kinetik, all content on screen after scrolling and exactly as written in
// the file, loops can be paused, no sideways scrolling on phones, the final state at once with reduced motion, and nothing
// hidden without JavaScript. The pages of this repository may not load anything from outside; your own pages may.
// Usage: node tests/smoke.mjs [page.html ...] [--shots]  (no pages = gallery + all scenes; --shots writes the pictures of
// the gallery and the scenes to media/).
import { createRequire } from 'node:module';
import { readdirSync, mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const browserType = require('playwright')[process.env.KINETIK_BROWSER || 'chromium'];   // or firefox, webkit
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sceneDir = path.join(root, 'plugins/kinetik/skills/kinetik/scenes');
const given = process.argv.slice(2).filter(a => !a.startsWith('--')).map(a => path.resolve(a));
const pages = given.length ? given : [path.join(root, 'index.html'), ...readdirSync(sceneDir).filter(f => f.endsWith('.html')).map(f => path.join(sceneDir, f))];
const shots = process.argv.includes('--shots');
const failures = [];
const TEXT_EFFECTS = '[data-kx="split"],[data-kx="count"],[data-kx="scramble"]';
const REVEALS = TEXT_EFFECTS + ',[data-kx="stagger"],[data-kx="draw"]';

const browser = await browserType.launch();

async function open(file, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  const errors = [], ours = file.startsWith(root + path.sep);
  page.on('console', m => { if (m.type() === 'error' || /^Kinetik/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  if (ours) await page.route(/^https?:/, route => { errors.push('outside request: ' + route.request().url()); return route.abort(); });
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
  return { context, page, errors };
}

// Says whether the page got longer and longer on the way.
async function scrollThrough(page) {
  const grows = await page.evaluate(async () => {
    const painted = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const height = document.documentElement.scrollHeight;
    for (let y = 0; y <= document.documentElement.scrollHeight; y += innerHeight * 0.6) {
      if (document.documentElement.scrollHeight > height * 2) return true;
      scrollTo({ top: y, behavior: 'instant' });
      await painted();
      await new Promise(r => setTimeout(r, 120));
    }
    scrollTo({ top: 0, behavior: 'instant' });
    await painted();
  });
  await page.waitForFunction(sel => [...document.querySelectorAll(sel)].every(e => e.classList.contains('kx-done')), REVEALS, { timeout: 8000 }).catch(() => {});
  return grows;
}

// What a visitor cannot see although the page has it. Looks at the result on screen, not at class names.
const unseen = page => page.$$eval(REVEALS, els => els.flatMap(e => {
  const moved = c => !['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(c.transform), out = [], name = e.dataset.kx + ' "' + e.textContent.trim().slice(0, 30) + '"';
  if (getComputedStyle(e).opacity !== '1') out.push(name + ' is transparent');
  if (e.querySelector('kx-u, kx-v')) out.push(name + ' still moves or has stopped half-way');
  if (e.dataset.kx === 'stagger') for (const kid of e.children) if (getComputedStyle(kid).opacity !== '1' || (!kid.dataset.kx && moved(getComputedStyle(kid)))) out.push(name + ' has a hidden child');
  if (e.dataset.kx === 'draw') for (const line of e.querySelectorAll('*')) if (getComputedStyle(line).strokeOpacity !== '1' || parseFloat(getComputedStyle(line).strokeDashoffset)) out.push(name + ' has an undrawn line');
  return out;
}));
const texts = page => page.$$eval(TEXT_EFFECTS, els => els.map(e => e.textContent));
const sideways = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const loops = page => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && a.effect.getComputedTiming().iterations === Infinity).length);

async function check(file) {
  const rel = path.relative(process.cwd(), file), fail = msg => failures.push(`${rel}: ${msg}`);

  // 1. no JavaScript: nothing may be hidden, and this is the text the page was written with
  const plain = await open(file, { javaScriptEnabled: false });
  const written = await texts(plain.page);
  const invisible = await plain.page.$$eval('h1,h2,h3,p,a,strong,li,[data-kx],[data-kx] *', els => els.filter(e => getComputedStyle(e).opacity === '0' || getComputedStyle(e).visibility === 'hidden').length);
  if (invisible) fail(`no-JS: ${invisible} elements invisible`);
  await plain.context.close();

  // 2. normal motion
  const { context, page, errors } = await open(file);
  if (await scrollThrough(page)) fail('the page grows while it is scrolled');
  (await unseen(page)).forEach(fail);
  (await texts(page)).forEach((t, i) => { if (t !== written[i]) fail(`"${written[i]}" ends as "${t}"`); });
  const structure = await page.evaluate(() => ({ h1: document.querySelectorAll('h1').length, main: document.querySelectorAll('main,[role="main"]').length, image: [...document.querySelectorAll('[role="img"]')].some(e => e.querySelector('h1,h2,h3,a,button')) }));
  if (structure.h1 !== 1) fail(`a11y: ${structure.h1} main headings (h1) instead of one`);
  if (structure.main !== 1) fail(`a11y: ${structure.main} main landmarks instead of one`);
  if (structure.image) fail('a11y: headings or links inside role="img" are not read out');
  for (const heard of await page.$$eval('[data-kx="marquee"]', ms => ms.map(m => {
    // every item of a text ticker is heard exactly once: the copies stay silent, and so does the button's glyph
    if (!m.querySelector(':scope > .kx-sr')) return null;
    let s = ''; const w = document.createTreeWalker(m, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) if (!w.currentNode.parentElement.closest('[aria-hidden="true"]')) s += w.currentNode.nodeValue;
    const track = m.querySelector(':scope > :not(.kx-sr):not(.kx-pause)');
    return { text: s.replace(/\s+/g, ' ').trim(), items: [...track.children].map(c => c.textContent.trim()).filter(Boolean) };
  }).filter(Boolean))) {
    for (const item of heard.items) if (heard.text.split(item).length !== 2) fail(`a11y: ticker item "${item}" is heard ${heard.text.split(item).length - 1} times`);
    if (heard.items.length > 1 && !heard.text.includes(heard.items.slice(0, 2).join(', '))) fail(`a11y: ticker items run together: "${heard.text.slice(0, 40)}…"`);
  }

  // 3. WCAG 2.2.2: whatever loops can be stopped with a button, and really stops
  const running = await loops(page), ticker = await page.$('[data-kx="marquee"]');
  if (running || ticker) {
    const btn = await page.$('[data-kx-pause]');
    if (!btn) fail('something loops, but there is no pause button');
    else {
      // A click also focuses the button. Drop focus and pointer, so only the pause switch can explain a ticker that stands still.
      const x = () => ticker ? ticker.evaluate(m => { m.scrollIntoView({ block: 'center', behavior: 'instant' }); return m.style.getPropertyValue('--kx-x'); }) : '';
      const press = async () => { await btn.click(); await page.evaluate(() => document.activeElement && document.activeElement.blur()); await page.mouse.move(0, 0); await page.waitForTimeout(150); };
      const moves = async () => { const a = await x(); await page.waitForTimeout(400); return a !== await x(); };
      await page.mouse.move(0, 0); await x(); await page.waitForTimeout(200);
      if (ticker && !await moves()) fail('the ticker does not move before pause, so the pause check proves nothing');
      await press();
      if (ticker && await moves()) fail('the ticker still moves after pause');
      if (await loops(page)) fail(`${await loops(page)} endless animations run on after pause`);
      if (await btn.getAttribute('aria-pressed') !== 'true') fail('the pause button does not report aria-pressed=true');
      await press();
      if (ticker && !await moves()) fail('the ticker does not go on after play');
      if (await loops(page) !== running) fail('the endless animations do not go on after play');
    }
  }
  if (shots) {
    const gallery = path.basename(file) === 'index.html', name = gallery ? 'gallery.png' : 'scene-' + path.basename(file, '.html') + '.jpg';
    mkdirSync(path.join(root, 'media'), { recursive: true });
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: path.join(root, 'media', name), ...(gallery ? {} : { type: 'jpeg', quality: 82 }) });
  }
  errors.forEach(fail);
  await context.close();

  // 4. phones: blocks taller than the screen still appear, and nothing scrolls sideways, down to 320px (WCAG 1.4.10)
  const phone = await open(file, { viewport: { width: 375, height: 812 } });
  if (await scrollThrough(phone.page)) fail('phone: the page grows while it is scrolled');
  (await unseen(phone.page)).forEach(m => fail('phone: ' + m));
  for (const width of [375, 320]) {
    await phone.page.setViewportSize({ width, height: 812 });
    if (await sideways(phone.page) > 1) fail(`${width}px: page scrolls sideways by ${await sideways(phone.page)}px`);
  }
  phone.errors.forEach(e => fail('phone: ' + e));
  await phone.context.close();

  // 5. reduced motion: the final state at once, without scrolling, and nothing loops
  const calm = await open(file, { reducedMotion: 'reduce' });
  await calm.page.waitForTimeout(150);
  (await unseen(calm.page)).forEach(m => fail('reduced motion: ' + m));
  if (await loops(calm.page)) fail(`reduced motion: ${await loops(calm.page)} endless animations`);
  calm.errors.forEach(e => fail('reduced motion: ' + e));
  await calm.context.close();
}

// four pages at a time
const queue = [...pages];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await check(queue.shift()); }));
await browser.close();
if (failures.length) { console.error('FAIL\n' + failures.sort().join('\n')); process.exit(1); }
console.log(`PASS ${pages.length} pages × (no-JS, motion, phone, reduced motion)`);
