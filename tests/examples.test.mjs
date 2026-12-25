// Do the examples do what the documents say? Takes every example out of README.md, SKILL.md and references/effects.md exactly
// as it is printed, puts it into an empty page and looks at what happens. An example without a test fails the last test.
// Run: npm run test:examples
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const browserType = createRequire(import.meta.url)('playwright')[process.env.KINETIK_BROWSER || 'chromium'];   // or firefox, webkit
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skill = path.join(root, 'plugins/kinetik/skills/kinetik');

// { document, heading, code, lang, used } for every block of HTML, JSX or JavaScript
const examples = [['README', 'README.md'], ['SKILL', 'plugins/kinetik/skills/kinetik/SKILL.md'], ['effects', 'plugins/kinetik/skills/kinetik/references/effects.md']].flatMap(([document, file]) => {
  let heading = '';
  return [...readFileSync(path.join(root, file), 'utf8').matchAll(/^#{1,6} (.+)$|^```(html|jsx|js)\n([\s\S]*?)^```$/gm)].flatMap(([, title, lang, code]) => {
    if (title) heading = title;
    return code ? [{ document, heading, lang, code, used: false }] : [];
  });
});
function printed(document, heading) {
  const found = examples.filter(e => e.document === document && e.heading === heading);
  assert.ok(found.length, `${document} has no example under "${heading}"`);
  found.forEach(e => { e.used = true; });
  return found.map(e => e.code);
}
const [HEAD, QUICK] = printed('README', 'Quick start');

// Writes down what every reveal looks like each time the page changes, before the browser paints it: which text is on the
// screen, which text a screen reader gets, and where the first piece stands. So no short moment can be missed. It begins when
// the page has been read to its end: before that an element can be there without its text.
const WATCH = () => {
  const text = (e, skip) => { let out = ''; const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (!w.currentNode.parentElement.closest(skip)) out += w.currentNode.nodeValue; return out; };
  const look = e => {
    const units = [...e.querySelectorAll('kx-u')], kid = e.firstElementChild, line = e.querySelector('polyline');
    const css = n => n && (c => ({ opacity: Number(c.opacity), down: new DOMMatrix(c.transform).f, blur: c.filter, delay: c.transitionDelay.split(',')[0], dash: parseFloat(c.strokeDashoffset) }))(getComputedStyle(n));
    return { at: performance.now(), state: ((e.getAttribute('class') || '').match(/kx-(wait|in|done)/g) || []).pop() || '', shown: text(e, '.kx-sr'), heard: text(e, '[aria-hidden="true"]'), pieces: units.map(u => u.textContent), unit: css(units[0]), second: css(units[1]), kid: css(kid), kids: [...e.children].map(k => css(k).delay), line: css(line) };
  };
  window.seen = new Map();
  new MutationObserver(() => document.readyState !== 'loading' && document.querySelectorAll('[data-kx="split"],[data-kx="stagger"],[data-kx="scramble"],[data-kx="count"],[data-kx="draw"]').forEach(e => {
    if (!seen.has(e)) seen.set(e, []);
    seen.get(e).push(look(e));
  })).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
};
const history = (page, selector) => page.$eval(selector, e => seen.get(e));
const done = page => page.waitForFunction(() => [...document.querySelectorAll('[data-kx="split"],[data-kx="stagger"],[data-kx="scramble"],[data-kx="count"],[data-kx="draw"]')].every(e => e.classList.contains('kx-done')), null, { polling: 50 });
// Waits until `fn` is true for two frames in a row, so that a value on its way through does not count.
const settles = (page, fn, arg) => page.waitForFunction(([fn, arg]) => { const ok = new Function('return ' + fn)()(arg), last = window.wasOk; window.wasOk = ok; return ok && last; }, [String(fn), arg]);

describe('examples in the documents', { concurrency: 3 }, () => {
let browser;
before(async () => { browser = await browserType.launch(); });
after(() => browser.close());

// The page stands on an address that does not exist; every file comes from the repository, as if it had been copied there.
async function open(t, body, { head = HEAD, files = {}, wait = true, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1000, height: 800 }, ...options }), page = await context.newPage();
  t.after(() => context.close());
  page.setDefaultTimeout(20000);
  page.messages = [];
  page.on('console', m => { if (/Kinetik/.test(m.text())) page.messages.push(m.text()); });
  page.on('pageerror', e => page.messages.push(String(e)));
  await page.addInitScript(WATCH);
  await page.route('**/*', async route => {
    const file = new URL(route.request().url()).pathname.slice(1);
    if (files[file]) return files[file](route);
    if (!file) return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Example</title>${head}</head><body>${body}</body></html>` });
    if (/^(kinetik|backgrounds)\.(js|css)$/.test(file)) return route.fulfill({ path: path.join(skill, 'assets', file) });
    if (file === 'shape.svg') return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100"/></svg>' });
    return route.fulfill({ status: file === 'favicon.ico' ? 204 : 404, body: '' });
  });
  await page.goto('http://kinetik.test/', { waitUntil: wait ? 'load' : 'commit' });
  return page;
}
const markup = (page, selector) => page.$eval(selector, e => { const c = e.cloneNode(true); [c, ...c.querySelectorAll('*')].forEach(n => { n.classList.remove('kx-wait', 'kx-in', 'kx-done'); if (!n.className) n.removeAttribute('class'); }); return c.outerHTML; });
// A split headline: starts out of place, ends as it was written, and is heard once all the time.
async function plays(page, selector, text) {
  const log = await history(page, selector), start = log.find(l => l.state === 'kx-in');
  assert.ok(start.pieces.length > 0, `${selector} appears without an effect`);
  assert.ok(start.unit.down > 1, `${selector}: the first piece does not come from below`);
  assert.equal(log.at(-1).shown, text);
  for (const l of log) { assert.equal(l.shown, text); assert.equal(l.heard, text, `heard while ${l.state || 'untouched'}`); }
  return start;
}

test('README: the quick start', async t => {
  const page = await open(t, QUICK);
  await done(page);
  const start = await plays(page, 'h1', 'Motion that earns the scroll.');
  assert.deepEqual(start.pieces, ['Motion', 'that', 'earns', 'the', 'scroll.']);

  const list = await history(page, 'ul'), first = list.find(l => l.state === 'kx-in');
  assert.ok(first.kid.opacity < 0.1 && first.kid.down > 20, 'the list items do not enter');
  assert.deepEqual(await page.$$eval('li', ls => ls.map(l => [getComputedStyle(l).opacity, getComputedStyle(l).transform])), [['1', 'none'], ['1', 'none']]);

  const count = await history(page, 'strong'), numbers = count.map(l => Number(l.shown.replace(/\D/g, '')));
  const from = count.findIndex(l => l.state === 'kx-in');
  assert.equal(count[from].shown, '0+');
  assert.ok(numbers.slice(from).every((n, i, all) => !i || n >= all[i - 1]) && new Set(numbers).size > 2, 'the number does not count up');
  assert.equal(count.at(-1).shown, '1,250+');
  assert.ok(count.every(l => l.heard === '1,250+'), 'a reader hears a number that is not the final one');

  // the link is an ordinary link without any CSS, as in the example
  const link = page.locator('a'), rest = await link.boundingBox();
  await page.mouse.move(rest.x + rest.width - 1, rest.y + rest.height - 1);
  await settles(page, ([x, y]) => { const r = document.querySelector('a').getBoundingClientRect(); return r.x > x + 2 && r.y > y + 1; }, [rest.x, rest.y]);
  await page.mouse.move(700, 700);
  await settles(page, ([x, y]) => { const r = document.querySelector('a').getBoundingClientRect(); return Math.hypot(r.x - x, r.y - y) < 0.1; }, [rest.x, rest.y]);

  assert.equal(await page.$eval('section', s => getComputedStyle(s, '::before').backgroundImage.includes('radial-gradient')), true);
  assert.equal(await page.evaluate(() => document.getAnimations().filter(a => a.effect.getComputedTiming().iterations === Infinity).length), 2);
  assert.deepEqual(page.messages, []);
});

test('README: the quick start without JavaScript, and with reduced motion', async t => {
  for (const options of [{ javaScriptEnabled: false }, { reducedMotion: 'reduce' }]) {
    const page = await open(t, QUICK, options);
    if (options.reducedMotion) await done(page);
    assert.deepEqual(await page.$$eval('h1, li, strong, a, section', els => els.map(e => [e.textContent, getComputedStyle(e).opacity])), [['Motion that earns the scroll.', '1'], ['…', '1'], ['…', '1'], ['1,250+', '1'], ['Start', '1'], ['…', '1']]);
  }
});

test('SKILL: the same files, and the pause button for a page with a background', async t => {
  const lines = code => code.replace(/<!--.*?-->/g, '').split('\n').map(l => l.trim()).filter(Boolean);
  assert.deepEqual(lines(printed('SKILL', 'Set up')[0]), lines(HEAD));
  const page = await open(t, printed('SKILL', 'Backgrounds')[0] + printed('effects', 'Backgrounds')[0].split('\n').at(-2));
  const running = () => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length);
  await page.waitForFunction(() => window.Kinetik && document.querySelector('button').hasAttribute('aria-pressed'));
  assert.equal(await running(), 2);
  await page.click('button');
  assert.equal(await running(), 0);
});

test('split', async t => {
  const page = await open(t, printed('effects', 'split')[0]);
  await done(page);
  await plays(page, 'h1', 'Motion that earns the scroll.');
  assert.equal(await markup(page, 'h1'), '<h1 data-kx="split">Motion that <em>earns</em> the scroll.</h1>');
  const blur = await plays(page, 'h2', 'Focus, word by word.');
  assert.match(blur.unit.blur, /blur\((1[0-2]|[5-9])/);
  assert.ok(blur.unit.opacity < 0.5);
  assert.deepEqual([blur.unit.delay, blur.second.delay], ['0s', '0.08s']);
  const chars = await plays(page, 'p', 'KINETIK');
  assert.deepEqual([chars.pieces, chars.second.delay], [[...'KINETIK'], '0.022s']);
  assert.deepEqual(page.messages, []);
});

test('stagger', async t => {
  const page = await open(t, printed('effects', 'stagger')[0]);
  await done(page);
  const start = (await history(page, 'ul')).find(l => l.state === 'kx-in');
  assert.ok(start.kid.opacity < 0.1 && start.kid.down > 20);
  assert.deepEqual(start.kids, ['0s', '0.07s', '0.14s']);
  assert.deepEqual(await page.$$eval('li', ls => ls.map(l => getComputedStyle(l).opacity)), ['1', '1', '1']);
});

test('scramble, also under the pointer', async t => {
  const page = await open(t, printed('effects', 'scramble')[0]);
  await done(page);
  const scrambled = (log, text) => log.filter(l => l.shown !== text && l.shown.length === text.length && l.heard === text).length;
  for (const [selector, text] of [['span', 'A free motion library'], ['a', 'See the work']]) {
    const log = await history(page, selector);
    assert.ok(scrambled(log, text) > 1, `${selector} does not decode`);
    assert.equal(log.at(-1).shown, text);
  }
  await page.evaluate(() => seen.clear());
  await page.hover('a');
  await page.waitForFunction(() => (seen.get(document.querySelector('a')) || []).some(l => l.state === 'kx-done'));
  const again = await history(page, 'a');
  assert.ok(scrambled(again, 'See the work') > 1, 'nothing happens under the pointer');
  assert.equal(again.at(-1).shown, 'See the work');
  assert.equal(await page.evaluate(() => seen.has(document.querySelector('span')) && seen.get(document.querySelector('span')).some(l => l.shown !== 'A free motion library')), false, 'only the one with data-kx-hover repeats');
});

test('count', async t => {
  const page = await open(t, printed('effects', 'count')[0]);
  await done(page);
  for (const [selector, text, form, time] of [['strong', '+148.6%', /^\+\d+\.\d%$/, 1400], ['span', '1.234,50 €', /^(\d\.)?\d{1,3},\d\d €$/, 2000]]) {
    const log = await history(page, selector), from = log.findIndex(l => l.state === 'kx-in');
    for (const l of log) { assert.match(l.shown, form); assert.equal(l.heard, text); }
    assert.equal(Number(log[from].shown.replace(/\D/g, '')), 0, 'it starts from zero');
    assert.equal(log.at(-1).shown, text);
    const lasted = log.find(l => l.state === 'kx-done').at - log[from].at;
    assert.ok(lasted > time - 20, `${text} takes ${Math.round(lasted)} ms, the document says ${time}`);   // it can be later on a busy machine, never earlier
  }
});

test('draw', async t => {
  const page = await open(t, printed('effects', 'draw')[0]);
  await done(page);
  const start = (await history(page, 'svg')).find(l => l.state === 'kx-in');
  assert.ok(start.line.dash > 200, `the line starts ${start.line.dash} units from its end`);
  assert.deepEqual(await page.$eval('polyline', p => [parseFloat(getComputedStyle(p).strokeDashoffset) || 0, getComputedStyle(p).strokeDasharray, getComputedStyle(p).strokeOpacity]), [0, 'none', '1']);
});

test('magnetic', async t => {
  const page = await open(t, printed('effects', 'magnetic')[0]);
  await page.waitForFunction(() => window.Kinetik);
  const box = await page.locator('a').boundingBox(), way = [box.width / 2 - 2, box.height / 2 - 2];
  await page.mouse.move(box.x + box.width / 2 + way[0], box.y + box.height / 2 + way[1]);
  await settles(page, ([x, y]) => { const r = document.querySelector('a').getBoundingClientRect(); return Math.abs(r.x - x) < 0.5 && Math.abs(r.y - y) < 0.5; }, [box.x + way[0] * 0.3, box.y + way[1] * 0.3]);
});

test('tilt', async t => {
  const page = await open(t, printed('effects', 'tilt')[0]);
  await page.waitForFunction(() => window.Kinetik);
  const box = await page.locator('article').boundingBox();
  await page.mouse.move(box.x + box.width - 1, box.y + 1);
  await settles(page, () => {
    const c = getComputedStyle(document.querySelector('article')), turned = Math.acos(new DOMMatrix(c.transform).m11) * 180 / Math.PI;
    return turned > 7 && turned < 8.1 && getComputedStyle(document.querySelector('article'), '::after').opacity === '1';
  });
  await page.mouse.move(500, 700);
  await settles(page, () => Math.abs(new DOMMatrix(getComputedStyle(document.querySelector('article')).transform).m11 - 1) < 1e-4);
});

test('spotlight', async t => {
  const page = await open(t, printed('effects', 'spotlight')[0]);
  await page.waitForFunction(() => window.Kinetik);
  const box = await page.locator('article').boundingBox(), light = () => page.$eval('article', a => { const c = getComputedStyle(a, '::before'); return { opacity: c.opacity, image: c.backgroundImage, behind: c.zIndex }; });
  assert.equal((await light()).opacity, '0');
  await page.mouse.move(box.x + 100, box.y + 8);
  await settles(page, () => getComputedStyle(document.querySelector('article'), '::before').opacity === '1');
  const { image, behind } = await light();
  assert.match(image, /420px.* at 100px 8px.*rgba\(200, 255, 100, 0\.16\)/);
  assert.equal(behind, '-1');
});

test('parallax', async t => {
  const page = await open(t, `<div style="height:1500px"></div>${printed('effects', 'parallax')[0]}<div style="height:1500px"></div>`);
  await page.waitForFunction(() => window.Kinetik && document.querySelector('img').complete);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const middle = await page.$eval('img', i => i.offsetTop + i.offsetHeight / 2 - innerHeight / 2);   // scrolled to here, it is in the middle of the screen
  for (const off of [0, -200, 200]) {   // one pixel of scrolling moves it by 0.8
    await page.evaluate(y => scrollTo(0, y), middle + off);
    await settles(page, top => Math.abs(document.querySelector('img').getBoundingClientRect().top - top) < 1, 350 - off * 0.8);
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), height, 'the page became longer');
});

test('progress', async t => {
  const page = await open(t, printed('effects', 'progress')[0] + '<div style="height:4000px"></div>');
  const bar = part => settles(page, part => { const r = document.querySelector('.bar').getBoundingClientRect(); return Math.abs(r.width - document.documentElement.clientWidth * part) < 2 && r.left === 0 && r.top === 0 && r.height === 3; }, part);
  await bar(0);
  for (const part of [0.5, 1]) {
    await page.evaluate(part => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * part), part);
    await bar(part);
  }
});

test('marquee, and the pause button', async t => {
  const page = await open(t, printed('effects', 'marquee')[0] + printed('effects', 'Pause')[0]);
  await page.waitForFunction(() => document.querySelectorAll('.kx-copy').length > 1);
  const ticker = await page.$eval('[data-kx="marquee"]', m => {
    let heard = ''; const w = document.createTreeWalker(m, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) if (!w.currentNode.parentElement.closest('[aria-hidden="true"]')) heard += w.currentNode.nodeValue;
    const rows = [...m.children].filter(c => !c.matches('.kx-sr, .kx-pause')).map(r => r.getBoundingClientRect());
    return { heard, seams: rows.slice(1).map((r, i) => r.left - rows[i].right), right: rows.at(-1).right, width: m.clientWidth };
  });
  assert.equal(ticker.heard.trim(), 'Split, Stagger, Scramble');
  assert.ok(ticker.seams.every(s => Math.abs(s) < 0.1), 'a gap between two rows');
  assert.ok(ticker.right >= ticker.width, 'the box is not full');
  const x = () => page.$eval('[data-kx="marquee"] > :not(.kx-sr)', e => e.getBoundingClientRect().left);
  const moves = async from => page.waitForFunction(from => document.querySelector('[data-kx="marquee"] > :not(.kx-sr)').getBoundingClientRect().left !== from, from);
  const stands = async () => { const a = await x(); await page.evaluate(() => new Promise(r => { let n = 10; const f = () => n-- ? requestAnimationFrame(f) : r(); f(); })); assert.equal(await x(), a); };
  await moves(await x());
  const speed = await page.evaluate(() => new Promise(done => {   // of each frame, and the middle one of them, so that a late frame does not count
    const row = document.querySelector('[data-kx="marquee"] > :not(.kx-sr)'), speeds = [];
    let left = null, at = 0;
    requestAnimationFrame(function look(now) {
      const next = row.getBoundingClientRect().left;
      if (left !== null && next < left) speeds.push((left - next) / (now - at) * 1000);
      [left, at] = [next, now];
      if (speeds.length < 41) requestAnimationFrame(look); else done(speeds.sort((a, b) => a - b)[20]);
    });
  }));
  assert.ok(speed > 40 && speed < 60, `the row moves ${speed.toFixed(1)} px per second, the example says 50`);
  assert.equal(await page.getByRole('button', { name: 'Pause motion' }).count(), 2, 'its own button, and the one of the page');
  await page.hover('[data-kx="marquee"]', { position: { x: 100, y: 5 } });
  await stands();
  const button = page.locator('body > button');
  await button.click();
  assert.equal(await button.getAttribute('aria-pressed'), 'true');
  await page.evaluate(() => document.activeElement.blur());
  await page.mouse.move(500, 700);
  await stands();
  await button.click();
  await moves(await x());
  assert.deepEqual([await button.getAttribute('aria-pressed'), await button.textContent()], ['false', 'Pause motion']);
});

test('backgrounds need no script', async t => {
  const page = await open(t, printed('effects', 'Backgrounds')[0], { head: '' });
  assert.deepEqual(await page.$eval('section', s => [getComputedStyle(s).color, getComputedStyle(s).isolation, getComputedStyle(s).overflow, document.getAnimations().length, document.scripts.length]), ['rgb(255, 255, 255)', 'isolate', 'hidden', 2, 0]);
});

test('shapes need no script', async t => {
  const page = await open(t, printed('effects', 'Shapes')[0], { head: '<link rel="stylesheet" href="kinetik.css">' });
  assert.deepEqual(await page.$$eval('body > div', ds => ds.map(d => [d.className, d.offsetWidth, d.offsetHeight])), [['kx-blob', 160, 160], ['kx-orbit', 160, 160], ['kx-eq', 160, 60]]);
  assert.deepEqual(await page.$$eval('.kx-eq > span', bars => bars.map(b => b.offsetHeight)), [36, 54, 24, 45]);
  assert.equal(await page.evaluate(() => document.getAnimations().length), 6);
});

test('the calls from JavaScript', async t => {
  const calls = printed('effects', 'JavaScript')[0].trim().split('\n').map(line => line.split('//')[0].trim());
  assert.deepEqual(calls, ['Kinetik.init(element)', 'Kinetik.destroy(element)', 'Kinetik.reveal(element)', 'Kinetik.pause()', 'Kinetik.version']);
  const page = await open(t, '<div id="far" style="margin-top:3000px"><h2 data-kx="split">Far below</h2><p data-kx="count">12</p></div><section class="kx-bg kx-bg--mesh"></section>', { head: HEAD.replace('defer', 'defer data-kx-manual') });
  await page.waitForFunction(() => window.Kinetik);
  const call = code => page.evaluate(code => { const element = document.getElementById('far'), out = new Function('element', 'return ' + code)(element); return typeof out === 'string' ? out : [...element.children].map(c => c.className); }, code);
  const written = await page.innerHTML('body');
  assert.deepEqual(await call(calls[0]), ['kx-wait', 'kx-wait']);
  await call(calls[1]);
  assert.equal(await page.innerHTML('body'), written, 'destroy() does not give the markup back');
  await call(calls[0]);
  assert.ok((await call(calls[2])).every(c => /\bkx-in\b/.test(c)), 'reveal() does not start what waits in the element');
  const running = () => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && a.effect.getComputedTiming().iterations === Infinity).length);
  assert.equal(await running(), 2);
  await call(calls[3]);
  assert.equal(await running(), 0);
  await call('Kinetik.play()');
  assert.equal(await running(), 2);
  assert.equal(await call(calls[4]), JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version);
  assert.deepEqual(page.messages, []);
});

/* ---------- frameworks ---------- */

// The few rules of React that the examples lean on: the DOM first, then the effects whose list has changed, each with its
// clean-up before it; a new key makes a new element; strict mode runs every effect twice.
const REACT = () => {
  let hooks = [], at = 0, due = [];
  window.h = (type, props, ...children) => ({ type, props: props || {}, children });
  window.useRef = value => hooks[at++] ||= { current: value };
  window.useEffect = (run, deps) => { const old = hooks[at], hook = { run, deps, end: old?.end }; if (!old || !deps || deps.some((d, i) => !Object.is(d, old.deps[i]))) due.push(hook); hooks[at++] = hook; };
  function build(v) {
    if (typeof v !== 'object') return document.createTextNode(v);
    const el = document.createElement(v.type);
    for (const [k, value] of Object.entries(v.props)) if (k === 'ref') value.current = el; else if (k !== 'key') el.setAttribute(k, value);
    el.append(...v.children.map(build));
    return el;
  }
  function update(node, was, now) {
    if (typeof now !== 'object') { if (was !== now) node.nodeValue = now; return; }
    if (was.type !== now.type || was.props.key !== now.props.key) { node.replaceWith(build(now)); return; }
    [...node.childNodes].forEach((n, i) => update(n, was.children[i], now.children[i]));
  }
  let last;
  window.render = (component, props, strict) => {
    at = 0;
    const now = component(props), first = !last;
    if (first) document.body.append(build(now)); else update(document.body.lastChild, last, now);
    last = now;
    const run = due.splice(0);
    run.forEach(e => e.end?.());
    run.forEach(e => { e.end = e.run(); });
    if (first && strict) { run.forEach(e => e.end?.()); run.forEach(e => { e.end = e.run(); }); }
  };
};
// <a b="c" d={e}>f {g}</a> → h("a", { "b": "c", "d": e }, "f ", g). Enough for the examples.
function compile(jsx) {
  return jsx.replace(/<\/\w+>|<(\w+)((?:\s+[\w-]+=(?:"[^"]*"|\{[^}]*\}))*)>|\{([^}]*)\}|[^<{]+/g, (all, tag, attributes, value) => {
    if (all.startsWith('</')) return '), ';
    if (tag) return `h("${tag}", {${attributes.replace(/\s+([\w-]+)=(?:("[^"]*")|\{([^}]*)\})/g, (a, name, text, code) => `"${name}": ${text || code}, `)}}, `;
    return value ? value + ', ' : JSON.stringify(all) + ', ';
  }).replace(/, $/, '');
}
const component = source => source.replace(/return (<.*>);/g, (all, jsx) => `return ${compile(jsx)};`);

test('Frameworks: the component reveals its headline, and again when the text changes', async t => {
  const [script, jsx] = printed('effects', 'Frameworks');
  for (const strict of [false, true]) {
    const page = await open(t, '', { head: HEAD.replace(/<script.*/, script) });
    await page.evaluate(REACT);
    await page.evaluate(code => { window.Hero = new Function(code + '\nreturn Hero;')(); }, component(jsx));
    for (const title of ['The first headline', 'Another one', 'And a third']) {
      await page.evaluate(([title, strict]) => render(Hero, { title }, strict), [title, strict]);
      await page.waitForFunction(title => { const h1 = document.querySelector('h1'); return h1.textContent === title && h1.classList.contains('kx-done'); }, title);
      await plays(page, 'h1', title);
    }
    assert.deepEqual(page.messages, []);
  }
});

test('README: the hook for React starts and stops a component', async t => {
  const page = await open(t, '', { head: HEAD.replace('defer', 'defer data-kx-manual') });
  await page.evaluate(REACT);
  await page.evaluate(code => {
    const Card = new Function(`return function Card() { const ref = useRef(null); ${code} return h("article", { ref }, h("h2", { "data-kx": "split" }, "A card")); }`)();
    const own = useEffect; window.useEffect = (run, deps) => own(() => (window.leave = run()), deps);
    render(Card, {});
  }, printed('README', 'React, Vue and other frameworks')[0]);
  await done(page);
  await plays(page, 'h2', 'A card');
  await page.evaluate(() => leave());
  assert.equal(await page.$eval('article', a => a.outerHTML), '<article><h2 data-kx="split">A card</h2></article>');
  assert.deepEqual(page.messages, []);
});

/* ---------- slow connections ---------- */

const PAGE = '<h1 data-kx="split">Slow headline</h1><ul data-kx="stagger"><li>One</li></ul><b data-kx="count">12</b><p>Plain text</p>';
const opacity = page => page.$$eval('h1, li, b, p', els => els.map(e => getComputedStyle(e).opacity).join());

test('Slow connections: the headline is not seen before its effect', async t => {
  const [snippet] = printed('effects', 'Slow connections');
  let arrive; const arrived = new Promise(r => { arrive = r; });
  const page = await open(t, PAGE, { head: snippet + HEAD, wait: false, files: { 'kinetik.js': async route => { await arrived; await route.fulfill({ path: path.join(skill, 'assets/kinetik.js') }); } } });
  await page.waitForFunction(() => document.querySelector('p'));
  assert.equal(await opacity(page), '0,0,0,1');
  await page.evaluate(() => { window.flashes = []; (function look() { const h1 = document.querySelector('h1'), li = document.querySelector('li'); if (!h1.classList.contains('kx-in') && getComputedStyle(h1).opacity !== '0') flashes.push('h1'); if (!li.parentNode.classList.contains('kx-in') && getComputedStyle(li).opacity !== '0') flashes.push('li'); requestAnimationFrame(look); })(); });
  arrive();
  await done(page);
  assert.deepEqual(await page.evaluate(() => flashes), []);
  await plays(page, 'h1', 'Slow headline');
  assert.equal(await opacity(page), '1,1,1,1');
});

test('Slow connections: without the library, without JavaScript and with reduced motion the text is there', async t => {
  const [snippet] = printed('effects', 'Slow connections'), gone = { files: { 'kinetik.js': route => route.abort() } };
  const lost = await open(t, PAGE, { head: snippet + HEAD, ...gone });
  await lost.waitForFunction(() => [...document.querySelectorAll('h1, li, b, p')].every(e => getComputedStyle(e).opacity === '1'));
  assert.ok(await lost.evaluate(() => performance.now()) >= 2900, 'it did not wait for the script at all');
  const calm = await open(t, PAGE, { head: snippet + HEAD, reducedMotion: 'reduce', ...gone });
  assert.equal(await opacity(calm), '1,1,1,1');
  const plain = await open(t, PAGE, { head: snippet + HEAD, javaScriptEnabled: false });
  assert.equal(await opacity(plain), '1,1,1,1');
});
});

test('every example in the documents has a test', () => {
  assert.deepEqual(examples.filter(e => !e.used).map(e => `${e.document}, "${e.heading}": ${e.code.split('\n')[0]}`), []);
});
