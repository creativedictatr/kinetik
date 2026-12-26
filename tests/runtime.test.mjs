// Behaviour tests for kinetik.js and kinetik.css. Run: npm test  (or: node --test tests/runtime.test.mjs)
// The smoke test opens the shipped pages; these tests build small pages for the cases the shipped pages do not
// contain: other number formats, page ends, frameworks that mount twice, late fonts, printing, strict CSP.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const engine = process.env.KINETIK_BROWSER || 'chromium';   // or firefox, webkit
const browserType = require('playwright')[engine];
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skill = path.join(root, 'plugins/kinetik/skills/kinetik');
const JS = readFileSync(path.join(skill, 'assets/kinetik.js'), 'utf8');
const CSS = readFileSync(path.join(skill, 'assets/kinetik.css'), 'utf8');

// Pasting the file into a page must work too, but one broken test should not hide the others: see "inline" below.
const INLINE = JS.replace(/<\/script/gi, '<\\/script');

describe('kinetik runtime', { concurrency: 4 }, () => {
let browser;
before(async () => { browser = await browserType.launch(); });
after(async () => { await browser.close(); });

// Replaces the frame clock before any page script runs, so a test decides when a frame happens and how long it took.
// Timers stay real, and one ends an effect after its duration: give it some seconds, or a slow machine is too late to look.
const MANUAL_CLOCK = `(() => {
  let now = 1000, id = 0, queue = new Map();
  performance.now = () => now;
  window.requestAnimationFrame = fn => { queue.set(++id, fn); return id; };
  window.cancelAnimationFrame = i => { queue.delete(i); };
  window.step = (ms, frames = 1) => { for (let i = 0; i < frames; i++) { now += ms; const q = queue; queue = new Map(); q.forEach(fn => fn(now)); } };
})();`;

async function open(t, body, { css = '', clock = false, js = true, viewport = { width: 1000, height: 800 }, ...context } = {}) {
  const ctx = await browser.newContext({ viewport, javaScriptEnabled: js, ...context });
  t.after(() => ctx.close());
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);   // the machines of GitHub can be slow
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  if (clock) await page.addInitScript(MANUAL_CLOCK);
  // a real address: after setContent() on a blank page Chromium no longer tells an element that the pointer has left it
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${CSS}</style><style>body{margin:0}${css}</style></head><body>${body}<script>${INLINE}</script></body></html>`;
  await page.route('http://kinetik.test/**', route => route.fulfill(new URL(route.request().url()).pathname === '/' ? { contentType: 'text/html', body: html } : { status: 204 }));
  await page.goto('http://kinetik.test/');
  page.errors = errors;
  return page;
}
// interval polling: the default waits for animation frames, which the manual clock holds back
const seenAll = page => page.waitForFunction(() => [...document.querySelectorAll('[data-kx]')].every(e => e.classList.contains('kx-in')), null, { polling: 20 });
const doneAll = (page, sel) => page.waitForFunction(sel => [...document.querySelectorAll(sel)].every(e => e.classList.contains('kx-done')), sel, { polling: 20 });
const frames = (page, n = 2) => page.evaluate(n => new Promise(r => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); }), n);

/* ---------- count ---------- */

const NUMBERS = ['$12,400', '+148.6%', '%12,5', '3,14', '1.234.567 TL', '1,234,567.89', '1.234,50 €', '12.400', '1,23,45,678', '0,500', '0.75',
  '1 234 567', '1 234,5', "1'234'567", '-40%', '−40%', '24/7', '10-20', 'v1.2.3', '24.12.2026', '99.99', '007', '#1', '5'];

test('count: every number format ends exactly as it was written and only grows on the way', async t => {
  const page = await open(t, NUMBERS.map(n => `<p><b data-kx="count" data-kx-duration="6000">${n}</b></p>`).join(''), { clock: true, viewport: { width: 1000, height: 2400 } });
  await seenAll(page);
  const seen = await page.evaluate(() => {
    const els = [...document.querySelectorAll('b')], log = els.map(() => []);
    const look = () => els.forEach((b, k) => { const c = b.cloneNode(true); c.querySelectorAll('kx-sr').forEach(e => e.remove()); log[k].push(c.textContent); });
    for (let i = 0; i < 45; i++) { look(); step(160); }
    look();
    return log;
  });
  seen.forEach((log, i) => {
    const text = NUMBERS[i];
    assert.equal(log.at(-1), text, `"${text}" settles on "${log.at(-1)}"`);
    const digits = log.map(s => Number(s.replace(/\D/g, '')));
    for (let k = 1; k < digits.length; k++) assert.ok(digits[k] >= digits[k - 1], `"${text}" goes backwards: ${log[k - 1]} → ${log[k]}`);
    // what surrounds the number never changes, and no frame uses a separator the text does not have
    const allowed = new Set(text.replace(/\d/g, ''));
    for (const s of log) for (const c of s.replace(/\d/g, '')) assert.ok(allowed.has(c), `"${text}" shows "${s}" on the way`);
  });
});

test('count and scramble keep the markup inside them', async t => {
  const page = await open(t, `<strong id="c" data-kx="count" data-kx-duration="50">$<em>12,400</em><small>/mo</small></strong>
    <p id="s" data-kx="scramble" data-kx-duration="50">Decode <em>this</em></p>`);
  await doneAll(page, '#c, #s');
  assert.equal(await page.$eval('#c', e => e.innerHTML), '$<em>12,400</em><small>/mo</small>');
  assert.equal(await page.$eval('#s', e => e.innerHTML), 'Decode <em>this</em>');
});

test('scramble never shows half a character', async t => {
  const text = 'Ça va 👩‍🚀 🇹🇷 é ok';
  const page = await open(t, `<p data-kx="scramble" data-kx-duration="4000">${text}</p>`, { clock: true });
  await seenAll(page);
  const log = await page.evaluate(() => { const v = document.querySelector('kx-v'), out = []; for (let i = 0; i < 40; i++) { step(160); out.push(v.textContent); } return out; });
  assert.equal(log.at(-1), text);
  const whole = new Set(['👩‍🚀', '🇹🇷', 'é', 'Ç']);
  for (const s of log) for (const { segment: g } of new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)) {
    if (/^[ -~]$/.test(g)) continue;   // plain ASCII: settled letters and the random glyphs
    assert.ok(whole.has(g.normalize('NFC')) || whole.has(g), `broken character ${JSON.stringify(g)} in ${JSON.stringify(s)}`);
  }
});

test('turning on reduced motion finishes a running count and scramble at once', async t => {
  const page = await open(t, `<b id="c" data-kx="count" data-kx-duration="60000">$12,400</b><p id="s" data-kx="scramble" data-kx-duration="60000">Decode this</p>`);
  await seenAll(page);
  await frames(page, 3);
  assert.notEqual(await page.$eval('#c kx-v', e => e.textContent), '$12,400');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await frames(page, 3);
  assert.equal(await page.$eval('#c', e => e.innerHTML), '$12,400');
  assert.equal(await page.$eval('#s', e => e.innerHTML), 'Decode this');
});

test('text that the page changes itself stays changed', async t => {
  const page = await open(t, '<main></main>');
  await page.evaluate(() => {
    document.querySelector('main').innerHTML = '<b id="c" data-kx="count" data-kx-duration="400">1200 users</b><p id="s" data-kx="scramble" data-kx-duration="400">Offline</p>';
    const nodes = { c: document.getElementById('c').firstChild, s: document.getElementById('s').firstChild };
    Kinetik.init();
    for (const [id, text] of [['c', '3400 users'], ['s', 'Online']]) { const el = document.getElementById(id), own = nodes[id]; Kinetik.reveal(el); own.nodeValue = text; }   // what React does on a new state: it holds the node it made
  });
  await page.waitForFunction(() => !document.querySelector('kx-v'));
  assert.equal(await page.$eval('#c', e => e.innerHTML), '3400 users');
  assert.equal(await page.$eval('#s', e => e.innerHTML), 'Online');
});

/* ---------- split ---------- */

const TEXTS = `<h1 id="a" data-kx="split" style="font:700 60px/1 serif;width:600px">AVATAR Type <em>To</em> <small style="font-size:20px">small</small> Way</h1>
  <h2 id="b" data-kx="split" data-kx-mode="chars" style="font:700 60px/1 serif;width:600px">AVATAR Type To Wave</h2><p id="s" data-kx="scramble">Decode <a href="#x">this</a> now</p><p id="c" data-kx="count">$<em>12,400</em> saved</p>
  <ul id="u" data-kx="stagger"><li>a</li><li style="color:red">b</li></ul><svg id="d" data-kx="draw" viewBox="0 0 9 9" width="90"><path d="M0 0L9 9" stroke="#000"></path></svg>`;
// Where every letter stands: [letter, x, y, x of its box when a box starts with it]. Safari gives the place of a letter in whole
// pixels, rounded down, but the place of a box exactly.
const letters = page => page.evaluate(() => [...document.querySelectorAll('h1,h2')].flatMap(h => {
  const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT), out = [];
  while (w.nextNode()) {
    const n = w.currentNode, box = n.parentElement.closest('kx-u');
    if (n.parentElement.closest('kx-sr')) continue;
    for (const c of n.nodeValue.matchAll(/\S/g)) { const r = document.createRange(); r.setStart(n, c.index); r.setEnd(n, c.index + 1); const b = r.getBoundingClientRect(); out.push([c[0], b.left, b.top, box && c.index === 0 ? box.getBoundingClientRect().left : null]); }
  }
  return out;
}));
const moves = ([, x, y, exact], after) => Math.abs(y - after[2]) > 1 ||
  (engine === 'webkit' ? exact !== null && (exact - after[1] < -0.05 || exact - after[1] > 1.05) : Math.abs(x - after[1]) > 0.6);

test('an effect changes the content only while it runs, then the page has its own nodes back', async t => {
  const page = await open(t, '<main></main>');
  const r = await page.evaluate(async html => {
    const main = document.querySelector('main'); main.innerHTML = html;
    const text = () => [...document.querySelectorAll('main *')].flatMap(e => [...e.childNodes].filter(n => n.nodeType === 3 && n.nodeValue.trim()));
    const clean = () => main.innerHTML.replace(/ class="[^"]*"/g, '').replace(/ style=""/g, ''), nodes = text(), start = clean();
    Kinetik.init(main);
    const waiting = clean();
    await new Promise(r => setTimeout(r, 300)); const running = !!document.querySelector('kx-u') && !!document.querySelector('kx-v');
    await new Promise(r => setTimeout(r, 2300)); const after = text();
    return { start, waiting, running, end: clean(), same: after.length === nodes.length && after.every((n, i) => n === nodes[i]) };
  }, TEXTS);
  assert.equal(r.waiting, r.start, 'the content was changed before it was seen');
  assert.ok(r.running, 'nothing moved');
  assert.equal(r.end, r.start);
  assert.ok(r.same, 'the text nodes are copies: a framework that holds the originals would fail');
});

test('letters stand in the same place during the reveal and after it', async t => {
  const page = await open(t, TEXTS, { css: ':root{--kx-dur:2s}' });
  await page.waitForFunction(() => document.querySelectorAll('h1 kx-u, h2 kx-u').length > 10, null, { polling: 5 });
  await page.addStyleTag({ content: '.kx-u{transition:none !important}' });   // the last frame of the movement
  const during = await letters(page);
  await page.waitForFunction(() => !document.querySelector('kx-u'));
  const after = await letters(page);
  assert.equal(during.length, after.length);
  during.forEach((d, i) => assert.ok(!moves(d, after[i]), `"${d[0]}" (${i}) moves from ${d.slice(1)} to ${after[i].slice(1, 3)}`));
});

for (const mode of ['rise', 'chars']) test(`lines break at the same words during the reveal and after it: ${mode}`, async t => {
  const text = 'Typography that Teases: We Tune To Every Voyage <em>AVA</em> Takes, You Know Why Today', widths = Array.from({ length: 24 }, (_, i) => 330 + i * 17);
  const page = await open(t, widths.map((w, i) => `<h2 data-kx="split" data-kx-mode="${mode}" style="font:700 40px/1 serif;margin:0;text-align:${['left', 'center'][i % 2]};width:${w}px">${text}</h2>`).join(''), { css: ':root{--kx-dur:2s}', viewport: { width: 1000, height: 9000 } });
  await seenAll(page);
  await page.addStyleTag({ content: '.kx-u{transition:none !important}' });
  const during = await letters(page);
  await page.waitForFunction(() => !document.querySelector('kx-u'));
  const after = await letters(page), moved = during.filter((d, i) => moves(d, after[i]));
  assert.equal(moved.length, 0, `${moved.length} of ${during.length} letters move at the end`);
});

test('split keeps the reading order when a text mixes directions', async t => {
  const samples = [['rtl', 'אתר עם Claude Code 3 Studio היום'], ['ltr', 'Say שלום עולם today']];
  for (const mode of ['rise', 'chars']) {
    const page = await open(t, samples.map(([dir, text]) => `<h1 dir="${dir}" data-kx="split" data-kx-mode="${mode}" style="font:20px sans-serif">${text}</h1><h1 dir="${dir}" class="plain" style="font:20px sans-serif">${text}</h1>`).join(''));
    await seenAll(page);
    const order = await page.evaluate(() => [...document.querySelectorAll('h1')].map(h => {
      const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT), xs = [];
      while (w.nextNode()) { if (w.currentNode.parentElement.closest('kx-sr')) continue;
        for (const m of w.currentNode.nodeValue.matchAll(/\S/g)) { const r = document.createRange(); r.setStart(w.currentNode, m.index); r.setEnd(w.currentNode, m.index + 1); xs.push([m[0], r.getBoundingClientRect().left]); } }
      return xs.sort((a, b) => a[1] - b[1]).map(x => x[0]).join('');
    }));
    for (let i = 0; i < order.length; i += 2) assert.equal(order[i], order[i + 1], `mode ${mode}`);
  }
});

test('a count inside a split heading runs by itself', async t => {
  const page = await open(t, '<main></main>');
  assert.ok(await page.evaluate(() => {
    document.querySelector('main').innerHTML = '<h2 data-kx="split">We grew <b data-kx="count" data-kx-duration="300">120</b>% this year</h2>';
    Kinetik.init();
    Kinetik.reveal(document.querySelector('h2')); Kinetik.reveal(document.querySelector('b'));
    return document.querySelector('h2 > kx-v') && document.querySelector('b > kx-v') && true;
  }), 'both effects run at the same time');
  await page.waitForFunction(() => !document.querySelector('kx-v'));
  assert.equal(await page.$eval('h2', e => e.textContent), 'We grew 120% this year');
});

test('copying a heading while it moves gives its text once', async t => {
  const page = await open(t, '<h1 data-kx="split">Findable headline</h1>', { css: ':root{--kx-dur:60s}' });
  await seenAll(page);
  assert.equal((await page.evaluate(() => { getSelection().selectAllChildren(document.querySelector('h1')); return String(getSelection()); })).trim(), 'Findable headline');
});

test('split keeps what belongs together: emoji, accents, joined scripts, no-break spaces', async t => {
  const page = await open(t, `<h1 id="a" data-kx="split" data-kx-mode="chars">é👩‍🚀🇹🇷</h1><h1 id="b" data-kx="split" data-kx-mode="chars" dir="rtl">مرحبا</h1>
    <h1 id="c" data-kx="split" style="width:4ch;font:20px monospace">10&nbsp;km run</h1>`);
  await seenAll(page);
  assert.deepEqual(await page.$$eval('#a kx-u', us => us.map(u => u.textContent)), ['é', '👩‍🚀', '🇹🇷']);
  assert.deepEqual(await page.$$eval('#b kx-u', us => us.map(u => u.textContent)), ['مرحبا']);
  assert.deepEqual(await page.$$eval('#c kx-u', us => us.map(u => u.textContent)), ['10\u00a0km', 'run']);
});

/* ---------- reveal on view ---------- */

test('a short element at the very end of the page is revealed', async t => {
  const page = await open(t, `<div style="height:2000px"></div><ul id="end" data-kx="stagger" style="margin:0;padding:0;height:30px"><li>last</li></ul>`);
  await page.evaluate(() => scrollTo(0, 1e6));
  await doneAll(page, '#end');
  assert.equal(await page.$eval('#end > *', e => getComputedStyle(e).opacity), '1');
});

test('a wide row inside a sideways scroller is revealed on a phone', async t => {
  const page = await open(t, `<div style="overflow-x:auto"><ul id="row" data-kx="stagger" style="display:flex;width:9000px;height:60px;margin:0;padding:0"><li>a</li><li>b</li></ul></div><div style="height:2000px"></div>`, { viewport: { width: 375, height: 812 } });
  await doneAll(page, '#row');
  assert.equal(await page.$eval('#row > *', e => getComputedStyle(e).opacity), '1');
});

test('after a stagger has finished, the children follow the page\'s own transitions without its delay', async t => {
  const page = await open(t, `<ul data-kx="stagger" data-kx-stagger="100"><li class="card">1</li><li class="card">2</li><li id="third" class="card">3</li></ul>`, { css: '.card{opacity:1}.card:hover{opacity:.5}' });
  await doneAll(page, 'ul');
  const delay = await page.$eval('#third', e => getComputedStyle(e).transitionDelay);
  assert.ok(delay.split(',').every(d => parseFloat(d) === 0), `hover on the third card waits ${delay}`);
});

test('a tilt card inside a stagger list fades in with the others', async t => {
  const page = await open(t, `<div data-kx="stagger" data-kx-stagger="200"><div>plain</div><div id="tilt" data-kx="tilt">tilt</div></div>`);
  await page.waitForFunction(() => document.querySelector('[data-kx="stagger"]').classList.contains('kx-in'), null, { polling: 5 });
  const s = await page.$eval('#tilt', e => { const c = getComputedStyle(e); return { p: c.transitionProperty, d: c.transitionDelay }; });
  assert.match(s.p, /opacity/, `transition covers only "${s.p}"`);
  assert.match(s.d, /0\.2s/, `delay is ${s.d}`);
});

const CARDS = Array.from({ length: 24 }, (_, i) => `<li style="height:300px"><a href="#${i}">${i}</a></li>`).join('');
const LONG = `<ul id="u" data-kx="stagger" style="margin:0;padding:0">${CARDS}</ul>`;
const visible = page => page.$$eval('#u > *', els => els.map(e => Number(getComputedStyle(e).opacity)));
const PHONE = { viewport: { width: 375, height: 812 }, css: ':root{--kx-dur:200ms}' };

test('in a long list on a phone every card rises when it is seen', async t => {
  const page = await open(t, LONG, PHONE);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#u').children[2]).opacity === '1');
  await page.waitForTimeout(600);
  let now = await visible(page);
  assert.deepEqual(now.slice(3), Array(21).fill(0), 'cards below the screen have risen already');
  assert.equal(await page.$$eval('#u > .kx-rise', els => els.length), 0, 'cards at rest keep the transition of the reveal');
  await page.evaluate(() => scrollTo({ top: 3010, behavior: 'instant' }));
  const wait = await page.waitForFunction(() => { const k = document.querySelector('#u').children; return k[10].classList.contains('kx-rise') && [k[10], k[11], k[12]].map(e => parseFloat(getComputedStyle(e).transitionDelay)); }, null, { polling: 5 });
  assert.deepEqual(await wait.jsonValue(), [0, 0.08, 0.16], 'a card waits for cards that nobody sees');
  await page.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' }));
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#u').lastElementChild).opacity === '1');
  now = await visible(page);
  assert.ok(now.includes(0) && !(await page.$eval('#u', e => e.classList.contains('kx-done'))), 'cards nobody has seen are still to come');
  for (let y = 0; y < 7200; y += 600) { await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y); await page.waitForTimeout(60); }
  await doneAll(page, '#u');
  assert.equal(await page.$eval('#u', e => e.innerHTML), CARDS);
});

test('reveal(), print, focus and destroy() leave no card of a long list hidden', async t => {
  const start = async () => { const page = await open(t, LONG, PHONE); await page.waitForFunction(() => document.querySelector('#u').classList.contains('kx-in')); return page; };
  const all = async page => { await doneAll(page, '#u'); assert.deepEqual(await visible(page), Array(24).fill(1)); };
  let page = await start();
  await page.evaluate(() => Kinetik.reveal(document.querySelector('#u')));
  const last = await page.$eval('#u > :last-child', e => parseFloat(getComputedStyle(e).transitionDelay));
  assert.ok(last > 0.4 && last <= 0.481, `the last of the many waits ${last}s`);
  await all(page);
  page = await start();
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
  await all(page);
  page = await start();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await all(page);
  page = await start();
  await page.$eval('#u > :nth-child(20) a', e => e.focus({ preventScroll: true }));
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#u').children[19]).opacity === '1');
  assert.equal((await visible(page))[18], 0);
  // a carousel copies a card that waits, and a list that is sorted takes one out
  await page.evaluate(() => { const u = document.querySelector('#u'); u.append(u.children[15].cloneNode(true)); document.body.append(u.children[16]); });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#u').lastElementChild).opacity === '1' && getComputedStyle(document.body.lastElementChild).opacity === '1');
  await page.evaluate(() => Kinetik.destroy());
  await page.waitForFunction(() => [...document.querySelectorAll('li')].every(e => getComputedStyle(e).opacity === '1'));
  assert.equal(await page.evaluate(() => document.querySelectorAll('[class], [style*="kx"]').length), 0);
});

test('a card that hangs out of the bar at the bottom is shown too', async t => {
  const page = await open(t, '<div style="position:fixed;left:0;right:0;bottom:0"><ul data-kx="stagger" style="margin:0;padding:0;height:20px"><li style="height:30px">x</li></ul></div><div style="height:3000px"></div>', PHONE);
  await doneAll(page, 'ul');
});

test('draw gives a dashed line its own dashes back', async t => {
  const page = await open(t, `<svg data-kx="draw" viewBox="0 0 100 10" width="300"><line x1="0" y1="5" x2="100" y2="5" stroke="black" stroke-dasharray="4 2" vector-effect="non-scaling-stroke"/></svg>`);
  await doneAll(page, 'svg');
  assert.equal(await page.$eval('line', e => getComputedStyle(e).strokeDasharray.replace(/px|,/g, '')), '4 2');
});

test('content that was not scrolled into view yet is printed', async t => {
  const page = await open(t, `<div style="height:2000px"></div><h2 data-kx="split">Late heading</h2><h2 data-kx="split" data-kx-mode="blur">Blurred heading</h2><ul data-kx="stagger"><li>item</li></ul>
    <svg data-kx="draw" viewBox="0 0 10 10" width="10"><path d="M0 0L10 10" stroke="black"/></svg>`);
  await page.emulateMedia({ media: 'print' });
  const hidden = await page.$$eval('[data-kx], [data-kx] *', els => els.filter(e => { const c = getComputedStyle(e); return c.opacity !== '1' || c.strokeOpacity !== '1' || !['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(c.transform) || parseFloat(c.strokeDashoffset) !== 0; }).map(e => e.outerHTML.slice(0, 60)));
  assert.deepEqual(hidden, []);
});

/* ---------- parallax and progress ---------- */

test('parallax moves by distance from the middle of the screen × speed and stands still when the page does', async t => {
  const speeds = [0.2, 0.5, -0.15, -0.9, 1, 1.5];   // above 1 it counts as 1
  const page = await open(t, `<div style="height:3000px;position:relative">${speeds.map((s, i) => `<i class="p" data-kx="parallax" data-kx-speed="${s}" style="position:absolute;top:900px;left:${i * 60}px;width:40px;height:40px"></i>`).join('')}</div>`);
  const shift = () => page.$$eval('.p', els => els.map(e => parseFloat(getComputedStyle(e).translate.split(' ')[1]) || 0));
  for (const y of [500, 620, 700]) {   // all of them stay on the screen here
    await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y);
    await frames(page, 4);
    const center = 900 + 20 - y - 400;
    const a = await shift(); await frames(page, 1); const b = await shift();
    speeds.forEach((s, i) => {
      const want = -center * Math.min(s, 1);
      assert.ok(Math.abs(a[i] - want) <= 0.6, `speed ${s} at ${y}: ${a[i]} instead of ${want}`);
      assert.equal(a[i], b[i], `speed ${s} keeps moving while the page is still`);
    });
  }
});

test('parallax and magnetic leave the element\'s own transform alone', async t => {
  const page = await open(t, `<div style="height:2000px"><i id="p" data-kx="parallax" class="mid" style="position:absolute;left:500px;top:200px;width:80px;height:80px"></i><a id="m" data-kx="magnetic" class="mid" style="position:absolute;left:300px;top:200px;width:80px;height:80px">x</a></div>`, { css: '.mid{transform:translate(-50%,-50%) rotate(20deg)}' });
  await page.mouse.move(310, 210); await page.waitForTimeout(500); await frames(page, 3);
  for (const id of ['p', 'm']) assert.equal(await page.$eval('#' + id, e => { const m = new DOMMatrix(getComputedStyle(e).transform); return [m.m41, m.m42, Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI)].join(); }), '-40,-40,20', id);
});

test('many parallax layers cost one style pass per frame, not one each', { skip: engine !== 'chromium' && 'only Chromium counts its style passes' }, async t => {
  const page = await open(t, `<div style="height:3000px">${'<i data-kx="parallax" style="display:block;height:20px"></i>'.repeat(30)}</div>`);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const passes = async () => (await cdp.send('Performance.getMetrics')).metrics.find(m => m.name === 'RecalcStyleCount').value;
  const before = await passes();
  await page.evaluate(() => new Promise(r => { let n = 0; const f = () => { scrollTo({ top: ++n * 20, behavior: 'instant' }); n < 20 ? requestAnimationFrame(f) : r(); }; f(); }));
  const each = (await passes() - before) / 20;
  assert.ok(each <= 5, `${each.toFixed(1)} style passes per frame for 30 layers`);
});

test('a parallax layer near the end does not make the page longer', async t => {
  const page = await open(t, `<div style="height:5000px"></div><div data-kx="parallax" data-kx-speed="-0.5" style="height:60px"></div>`);
  await frames(page, 4);
  const extra = await page.evaluate(() => document.documentElement.scrollHeight - 5060);
  assert.ok(extra <= 200, `page grew by ${extra}px`);
});

test('progress stays between 0 and 1 when the page is pulled past its edge', async t => {
  const page = await open(t, `<div data-kx="progress" id="bar"></div><div style="height:3000px"></div>`, { clock: true });
  const read = y => page.evaluate(y => { Object.defineProperty(window, 'scrollY', { value: y, configurable: true }); step(16); return Number(document.getElementById('bar').style.getPropertyValue('--kx-p')); }, y);
  assert.equal(await read(-80), 0);
  assert.equal(await read(99999), 1);
});

/* ---------- marquee ---------- */

// the margin keeps it away from the top left corner, where the browser's own mouse pointer starts and would hold it
const TICKER = '<div id="m" data-kx="marquee" style="margin-top: 60px;"><div><span>one </span><span>two </span></div></div>';
const covered = page => page.evaluate(() => {
  const m = document.getElementById('m'), box = m.getBoundingClientRect();
  const right = Math.max(...[...m.children].filter(c => !c.matches('.kx-sr,.kx-pause')).map(c => c.getBoundingClientRect().right));
  return right >= box.right - 1;
});

test('a short ticker fills a wide screen without a gap', async t => {
  const page = await open(t, TICKER, { clock: true, viewport: { width: 3000, height: 400 } });
  for (let i = 0; i < 20; i++) { await page.evaluate(() => step(60)); assert.ok(await covered(page), `gap after ${i + 1} steps`); }
});

test('the ticker measures itself again when its content changes size', async t => {
  const page = await open(t, TICKER, { css: '#m{font:20px monospace}', clock: true });
  await page.evaluate(() => step(16, 4));
  await page.addStyleTag({ content: '#m{font:60px monospace !important}' });   // what a late web font does
  await page.waitForTimeout(150);
  const { width, xs } = await page.evaluate(() => {
    const m = document.getElementById('m'), xs = [];
    for (let i = 0; i < 700; i++) { step(16); xs.push(-parseFloat(m.style.getPropertyValue('--kx-x'))); }
    return { width: m.querySelector('div').getBoundingClientRect().width, xs };
  });
  const seam = Math.max(...xs);
  assert.ok(seam <= width && seam > width - 3, `the row jumps back at ${seam}px, but one copy is ${width}px wide`);
});

test('space between the copies is part of the round, on left-to-right and right-to-left pages', async t => {
  for (const dir of ['ltr', 'rtl']) for (const way of ['left', 'Right']) for (const css of ['#m{gap:40px}', '#m > div{margin-right:50px}']) {
    const page = await open(t, `<div dir="${dir}">${TICKER.replace('data-kx="marquee"', `data-kx="marquee" data-kx-direction="${way}"`)}</div>`, { css, clock: true, viewport: { width: 700, height: 300 } });
    const r = await page.evaluate(() => {
      step(16, 3);
      const m = document.getElementById('m'), box = m.getBoundingClientRect(), rows = [...m.children].filter(c => !c.matches('.kx-sr,.kx-pause'));
      const round = Math.abs(rows[1].getBoundingClientRect().left - rows[0].getBoundingClientRect().left), out = { jump: 0, gap: 0, dir: 0 };
      let last = rows[0].getBoundingClientRect().left;
      for (let i = 0; i < 400; i++) {
        step(16);
        const x = rows[0].getBoundingClientRect().left, moved = ((x - last) % round + round * 1.5) % round - round / 2; last = x;   // the row looks the same after every full round
        out.jump = Math.max(out.jump, Math.abs(moved)); out.dir += moved;
        const rects = rows.map(c => c.getBoundingClientRect());
        out.gap = Math.max(out.gap, Math.min(...rects.map(b => b.left)) - box.left, box.right - Math.max(...rects.map(b => b.right)));
      }
      return out;
    });
    const what = `${dir} ${way} ${css}`;
    assert.ok(r.jump < 2, `${what}: jumps ${r.jump.toFixed(1)}px in one frame`);
    assert.ok(r.gap <= 51, `${what}: ${r.gap.toFixed(0)}px of the box stay empty`);
    assert.equal(r.dir < 0 ? 'left' : 'right', way.toLowerCase(), what);
  }
});

test('a framework that rewrites the class attribute hides nothing and does not break the ticker', async t => {
  const page = await open(t, `<ul id="u" data-kx="stagger"><li>a</li></ul><h2 id="h" data-kx="split">Title</h2><div style="height:2000px"></div><ul id="late" data-kx="stagger"><li>b</li></ul>${TICKER}`);
  await doneAll(page, '#u, #h');
  await page.evaluate(() => ['u', 'h', 'late', 'm'].forEach(id => { document.getElementById(id).className = 'mine'; }));
  await frames(page, 3);
  assert.deepEqual(await page.$$eval('#u > *, #h, #late > *', els => els.map(e => getComputedStyle(e).opacity)), ['1', '1', '1']);
  assert.equal(await page.$eval('#m', e => getComputedStyle(e).display), 'flex', 'the ticker fell apart');
});

test('the pause button is not cut off on a thin ticker', async t => {
  const page = await open(t, '<p>above</p><div id="m" data-kx="marquee" style="font-size:14px;line-height:20px;margin-top:40px"><div><span>one </span><span>two </span></div></div><p>below</p>');
  await frames(page, 3);
  const hit = await page.$eval('.kx-pause', b => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2; return [r.height, document.elementFromPoint(x, r.top + 2)?.closest('.kx-pause') === b, document.elementFromPoint(x, r.bottom - 2)?.closest('.kx-pause') === b]; });
  assert.deepEqual(hit, [32, true, true]);
});

test('a ticker stays as wide as its place in a grid or a flex row', async t => {
  for (const css of ['display:grid', 'display:grid;place-items:center', 'display:flex']) {
    const page = await open(t, `<div style="width:300px;${css}">${TICKER.replace('style="', 'style="width:100%;')}</div>`);
    await frames(page, 3);
    const [ticker, button] = await page.$$eval('#m, .kx-pause', els => els.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.right]; }));
    assert.deepEqual(ticker, [0, 300], css);
    assert.ok(button[1] <= 300, `${css}: the pause button is at ${button[0]}px, outside of the box`);
  }
});

test('a ticker that is off the screen does no work', async t => {
  const page = await open(t, `<div style="height:3000px"></div>${TICKER}`);
  await page.waitForTimeout(200);
  const x = () => page.$eval('#m', e => e.style.getPropertyValue('--kx-x'));
  const a = await x(); await page.waitForTimeout(200); assert.equal(await x(), a, 'it moves where nobody can see it');
  await page.evaluate(() => scrollTo(0, 1e6)); await page.waitForTimeout(200);
  const b = await x(); await page.waitForTimeout(200); assert.notEqual(await x(), b, 'it stands still on the screen');
});

test('pause stops every endless animation, also a later one, but no entrance', async t => {
  const page = await open(t, '<i id="loop" class="kx-blob" style="display:block;width:40px"></i><i id="own" class="spin">o</i>', { css: '@keyframes spin{to{rotate:360deg}}@keyframes in{from{opacity:0}to{opacity:1}}.spin{animation:spin 1s linear infinite}.toast{animation:in .1s both}' });
  const running = () => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').map(a => a.effect.target.id));
  assert.deepEqual((await running()).sort(), ['loop', 'own']);
  await page.evaluate(() => { Kinetik.pause(); document.body.insertAdjacentHTML('beforeend', '<i id="late" class="spin">l</i><b id="toast" class="toast">Saved</b>'); });
  // its animation may still run in the moment the opacity reaches 1
  await page.waitForFunction(() => { const toast = document.getElementById('toast'); return getComputedStyle(toast).opacity === '1' && !toast.getAnimations().some(a => a.playState === 'running'); }).catch(() => assert.fail('a message that came in while paused stays invisible'));
  assert.deepEqual(await running(), []);
  await page.evaluate(() => Kinetik.play());
  assert.deepEqual((await running()).sort(), ['late', 'loop', 'own']);
});

test('logos that load late do not make the ticker jump', async t => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="40"><rect width="200" height="40"/></svg>';
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 300 } }); t.after(() => ctx.close());
  const page = await ctx.newPage(); await page.addInitScript(MANUAL_CLOCK);
  await page.route('http://kinetik.test/**', async route => {
    if (!route.request().url().endsWith('.svg')) return route.fulfill({ contentType: 'text/html', body: `<!doctype html><style>${CSS}</style><style>#m{margin-top:60px}#m>div{display:flex;gap:40px;margin-right:40px}</style><div id="m" data-kx="marquee"><div>${Array.from({ length: 8 }, (_, i) => `<img src="/${i}.svg" alt="logo ${i}">`).join('')}</div></div><script>${INLINE}</script>` });
    await new Promise(r => setTimeout(r, 300)); return route.fulfill({ contentType: 'image/svg+xml', body: svg });
  });
  await page.goto('http://kinetik.test/', { waitUntil: 'commit' }); await page.waitForFunction(() => window.Kinetik && document.querySelector('[data-kx-run]'), null, { polling: 5 });
  await page.evaluate(() => step(16, 5));
  await page.waitForLoadState('load'); await page.waitForTimeout(150);
  const seam = await page.evaluate(() => { let max = 0; const m = document.getElementById('m'); for (let i = 0; i < 2600; i++) { step(16); max = Math.max(max, -parseFloat(m.style.getPropertyValue('--kx-x'))); } return max; });
  assert.ok(Math.abs(seam - 8 * 240) < 3, `the row starts again after ${seam}px instead of ${8 * 240}px`);
});

test('without JavaScript or with reduced motion every ticker item is on the page, not cut off', async t => {
  const long = `<div id="m" data-kx="marquee"><div>${Array.from({ length: 30 }, (_, i) => `<span>item${i} </span>`).join('')}</div></div>`;
  for (const options of [{ js: false }, { reducedMotion: 'reduce' }]) {
    const page = await open(t, long, { viewport: { width: 375, height: 800 }, ...options });
    const cut = await page.$$eval('#m > div:first-of-type > span', els => els.filter(e => e.getBoundingClientRect().right > innerWidth + 1).length);
    assert.equal(cut, 0, `${cut} of 30 items are cut off with ${JSON.stringify(options)}`);
  }
});

test('a link in a ticker is on screen when the keyboard reaches it, and the ticker goes on afterwards', async t => {
  const links = Array.from({ length: 12 }, (_, i) => `<a href="#${i}" style="display:inline-block;width:150px">link ${i}</a>`).join('');
  const page = await open(t, `<div id="m" data-kx="marquee"><div>${links}</div></div><button id="after">after</button>`, { viewport: { width: 500, height: 400 } });
  for (let i = 0; i < 8; i++) await page.keyboard.press('Tab');
  await frames(page, 3);
  const r = await page.evaluate(() => { const b = document.activeElement.getBoundingClientRect(); return { text: document.activeElement.textContent, left: b.left, right: b.right }; });
  assert.equal(r.text, 'link 7');
  assert.ok(r.left >= -1 && r.right <= 501, `focused link sits at ${r.left}…${r.right}`);
  await page.focus('#after'); await frames(page, 3);
  assert.equal(await page.$eval('#m', e => e.scrollLeft), 0, 'the box stays scrolled');
  assert.ok(await covered(page), 'gap after focus left');
});

test('copies of a ticker do not repeat ids', async t => {
  const page = await open(t, '<div data-kx="marquee"><div id="track"><span id="logo">a</span></div></div>');
  assert.deepEqual(await page.evaluate(() => ['track', 'logo'].map(i => document.querySelectorAll('#' + i).length)), [1, 1]);
});

for (const [name, field] of Object.entries({
  radio: '<input type="radio" name="size" value="L" checked>', text: '<input name="mail" value="a@b.c">', hidden: '<input type="hidden" name="id" value="7">',
  select: '<select name="size"><option>L</option></select>', textarea: '<textarea name="note">Hi</textarea>', editable: '<b contenteditable="true">Edit me</b>', 'custom element': '<x-field></x-field>',
})) test(`a ticker with a form field stands still and leaves the form alone: ${name}`, async t => {
  const page = await open(t, `<script>customElements.define('x-field', class extends HTMLElement {
      static formAssociated = true;
      constructor() { super(); this.attachInternals().setFormValue('7'); }
    })</script><form id="f"><div data-kx="marquee"><div>Join us ${field} <button>Sign up</button></div></div></form>
    <form id="bare"><div data-kx="marquee">${field}</div></form>`);
  const sent = () => page.evaluate(() => ['f', 'bare'].map(id => new URLSearchParams(new FormData(document.getElementById(id))).toString()));
  const before = await page.evaluate(() => { Kinetik.destroy(); return true; }) && await sent();
  await page.evaluate(() => { Kinetik.init(); }); await frames(page);
  assert.deepEqual(await sent(), before);
  assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('.kx-copy').length, document.querySelectorAll('[data-kx-run]').length, [...document.querySelectorAll('.kx-pause')].filter(b => b.offsetWidth).length]), [0, 0, 0]);
});

for (const [name, last, reducedMotion] of [['with reduced motion', '<a id="last" href="#x">Wheat bread</a>', 'reduce'], ['with a form field', '<input id="last">', 'no-preference']])
  test(`a ticker that stands still ${name} can be scrolled to its end`, async t => {
    const items = Array.from({ length: 6 }, (_, i) => `<span style="flex:none;width:150px"><a href="#${i}">Bread ${i}</a></span>`).join('');
    const page = await open(t, `<div id="m" data-kx="marquee"><div style="display:flex">${items}<span style="flex:none;width:200px">${last}</span></div></div>`, { viewport: { width: 375, height: 400 }, reducedMotion });
    const visible = () => page.evaluate(() => { const b = document.getElementById('last').getBoundingClientRect(); return b.left >= -1 && b.right <= 376; });
    assert.equal(await visible(), false);
    await page.evaluate(() => { document.getElementById('m').scrollLeft = 9999; });
    await page.waitForTimeout(200);
    assert.equal(await visible(), true, 'scrolled');
    await page.evaluate(() => { document.getElementById('m').scrollLeft = 0; document.getElementById('last').focus(); });
    await page.waitForTimeout(500);
    // Safari scrolls a field only until its text cursor shows
    assert.ok(await page.evaluate(() => document.getElementById('last').getBoundingClientRect().left < 375), 'focused');
  });

test('copied buttons are no part of the form', async t => {
  const page = await open(t, '<form id="f"><div data-kx="marquee"><div><button name="go">Go</button> <output name="sum">1</output> <button is="my-button" type="button">Not loaded</button></div></div></form>');
  await frames(page);
  assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('.kx-copy').length > 0, ['go', 'sum'].map(n => document.getElementById('f').elements[n].nodeType)]), [true, [1, 1]]);
  assert.deepEqual(page.errors, []);
  const sent = await page.evaluate(() => {
    let sent = 0;
    document.getElementById('f').addEventListener('submit', e => { e.preventDefault(); sent++; });
    document.querySelector('.kx-copy button').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    return sent;
  });
  assert.equal(sent, 1, 'a click on a copied button with a key held');
});

test('a form element whose script loads later stops the ticker', async t => {
  const page = await open(t, '<form id="f"><div data-kx="marquee"><div>Join us <x-late></x-late></div></div></form>');
  await frames(page);
  assert.ok(await page.evaluate(() => document.querySelectorAll('.kx-copy').length));
  await page.evaluate(() => { customElements.define('x-late', class extends HTMLElement { static formAssociated = true; }); });
  await frames(page);
  assert.equal(await page.evaluate(() => document.querySelectorAll('.kx-copy').length), 0);
});

test('a ticker stops when a form field comes into its row, and goes on when it leaves', async t => {
  const page = await open(t, TICKER);
  const copies = () => page.evaluate(() => [document.querySelectorAll('.kx-copy').length > 0, document.querySelectorAll('[data-kx-run]').length]);
  await frames(page);
  assert.deepEqual(await copies(), [true, 1]);
  await page.evaluate(() => document.querySelector('[data-kx="marquee"] > :not(.kx-sr):not(.kx-copy)').insertAdjacentHTML('beforeend', '<input id="late">'));
  await frames(page);
  assert.deepEqual(await copies(), [false, 0]);
  await page.evaluate(() => document.getElementById('late').remove());
  await frames(page); await frames(page);
  assert.deepEqual(await copies(), [true, 1]);
});

test('scrolling speeds the ticker up equally on 60 Hz and 120 Hz screens', async t => {
  const run = async hz => {
    const page = await open(t, TICKER + '<div style="height:90000px"></div>', { clock: true });
    return page.evaluate(hz => {
      let y = 0, last = 0, moved = 0; const m = document.getElementById('m'), w = m.querySelector('div').getBoundingClientRect().width;
      Object.defineProperty(window, 'scrollY', { get: () => y, configurable: true });
      for (let i = 0; i < hz; i++) { y += 2400 / hz; step(1000 / hz); const x = -parseFloat(m.style.getPropertyValue('--kx-x')); moved += (x - last + w) % w; last = x; }
      return moved;
    }, hz);
  };
  const [a, b] = [await run(60), await run(120)];
  assert.ok(Math.abs(a - b) / a < 0.08, `one second of scrolling moves it ${a.toFixed(0)}px at 60 Hz and ${b.toFixed(0)}px at 120 Hz`);
});

/* ---------- pointer effects ---------- */

test('magnetic follows the pointer by the documented share of the distance', async t => {
  const page = await open(t, '<a id="b" data-kx="magnetic" data-kx-strength="0.5" style="position:absolute;left:200px;top:200px;width:200px;height:100px">go</a>');
  for (let i = 0; i < 12; i++) { await page.mouse.move(360 + (i % 2), 250); await page.waitForTimeout(60); }
  await page.waitForTimeout(600); await page.mouse.move(360, 250); await page.waitForTimeout(600);
  const x = await page.$eval('#b', e => parseFloat(getComputedStyle(e).translate) || 0);
  assert.ok(Math.abs(x - 30) < 1.5, `60px from the middle at strength 0.5 moves it ${x.toFixed(1)}px instead of 30px`);
});

test('pointer effects stay off on touch screens', async t => {
  const page = await open(t, '<div id="a" data-kx="spotlight" style="width:300px;height:200px">a</div>', { hasTouch: true, isMobile: true });
  await page.$eval('#a', e => e.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'touch', clientX: 20, clientY: 20 })));
  assert.equal(await page.$eval('#a', e => e.classList.contains('kx-lit')), false);
});

/* ---------- lifecycle ---------- */

const EVERYTHING = `<h1 data-kx="split" style="color: red;">Motion <em>that</em><br>earns</h1><p data-kx="scramble">Decode <b>me</b></p><b data-kx="count">$12,400</b>
  <ul data-kx="stagger"><li>a</li><li style="color: blue;">b</li></ul><svg data-kx="draw" viewBox="0 0 9 9"><path d="M0 0L9 9" stroke="#000"></path></svg><a data-kx="magnetic">m</a><div data-kx="tilt">t</div>
  <div data-kx="spotlight">s</div><i data-kx="parallax">p</i><div data-kx="marquee"><div><span>x</span><span>y</span></div></div><div data-kx="progress"></div><button data-kx-pause="">Stop</button>`;

test('destroy() gives back the markup the page started with', async t => {
  const page = await open(t, '<main></main>');
  const [before, after] = await page.evaluate(async html => {
    const main = document.querySelector('main'); main.innerHTML = html;
    const clean = () => main.innerHTML.replace(/ (class|style)=""/g, '');
    const start = clean();
    Kinetik.init(); await new Promise(r => setTimeout(r, 1200)); Kinetik.pause(); Kinetik.destroy();
    return [start, clean()];
  }, EVERYTHING);
  assert.equal(after, before);
  assert.equal(await page.evaluate(() => document.documentElement.className), '');
});

test('init() works again after destroy(), as when React mounts a component twice', async t => {
  const page = await open(t, `<div style="height:1500px"></div><section id="s"><h2 data-kx="split">Later heading</h2><ul data-kx="stagger"><li>item</li></ul><b data-kx="count" data-kx-duration="50">12,5</b></section>`);
  await page.evaluate(() => { Kinetik.destroy(); Kinetik.init(); Kinetik.destroy(); Kinetik.init(); scrollTo(0, 1e6); });
  assert.equal(await page.evaluate(() => { Kinetik.reveal(document.querySelector('#s h2')); return document.querySelectorAll('#s h2 kx-sr').length; }), 1, 'one reader text per text');
  await doneAll(page, '#s [data-kx]');
  assert.equal(await page.$eval('#s', e => e.textContent), 'Later headingitem12,5');
  const hidden = await page.$$eval('#s, #s *', els => els.filter(e => getComputedStyle(e).opacity !== '1' || new DOMMatrix(getComputedStyle(e).transform).m42).length);
  assert.equal(hidden, 0);
});

test('init(element) includes the element itself', async t => {
  const page = await open(t, '<main></main>');
  const ok = await page.evaluate(() => { const h = document.createElement('h2'); h.setAttribute('data-kx', 'split'); h.textContent = 'Added later'; document.querySelector('main').append(h); Kinetik.init(h); return h.classList.contains('kx-wait'); });
  assert.ok(ok);
});

test('init() with something that is not an element says so', async t => {
  const page = await open(t, '<p>x</p>');
  for (const wrong of ['{ current: document.body }', '"#hero"']) assert.match(await page.evaluate(w => { try { Kinetik.init(eval('(' + w + ')')); return 'no error'; } catch (e) { return e.message; } }, wrong), /needs an element/);
});

test('an unknown effect name is reported and changes nothing', async t => {
  const page = await open(t, '<main></main>'); const said = [];
  page.on('console', m => said.push(m.text()));
  await page.evaluate(() => { const m = document.querySelector('main'); m.innerHTML = '<p data-kx="Split">a</p><p data-kx="stagger tilt">b</p>'; Kinetik.init(); });
  assert.equal(said.filter(s => /no effect called/.test(s)).length, 2, said.join(' | '));
  assert.equal(await page.$eval('main', e => e.innerHTML), '<p data-kx="Split">a</p><p data-kx="stagger tilt">b</p>');
});

test('destroy(element) leaves the rest of the page running', async t => {
  const page = await open(t, `<section id="a"><h2 data-kx="split">One</h2></section><section id="b"><h2 data-kx="split">Two</h2>${TICKER}</section>`);
  await page.evaluate(() => Kinetik.destroy(document.getElementById('a')));
  assert.equal(await page.$eval('#a', e => e.innerHTML.replace(/ (class|style)=""/g, '')), '<h2 data-kx="split">One</h2>');
  assert.equal(await page.$eval('#b h2', e => /kx-(wait|in)/.test(e.className)), true, 'the other section lost its effect');
  const x = () => page.$eval('#m', e => e.style.getPropertyValue('--kx-x'));
  const a = await x(); await frames(page, 6); assert.notEqual(a, await x(), 'the ticker stopped');
});

test('elements that have left the page are let go at the next init()', async t => {
  const page = await open(t, '<main></main>');
  const left = await page.evaluate(html => {
    const main = document.querySelector('main'), gone = [];
    for (let i = 0; i < 5; i++) { const d = document.createElement('div'); d.innerHTML = html; main.append(d); Kinetik.init(d); d.remove(); gone.push(d); }
    Kinetik.init();
    return gone.filter(d => d.querySelector('.kx-copy, .kx-pause, .kx-wait, kx-sr')).length;
  }, EVERYTHING);
  assert.equal(left, 0, `${left} of 5 removed parts are still held`);
});

test('data-kx-manual waits for init(), as a page that hydrates needs', async t => {
  const ctx = await browser.newContext(); t.after(() => ctx.close());
  const page = await ctx.newPage(); await page.goto('about:blank');
  await page.setContent(`<!doctype html><style>${CSS}</style><ul data-kx="stagger"><li>a</li></ul><script data-kx-manual>${INLINE}</script>`);
  assert.equal(await page.$eval('ul', e => e.outerHTML), '<ul data-kx="stagger"><li>a</li></ul>');
  assert.equal(await page.evaluate(() => { Kinetik.init(); return document.querySelector('ul').className; }), 'kx-wait');
});

test('elements that leave the page leave the loop', async t => {
  const page = await open(t, '<i id="p" data-kx="parallax">x</i><div data-kx="progress"></div><div style="height:3000px"></div>');
  const reads = await page.evaluate(async () => {
    const p = document.getElementById('p'); let n = 0; const orig = p.getBoundingClientRect.bind(p);
    p.getBoundingClientRect = () => { n++; return orig(); };
    p.remove(); await new Promise(r => setTimeout(r, 200)); n = 0;
    scrollTo(0, 500); await new Promise(r => setTimeout(r, 200)); return n;
  });
  assert.equal(reads, 0, `measured ${reads} times after it was removed`);
});

test('loading the script twice keeps one running copy', async t => {
  const page = await open(t, TICKER);
  const same = await page.evaluate(js => { const first = window.Kinetik; const s = document.createElement('script'); s.textContent = js; document.head.append(s); return window.Kinetik === first; }, JS);
  assert.ok(same);
});

test('runs under a strict content security policy', async t => {
  const ctx = await browser.newContext(); t.after(() => ctx.close());
  const page = await ctx.newPage(); const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', e => errors.push(String(e)));
  await page.route('http://kinetik.test/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/kinetik.js') return route.fulfill({ contentType: 'text/javascript', body: JS });
    if (url.pathname === '/kinetik.css') return route.fulfill({ contentType: 'text/css', body: CSS });
    return route.fulfill({ contentType: 'text/html', headers: { 'content-security-policy': "default-src 'none'; img-src data:; script-src 'self'; style-src 'self'; require-trusted-types-for 'script'" },
      body: `<!doctype html><link rel="stylesheet" href="/kinetik.css"><link rel="icon" href="data:,"><script src="/kinetik.js" defer></script>${EVERYTHING.replace(/ style="[^"]*"/g, '')}` });
  });
  await page.goto('http://kinetik.test/');
  await page.waitForFunction(() => document.querySelector('[data-kx="split"].kx-done'));
  assert.deepEqual(errors, []);
});

/* ---------- each effect in the middle of its way ---------- */

// Holds every running animation and transition at the given time, so a test can look at one moment for as long as it likes.
const holdAt = (page, ms) => page.evaluate(ms => document.getAnimations().forEach(a => { a.pause(); a.currentTime = ms; }), ms);
const SLOW = ':root{--kx-dur:10s}';
const lowered = page => page.$$eval('kx-u', els => els.map(e => new DOMMatrix(getComputedStyle(e).transform).m42 / e.offsetHeight));
const box = (page, sel) => page.$eval(sel, e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });

test('split raises one word after the other, and with the mode chars one letter after the other', async t => {
  for (const [mode, pieces] of [['rise', 3], ['chars', 9]]) {
    const page = await open(t, `<h1 data-kx="split" data-kx-mode="${mode}" data-kx-stagger="1000">One two six</h1>`, { css: SLOW });
    await seenAll(page); await frames(page);
    await holdAt(page, 1500);
    const now = await lowered(page);
    assert.equal(now.length, pieces, mode);
    assert.ok(now[0] > 0.05 && now[0] < now[1] && now[1] < 1.19, `${mode}: the first two are ${now[0]} and ${now[1]} of their height below their place`);
    assert.ok(Math.abs(now[2] - 1.2) < 0.01, `${mode}: the third has started too early`);
  }
});

test('split with the mode blur sharpens one word after the other', async t => {
  const page = await open(t, '<h1 data-kx="split" data-kx-mode="blur" data-kx-stagger="1000">One two six</h1>', { css: SLOW });
  await seenAll(page); await frames(page);
  await holdAt(page, 1500);
  const now = await page.$$eval('kx-u', els => els.map(e => { const s = getComputedStyle(e); return [parseFloat(s.filter.replace(/\D+/, '')), Number(s.opacity)]; }));
  assert.ok(now[0][0] > 0 && now[0][0] < now[1][0] && now[1][0] < now[2][0], `blur ${now.map(n => n[0])}`);
  assert.ok(now[0][1] < 1 && now[0][1] > now[1][1] && now[1][1] > 0 && now[2][1] === 0, `opacity ${now.map(n => n[1])}`);
});

test('stagger fades the children in and raises them, one after the other', async t => {
  const page = await open(t, '<ul data-kx="stagger" data-kx-stagger="1000"><li>a</li><li>b</li><li>c</li></ul>', { css: SLOW });
  await seenAll(page); await frames(page);
  await holdAt(page, 1500);
  const now = await page.$$eval('li', els => els.map(e => { const s = getComputedStyle(e); return [Number(s.opacity), new DOMMatrix(s.transform).m42]; }));
  assert.ok(now[0][0] < 1 && now[0][0] > now[1][0] && now[1][0] > 0 && now[2][0] === 0, `opacity ${now.map(n => n[0])}`);
  assert.ok(now[0][1] > 0 && now[0][1] < now[1][1] && now[1][1] < now[2][1], `below their place: ${now.map(n => n[1])}`);
});

test('scramble settles the text from its start, and does so again under the pointer', async t => {
  const text = 'decode this line of text';
  const page = await open(t, `<p id="s" data-kx="scramble" data-kx-hover data-kx-duration="4000" style="margin-top:100px">${text}</p>`, { clock: true });
  await seenAll(page);
  const half = async () => { await page.evaluate(() => step(2000)); return page.$eval('kx-v', e => e.textContent); };
  const first = await half();
  assert.equal(first.length, text.length);
  assert.equal(first.slice(0, 8), text.slice(0, 8), `half-way it shows "${first}"`);
  assert.notEqual(first.slice(-8), text.slice(-8), `half-way it shows "${first}"`);
  await doneAll(page, '#s');
  assert.equal(await page.$eval('#s', e => e.innerHTML), text);
  await page.hover('#s');
  const again = await half();
  assert.equal(again.slice(0, 8), text.slice(0, 8));
  assert.notEqual(again.slice(-8), text.slice(-8), `under the pointer it shows "${again}"`);
});

test('draw draws one line after the other from its start', async t => {
  const page = await open(t, '<svg data-kx="draw" data-kx-stagger="500" viewBox="0 0 100 20" width="200"><path d="M0 5H100" stroke="black"/><path d="M0 15H100" stroke="black"/></svg>');
  await seenAll(page); await frames(page);
  await holdAt(page, 800);
  const now = await page.$$eval('path', els => els.map(e => { const s = getComputedStyle(e); return [parseFloat(s.strokeDasharray), parseFloat(s.strokeDashoffset)]; }));
  assert.ok(now.every(n => n[0] >= 100), `the dashes ${now} are shorter than the lines`);
  assert.ok(now[0][1] > 0 && now[0][1] < now[1][1] && now[1][1] < 100, `still missing: ${now.map(n => n[1])}`);
});

test('tilt turns towards the pointer by no more than its maximum and shows a light there', async t => {
  const page = await open(t, '<div id="c" data-kx="tilt" data-kx-max="6" style="position:absolute;left:100px;top:100px;width:300px;height:200px">c</div>');
  await page.mouse.move(130, 200); await page.mouse.move(385, 200);   // 95% of the way to the right edge, half-way down
  await frames(page);
  await page.waitForFunction(() => document.getElementById('c').getAnimations({ subtree: true }).length === 0);
  const [angle, up, light, picture] = await page.$eval('#c', e => {
    const m = new DOMMatrix(getComputedStyle(e).transform), a = getComputedStyle(e, '::after');
    return [Math.asin(-m.m13) * 180 / Math.PI, Math.abs(m.m23), a.opacity, a.backgroundImage];
  });
  assert.ok(angle > 5 && angle <= 6, `it turns by ${angle.toFixed(2)}° and not by about 5.4°, 90% of its maximum`);
  assert.ok(up < 0.01, 'it also tips forward');
  assert.equal(light, '1', 'no light');
  assert.match(picture, /at 9[45678](\.\d+)?% 50(\.\d+)?%/, 'the light is not under the pointer');
  await page.mouse.move(600, 500);
  await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.getElementById('c')).transform).m13 === 0 && getComputedStyle(document.getElementById('c'), '::after').opacity === '0');
});

test('a tilt card holds still while the pointer rests at its edge', async t => {
  const page = await open(t, '<div id="c" data-kx="tilt" data-kx-max="14" style="position:absolute;left:100px;top:100px;width:300px;height:200px">c</div>');
  await page.evaluate(() => { window.flips = 0; const c = document.getElementById('c'); new MutationObserver(() => { if (!c.classList.contains('kx-tilting')) flips++; }).observe(c, { attributeFilter: ['class'] }); });
  for (const inside of [1, 3]) for (const [x, y] of [[100 + inside, 200], [400 - inside, 200], [250, 100 + inside], [250, 300 - inside], [100 + inside, 100 + inside]]) {
    await page.mouse.move(250, 200);
    await page.evaluate(() => { flips = 0; });
    await page.mouse.move(x, y);
    for (let k = 0; k < 12; k++) { await page.mouse.move(x, y + (k % 2) * 0.25); await page.waitForTimeout(25); }
    assert.equal(await page.evaluate(() => flips), 0, `the card starts anew with the pointer at ${x}, ${y}`);
    assert.equal(await page.$eval('#c', e => e.classList.contains('kx-tilting')), true);
  }
  await page.mouse.move(98, 200);
  await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.getElementById('c')).transform).m13 === 0);
  // a panel that opens over the card takes the pointer
  await page.mouse.move(390, 200);
  await page.waitForFunction(() => document.getElementById('c').classList.contains('kx-tilting'));
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0">panel</div>'));
  await frames(page);   // Firefox finds what is under the pointer in the last picture
  await page.mouse.move(388, 200);
  await page.waitForFunction(() => !document.getElementById('c').classList.contains('kx-tilting'));
  await page.evaluate(() => document.body.lastElementChild.remove());
  await page.mouse.move(380, 200);
  await page.waitForFunction(() => document.getElementById('c').classList.contains('kx-tilting'));
  await page.evaluate(() => Kinetik.destroy());
  await page.mouse.move(350, 200);
  assert.equal(await page.$eval('#c', e => e.getAttribute('class')), null);
  await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.getElementById('c')).transform).m13 === 0);
});

test('spotlight puts its light under the pointer', async t => {
  const page = await open(t, '<div id="c" data-kx="spotlight" style="position:absolute;left:100px;top:100px;width:300px;height:200px">c</div>');
  const light = () => page.$eval('#c', e => { const s = getComputedStyle(e, '::before'); return [s.opacity, s.backgroundImage]; });
  assert.equal((await light())[0], '0');
  await page.mouse.move(140, 160);
  await page.waitForFunction(() => getComputedStyle(document.getElementById('c'), '::before').opacity === '1');
  assert.match((await light())[1], /at 40px 60px/);
  await page.mouse.move(600, 500);
  await page.waitForFunction(() => getComputedStyle(document.getElementById('c'), '::before').opacity === '0');
});

test('magnetic goes to its place in one movement, also when the pointer moves on', async t => {
  const page = await open(t, '<a id="b" data-kx="magnetic" data-kx-strength="0.5" style="position:absolute;left:200px;top:200px;width:200px;height:100px">go</a>');
  await page.mouse.move(320, 250); await page.mouse.move(360, 250);
  await holdAt(page, 100);
  const x = async () => (await box(page, '#b')).x - 200;
  const early = await x();
  assert.ok(early > 1 && early < 29, `after a tenth of a second it is at ${early}px of 30px`);
  await page.mouse.move(361, 250); await holdAt(page, 0);
  assert.ok(Math.abs(await x() - early) < 1.5, `it jumps from ${early}px to ${await x()}px`);
});

test('progress fills from the start as far as the page is scrolled', async t => {
  const page = await open(t, '<div id="bar" data-kx="progress" style="position:fixed;left:0;top:0;width:400px;height:4px"></div><div style="height:2800px"></div>');
  await page.evaluate(() => scrollTo({ top: 500, behavior: 'instant' }));
  await frames(page, 3);
  const bar = await box(page, '#bar');
  assert.ok(Math.abs(bar.x) < 0.5 && Math.abs(bar.width - 100) < 0.5, `a quarter down it goes from ${bar.x}px over ${bar.width}px instead of 100px`);
});

test('a ticker moves by its speed in its direction and rests under the pointer, under the focus and on pause', async t => {
  const strip = (id, more) => `<div id="${id}" data-kx="marquee" ${more} style="margin-top:60px;"><div><span style="display:inline-block;width:900px">one <a href="#x">two</a></span></div></div>`;
  const page = await open(t, strip('m', 'data-kx-speed="100"') + strip('r', 'data-kx-direction="right"'), { clock: true });
  const run = () => page.evaluate(() => { const x = () => ['m', 'r'].map(id => parseFloat(document.getElementById(id).style.getPropertyValue('--kx-x'))), a = x(); step(20, 25); return x().map((b, i) => Math.round(b - a[i])); });
  await page.evaluate(() => step(16, 3));
  assert.deepEqual(await run(), [-50, 30], 'px in half a second at 100 px/s to the left and 60 px/s to the right');
  await page.hover('#m span');
  assert.deepEqual(await run(), [0, 30], 'it moves on under the pointer');
  await page.mouse.move(500, 700);
  await page.focus('#m a');
  await page.evaluate(() => step(16, 3));
  assert.deepEqual(await run(), [0, 30], 'it moves on under the focus');
  await page.evaluate(() => { document.activeElement.blur(); Kinetik.pause(); });
  assert.deepEqual(await run(), [0, 0], 'it moves on although it is paused');
  await page.evaluate(() => Kinetik.play());
  assert.deepEqual(await run(), [-50, 30], 'it does not go on');
});

test('the pause button of a ticker has a name and a state, and works with the mouse while the pointer is on it', async t => {
  const page = await open(t, TICKER, { css: '#m span{padding-right:40px}#m{letter-spacing:9px}' });   // meant for the items
  const [middle, sign] = await page.$eval('.kx-pause', b => { const r = document.createRange(); r.selectNodeContents(b); return [b, r].map(e => { const q = e.getBoundingClientRect(); return q.x + q.width / 2; }); });
  assert.ok(Math.abs(middle - sign) < 1, `the sign is ${sign - middle}px beside the middle of the button`);
  const button = page.getByRole('button', { name: 'Pause motion' });
  const x = () => page.$eval('#m', e => e.style.getPropertyValue('--kx-x'));
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  await button.click();
  assert.equal(await button.getAttribute('aria-pressed'), 'true');
  const rest = await x(); await frames(page, 6);
  assert.equal(await x(), rest, 'it moves on after a click');
  await button.click();
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  await page.waitForFunction(rest => document.getElementById('m').style.getPropertyValue('--kx-x') !== rest, rest);   // the pointer is still there
});

/* ---------- readers ---------- */

test('a reader hears every text once, also while it moves', async t => {
  const written = { split: 'Motion that earns the scroll', chars: 'Letter by letter', count: '$12,400 saved', scramble: 'Decode this now', gradient: 'In one piece' };
  const page = await open(t, `<h1 id="split" data-kx="split">Motion <em>that</em> earns the scroll</h1><h2 id="chars" data-kx="split" data-kx-mode="chars">Letter by letter</h2>
    <p id="count" data-kx="count" data-kx-duration="60000">$<b>12,400</b> saved</p><p id="scramble" data-kx="scramble" data-kx-duration="60000">Decode <b>this</b> now</p>
    <h2 id="gradient" data-kx="split" style="background:linear-gradient(red,blue);-webkit-background-clip:text;background-clip:text">In one piece</h2>`, { css: ':root{--kx-dur:60s}' });
  await seenAll(page); await frames(page, 4);
  const heard = await page.$$eval('[data-kx]', els => Object.fromEntries(els.map(e => {
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let s = '';
    while (w.nextNode()) if (!w.currentNode.parentElement.closest('[aria-hidden="true"]')) s += w.currentNode.nodeValue;
    return [e.id, s];
  })));
  assert.deepEqual(heard, written);
  assert.equal(await page.$$eval('[aria-label]', els => els.length), 0, 'a name on a heading or paragraph is not read out');
  assert.notEqual(await page.$eval('#count kx-v', e => e.textContent), '12,400', 'the counter has to run for this test');
});

/* ---------- ordinary pages ---------- */

test('the lines of the quick start work as they are printed in the README', async t => {
  const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
  const lines = [...readme.matchAll(/```html\n([\s\S]*?)```/g)].map(m => m[1]).find(s => s.includes('data-kx="split"'));
  const page = await open(t, lines, { css: SLOW });
  await page.waitForSelector('h1 kx-u', { state: 'attached' });
  await doneAll(page, '[data-kx="count"]');   // the link stands behind the number, which gets wider
  const start = await box(page, '[data-kx="magnetic"]');
  await page.mouse.move(start.x + 1, start.y + 1);
  await page.waitForFunction(x => document.querySelector('[data-kx="magnetic"]').getBoundingClientRect().x < x - 2, start.x);   // the link goes to the pointer
});

test('magnetic, tilt and parallax work on an inline element, and only there set a display', async t => {
  const body = '<p style="padding:300px 100px">A <a id="m" data-kx="magnetic" href="#x">link</a>, a <span id="t" data-kx="tilt">card</span>, a <i id="p" data-kx="parallax">layer</i> and a <b id="b" class="phone" data-kx="parallax">block</b></p><div style="height:2000px"></div>';
  const page = await open(t, body, { css: '@media(max-width:600px){.phone{display:block}}' });
  const display = () => page.$$eval('[data-kx]', els => els.map(e => getComputedStyle(e).display));
  assert.deepEqual(await display(), Array(4).fill('inline-block'));
  await page.setViewportSize({ width: 500, height: 800 });
  await page.waitForFunction(() => getComputedStyle(document.getElementById('b')).display === 'block');
  await page.$eval('#p', e => { e.style.display = 'none'; });
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.waitForFunction(() => getComputedStyle(document.getElementById('b')).display === 'inline-block');
  assert.equal((await display())[2], 'none', 'the page has hidden this one itself');
  await page.$eval('#p', e => { e.style.display = ''; });
  await page.evaluate(() => Kinetik.destroy());
  assert.deepEqual(await display(), Array(4).fill('inline'));
  assert.equal(await page.$eval('p', e => e.outerHTML), body.slice(0, body.indexOf('</p>') + 4));
});

test('content in CSS columns appears when it comes into view, and not before', async t => {
  const page = await open(t, `<div style="columns:3"><h2 id="top" data-kx="split">Three words here</h2><div id="row" data-kx="stagger"><p>One</p><p>Two</p></div></div>
    <div style="columns:3"><p id="broken" data-kx="split">${'Text that breaks over the columns. '.repeat(20)}</p></div>
    <div style="height:3000px"></div><div style="columns:2"><p id="low" data-kx="split">${'Far down on the page. '.repeat(20)}</p></div>`);
  await page.waitForFunction(() => ['top', 'row', 'broken'].every(id => !document.querySelector(`#${id}.kx-wait, #${id} .kx-wait`)), null, { polling: 20 });
  await page.waitForTimeout(400);
  assert.equal(await page.$eval('#low', e => e.classList.contains('kx-wait')), true);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.waitForFunction(() => document.getElementById('low').classList.contains('kx-in'), null, { polling: 20 });
});

test('a headline in a card between columns is still cut, and one with `initial-letter` is not', async t => {
  const page = await open(t, '<div style="columns:3"><h2 id="card" data-kx="split">Three words here</h2></div><h2 id="cap" data-kx="split">Large first letter</h2>', { css: SLOW + '#cap::first-letter{initial-letter:2}' });
  await seenAll(page); await frames(page);
  const knows = await page.evaluate(() => CSS.supports('initial-letter: 2'));
  assert.deepEqual(await page.evaluate(() => ['card', 'cap'].map(id => document.querySelectorAll(`#${id} kx-u`).length)), [3, knows ? 0 : 3]);
});

test('a headline that cannot be cut into boxes appears as one piece', async t => {
  const clip = 'background:linear-gradient(90deg,red,blue);-webkit-background-clip:text;background-clip:text;color:transparent';
  const page = await open(t, `<h1 id="gradient" data-kx="split" style="${clip}">Gradient text</h1><h1 id="part" data-kx="split" data-kx-mode="chars">With a <span style="${clip}">gradient word</span></h1>
    <h1 id="link" data-kx="split">With a <a href="#x">link</a></h1><h1 id="tall" data-kx="split" style="writing-mode:vertical-rl;height:200px">Tall</h1><h1 id="columns" data-kx="split" style="columns:2">Text in two columns</h1><h1 id="cap" data-kx="split">Large first letter</h1><div style="${clip}"><h1 id="around" data-kx="split">Inside a gradient</h1></div>`, { css: SLOW + '#cap::first-letter{float:left;font-size:3em}' });
  await seenAll(page); await frames(page);
  await holdAt(page, 1000);
  assert.equal(await page.$$eval('kx-u', els => els.length), 0);
  for (const id of ['gradient', 'part', 'link', 'tall', 'columns', 'cap']) {
    const [opacity, y] = await page.$eval('#' + id, e => { const s = getComputedStyle(e); return [Number(s.opacity), parseFloat(s.translate.split(' ')[1])]; });
    assert.ok(opacity > 0 && opacity < 1 && y > 0, `${id}: opacity ${opacity}, ${y}px below its place`);
  }
  assert.deepEqual(await page.$eval('#around', e => { const s = getComputedStyle(e); return [s.opacity, s.translate]; }), ['1', 'none'], 'the gradient belongs to the box around it');
  await page.evaluate(() => Kinetik.destroy());
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
});

test('what rests at the bottom of the screen is revealed, in a bar, a sheet and a message', async t => {
  const line = '<ul data-kx="stagger" style="margin:0;padding:0;height:20px"><li>x</li></ul>';
  const page = await open(t, `<div style="position:fixed;left:0;right:0;bottom:0">${line}</div><div id="sheet" style="position:fixed;left:0;bottom:-300px;height:200px;overflow:auto"><div style="height:180px"></div>${line}</div><div style="height:3000px"></div>`, { viewport: { width: 375, height: 812 } });
  await doneAll(page, 'div:not(#sheet) > ul');
  assert.equal(await page.$eval('#sheet ul', e => e.className), 'kx-wait', 'the sheet is still below the screen');
  // by a click, as people do: an idle WebKit does not tell an observer that a script alone has moved a fixed box
  await page.$eval('#sheet', e => { document.onclick = () => { e.style.bottom = '0'; }; });
  await page.mouse.click(100, 100);
  await doneAll(page, '#sheet ul');
  // a block that does not fit on the screen waits in the lowest strip and starts right above it
  await page.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<ul id="tall" data-kx="stagger" style="position:absolute;top:1600px;height:2000px;margin:0"><li>x</li></ul>'); Kinetik.init(); });
  await page.evaluate(() => scrollTo({ top: 1600 - 812 + 40, behavior: 'instant' }));
  await page.waitForTimeout(400);
  assert.equal(await page.$eval('#tall', e => e.className), 'kx-wait');
  await page.evaluate(() => scrollTo({ top: 1600 - 812 + 90, behavior: 'instant' }));
  await doneAll(page, '#tall');
});

test('what gets the keyboard focus is revealed', async t => {
  const page = await open(t, '<a href="#a" id="a">a</a><div style="height:750px"></div><ul data-kx="stagger" style="height:400px"><li><a id="b" href="#b">b</a></li></ul>');
  assert.equal(await page.$eval('ul', e => e.className), 'kx-wait');
  await page.$eval('#b', e => e.focus({ preventScroll: true }));
  await doneAll(page, 'ul');
});

test('a framework can change, add and remove its nodes while an effect runs', async t => {
  const page = await open(t, '<main></main>', { css: SLOW });
  const change = {
    'puts an element before the text': ['Dashboard', (el, text) => { const em = document.createElement('em'); em.textContent = 'Pro '; el.insertBefore(em, text); }, '<em>Pro </em>Dashboard'],
    'removes the text': ['Dashboard<b>s</b>', (el, text) => { el.removeChild(text); }, '<b>s</b>'],
    'writes a new text': ['100 users', (el, text) => { text.nodeValue = '200 users'; }, '200 users'],
    'writes an empty text': ['100 users', (el, text) => { text.nodeValue = ''; }, ''],
    'replaces the text by an element': ['100 users', (el, text) => { const b = document.createElement('b'); b.textContent = '7'; el.replaceChild(b, text); }, '<b>7</b>'],
    'replaces everything': ['100 users', el => { el.textContent = 'none'; }, 'none']
  };
  for (const kind of ['split', 'count', 'scramble']) for (const [name, [html, fn, result]] of Object.entries(change)) {
    const got = await page.evaluate(([kind, html, fn]) => {
      const main = document.querySelector('main');
      main.innerHTML = `<h2 data-kx="${kind}" data-kx-duration="60000">${html}</h2>`;
      const el = main.firstChild, text = el.firstChild;
      Kinetik.init(main); Kinetik.reveal(el);
      if (kind !== 'count' || /\d/.test(html)) if (!el.querySelector('kx-v')) return 'the effect does not run';
      eval('(' + fn + ')')(el, text);
      return new Promise(r => setTimeout(() => { Kinetik.destroy(main); r(el.innerHTML); }));
    }, [kind, html, String(fn)]);
    assert.equal(got, result, `${kind}: the page ${name}`);
  }
});

test('the translate, the position and the transitions of the page stay', async t => {
  const page = await open(t, `<div style="height:3000px;position:relative"><i id="p" data-kx="parallax" class="mid" style="top:900px"></i><a id="m" data-kx="magnetic" class="mid" style="top:300px;transition:color 2s">x</a>
    <div id="t" data-kx="tilt" class="corner"></div><div id="s" data-kx="spotlight" class="corner"></div><div id="q" data-kx="marquee" class="corner"><div>one</div></div><div id="plain" data-kx="tilt">x</div></div>`,
  { css: '.mid{position:absolute;left:50%;translate:-50% -50%;width:80px;height:80px}@layer utilities{.corner{position:absolute;top:0;right:10px;width:100px;height:100px}}' });
  assert.deepEqual(await page.$$eval('[data-kx]', els => els.map(e => getComputedStyle(e).position)), ['absolute', 'absolute', 'absolute', 'absolute', 'absolute', 'relative']);
  assert.match(await page.$eval('#m', e => getComputedStyle(e).transitionProperty), /^color$/);
  const middle = async sel => { const b = await box(page, sel); return [b.x + b.width / 2, b.y + b.height / 2]; };
  assert.deepEqual(await middle('#m'), [500, 300]);
  await page.mouse.move(490, 300); await page.mouse.move(520, 300);
  await page.waitForFunction(() => document.getElementById('m').getAnimations().every(a => a.playState === 'finished'));
  assert.ok(Math.abs((await middle('#m'))[0] - 507) < 0.6, `the button is at ${await middle('#m')}`);
  await page.evaluate(() => scrollTo({ top: 600, behavior: 'instant' })); await frames(page, 3);
  const [x, y] = await middle('#p');
  assert.ok(Math.abs(x - 500) < 0.6 && Math.abs(y - (300 + 100 * 0.2)) < 0.6, `the layer is at ${x}, ${y} instead of 500, 320`);
});

test('printing while effects run gives the finished page', async t => {
  const body = '<h1 id="h" data-kx="split">Annual report</h1><b id="c" data-kx="count" data-kx-duration="60000">$12,400</b><p id="s" data-kx="scramble" data-kx-duration="60000">Audited figures</p><i id="p" data-kx="parallax" style="display:block;height:50px"></i><div style="height:2000px"></div>';
  const page = await open(t, body, { css: SLOW });
  await page.waitForSelector('#s kx-v', { state: 'attached' }); await frames(page, 3);
  const moved = () => page.$eval('#p', e => getComputedStyle(e).translate);
  assert.notEqual(await moved(), 'none');
  assert.deepEqual(await page.evaluate(() => { dispatchEvent(new Event('beforeprint')); return ['h', 'c', 's'].map(id => document.getElementById(id).innerHTML).concat(getComputedStyle(document.getElementById('p')).translate); }), ['Annual report', '$12,400', 'Audited figures', 'none']);
  await page.waitForFunction(() => getComputedStyle(document.getElementById('p')).translate !== 'none');
});

test('the copy a carousel makes of a slide shows its content', async t => {
  const page = await open(t, `<div id="row" style="width:90px"><section><h2 data-kx="split">Slide <em>one</em></h2><b data-kx="count" data-kx-duration="60000">1,200</b><ul data-kx="stagger"><li>x</li></ul></section></div><div style="height:3000px"></div><section id="far"><h2 data-kx="split">Far away</h2></section>`, { css: SLOW });
  await page.waitForSelector('#row kx-v', { state: 'attached' });
  await page.evaluate(() => { for (const s of document.querySelectorAll('section')) document.getElementById('row').append(s.cloneNode(true)); });
  await page.waitForFunction(() => !document.querySelector('#row section:nth-child(n+2) :is(kx-v,.kx-wait,.kx-in)'));
  assert.equal(await page.$eval('#row section:nth-child(2) h2', e => e.outerHTML), '<h2 data-kx="split">Slide <em>one</em></h2>');
  const copies = () => page.$$eval('#row section:nth-child(n+2)', els => els.map(e => e.textContent + ' ' + [...e.querySelectorAll('*')].every(n => getComputedStyle(n).opacity === '1')));
  assert.deepEqual(await copies(), ['Slide one1,200x true', 'Far away true']);
});

const said = page => { const out = []; page.on('console', m => out.push(m.text())); return out; };

test('init, destroy and reveal take an element or nothing; null does nothing and says so', async t => {
  const page = await open(t, `${TICKER}<div style="height:3000px"></div><section><h2 data-kx="split">Later</h2><ul data-kx="stagger"><li>x</li></ul></section>`), log = said(page);
  for (const name of ['init', 'destroy', 'reveal']) {
    await page.evaluate(name => { Kinetik[name](null); }, name);
    assert.match(log.pop() || '', new RegExp(`Kinetik\\.${name}\\(null\\) does nothing`));
    for (const wrong of ['"#m"', '{ current: document.body }', 'document.querySelectorAll("h2")', '7']) {
      assert.equal(await page.evaluate(([name, w]) => { try { Kinetik[name](eval('(' + w + ')')); return ''; } catch (e) { return e.name + ': ' + e.message; } }, [name, wrong]), `TypeError: Kinetik.${name}() needs an element, for example ref.current`);
    }
  }
  assert.ok(await page.$('.kx-copy'), 'destroy(null) has stopped the page');
  await page.evaluate(() => Kinetik.reveal(document.querySelector('div')));
  assert.match(log.pop() || '', /nothing to reveal/);
  await page.evaluate(() => Kinetik.reveal(document.querySelector('section')));   // the element around them
  assert.deepEqual(await page.$$eval('section > *', els => els.map(e => e.classList.contains('kx-in'))), [true, true]);
  assert.deepEqual(log, []);
});

test('a mistake in the markup is reported once, with the element, and the content stays', async t => {
  const body = `<p data-kx="splitt">a</p><div data-kx="marquee"><b>one</b><b>two</b></div><div data-kx="marquee">text only</div><p data-kx="count">many</p><p data-kx="split"></p><p data-kx="split" data-kx-mode="up">b</p><div data-kx="draw"><img alt=""></div><i data-kx="parallax" data-kx-speed="3">c</i>`;
  const page = await open(t, '<main></main>', { css: ':root{--kx-dur:1ms}' }), log = said(page);
  await page.evaluate(body => { document.querySelector('main').innerHTML = body; Kinetik.init(); Kinetik.reveal(); Kinetik.destroy(); Kinetik.init(); Kinetik.reveal(); }, body);
  const about = [/no effect called "splitt"/, /ticker needs one child/, /ticker needs one child/, /count needs a number/, /split needs HTML text/, /split has the modes/, /draw needs an <svg>/, /speed 3 is too high/];
  assert.equal(log.length, about.length, log.join('\n'));
  for (const text of about) assert.ok(log.some(s => text.test(s)), `nothing says ${text}`);
  await page.evaluate(() => Kinetik.destroy());
  assert.equal(await page.$eval('main', e => e.innerHTML), body);
});

test('an effect that fails shows the content and reports the error', async t => {
  const page = await open(t, '<main></main>'), log = said(page);
  await page.evaluate(() => {
    document.querySelector('main').innerHTML = '<h1 data-kx="split">Title</h1><b data-kx="count">12</b>';
    document.createRange = () => { throw new Error('broken'); };
    Kinetik.init(); Kinetik.reveal();
  });
  assert.equal(await page.$eval('h1', e => getComputedStyle(e).opacity + e.innerHTML), '1Title');
  assert.ok(log.some(s => /the effect failed/.test(s)), log.join());
  await doneAll(page, 'b');
});

/* ---------- split on ordinary headings ---------- */

const HEADINGS = {
  hyphens: ['', 'AI-powered analytics for fast-moving, state-of-the-art teams'],
  dashes: ['', 'Slides—copied by a carousel—stay readable, and/or not/at/all here'],
  'soft hyphens': ['', 'Donau&shy;dampf&shy;schiff&shy;fahrts&shy;gesell&shy;schaft und mehr Kapi&shy;täns&shy;mütze'],
  'a balanced heading': ['text-wrap:balance', 'Motion that <em>earns the scroll</em> of every fast-moving <em>visitor today</em>'],
  'a long address': ['overflow-wrap:anywhere', 'https://example.org/averylongaddress/that/never/ends?and=on and'],
  Japanese: ['', '動画効果はとても美しい文章を動かします本当に'],
  'a word in two parts': ['', 'fast-<em>moving</em>-teams built/<b>for</b>/people'],
  centred: ['text-align:center', 'Real-time insights, built-in security <strong>end-to-end</strong>'],
  justified: ['text-align:justify', 'A justified headline that is long-winded enough to fill more than one whole line of the box'],
  indented: ['text-indent:80px', 'Indented first line of a longer headline that wraps'],
  capitalised: ['text-transform:capitalize', 'the quick-brown fox jumps over'],
  Hebrew: ['direction:rtl', 'אתר עם Claude Code fast-moving Studio היום']
};

test('no line breaks elsewhere while a heading moves', async t => {
  const cells = Object.entries(HEADINGS).flatMap(([name, [css, html]]) => ['rise', 'chars'].flatMap(mode => [290, 335, 353, 388].map(width => [`${name}, ${mode}, ${width}px`, `<h2 data-kx="split" data-kx-mode="${mode}" style="width:${width}px;${css}">${html}</h2>`])));
  const page = await open(t, cells.map(c => c[1]).join(''), { css: SLOW + 'h2{font:700 36px/1.1 sans-serif;margin:0 0 8px}.kx-u{transition:none!important}' });
  const read = () => page.$$eval('h2', els => els.map(h => {
    const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT), lines = []; let top = null;
    while (w.nextNode()) {
      const n = w.currentNode; if (n.parentElement.closest('kx-sr')) continue;
      for (const c of n.nodeValue.matchAll(/[^\s\u00ad\u2010]/g)) {
        const r = document.createRange(); r.setStart(n, c.index); r.setEnd(n, c.index + 1);
        const b = [...r.getClientRects()].filter(b => b.width).pop();
        if (top === null || Math.abs(b.top - top) > 15) { lines.push(''); top = b.top; }
        lines[lines.length - 1] += c[0];
      }
    }
    return lines.join(' / ') + ' ' + Math.round(h.getBoundingClientRect().height);
  }));
  await page.evaluate(() => Kinetik.reveal());
  const during = await read();
  assert.equal(await page.$$eval('h2', els => els.filter(e => e.querySelector('kx-u')).length), cells.length);
  await page.evaluate(() => Kinetik.destroy());
  (await read()).forEach((after, i) => assert.equal(during[i], after, cells[i][0]));
});

test('a grid, an indent, capitals and the colours of a drawing look the same while the text moves', async t => {
  // Safari gives the place of a letter in whole pixels; here every browser does
  const page = await open(t, `<script>{ const real = Range.prototype.getClientRects; Range.prototype.getClientRects = function () { return [...real.call(this)].map(r => { const left = Math.floor(r.left), right = Math.ceil(r.right); return { left, right, width: right - left, top: r.top, bottom: r.bottom, height: r.height }; }); }; }</script><h1 id="grid" data-kx="split" style="display:grid;gap:10px"><span>One</span> <span>Two</span></h1><h2 id="indent" data-kx="split" style="text-indent:50px">First line</h2><h2 id="cap" data-kx="split" data-kx-mode="chars" style="text-transform:capitalize">some words</h2>
    <h2 id="logo" data-kx="split">Logo <svg width="40" height="20"><style>.dot { fill: rgb(1, 2, 3); }</style><text class="dot" y="15">AB</text></svg></h2>`, { css: SLOW + '.kx-u{transition:none!important}' });
  const look = () => page.evaluate(() => {
    const at = sel => { const w = document.createTreeWalker(document.querySelector(sel), NodeFilter.SHOW_TEXT); while (w.nextNode()) { const n = w.currentNode, i = n.nodeValue.search(/\S/); if (i < 0 || n.parentElement.closest('kx-sr')) continue; const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); return Math.round(r.getBoundingClientRect().left); } };
    return { height: document.getElementById('grid').offsetHeight, indent: at('#indent'), words: Math.round(document.getElementById('cap').getBoundingClientRect().height), caps: document.getElementById('cap').innerText.replace(/\s+/g, ' ').slice(-10), fill: getComputedStyle(document.querySelector('.dot')).fill, drawing: document.querySelector('#logo svg').innerHTML };
  });
  await page.evaluate(() => Kinetik.reveal());
  assert.ok(await page.$('#grid kx-u'));
  const during = await look();
  await page.evaluate(() => Kinetik.destroy());
  assert.deepEqual(during, await look());
});

/* ---------- count ---------- */

test('count: the digits after a decimal mark are there on the whole way, and a grouped number has no zero in front', async t => {
  const cases = [['en', '3,14', 2], ['en', '0.75', 2], ['en', '1.234,50 €', 2], ['en', '$12,400', 0], ['en', '1,234,567.89', 2], ['en', '1.500', 3], ['en', '0.500', 3],
    ['de', '1.500 Kunden', 0], ['tr', '12.400 TL', 0], ['pt-BR', '2.500', 0], ['nl', '9.999', 0], ['de', '1.5', 1], ['de', '0.500', 3], ['de', '1.500.000', 0], ['de-CH', '1.500', 3], ['not a language', '1.500', 3]];
  const page = await open(t, cases.map(([lang, n]) => `<p lang="${lang}"><b data-kx="count" data-kx-duration="6000">${n}</b></p>`).join(''), { clock: true });
  await seenAll(page);
  const seen = await page.evaluate(() => Array.from({ length: 30 }, () => { step(160); return [...document.querySelectorAll('b kx-v')].map(e => e.textContent); }));
  cases.forEach(([lang, text, decimals], i) => {
    for (const shown of seen.map(s => s[i])) {
      const number = shown.match(/\d[\d.,]*/)[0];
      if (decimals) assert.match(number, new RegExp(`\\d[.,]\\d{${decimals}}$`), `"${text}" (${lang}) shows "${shown}"`);
      else assert.doesNotMatch(number, /^0./, `"${text}" (${lang}) shows "${shown}"`);
    }
  });
});

/* ---------- parallax, scaled boxes ---------- */

test('no speed of parallax makes the page longer', async t => {
  for (const speed of [1.5, 1, 0.9, -0.9, -2]) for (const last of [true, false]) {
    const layer = `<div data-kx="parallax" data-kx-speed="${speed}" style="height:100px"></div>`, rest = '<div style="height:3000px"></div>';
    const page = await open(t, last ? rest + layer : layer + rest);
    for (let i = 0; i < 5; i++) { await page.evaluate(() => scrollTo({ top: 1e7, behavior: 'instant' })); await frames(page, 2); }
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), 3100, `speed ${speed}, ${last ? 'last' : 'first'} on the page`);
  }
});

test('pointer effects and parallax hit the right place inside a scaled or turned box', async t => {
  for (const css of ['scale:.5', 'transform:scale(.5)', 'rotate:90deg', 'transform:rotate(90deg) scale(2)']) {
    const page = await open(t, `<div style="position:absolute;left:300px;top:200px;width:400px;height:300px;${css}"><a id="m" data-kx="magnetic" data-kx-strength="0.5" style="position:absolute;left:150px;top:100px;width:100px;height:100px">go</a></div>
      <div style="position:absolute;left:300px;top:200px;width:400px;height:300px;${css};pointer-events:none"><div id="s" data-kx="spotlight" style="position:absolute;inset:0"></div></div>`);
    const middle = async sel => { const b = await box(page, sel); return [b.x + b.width / 2, b.y + b.height / 2]; };
    const [x, y] = await middle('#m');
    await page.mouse.move(x + 2, y); await page.mouse.move(x + 20, y);
    await page.waitForFunction(() => document.getElementById('m').getAnimations().every(a => a.playState === 'finished'));
    const now = await middle('#m');
    assert.ok(Math.abs(now[0] - x - 10) < 1 && Math.abs(now[1] - y) < 1, `${css}: the button moves by ${now[0] - x}, ${now[1] - y} instead of 10, 0`);
    const light = await page.$eval('#s', e => {   // the light, sent to the screen again
      const r = e.getBoundingClientRect();
      e.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width / 4, clientY: r.top + r.height / 2 }));
      const dot = document.createElement('i'); dot.style.cssText = `position:absolute;width:0;height:0;left:${e.style.getPropertyValue('--kx-sx')};top:${e.style.getPropertyValue('--kx-sy')}`;
      e.append(dot); const d = dot.getBoundingClientRect(); return [(d.x - r.left) / r.width, (d.y - r.top) / r.height];
    });
    assert.ok(Math.abs(light[0] - 0.25) < 0.02 && Math.abs(light[1] - 0.5) < 0.02, `${css}: the light is at ${light} of the box`);
  }
  const page = await open(t, '<div style="position:absolute;top:0;left:0;width:200px;height:4000px;transform:scale(.5);transform-origin:0 0"><i id="p" data-kx="parallax" data-kx-speed="0.5" style="position:absolute;top:1400px;width:40px;height:40px"></i></div>');
  await frames(page, 6);
  const b = await box(page, '#p');
  assert.ok(Math.abs(b.y + 10 - (710 - 310 * 0.5)) < 0.6, `the layer is at ${b.y + 10} instead of 555`);
});

/* ---------- tickers with live content ---------- */

test('a click on any copy of a button or link in a ticker reaches the original', async t => {
  const page = await open(t, '<div id="m" data-kx="marquee" data-kx-speed="0"><div><button id="buy" style="width:90px"><b>Buy</b></button><a id="go" href="#there" style="display:inline-block;width:90px">Go</a></div></div>');
  await page.waitForFunction(() => document.querySelectorAll('.kx-copy').length > 3);
  await page.evaluate(() => {
    window.hits = []; window.all = 0;
    document.getElementById('buy').addEventListener('click', e => hits.push(e.currentTarget.id + ' ' + e.target.nodeName));
    document.addEventListener('click', () => { all++; });
  });
  await page.locator('.kx-copy button b').nth(1).click();
  assert.deepEqual(await page.evaluate(() => [hits, all]), [['buy B'], 1]);
  await page.locator('.kx-copy a').nth(1).click();
  await page.waitForFunction(() => location.hash === '#there');
  assert.equal(await page.evaluate(() => all), 2);
});

test('the copies and the reader text of a ticker follow the page', async t => {
  const page = await open(t, '<div id="m" data-kx="marquee"><div><span>BTC <b id="btc">100</b></span><span>ETH 7</span></div></div>');
  await page.waitForFunction(() => document.querySelectorAll('.kx-copy').length > 2);
  const rows = () => page.evaluate(() => new Promise(r => setTimeout(() => { const m = document.getElementById('m'); r([[...new Set([...m.children].filter(c => !c.matches('.kx-sr,.kx-pause')).map(c => c.textContent))].join(' | '), m.querySelector('.kx-sr').textContent]); })));
  await page.evaluate(() => { document.getElementById('btc').firstChild.nodeValue = '250'; });
  assert.deepEqual(await rows(), ['BTC 250ETH 7', 'BTC 250, ETH 7']);
  await page.evaluate(() => { document.querySelector('#m > :not(.kx-sr)').insertAdjacentHTML('beforeend', '<span>SOL 3</span>'); });
  assert.deepEqual(await rows(), ['BTC 250ETH 7SOL 3', 'BTC 250, ETH 7, SOL 3']);
  await page.evaluate(() => { const row = document.createElement('div'); row.innerHTML = '<span>new</span><span>row</span>'; document.querySelector('#m > :not(.kx-sr)').replaceWith(row); });
  assert.deepEqual(await rows(), ['newrow', 'new, row']);
  await page.evaluate(() => Kinetik.destroy());
  assert.equal(await page.$eval('#m', e => e.innerHTML), '<div><span>new</span><span>row</span></div>');
});

test('the row of a ticker fades out before the pause button, and a strip with a colour keeps it to its end', async t => {
  const strip = (id, css) => `<div id="${id}" data-kx="marquee" style="${css}"><div><span>one </span><span>two </span></div></div>`;
  const page = await open(t, strip('open', 'padding:20px 0') + strip('coloured', 'padding:20px 0;background:#111;color:#eee') + strip('lined', 'padding:20px 0;border-block:1px solid') + strip('thin', 'font:14px/20px sans-serif;margin:20px 0') + strip('own', 'padding:20px 0" data-kx-controls="off'));
  await frames(page, 4);
  const mask = await page.$$eval('[data-kx]', els => Object.fromEntries(els.map(e => { const s = getComputedStyle(e); return [e.id, (s.maskImage || s.webkitMaskImage) !== 'none']; })));
  assert.deepEqual(mask, { open: true, coloured: false, lined: false, thin: false, own: false });
  assert.ok((await page.$$eval('.kx-pause', els => els.map(e => getComputedStyle(e).opacity + getComputedStyle(e).backgroundColor))).every(s => /^1rgb\(/.test(s)), 'the text shows through the button');
});

/* ---------- names ---------- */

test('an element with the id Kinetik does not stop the script', async t => {
  const page = await open(t, '<section id="Kinetik"><h2 data-kx="split">Title</h2></section><img name="Kinetik" alt="">');
  await seenAll(page);
  assert.equal(await page.evaluate(() => typeof Kinetik.init), 'function');
});

/* ---------- release ---------- */

test('inline: the file can be pasted into a <script> element', () => {
  assert.doesNotMatch(JS, /<\/script/i, 'the text "</script" ends an inline script early');
  assert.doesNotMatch(CSS, /<\/style/i);
});
});
