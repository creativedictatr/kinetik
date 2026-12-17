/*!
 * Kinetik — dependency-free motion effects for award-style landing pages.
 * MIT License. https://github.com/creativedictatr/kinetik
 *
 * Usage: <script src="kinetik.js" defer></script>, then mark elements with data-kx="<effect>".
 * Effects: split, stagger, scramble, count, draw, magnetic, tilt, spotlight, parallax, marquee, progress.
 * One IntersectionObserver, one rAF scroll loop, live prefers-reduced-motion handling, Kinetik.destroy() teardown.
 */
(function (global) {
  'use strict';

  var doc = global.document;
  var reduceQuery = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var finePointer = global.matchMedia ? global.matchMedia('(hover: hover) and (pointer: fine)') : { matches: true };
  var SCRAMBLE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=<>/';

  var state = {
    observer: null,
    scrollItems: [],      // parallax, progress, marquee
    cleanups: [],
    rafId: 0,
    lastY: 0,
    velocity: 0,
    started: false
  };

  function reduced() { return !!reduceQuery.matches; }
  function num(el, name, fallback) {
    var v = parseFloat(el.getAttribute('data-kx-' + name));
    return isNaN(v) ? fallback : v;
  }
  function str(el, name, fallback) {
    var v = el.getAttribute('data-kx-' + name);
    return v == null || v === '' ? fallback : v;
  }
  function on(target, type, fn, opts) {
    target.addEventListener(type, fn, opts || false);
    state.cleanups.push(function () { target.removeEventListener(type, fn, opts || false); });
  }

  /* ---------- screen-reader text ---------- */

  // The real text goes to assistive tech once, from a visually hidden twin; the animated copy is aria-hidden.
  // aria-label is not used: ARIA 1.2 prohibits naming generic elements (span, div, p), and readers ignore it there.
  function twin(el, text) {
    var sr = doc.createElement('kx-sr');
    sr.className = 'kx-sr';
    sr.textContent = text.replace(/\s+/g, ' ').trim();
    el.insertBefore(sr, el.firstChild);
  }
  // Replaces the element's text with [twin][aria-hidden visual copy] and returns the visual copy to paint into.
  function visual(el, text) {
    var vis = doc.createElement('kx-v');
    vis.setAttribute('aria-hidden', 'true');
    vis.textContent = text;
    el.textContent = '';
    el.appendChild(vis);
    twin(el, text);
    return vis;
  }

  /* ---------- reveal-on-view (split, stagger, scramble, count, draw) ---------- */

  function reveal(el) {
    if (el.__kxShown) return;
    el.__kxShown = true;
    el.classList.add('kx-in');
    var kind = el.getAttribute('data-kx');
    if (kind === 'split') setTimeout(function () { el.classList.add('kx-done'); }, reduced() ? 0 : el.__kxDone || 0);
    if (kind === 'scramble') runScramble(el);
    if (kind === 'count') runCount(el);
  }

  function observe(el) {
    if (reduced() || !('IntersectionObserver' in global)) { reveal(el); return; }
    if (!state.observer) {
      state.observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          // A ratio alone fails for blocks taller than the screen (a 5000px grid on a phone
          // never reaches 15%), so a quarter of the viewport filled also counts as "seen".
          var rootH = entry.rootBounds ? entry.rootBounds.height : global.innerHeight;
          if (entry.intersectionRatio >= 0.15 || entry.intersectionRect.height >= rootH * 0.25) {
            reveal(entry.target);
            state.observer.unobserve(entry.target);
          }
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: [0, 0.01, 0.02, 0.05, 0.1, 0.15] });
    }
    state.observer.observe(el);
  }

  // split: wraps words (or chars) of every text node in masked spans; keeps <br>, <em>, <i>, links.
  function setupSplit(el) {
    var mode = str(el, 'mode', 'rise');           // rise | blur | chars
    var step = num(el, 'stagger', mode === 'chars' ? 22 : 60);
    var copy = el.cloneNode(true);   // a <br> is a word break for the reader: "Hello<br>world" → "Hello world"
    Array.prototype.forEach.call(copy.querySelectorAll('br'), function (b) { b.parentNode.replaceChild(doc.createTextNode(' '), b); });
    var label = copy.textContent;
    var index = 0;
    var walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (node) {
      if (!node.nodeValue.trim()) return;
      var frag = doc.createDocumentFragment();
      node.nodeValue.split(/(\s+)/).forEach(function (part) {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(doc.createTextNode(part)); return; }
        var units = mode === 'chars' ? Array.from(part) : [part];
        var word = doc.createElement('kx-w'); // custom tags: host CSS like `h1 span {}` cannot reach them
        word.className = 'kx-w';
        word.setAttribute('aria-hidden', 'true');
        units.forEach(function (u) {
          var inner = doc.createElement('kx-u');
          inner.className = 'kx-u';
          inner.textContent = u;
          inner.style.setProperty('--kx-i', String(index++));
          word.appendChild(inner);
        });
        frag.appendChild(word);
      });
      node.parentNode.replaceChild(frag, node);
    });
    if (!el.hasAttribute('aria-label')) twin(el, label);   // a host label on a heading still wins
    el.style.setProperty('--kx-step', step + 'ms');
    el.classList.add('kx-split--' + mode);
    el.__kxDone = 900 + step * index + 60;   // after the last unit lands, the mask is lifted (keeps text-shadow intact)
    observe(el);
  }

  // stagger: direct children rise in sequence.
  function setupStagger(el) {
    var step = num(el, 'stagger', 80);
    Array.prototype.forEach.call(el.children, function (child, i) { child.style.setProperty('--kx-i', String(i)); });
    el.style.setProperty('--kx-step', step + 'ms');
    observe(el);
  }

  // scramble: decodes the text from random glyphs; replays on hover when data-kx-hover is present.
  function setupScramble(el) {
    el.__kxText = el.textContent;
    el.__kxVis = visual(el, el.__kxText);
    if (el.hasAttribute('data-kx-hover')) on(el, 'pointerenter', function () { runScramble(el); });
    observe(el);
  }
  function runScramble(el) {
    var text = el.__kxText || el.textContent;
    var vis = el.__kxVis || el;
    if (reduced()) { vis.textContent = text; return; }
    var duration = num(el, 'duration', 900);
    var start = performance.now();
    cancelAnimationFrame(el.__kxRaf);
    function frame(now) {
      var p = Math.min(1, (now - start) / duration);
      var settled = Math.floor(p * text.length);
      var out = '';
      for (var i = 0; i < text.length; i++) {
        var c = text[i];
        out += (i < settled || c === ' ') ? c : SCRAMBLE_GLYPHS[(Math.random() * SCRAMBLE_GLYPHS.length) | 0];
      }
      vis.textContent = out;
      if (p < 1) el.__kxRaf = requestAnimationFrame(frame);
    }
    el.__kxRaf = requestAnimationFrame(frame);
  }

  // count: animates the first number in the text, keeps prefix, suffix, separators and decimals.
  function setupCount(el) {
    var text = el.textContent;
    var match = text.match(/-?[\d.,]*\d/);
    if (!match) return;
    el.__kxCount = { text: text, raw: match[0], at: match.index, vis: visual(el, text) };  // readers hear the final number, never "0"
    observe(el);
  }
  function runCount(el) {
    var c = el.__kxCount;
    if (!c) return;
    var decimalSep = /,\d{1,2}$/.test(c.raw) && c.raw.indexOf('.') > -1 ? ',' : '.';
    var groupSep = decimalSep === '.' ? ',' : '.';
    var clean = c.raw.split(groupSep).join('').replace(decimalSep, '.');
    var target = parseFloat(clean);
    var decimals = (clean.split('.')[1] || '').length;
    var useGroups = c.raw.indexOf(groupSep) > -1;
    function format(v) {
      var fixed = v.toFixed(decimals).split('.');
      var whole = useGroups ? fixed[0].replace(/\B(?=(\d{3})+(?!\d))/g, groupSep) : fixed[0];
      return whole + (decimals ? decimalSep + fixed[1] : '');
    }
    function paint(v) { c.vis.textContent = c.text.slice(0, c.at) + format(v) + c.text.slice(c.at + c.raw.length); }
    if (reduced()) { paint(target); return; }
    var duration = num(el, 'duration', 1400);
    var start = performance.now();
    function frame(now) {
      var p = Math.min(1, (now - start) / duration);
      var eased = 1 - Math.pow(1 - p, 4);
      paint(target * eased);
      if (p < 1) requestAnimationFrame(frame);
    }
    paint(0);
    requestAnimationFrame(frame);
  }

  // draw: strokes every path/line/polyline/circle inside an <svg> as it enters the view.
  function setupDraw(el) {
    var shapes = el.querySelectorAll('path, line, polyline, polygon, circle, rect, ellipse');
    Array.prototype.forEach.call(shapes, function (shape, i) {
      var len = typeof shape.getTotalLength === 'function' ? shape.getTotalLength() : 1000;
      shape.style.setProperty('--kx-len', String(Math.ceil(len)));
      shape.style.setProperty('--kx-i', String(i));
      shape.classList.add('kx-stroke');
    });
    el.style.setProperty('--kx-step', num(el, 'stagger', 120) + 'ms');
    observe(el);
  }

  /* ---------- pointer effects (magnetic, tilt, spotlight) ---------- */

  function setupMagnetic(el) {
    if (!finePointer.matches) return;
    var strength = num(el, 'strength', 0.35);
    on(el, 'pointermove', function (e) {
      if (reduced()) return;
      var r = el.getBoundingClientRect();
      var x = (e.clientX - (r.left + r.width / 2)) * strength;
      var y = (e.clientY - (r.top + r.height / 2)) * strength;
      el.style.setProperty('--kx-mx', x.toFixed(2) + 'px');
      el.style.setProperty('--kx-my', y.toFixed(2) + 'px');
    });
    on(el, 'pointerleave', function () {
      el.style.setProperty('--kx-mx', '0px');
      el.style.setProperty('--kx-my', '0px');
    });
  }

  function setupTilt(el) {
    if (!finePointer.matches) return;
    var max = num(el, 'max', 10);
    on(el, 'pointermove', function (e) {
      if (reduced()) return;
      var r = el.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width;
      var py = (e.clientY - r.top) / r.height;
      el.style.setProperty('--kx-rx', ((0.5 - py) * max * 2).toFixed(2) + 'deg');
      el.style.setProperty('--kx-ry', ((px - 0.5) * max * 2).toFixed(2) + 'deg');
      el.style.setProperty('--kx-gx', (px * 100).toFixed(1) + '%');
      el.style.setProperty('--kx-gy', (py * 100).toFixed(1) + '%');
      el.classList.add('kx-tilting');
    });
    on(el, 'pointerleave', function () {
      el.style.setProperty('--kx-rx', '0deg');
      el.style.setProperty('--kx-ry', '0deg');
      el.classList.remove('kx-tilting');
    });
  }

  function setupSpotlight(el) {
    on(el, 'pointermove', function (e) {
      var r = el.getBoundingClientRect();
      el.style.setProperty('--kx-sx', (e.clientX - r.left).toFixed(0) + 'px');
      el.style.setProperty('--kx-sy', (e.clientY - r.top).toFixed(0) + 'px');
      el.classList.add('kx-lit');
    });
    on(el, 'pointerleave', function () { el.classList.remove('kx-lit'); });
  }

  /* ---------- scroll-linked effects (parallax, progress, marquee) ---------- */

  function setupParallax(el) { state.scrollItems.push({ type: 'parallax', el: el, speed: num(el, 'speed', 0.2) }); }
  function setupProgress(el) { state.scrollItems.push({ type: 'progress', el: el }); }

  function setupMarquee(el) {
    var track = el.firstElementChild;
    if (!track) return;
    var FOCUSABLE = 'a[href],button,input,select,textarea,[tabindex]';
    var copies = Math.max(2, num(el, 'copies', 2));
    for (var i = 1; i < copies; i++) {
      var clone = track.cloneNode(true);
      clone.setAttribute('aria-hidden', 'true');
      // a hidden copy must not take keyboard focus either
      Array.prototype.forEach.call(clone.querySelectorAll(FOCUSABLE), function (f) { f.setAttribute('tabindex', '-1'); });
      el.appendChild(clone);
    }
    // Links, images and controls stay in the original track for readers and keyboards; only a text ticker
    // is swapped for a twin, so its items are read once as a list ("a, b, c") instead of run together.
    var plainText = !track.querySelector(FOCUSABLE + ',img,svg,video,picture');
    if (plainText && !el.hasAttribute('aria-label')) {
      track.setAttribute('aria-hidden', 'true');
      var items = Array.prototype.map.call(track.children, function (c) { return c.textContent.trim(); }).filter(Boolean);
      twin(el, items.length > 1 ? items.join(', ') : track.textContent);
    }
    var item = {
      type: 'marquee', el: el, track: track, offset: 0, width: 0, hover: false,
      speed: num(el, 'speed', 60),          // px per second
      dir: str(el, 'direction', 'left') === 'right' ? 1 : -1,
      boost: 0
    };
    // WCAG 2.2.2: motion that runs on its own for more than 5 s needs a way to stop it.
    on(el, 'pointerenter', function () { item.hover = true; });
    on(el, 'pointerleave', function () { item.hover = false; });
    // focus on the pause button itself must not hold the ticker, or "Play" would seem to do nothing
    on(el, 'focusin', function (e) { item.hover = !(e.target.closest && e.target.closest('.kx-pause')); });
    on(el, 'focusout', function () { item.hover = false; });
    if (str(el, 'controls', 'on') !== 'off') {   // "off" only when the page has its own data-kx-pause button
      var btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'kx-pause';
      btn.setAttribute('data-kx-pause', '');
      el.appendChild(btn);
      bindPause(btn);
    }
    state.scrollItems.push(item);
  }

  /* ---------- pause: one switch for every looping motion (marquee + CSS loops) ---------- */

  function paintPause(btn) {
    // a toggle keeps one name and reports its state through aria-pressed; a page's own button keeps its own name
    btn.setAttribute('aria-pressed', state.paused ? 'true' : 'false');
    if (btn.classList.contains('kx-pause')) {
      btn.setAttribute('aria-label', 'Pause motion');
      var glyph = doc.createElement('span');
      glyph.setAttribute('aria-hidden', 'true');
      glyph.textContent = state.paused ? '▶' : 'Ⅱ';
      btn.textContent = '';
      btn.appendChild(glyph);
    }
  }
  function setPaused(value) {
    state.paused = !!value;
    doc.documentElement.classList.toggle('kx-paused', state.paused);
    Array.prototype.forEach.call(doc.querySelectorAll('[data-kx-pause]'), paintPause);
  }
  function bindPause(btn) {
    if (btn.__kxPause) return;
    btn.__kxPause = true;
    paintPause(btn);
    on(btn, 'click', function () { setPaused(!state.paused); });
  }

  function tick(now) {
    var y = global.scrollY || global.pageYOffset || 0;
    var dt = state.lastT ? Math.min(64, now - state.lastT) : 16;
    state.lastT = now;
    state.velocity = state.velocity * 0.85 + (y - state.lastY) * 0.15;
    state.lastY = y;
    var vh = global.innerHeight;
    var still = reduced();
    for (var i = 0; i < state.scrollItems.length; i++) {
      var it = state.scrollItems[i];
      if (it.type === 'parallax') {
        if (still) { it.el.style.transform = ''; continue; }
        var r = it.el.getBoundingClientRect();
        var center = r.top + r.height / 2 - vh / 2;
        it.el.style.transform = 'translate3d(0,' + (-center * it.speed).toFixed(1) + 'px,0)';
      } else if (it.type === 'progress') {
        var max = doc.documentElement.scrollHeight - vh;
        it.el.style.setProperty('--kx-p', max > 0 ? (y / max).toFixed(4) : '0');
      } else if (it.type === 'marquee') {
        if (still) { it.el.style.setProperty('--kx-x', '0px'); continue; }
        if (state.paused || it.hover) continue;   // holds its place, resumes from there
        if (!it.width) it.width = it.track.getBoundingClientRect().width;
        it.boost = it.boost * 0.92 + Math.min(Math.abs(state.velocity), 60) * 0.08;
        it.offset += it.speed * (1 + it.boost / 6) * (dt / 1000);
        var m = it.width ? it.offset % it.width : 0;
        it.el.style.setProperty('--kx-x', (it.dir < 0 ? -m : m - it.width).toFixed(2) + 'px');
      }
    }
    state.rafId = requestAnimationFrame(tick);
  }

  /* ---------- lifecycle ---------- */

  var setups = {
    split: setupSplit, stagger: setupStagger, scramble: setupScramble, count: setupCount, draw: setupDraw,
    magnetic: setupMagnetic, tilt: setupTilt, spotlight: setupSpotlight,
    parallax: setupParallax, progress: setupProgress, marquee: setupMarquee
  };

  function init(root) {
    root = root || doc;
    doc.documentElement.classList.add('kx-js');
    var els = root.querySelectorAll('[data-kx]');
    Array.prototype.forEach.call(els, function (el) {
      if (el.__kxInit) return;
      var fn = setups[el.getAttribute('data-kx')];
      if (!fn) return;
      el.__kxInit = true;
      fn(el);
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-kx-pause]'), bindPause);
    if (state.scrollItems.length && !state.rafId) state.rafId = requestAnimationFrame(tick);
    if (!state.started) {
      state.started = true;
      var onReduce = function () {
        doc.documentElement.classList.toggle('kx-reduced', reduced());
        if (reduced()) Array.prototype.forEach.call(doc.querySelectorAll('[data-kx]'), reveal);
      };
      onReduce();
      on(global, 'resize', function () { state.scrollItems.forEach(function (it) { it.width = 0; }); }, { passive: true });
      if (reduceQuery.addEventListener) {
        reduceQuery.addEventListener('change', onReduce);
        state.cleanups.push(function () { reduceQuery.removeEventListener('change', onReduce); });
      }
    }
    return api;
  }

  function destroy() {
    if (state.observer) state.observer.disconnect();
    cancelAnimationFrame(state.rafId);
    state.cleanups.forEach(function (fn) { fn(); });
    Array.prototype.forEach.call(doc.querySelectorAll('.kx-pause'), function (b) { b.remove(); });
    Array.prototype.forEach.call(doc.querySelectorAll('[data-kx-pause]'), function (b) { b.__kxPause = false; });
    state.observer = null; state.rafId = 0; state.scrollItems = []; state.cleanups = []; state.started = false; state.paused = false;
    doc.documentElement.classList.remove('kx-js', 'kx-reduced', 'kx-paused');
  }

  var api = {
    init: init, destroy: destroy, reveal: reveal,
    pause: function () { setPaused(true); }, play: function () { setPaused(false); },
    version: '1.1.0'
  };
  global.Kinetik = api;

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { init(); });
  else init();
})(window);
