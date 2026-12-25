/*!
 * Kinetik — dependency-free motion effects for award-style landing pages.
 * MIT License, Copyright (c) 2026 No3214. https://github.com/creativedictatr/kinetik
 *
 * Load this file with a deferred script element, then mark elements with data-kx="<effect>".
 * With the attribute data-kx-manual on that script element nothing starts until the page calls Kinetik.init().
 * Effects: split, stagger, scramble, count, draw, magnetic, tilt, spotlight, parallax, marquee, progress.
 * One IntersectionObserver, one animation loop, live prefers-reduced-motion handling, and a destroy() that
 * puts the markup back as it was.
 */
(function (global) {
  'use strict';

  if (global.Kinetik) return;   // a second copy would run every effect twice

  var doc = global.document;
  var reduceQuery = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var finePointer = global.matchMedia ? global.matchMedia('(hover: hover) and (pointer: fine)') : { matches: true };
  var segmenter = global.Intl && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  // letters written from right to left, and letters written from left to right
  var RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/, LTR = /[A-Za-z\u00aa-\u02b8\u0370-\u058f\u0900-\u1fff\u2c00-\ud7ff]/;
  var JOINED = /[\u0600-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/;   // Arabic letters change shape next to each other
  var SCRAMBLE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=<>/';
  var styles = new WeakMap();   // the style attribute an element had before the first custom property of ours
  var FRAME = 1000 / 60;   // the smoothing constants below were tuned at 60 Hz

  var state = {
    live: [],             // every element that has been set up; its record is el.__kx
    pending: [],          // reveal effects that have not been seen yet
    loop: [],             // parallax, progress, marquee: { el, read, write }
    cleanups: [],         // page-level listeners
    held: [],             // endless animations of the page that pause() has stopped
    observer: null, rafId: 0, lastT: 0, lastY: 0, velocity: 0, paused: false, started: false
  };

  function list(nodes) { return Array.prototype.slice.call(nodes); }
  function reduced() { return !!reduceQuery.matches; }
  function scrollTop() { return global.scrollY || global.pageYOffset || 0; }
  function num(el, name, fallback) {
    var v = parseFloat(el.getAttribute('data-kx-' + name));
    return isFinite(v) ? v : fallback;
  }
  function str(el, name, fallback) { return (el.getAttribute('data-kx-' + name) || fallback).toLowerCase(); }

  // Everything that changes the page also says how to undo it: `undo` is a list that destroy() runs backwards.
  function on(undo, target, type, fn, opts) {
    target.addEventListener(type, fn, opts || false);
    undo.push(function () { target.removeEventListener(type, fn, opts || false); });
  }
  function setAttr(undo, el, name, value) {
    var old = el.getAttribute(name);
    el.setAttribute(name, value);
    undo.push(function () { if (old === null) el.removeAttribute(name); else el.setAttribute(name, old); });
  }
  // The effects steer the CSS with custom properties in the style attribute. A browser writes that whole attribute anew when
  // one property changes, Safari even turns "font: …" into twenty properties. So its text is kept until ours are gone.
  function keep(el) { if (!styles.has(el)) styles.set(el, el.getAttribute('style')); }
  function set(el, name, value) {
    keep(el);
    el.style.setProperty('--kx-' + name, value);
  }
  // Takes our custom properties off an element, and an attribute that is empty because of it.
  function unset(el, names) {
    var old = styles.get(el), same = doc.createElement('i');
    names.forEach(function (v) { el.style.removeProperty('--kx-' + v); });
    ['style', 'class'].forEach(function (a) { if (el.getAttribute(a) === '') el.removeAttribute(a); });
    if (old && old !== el.getAttribute('style')) {   // the same style in other words, or has the page changed it meanwhile?
      same.setAttribute('style', old);
      same.style.setProperty('--kx-i', '0');
      same.style.removeProperty('--kx-i');
      if ((same.getAttribute('style') || '') === (el.getAttribute('style') || '')) el.setAttribute('style', old);
    }
    if (!/--kx-/.test(el.getAttribute('style'))) styles.delete(el);
  }

  /* ---------- text ---------- */

  // The text nodes an effect may change; a text effect inside another one keeps its own.
  function textNodes(el) {
    var walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), nodes = [];
    while (walker.nextNode()) {
      if (walker.currentNode.parentNode.closest('[data-kx="split"],[data-kx="scramble"],[data-kx="count"]') === el) nodes.push(walker.currentNode);
    }
    return nodes;
  }
  // What a reader sees as one character: emoji, flags and accented letters stay whole.
  function characters(text) {
    return segmenter ? Array.from(segmenter.segment(text), function (s) { return s.segment; }) : Array.from(text);
  }
  // The text as it should be read out. A <br> is a word break: "Hello<br>world" → "Hello world".
  function readable(el) {
    var copy = el.cloneNode(true);
    list(copy.querySelectorAll('br')).forEach(function (b) { b.parentNode.replaceChild(doc.createTextNode(' '), b); });
    return copy.textContent.replace(/\s+/g, ' ').trim();
  }
  // Text for assistive tech only. aria-label is not used: ARIA 1.2 prohibits naming generic elements (span, div, p),
  // and readers ignore it there.
  function twin(text) {
    var sr = doc.createElement('kx-sr');
    sr.className = 'kx-sr';
    sr.textContent = text;
    return sr;
  }
  // Moves a text node into a wrapper that an effect may change on every frame and that readers do not hear; next to it
  // stands the plain text for them. settle() puts the very same node back, because frameworks hold on to it.
  function stage(el, node) {
    var sr = twin(node.nodeValue), eye = doc.createElement('kx-v');
    eye.setAttribute('aria-hidden', 'true');
    node.parentNode.insertBefore(sr, node);
    node.parentNode.insertBefore(eye, node);
    eye.appendChild(node);
    el.__kx.staged.push(function () {
      if (sr.parentNode) sr.parentNode.insertBefore(node, sr);   // otherwise the page has replaced its content meanwhile
      sr.remove();
      eye.remove();
    });
    return eye;
  }
  // A text that count or scramble paints. If the page writes its own text there meanwhile (a live price), that one stays.
  function painted(el, node) {
    var text = node.nodeValue, shown = text;
    stage(el, node);
    function paint(value) { if (node.nodeValue === shown) node.nodeValue = shown = value; }
    el.__kx.staged.push(function () { paint(text); });
    return paint;
  }

  // One-shot animation from 0 to 1.
  function tween(el, duration, paint) {
    var rec = el.__kx, start = performance.now();
    (function frame(now) {
      var p = Math.min(1, Math.max(0, (now - start) / duration));
      paint(p);
      if (p < 1) rec.raf = requestAnimationFrame(frame);
    })(start);
  }

  /* ---------- reveal-on-view (split, stagger, scramble, count, draw) ---------- */

  // Until it is seen, such an element only carries the class kx-wait. The pieces an effect needs are made when it starts
  // and taken away when it ends. So a framework finds its own text nodes, and a copied or searched text is there once.

  function unwatch(el) {
    state.pending = state.pending.filter(function (p) { return p !== el; });
    if (state.observer) state.observer.unobserve(el);
  }
  function reveal(el) {
    var rec = el && el.__kx;
    if (!rec || !rec.play || rec.shown) return;
    rec.shown = true;
    unwatch(el);
    play(el);
  }
  // rec.play() builds the pieces in their first position and returns how long the effect takes; 0 means nothing moves.
  function play(el) {
    var rec = el.__kx, time = reduced() ? 0 : rec.play();
    if (time) el.getBoundingClientRect();   // the browser has to see the first position once, or nothing would move
    el.classList.remove('kx-wait', 'kx-done');
    el.classList.add('kx-in');
    if (time) rec.timer = setTimeout(function () { settle(el); }, time); else settle(el);
  }
  function settle(el) {
    var rec = el.__kx;
    clearTimeout(rec.timer);
    cancelAnimationFrame(rec.raf);
    while (rec.staged.length) rec.staged.pop()();
    el.classList.add('kx-done');
  }

  // Content is hidden by the class kx-wait and by nothing else, so whatever this script has not set up stays visible.
  function observe(el, start) {
    var rec = el.__kx;
    rec.play = start;
    rec.undo.push(function () { unwatch(el); settle(el); });
    if (reduced() || !('IntersectionObserver' in global)) { reveal(el); return; }
    if (!state.observer) {
      // the bottom 8% of the screen does not count, so a reveal starts where it can be seen
      state.observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) { if (entry.isIntersecting) reveal(entry.target); });
      }, { rootMargin: '0px 0px -8% 0px' });
    }
    el.classList.add('kx-wait');
    state.pending.push(el);
    state.observer.observe(el);
  }
  // At the end of the page nothing can scroll out of that bottom strip any more, so all that is on screen counts.
  function revealAtEnd() {
    if (!state.pending.length || scrollTop() + global.innerHeight < doc.documentElement.scrollHeight - 2) return;
    state.pending.slice().forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.bottom > 0 && r.top < global.innerHeight) reveal(el);
    });
  }

  // How long a reveal lasts: --kx-dur, which a page may have changed.
  function revealTime(el) {
    var v = getComputedStyle(el).getPropertyValue('--kx-dur'), n = parseFloat(v);
    return isNaN(n) ? 900 : /ms/.test(v) ? n : n * 1000;
  }

  // Cuts a text into words and the spaces between them; not at a no-break space, so "10 km" stays together. Words that run
  // against the direction of the element stay one piece: as separate boxes, "Claude Code" in a Hebrew heading would come
  // out as "Code Claude".
  function words(text, rtl) {
    var against = rtl ? LTR : RTL, along = rtl ? RTL : LTR, out = [], open = -1;
    text.split(/([ \t\r\n\f]+)/).forEach(function (part) {
      if (!part) return;
      if (against.test(part) || (open >= 0 && /\d/.test(part) && !along.test(part))) {
        if (open < 0) open = out.length;
        out.push(out.splice(open).join('') + part);
      } else {
        out.push(part);
        if (along.test(part)) open = -1;
      }
    });
    return out;
  }
  // Boxes lose the kerning between them. This gives every box the distance to the one before it that the text had there, so
  // no letter jumps and no line breaks elsewhere when the boxes become a text again.
  function respace(el, units, rtl) {
    if (getComputedStyle(el).whiteSpace !== 'normal') return;
    function rect(n) { return n.getBoundingClientRect(); }
    function start(r) { return rtl ? -r.right : r.left; }
    var own = el.style.whiteSpace, ends = null;
    el.style.whiteSpace = 'nowrap';   // measured in one line, or a lost kerning could already have broken it elsewhere
    var now = units.map(function (u) { return rect(u.el); }), eyes = units.map(function (u) { return rect(u.eye); });
    // Safari gives the place of a letter in whole pixels, which is too rough. There every piece gets a ruler: the text up to
    // its end in a box of its own, because the width of a box is exact.
    if (units.some(function (u, i) { return u.was.width - now[i].width > 0.05; })) {
      var rulers = units.map(function (u) {
        var ruler = doc.createElement('kx-w');
        ruler.style.position = 'absolute';
        ruler.style.whiteSpace = 'pre';
        ruler.textContent = u.upto.replace(/[ \t\r\n\f]+/g, ' ');
        return u.eye.appendChild(ruler);
      });
      ends = rulers.map(function (r) { return rect(r).width; });
      rulers.forEach(function (r) { r.remove(); });
    }
    el.style.whiteSpace = own;
    var rest = 0;   // browsers place boxes in steps of 1/64 px; what a step leaves over goes to the next box, or it would add up
    units.forEach(function (u, i) {
      var a = units[i - 1], first = !a || a.eye !== u.eye, gap;
      if (a && Math.abs(a.was.bottom - u.was.bottom) > Math.max(a.was.height, u.was.height) / 2) { rest = 0; return; }   // it starts a new line
      if (ends) gap = ends[i] - now[i].width - (first ? 0 : ends[i - 1] - now[i - 1].width) - start(now[i]) + start(first ? eyes[i] : now[i - 1]);
      else gap = a ? start(u.was) - start(a.was) - start(now[i]) + start(now[i - 1]) : 0;
      var step = Math.round((gap + rest) * 64) / 64;
      rest += gap - step;
      if (step) u.el.style.marginInlineStart = step + 'px';
    });
  }

  // split: words (or characters) of every text node rise one after the other; <br>, <em> and links stay as they are.
  function setupSplit(el) {
    observe(el, function () {
      var mode = str(el, 'mode', 'rise'), units = [], range = doc.createRange();   // rise | blur | chars
      if (!/^(rise|blur|chars)$/.test(mode)) mode = 'rise';
      var step = num(el, 'stagger', mode === 'chars' ? 22 : 60), rtl = getComputedStyle(el).direction === 'rtl';
      var texts = textNodes(el).map(function (node) {   // first measure everything, then change it
        var at = 0;
        return { node: node, parts: words(node.nodeValue, rtl).map(function (text) {
          var whole = mode !== 'chars' || JOINED.test(text) || (rtl ? LTR : RTL).test(text);
          var blank = /^[ \t\r\n\f]/.test(text), pieces = blank ? [] : whole ? [text] : characters(text);
          if (blank) at += text.length;
          return { text: text, units: pieces.map(function (piece) {
            range.setStart(node, at);
            range.setEnd(node, at += piece.length);
            return { text: piece, was: range.getBoundingClientRect() };
          }) };
        }) };
      });
      texts.forEach(function (t) {
        var eye = stage(el, t.node), before = '';
        eye.textContent = '';
        t.parts.forEach(function (part) {
          if (!part.units.length) { eye.appendChild(doc.createTextNode(part.text)); before += part.text; return; }
          var word = doc.createElement('kx-w');   // custom tags: host CSS like `h1 span {}` cannot reach them
          word.className = 'kx-w';
          part.units.forEach(function (unit) {
            unit.el = doc.createElement('kx-u');
            unit.el.className = 'kx-u';
            unit.el.textContent = unit.text;
            unit.eye = eye;
            unit.upto = before += unit.text;   // the text from the start of its node to its end
            set(unit.el, 'i', String(units.length));
            word.appendChild(unit.el);
            units.push(unit);
          });
          eye.appendChild(word);
        });
      });
      set(el, 'step', step + 'ms');
      el.classList.add('kx-split--' + mode);
      el.__kx.staged.push(function () { el.classList.remove('kx-split--' + mode); unset(el, ['step']); });
      respace(el, units, rtl);
      return revealTime(el) + step * units.length + 60;
    });
  }

  // stagger: direct children rise in sequence.
  function setupStagger(el) {
    observe(el, function () {
      var step = num(el, 'stagger', 80), kids = list(el.children);
      kids.forEach(function (kid, i) { set(kid, 'i', String(i)); });
      set(el, 'step', step + 'ms');
      el.__kx.staged.push(function () { kids.forEach(function (kid) { unset(kid, ['i']); }); unset(el, ['step']); });
      return revealTime(el) + step * kids.length + 60;
    });
  }

  // scramble: decodes the text from random glyphs; replays on hover when data-kx-hover is present.
  function setupScramble(el) {
    var rec = el.__kx;
    observe(el, function () {
      var total = 0, duration = num(el, 'duration', 900);
      if (!(duration > 0)) return 0;
      var parts = textNodes(el).filter(function (n) { return /\S/.test(n.nodeValue); }).map(function (node) {
        var chars = characters(node.nodeValue);
        total += chars.length;
        return { chars: chars, paint: painted(el, node) };
      });
      tween(el, duration, function (p) {
        var settled = Math.floor(p * total);
        parts.forEach(function (part) {
          part.paint(part.chars.map(function (c) {
            return settled-- > 0 || !c.trim() ? c : SCRAMBLE_GLYPHS[(Math.random() * SCRAMBLE_GLYPHS.length) | 0];
          }).join(''));
        });
      });
      return duration;
    });
    if (el.hasAttribute('data-kx-hover')) on(rec.undo, el, 'pointerenter', function () {
      if (rec.shown && !reduced()) { settle(el); play(el); }
    });
  }

  // count: animates the first number in the text and ends on the text exactly as it was written.
  // The digits run up as one whole number; the separators keep their places, counted from the right. That way
  // 1,234.50 and 1.234,50 and 1 234 and 1,23,456 all work without knowing which country they come from.
  function setupCount(el) {
    observe(el, function () {
      var node, match, duration = num(el, 'duration', 1400);
      textNodes(el).some(function (n) {
        node = n;
        match = n.nodeValue.match(/\d{1,3}(?:[ \u00a0\u2009\u202f'\u2019]\d{3})+(?!\d)(?:[.,]\d+)?|\d+(?:[.,]\d+)*/);
        return match;
      });
      // no number, or more digits than a number can hold
      if (!match || match[0].replace(/\D/g, '').length > 15 || !(duration > 0)) return 0;
      var text = node.nodeValue, raw = match[0], marks = raw.match(/\D/g) || [], last = marks[marks.length - 1];
      var tail = raw.length - raw.lastIndexOf(last) - 1;
      // Digits after the decimal mark, to show 0.5 and not 5 on the way up. A lone comma before exactly three digits groups.
      var decimals = (last === '.' || last === ',') && marks.indexOf(last) === marks.length - 1 &&
        (marks.length > 1 || last === '.' || tail !== 3 || raw.charAt(0) === '0') ? tail : 0;
      var target = parseInt(raw.replace(/\D/g, ''), 10), paint = painted(el, node);
      function write(value) {
        var digits = String(value), out = '';
        while (digits.length <= decimals) digits = '0' + digits;
        for (var i = raw.length - 1, d = digits.length - 1; i >= 0 && d >= 0; i--) {
          out = (/\d/.test(raw.charAt(i)) ? digits.charAt(d--) : raw.charAt(i)) + out;
        }
        return out;
      }
      tween(el, duration, function (p) {
        paint(p === 1 ? text : text.slice(0, match.index) + write(Math.round(target * (1 - Math.pow(1 - p, 4)))) +
          text.slice(match.index + raw.length));
      });
      return duration;
    });
  }

  // draw: strokes every path/line/polyline/circle inside an <svg> as it enters the view.
  function setupDraw(el) {
    observe(el, function () {
      var step = num(el, 'stagger', 120), shapes = list(el.querySelectorAll('path, line, polyline, polygon, circle, rect, ellipse'));
      shapes.forEach(function (shape, i) {
        var len = parseFloat(shape.getAttribute('pathLength')) || (shape.getTotalLength ? shape.getTotalLength() : 1000);
        if (getComputedStyle(shape).vectorEffect === 'non-scaling-stroke') {   // dashes are then measured on screen
          var m = shape.getScreenCTM();
          if (m) len *= Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));
        }
        set(shape, 'len', String(Math.ceil(len)));
        set(shape, 'i', String(i));
        shape.classList.add('kx-stroke');
      });
      set(el, 'step', step + 'ms');
      // the dashes are a tool of the reveal: afterwards a dashed line has its own again
      el.__kx.staged.push(function () {
        shapes.forEach(function (shape) { shape.classList.remove('kx-stroke'); unset(shape, ['len', 'i']); });
        unset(el, ['step']);
      });
      return 1600 + step * shapes.length + 60;
    });
  }

  /* ---------- pointer effects (magnetic, tilt, spotlight): mouse and trackpad only ---------- */

  function setupMagnetic(el) {
    if (!finePointer.matches) return;
    var undo = el.__kx.undo, strength = num(el, 'strength', 0.35);
    on(undo, el, 'pointermove', function (e) {
      if (reduced()) return;
      var r = el.getBoundingClientRect(), now = (getComputedStyle(el).translate || '').split(' ').map(parseFloat);
      var x = r.left - (now[0] || 0) + r.width / 2, y = r.top - (now[1] || 0) + r.height / 2;   // its middle without the effect
      set(el, 'mx', ((e.clientX - x) * strength).toFixed(2) + 'px');
      set(el, 'my', ((e.clientY - y) * strength).toFixed(2) + 'px');
    });
    on(undo, el, 'pointerleave', function () {
      set(el, 'mx', '0px');
      set(el, 'my', '0px');
    });
  }

  function setupTilt(el) {
    if (!finePointer.matches) return;
    var undo = el.__kx.undo, max = num(el, 'max', 10);
    on(undo, el, 'pointermove', function (e) {
      if (reduced()) return;
      var r = el.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width;
      var py = (e.clientY - r.top) / r.height;
      set(el, 'rx', ((0.5 - py) * max * 2).toFixed(2) + 'deg');
      set(el, 'ry', ((px - 0.5) * max * 2).toFixed(2) + 'deg');
      set(el, 'gx', (px * 100).toFixed(1) + '%');
      set(el, 'gy', (py * 100).toFixed(1) + '%');
      el.classList.add('kx-tilting');
    });
    on(undo, el, 'pointerleave', function () {
      set(el, 'rx', '0deg');
      set(el, 'ry', '0deg');
      el.classList.remove('kx-tilting');
    });
  }

  function setupSpotlight(el) {
    if (!finePointer.matches) return;
    var undo = el.__kx.undo;
    on(undo, el, 'pointermove', function (e) {
      var r = el.getBoundingClientRect();
      set(el, 'sx', (e.clientX - r.left).toFixed(0) + 'px');
      set(el, 'sy', (e.clientY - r.top).toFixed(0) + 'px');
      el.classList.add('kx-lit');
    });
    on(undo, el, 'pointerleave', function () { el.classList.remove('kx-lit'); });
  }

  /* ---------- the loop (parallax, progress, marquee) ---------- */

  // Every frame first runs all the read functions, then all the write functions. A read after a write would make the
  // browser work out the page again for each element.
  function follow(el, read, write) {
    var item = { el: el, read: read, write: write };
    state.loop.push(item);
    el.__kx.undo.push(function () { state.loop = state.loop.filter(function (i) { return i !== item; }); });
  }

  function tick(now) {
    var y = scrollTop(), gap = (state.lastT && now - state.lastT) || FRAME, k = gap / FRAME, keep = Math.pow(0.85, k);
    var f = { y: y, vh: global.innerHeight, max: doc.documentElement.scrollHeight - global.innerHeight, still: reduced(),
      dt: Math.min(64, gap), k: k };
    state.velocity = state.velocity * keep + (y - state.lastY) / k * (1 - keep);   // px per 1/60 s on any screen
    state.lastT = now;
    state.lastY = y;
    var here = state.loop.filter(function (item) { return item.el.isConnected; });
    here.forEach(function (item) { item.read(f); });
    here.forEach(function (item) { item.write(f); });
    state.rafId = state.loop.length ? requestAnimationFrame(tick) : 0;
  }

  // parallax: moves an element by its distance from the middle of the screen × speed. It writes `translate`, so the
  // element's own transform stays.
  function setupParallax(el) {
    var speed = num(el, 'speed', 0.2), own = el.style.translate, shift = 0, next = 0;
    keep(el);
    follow(el, function (f) {
      if (f.still) { next = 0; return; }
      var r = el.getBoundingClientRect();
      var center = r.top - shift + r.height / 2 - f.vh / 2;     // where it would be without the effect
      // Once it is off the screen it stops moving. Otherwise a layer at the end would push the page longer.
      var reach = speed < 1 ? (f.vh + r.height) / 2 / (1 - speed) : Infinity;
      next = Math.round(-Math.max(-reach, Math.min(reach, center)) * speed * 10) / 10;
    }, function () {
      if (next === shift) return;
      shift = next;
      el.style.translate = shift ? '0 ' + shift + 'px' : own;
    });
    el.__kx.undo.push(function () { el.style.translate = own; });
  }

  // progress: writes how far the page is scrolled, 0 to 1, to --kx-p.
  function setupProgress(el) {
    var last;
    follow(el, function () {}, function (f) {
      var p = f.max > 0 ? Math.max(0, Math.min(1, f.y / f.max)).toFixed(4) : '0';
      if (p !== last) set(el, 'p', last = p);
    });
  }

  // marquee: repeats the first child until it covers the box and moves the row without a seam.
  function setupMarquee(el) {
    var track = el.firstElementChild;
    if (!track) return;
    var FOCUSABLE = 'a[href],button,input,select,textarea,[tabindex]';
    var undo = el.__kx.undo, copies = [], btn = null;
    var least = Math.max(2, num(el, 'copies', 2));
    var speed = num(el, 'speed', 60);              // px per second
    var left = str(el, 'direction', 'left') !== 'right';
    var width = 0, room = 0, rtl = false, offset = 0, boost = 0, hover = false, focus = false, seen = true;

    // copies are for the eye only: silent for readers, out of the tab order, and without a second set of ids
    var master = track.cloneNode(true);
    master.setAttribute('aria-hidden', 'true');
    master.classList.add('kx-copy');
    [master].concat(list(master.querySelectorAll('[id]'))).forEach(function (n) { n.removeAttribute('id'); });
    list(master.querySelectorAll(FOCUSABLE)).forEach(function (n) { n.setAttribute('tabindex', '-1'); });
    function fill() {
      var need = Math.min(100, Math.max(least, width ? Math.ceil(room / width) + 1 : 0));
      while (copies.length + 1 < need) {
        copies.push(master.cloneNode(true));
        el.insertBefore(copies[copies.length - 1], btn);
      }
    }
    undo.push(function () { copies.forEach(function (c) { c.remove(); }); });

    // Links, images and controls stay in the original track for readers and keyboards; only a text ticker
    // is swapped for a twin, so its items are read once as a list ("a, b, c") instead of run together.
    if (!track.querySelector(FOCUSABLE + ',img,svg,video,picture') && !el.hasAttribute('aria-label')) {
      var items = list(track.children).map(function (c) { return c.textContent.trim(); }).filter(Boolean);
      var text = items.length > 1 ? items.join(', ') : readable(track);
      setAttr(undo, track, 'aria-hidden', 'true');
      var sr = el.insertBefore(twin(text), el.firstChild);
      undo.push(function () { sr.remove(); });
    }

    // On a right-to-left page the copies stand to the left of the original, so the row starts one round further right.
    function place() {
      var m = width ? ((offset % width) + width) % width : 0;
      set(el, 'x', ((left ? -m : m - width) + (rtl ? width : 0)).toFixed(2) + 'px');
    }
    // WCAG 2.2.2: motion that runs on its own for more than 5 s needs a way to stop it.
    on(undo, el, 'pointerenter', function () { hover = true; });
    on(undo, el, 'pointerleave', function () { hover = false; });
    on(undo, el, 'focusin', function (e) {
      if (e.target.closest('.kx-pause')) return;   // the button itself must not hold the ticker, or "Play" would do nothing
      focus = true;
      var b = e.target.getBoundingClientRect(), box = el.getBoundingClientRect(), row = track.getBoundingClientRect();
      if (!reduced() && width && track.contains(e.target) && (b.left < box.left || b.right > box.right)) {
        var into = rtl ? row.right - b.right : b.left - row.left;   // bring the link to the edge where reading starts
        offset = left === rtl ? width - into : into;
        place();
      }
    });
    on(undo, el, 'focusout', function () { focus = false; });
    on(undo, el, 'scroll', function () { el.scrollLeft = 0; });   // the ticker moves its row; a browser scrolling the box would leave a gap

    if (str(el, 'controls', 'on') !== 'off') {   // "off" only when the page has its own data-kx-pause button
      btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'kx-pause';
      btn.setAttribute('data-kx-pause', '');
      el.appendChild(btn);
      bindPause(btn);
      undo.push(function () { btn.remove(); });
    }
    if (global.ResizeObserver) {   // late fonts and images change the width, not only the window
      var sizes = new ResizeObserver(function () { room = 0; });
      sizes.observe(track);
      sizes.observe(el);
      undo.push(function () { sizes.disconnect(); });
    }
    if (global.IntersectionObserver) {   // off the screen it rests
      var sight = new IntersectionObserver(function (entries) { seen = entries[entries.length - 1].isIntersecting; });
      sight.observe(el);
      undo.push(function () { sight.disconnect(); });
    }
    fill();
    setAttr(undo, el, 'data-kx-run', '');   // an attribute, because frameworks rewrite the class attribute

    follow(el, function (f) {
      if (f.still || room) return;
      var was = width, step = copies[0].getBoundingClientRect().left - track.getBoundingClientRect().left;
      rtl = step < 0;
      width = Math.abs(step);   // from one copy to the next, so gaps and margins are part of the round
      room = el.clientWidth;
      if (was) offset *= width / was;   // keep the same item in the same place
    }, function (f) {
      if (f.still) return;
      fill();
      if (state.paused || hover || focus || !seen) return;   // holds its place, resumes from there
      var keep = Math.pow(0.92, f.k);
      boost = boost * keep + Math.min(Math.abs(state.velocity), 60) * (1 - keep);
      offset += speed * (1 + boost / 6) * (f.dt / 1000);
      place();
    });
  }

  /* ---------- pause: one switch for every looping motion (marquee + CSS loops) ---------- */

  function paintPause(btn) {
    // a toggle keeps one name and reports its state through aria-pressed; a page's own button keeps its own name
    btn.setAttribute('aria-pressed', state.paused ? 'true' : 'false');
    if (btn.classList.contains('kx-pause')) {
      btn.setAttribute('aria-label', 'Pause motion');
      var glyph = doc.createElement('span');
      glyph.setAttribute('aria-hidden', 'true');
      glyph.textContent = state.paused ? '\u25b6\ufe0e' : '\u2161';   // fe0e: a plain glyph, not the emoji phones would draw
      btn.textContent = '';
      btn.appendChild(glyph);
    }
  }
  // Stops every endless animation, whoever made it. One that ends is left alone: a message that fades in while the page is
  // paused must not stay at its first, invisible frame.
  function holdLoops() {
    if (!state.paused || !doc.getAnimations) return;
    doc.getAnimations().forEach(function (a) {
      if (a.playState !== 'running' || !a.effect || a.effect.getComputedTiming().iterations !== Infinity) return;
      a.pause();
      state.held.push(a);
    });
  }
  function setPaused(value) {
    state.paused = !!value;
    doc.documentElement.classList.toggle('kx-paused', state.paused);
    holdLoops();
    if (!state.paused) state.held.splice(0).forEach(function (a) { if (a.playState === 'paused') a.play(); });
    list(doc.querySelectorAll('[data-kx-pause]')).forEach(function (btn) { if (btn.__kx) paintPause(btn); });
  }
  function bindPause(btn) {
    if (btn.__kx) return;
    btn.__kx = { undo: [], staged: [] };
    state.live.push(btn);
    setAttr(btn.__kx.undo, btn, 'aria-pressed', 'false');
    paintPause(btn);
    on(btn.__kx.undo, btn, 'click', function () { setPaused(!state.paused); });
  }

  /* ---------- lifecycle ---------- */

  var setups = {
    split: setupSplit, stagger: setupStagger, scramble: setupScramble, count: setupCount, draw: setupDraw,
    magnetic: setupMagnetic, tilt: setupTilt, spotlight: setupSpotlight,
    parallax: setupParallax, progress: setupProgress, marquee: setupMarquee
  };

  function start() {
    if (state.started) return;
    state.started = true;
    doc.documentElement.classList.add('kx-js');
    function onReduce() {
      doc.documentElement.classList.toggle('kx-reduced', reduced());
      if (!reduced()) return;
      state.pending.slice().forEach(reveal);
      state.live.forEach(function (el) { if (el.__kx.staged.length) settle(el); });   // a count that is still running, too
    }
    onReduce();
    if (reduceQuery.addEventListener) on(state.cleanups, reduceQuery, 'change', onReduce);
    on(state.cleanups, global, 'scroll', revealAtEnd, { passive: true, capture: true });   // capture: boxes that scroll, too
    on(state.cleanups, global, 'resize', revealAtEnd, { passive: true });
    on(state.cleanups, doc, 'animationstart', holdLoops);   // a loop that starts while the page is paused
  }

  // Sets up root and everything inside it. Safe to call again: elements that are already running are skipped, and those
  // that have left the page since are let go.
  function init(root) {
    root = root || doc;
    if (!root.querySelectorAll) throw new TypeError('Kinetik.init() needs an element, for example ref.current');
    start();
    state.live.slice().forEach(function (el) { if (!el.isConnected && !root.contains(el)) release(el); });
    var els = list(root.querySelectorAll('[data-kx]'));
    if (root.matches && root.matches('[data-kx]')) els.unshift(root);
    els.forEach(function (el) {
      var kind = el.getAttribute('data-kx');
      if (el.__kx) return;
      if (!Object.prototype.hasOwnProperty.call(setups, kind)) { console.warn('Kinetik: there is no effect called "' + kind + '"', el); return; }
      el.__kx = { undo: [], staged: [] };
      state.live.push(el);
      try { setups[kind](el); } catch (err) {   // one element that cannot be set up must not take the rest of the page with it
        console.error('Kinetik: ' + kind + ' failed, the element stays as it was', el, err);
        release(el);
      }
    });
    var buttons = list(root.querySelectorAll('[data-kx-pause]'));
    if (root.matches && root.matches('[data-kx-pause]')) buttons.push(root);
    buttons.forEach(bindPause);
    if (state.loop.length && !state.rafId) {
      state.lastT = 0;
      state.lastY = scrollTop();
      state.rafId = requestAnimationFrame(tick);
    }
    requestAnimationFrame(revealAtEnd);   // a page too short to scroll is at its end from the start
    return api;
  }

  function release(el) {
    var undo = el.__kx.undo;
    while (undo.length) undo.pop()();
    el.classList.remove('kx-wait', 'kx-in', 'kx-done', 'kx-tilting', 'kx-lit');
    unset(el, ['mx', 'my', 'rx', 'ry', 'gx', 'gy', 'sx', 'sy', 'x', 'p']);
    el.__kx = null;
    state.live = state.live.filter(function (e) { return e !== el; });
  }

  // Puts the markup back as it was before init(): inside root, or on the whole page. init() may be called again after it.
  function destroy(root) {
    var all = !root || root === doc;
    state.live.slice().forEach(function (el) { if (el.__kx && (all || root.contains(el))) release(el); });
    if (all) setPaused(false);
    if (state.live.length) return;
    if (state.observer) state.observer.disconnect();
    cancelAnimationFrame(state.rafId);
    while (state.cleanups.length) state.cleanups.pop()();
    state.observer = null; state.rafId = 0; state.started = false;
    doc.documentElement.classList.remove('kx-js', 'kx-reduced');
    doc.documentElement.classList.toggle('kx-paused', state.paused);
    if (doc.documentElement.className === '') doc.documentElement.removeAttribute('class');
  }

  var api = {
    init: init, destroy: destroy, reveal: reveal,
    pause: function () { setPaused(true); }, play: function () { setPaused(false); },
    version: '1.2.0'
  };
  global.Kinetik = api;

  if (doc.currentScript && doc.currentScript.hasAttribute('data-kx-manual')) return;
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { init(); });
  else init();
})(window);
