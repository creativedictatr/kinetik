/*!
 * Kinetik — dependency-free motion effects for award-style landing pages.
 * MIT License, Copyright (c) 2026 No3214. https://github.com/creativedictatr/kinetik
 *
 * Load this file with a deferred script element, then mark elements with data-kx="<effect>".
 * With the attribute data-kx-manual on that script element nothing starts until the page calls Kinetik.init().
 * Effects: split, stagger, scramble, count, draw, magnetic, tilt, spotlight, parallax, marquee, progress.
 * One animation loop, live prefers-reduced-motion handling, and a destroy() that puts the markup back as it was.
 */
(function (global) {
  'use strict';

  // A second copy would run every effect twice. An element with the id "Kinetik" is a global of that name, too.
  if (global.Kinetik && global.Kinetik.version) return;

  var doc = global.document;
  var reduceQuery = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var finePointer = global.matchMedia ? global.matchMedia('(hover: hover) and (pointer: fine)') : { matches: true };
  var segmenter = global.Intl && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  // letters written from right to left, and letters written from left to right
  var RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/, LTR = /[A-Za-z\u00aa-\u02b8\u0370-\u058f\u0900-\u1fff\u2c00-\ud7ff]/;
  var JOINED = /[\u0600-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/;   // Arabic letters change shape next to each other
  var SCRAMBLE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=<>/';
  var MARK = /^kx-(wait|in|done|late|low|rise|lines|stroke|tilting|lit|split--.*)$/;   // the classes of an effect at work
  var styles = new WeakMap();   // the style attribute an element had before the first change of ours
  var staged = new WeakMap();   // text nodes that are shown by pieces of ours, and how to end that
  var warned = new WeakSet();
  var FRAME = 1000 / 60;   // the smoothing constants below were tuned at 60 Hz

  var state = {
    live: [],             // every element that has been set up; its record is el.__kx
    view: null,           // the lookout for the reveal effects that have not been seen yet
    lookouts: new Set(),  // that one, and one for every list whose children come one after the other
    loop: [],             // parallax, progress, marquee: { el, read, write }
    cleanups: [],         // page-level listeners
    held: [],             // endless animations of the page that pause() has stopped
    watcher: null, busy: false,
    rafId: 0, lastT: 0, lastY: 0, velocity: 0, paused: false, started: false
  };

  function list(nodes) { return Array.prototype.slice.call(nodes); }
  function reduced() { return !!reduceQuery.matches; }
  function scrollTop() { return global.scrollY || global.pageYOffset || 0; }
  function num(el, name, fallback) {
    var v = parseFloat(el.getAttribute('data-kx-' + name));
    return isFinite(v) ? v : fallback;
  }
  function str(el, name, fallback) { return (el.getAttribute('data-kx-' + name) || fallback).toLowerCase(); }

  function warn(el, text) {
    if (!warned.has(el)) console.warn('Kinetik: ' + text, el);
    warned.add(el);
  }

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
  function undoAll(undo) { while (undo.length) undo.pop()(); }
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

  // Nothing moves or turns an inline element, a link in a text for example. It becomes an inline-block, as long as the page
  // shows it inline: that may be different on another screen width.
  function block(el) {
    var own = '', ours = false;
    function reset() {   // unless the page has set another value since
      if (ours && el.style.display === 'inline-block') el.style.display = own;
      ours = false;
    }
    function fit() {
      reset();
      if (getComputedStyle(el).display !== 'inline') return;
      own = el.style.display;
      el.style.display = 'inline-block';
      ours = true;
    }
    keep(el);
    fit();
    el.__kx.undo.push(reset);
    on(el.__kx.undo, global, 'resize', fit);
  }

  /* ---------- changes the page makes ---------- */

  // The page may change its content while an effect runs or a ticker shows copies of it. One MutationObserver tells;
  // what the script changes itself goes through ours() and is not reported.
  function ours(fn) {
    if (state.busy || !state.watcher) return fn();
    changed(state.watcher.takeRecords());
    state.busy = true;
    try { return fn(); } finally { state.busy = false; if (state.watcher) state.watcher.takeRecords(); }
  }
  function changed(records) {
    if (records.length) ours(function () {
      var tickers = state.live.filter(function (el) { return el.__kx.refresh; });
      records.forEach(function (r) {
        [r.target].concat(list(r.removedNodes)).forEach(function (n) { if (staged.has(n)) staged.get(n)(r.type === 'characterData'); });
        list(r.addedNodes).forEach(function (n) { if (n.nodeType === 1) plain(n); });
        if (r.type !== 'attributes' || !r.target.__kx) tickers = tickers.filter(function (el) {
          if (!el.contains(r.target)) return true;
          el.__kx.refresh();
        });
      });
    });
  }
  // A carousel copies its slides. The copy of an element that waits or moves has our classes and pieces, but nothing would
  // ever finish it. So it becomes what the page wrote.
  function plain(root) {
    [root].concat(list(root.querySelectorAll('[class*="kx-"],kx-v'))).forEach(function (n) {
      var owner = n.closest('[data-kx]'), sr = n.previousSibling;
      var row = n.parentNode && n.parentNode.__kx;
      if (owner && owner.__kx && !(row && row.kids && !row.kids.has(n))) return;
      if (n.nodeName === 'KX-V' && sr && sr.nodeName === 'KX-SR') { sr.replaceWith(sr.textContent); n.remove(); }
      if (n.classList.contains('kx-br')) n.remove();   // a line break of ours, see respace()
      list(n.classList).forEach(function (c) { if (MARK.test(c)) n.classList.remove(c); });
      unset(n, ['i', 'step', 'len']);
    });
  }

  /* ---------- text ---------- */

  // The text nodes an effect may change; a text effect inside another one keeps its own, and so does a drawing.
  function textNodes(el) {
    var walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), nodes = [];
    while (!el.ownerSVGElement && walker.nextNode()) {   // HTML inside an SVG text would not be shown
      if (/\S/.test(walker.currentNode.nodeValue) &&
        walker.currentNode.parentNode.closest('[data-kx="split"],[data-kx="scramble"],[data-kx="count"],svg,style,script') === el) nodes.push(walker.currentNode);
    }
    if (!nodes.length) warn(el, el.getAttribute('data-kx') + ' needs HTML text, and there is none in this element');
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
  // Empties a text node and shows its text in a wrapper beside it, which an effect may change on every frame and which
  // readers do not hear; for them there is the plain text. The node itself stays where it is, because frameworks hold on to
  // it: they may change or remove it, or put something next to it, at any moment.
  function stage(el, node) {
    var text = node.nodeValue, sr = twin(text), eye = doc.createElement('kx-v');
    function end(written) {   // written: the page has a new text for this node, a live price for example
      if (!staged.delete(node)) return;
      sr.remove();
      eye.remove();
      if (!written) node.nodeValue = text;
    }
    eye.setAttribute('aria-hidden', 'true');
    eye.textContent = text;
    node.parentNode.insertBefore(eye, node.nextSibling);
    node.parentNode.insertBefore(sr, eye);
    node.nodeValue = '';
    staged.set(node, end);
    el.__kx.staged.push(end);
    return eye;
  }

  // One-shot animation from 0 to 1.
  function tween(el, duration, paint) {
    var rec = el.__kx, start = performance.now();
    (function frame(now) {
      var p = Math.min(1, Math.max(0, (now - start) / duration));
      ours(function () { paint(p); });
      if (p < 1) rec.raf = requestAnimationFrame(frame);
    })(start);
  }

  /* ---------- reveal-on-view (split, stagger, scramble, count, draw) ---------- */

  // Until it is seen, such an element only carries the class kx-wait. The pieces an effect needs are made when it starts
  // and taken away when it ends. So a framework finds its own text nodes, and a copied or searched text is there once.

  function unwatch(el) { if (state.view) state.view.drop(el); }
  function reveal(el) {
    if (el.__kx.shown) return;
    el.__kx.shown = true;
    unwatch(el);
    play(el);
  }
  // rec.play() builds the pieces in their first position and returns how long the effect takes; 0 means nothing moves, and
  // with Infinity the effect ends itself.
  function play(el) {
    ours(function () {
      var rec = el.__kx, time = 0;
      try { if (!reduced()) time = rec.play(); } catch (err) { console.error('Kinetik: the effect failed, the content is shown without it', el, err); }
      if (time) el.getBoundingClientRect();   // the browser has to see the first position once, or nothing would move
      el.classList.remove('kx-wait', 'kx-done');
      el.classList.add('kx-in');
      if (!time) settle(el); else if (time < Infinity) rec.timer = setTimeout(function () { settle(el); }, time);
    });
  }
  function settle(el) {
    ours(function () {
      clearTimeout(el.__kx.timer);
      cancelAnimationFrame(el.__kx.raf);
      undoAll(el.__kx.staged);
      el.classList.add('kx-done');
    });
  }
  // Brings everything to its place at once: for reduced motion, and before printing.
  function finish() {
    state.live.forEach(function (el) {
      if (el.__kx.staged.length) settle(el);
      if (el.__kx.still) el.__kx.still();
    });
  }

  // Content is hidden by the class kx-wait and by nothing else, so whatever this script has not set up stays visible.
  function observe(el, start) {
    var rec = el.__kx;
    rec.play = start;
    rec.undo.push(function () { unwatch(el); settle(el); });
    if (reduced() || !state.view || el.contains(doc.activeElement)) { reveal(el); return; }
    el.classList.add('kx-wait');
    state.view.add(el);
  }

  // Safari can say that text which breaks over CSS columns is not in view, so there the place on the screen decides.
  function columned(el) {
    for (var p = el.parentElement; p; p = p.parentElement) if (columns(getComputedStyle(p))) return true;
    return false;
  }
  function columns(s) { return s.columnCount !== 'auto' || s.columnWidth !== 'auto'; }

  // Tells when elements come into view: calls seen() with those that did.
  function lookout(seen) {
    var all = new Set(), near = new Set(), timer = 0;
    function tell(els) { if (els.length) seen(els); }
    // the bottom 8% of the screen does not count at first, so a reveal starts where it can be seen
    var line = new IntersectionObserver(function (entries) {
      tell(entries.filter(function (e) { return e.isIntersecting && all.has(e.target); }).map(function (e) { return e.target; }));
    }, { rootMargin: '0px 0px -8% 0px' });
    var sight = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { near[e.isIntersecting ? 'add' : 'delete'](e.target); });
      rest();
    }, { threshold: [0, 1] });
    // What stands in that strip when nothing scrolls any more has arrived: a bar at the bottom, a message, the end of the page.
    function rest() {
      clearTimeout(timer);
      if (all.size) timer = setTimeout(function () {
        tell(Array.from(all).filter(function (el) {
          var r = el.getBoundingClientRect(), all = el.parentNode.getBoundingClientRect();   // or its bar
          if (!near.has(el)) return r.bottom > 0 && r.top < global.innerHeight && r.right > 0 && r.left < global.innerWidth && columned(el);
          return (r.top > -1 && r.bottom < global.innerHeight + 1 || all.bottom < global.innerHeight + 1);
        }));
      }, 150);
    }
    var me = {
      all: all, rest: rest,
      add: function (el) { all.add(el); line.observe(el); sight.observe(el); },
      drop: function (el) { all.delete(el); near.delete(el); line.unobserve(el); sight.unobserve(el); },
      end: function () { clearTimeout(timer); all.clear(); line.disconnect(); sight.disconnect(); state.lookouts.delete(me); }
    };
    state.lookouts.add(me);
    return me;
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
  // Boxes lose the kerning between them, and break into lines by other rules than a text. This gives every box the distance
  // to the one before it that the text had there, and every line the start it had, so nothing jumps when the boxes become a
  // text again.
  function respace(el, units, rtl) {
    if (getComputedStyle(el).whiteSpace !== 'normal') return;
    function rect(n) { return n.getBoundingClientRect(); }
    function start(r) { return rtl ? -r.right : r.left; }
    function apart(a, b) { return Math.abs(a.bottom - b.bottom) > Math.max(a.height, b.height) / 2; }   // on two lines
    var ends = null;
    el.classList.add('kx-lines');
    el.__kx.staged.push(function () { el.classList.remove('kx-lines'); });
    var now = units.map(function (u) { return rect(u.el); }), eyes = units.map(function (u) { return rect(u.eye); });
    var rows = units.map(function (u) { return rect(u.el.parentNode); });   // the words; the pieces in them are already lowered
    // Safari gives the place of a letter in whole pixels, which is too rough. There every piece gets a ruler: the text up to
    // its end in a box of its own, because the width of a box is exact.
    if (units.some(function (u, i) { return !u.hyphen && u.was.width - now[i].width > 0.05; })) {
      var rulers = units.map(function (u) {
        var ruler = doc.createElement('kx-w');
        ruler.style.position = 'absolute';
        ruler.style.whiteSpace = 'pre';
        ruler.style.textIndent = 0;
        ruler.textContent = u.upto.replace(/[ \t\r\n\f]+/g, ' ');
        return u.eye.appendChild(ruler);
      });
      ends = rulers.map(function (r) { return rect(r).width; });
      rulers.forEach(function (r) { r.remove(); });
    }
    function newLine(at, first) {
      if (first) {   // in front of the <em> or link that starts here, or its padding would stay on the line before
        if (/flex|grid/.test(getComputedStyle(at.parentNode.parentNode).display)) return;
        at = at.parentNode;
        for (var before = at; at.parentNode !== el; at = before = at.parentNode) {
          while (before.previousSibling && (before.previousSibling.nodeName === 'KX-SR' || before.previousSibling.nodeValue === '')) before = before.previousSibling;
          if (before.previousSibling) break;
        }
      }
      var br = at.parentNode.insertBefore(doc.createElement('br'), at);
      br.className = 'kx-br';
      el.__kx.staged.push(function () { br.remove(); });
    }
    var rest = 0;   // browsers place boxes in steps of 1/64 px; what a step leaves over goes to the next box, or it would add up
    units.forEach(function (u, i) {
      var a = units[i - 1], first = !a || a.eye !== u.eye, gap;
      if (a && apart(a.was, u.was)) {
        rest = 0;
        if (!apart(rows[i - 1], rows[i])) newLine(u.el.parentNode, first);   // otherwise the page breaks the line itself
        return;
      }
      if (ends) gap = ends[i] - now[i].width - (first ? 0 : ends[i - 1] - now[i - 1].width) - start(now[i]) + start(first ? eyes[i] : now[i - 1]);
      else gap = a ? start(u.was) - start(a.was) - start(now[i]) + start(now[i - 1]) : 0;
      var step = Math.round((gap + rest) * 64) / 64;
      rest += gap - step;
      if (step) u.el.style.marginInlineStart = step + 'px';
    });
  }

  // Some looks do not survive being cut into boxes: 2 is a gradient that shines through the letters, 1 a line that runs
  // under them, vertical text, text in columns of its own, or a large first letter.
  function uncut(el, own) {
    var s = getComputedStyle(el), first = getComputedStyle(el, '::first-letter');
    return /text/.test(s.webkitBackgroundClip || s.backgroundClip) ? 2 :
      !/none/.test(s.textDecorationLine) || !/^horizontal/.test(s.writingMode) ||
      own && columns(s) ||
      first && (first.fontSize && first.fontSize !== s.fontSize || /\d/.test(first.initialLetter || first.webkitInitialLetter)) ? 1 : 0;
  }
  // Adds a way to the place the page gives an element, and leaves that place, its style and its transitions alone.
  function glide(el, from, to, time) {
    return el.animate({ translate: [from, to] }, { duration: time, easing: curve(el), fill: 'forwards', composite: 'add' });
  }
  function curve(el) { return getComputedStyle(el).getPropertyValue('--kx-ease').trim() || 'ease-out'; }

  // split: words (or characters) of every text node rise one after the other; <br> and <em> stay as they are.
  function setupSplit(el) {
    observe(el, function () {
      var mode = str(el, 'mode', 'rise'), units = [], range = doc.createRange();   // rise | blur | chars
      if (!/^(rise|blur|chars)$/.test(mode)) { warn(el, 'split has the modes rise, blur and chars, not "' + mode + '"'); mode = 'rise'; }
      var around = [];
      for (var p = el.parentElement; p; p = p.parentElement) around.push(p);
      if (around.some(function (n) { return uncut(n) === 2; })) return 0;   // a part that moves would leave the gradient around it
      if (around.some(function (n) { return uncut(n); }) || [el].concat(list(el.querySelectorAll('*'))).some(function (n) { return uncut(n, true); })) {   // it appears as one piece
        var time = revealTime(el), rise = glide(el, '0 .4em', '0 0', time), fade = el.animate([{ opacity: 0 }, {}], { duration: time, easing: curve(el) });
        el.__kx.staged.push(function () { rise.cancel(); fade.cancel(); });
        return time;
      }
      var step = num(el, 'stagger', mode === 'chars' ? 22 : 60), rtl = getComputedStyle(el).direction === 'rtl';
      function rects(node, from, to) {
        range.setStart(node, from);
        range.setEnd(node, to);
        return list(range.getClientRects()).filter(function (r) { return r.width; });
      }
      // The place of a piece in its line. A browser may add the hyphen or an empty box at the end of the line before.
      function box(node, from, to) {
        var all = rects(node, from, to), last = all[all.length - 1], left, right;
        if (!last) return range.getBoundingClientRect();
        all = all.filter(function (r) { return Math.abs(r.top - last.top) < last.height / 2; });
        left = Math.min.apply(null, all.map(function (r) { return r.left; }));
        right = Math.max.apply(null, all.map(function (r) { return r.right; }));
        return { left: left, right: right, width: right - left, top: last.top, bottom: last.bottom, height: last.height };
      }
      var texts = textNodes(el).map(function (node) {   // first measure everything, then change it
        var at = 0, parts = [], style = getComputedStyle(node.parentNode);
        words(node.nodeValue, rtl).forEach(function (text) {
          if (/^[ \t\r\n\f]/.test(text)) { parts.push({ text: text, units: [] }); at += text.length; return; }
          var chars = mode === 'chars' && !JOINED.test(text) && !(rtl ? LTR : RTL).test(text) && style.textTransform !== 'capitalize';
          lines(node, at, text).forEach(function (line, i, all) {
            var units = [];
            (chars ? characters(line) : [line]).forEach(function (piece) {
              var was = box(node, at, at += piece.length);
              if (was.width || !units.length) units.push({ text: piece, was: was });
              else units[units.length - 1].text += piece;   // a soft hyphen
            });
            // the browser shows a hyphen where a soft one, or its dictionary, let it break the word
            units[units.length - 1].hyphen = i < all.length - 1 && (/\u00ad$/.test(line) ||
              ((style.hyphens || style.webkitHyphens) === 'auto' && /[A-Za-z\u00aa-\u0587]$/.test(line)));
            parts.push({ text: line, units: units });
          });
        });
        return { node: node, parts: parts };
      });
      // A browser also breaks lines inside a word, after a hyphen for example. The word is cut where that has happened.
      function lines(node, at, text) {
        var out = [''], all = rects(node, at, at + text.length), last;
        if (!all.length || all[all.length - 1].top - all[0].top < all[0].height / 2) return [text];
        characters(text).forEach(function (c) {
          var r = box(node, at, at += c.length);
          if (r.width && last && r.top - last.top > r.height / 2) out.push('');
          if (r.width) last = r;
          out[out.length - 1] += c;
        });
        return out;
      }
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
      units.forEach(function (u) { if (u.hyphen) u.el.textContent += '\u2010'; });
      return revealTime(el) + step * units.length + 60;
    });
  }

  // stagger: the direct children rise when they are seen, those that are seen together one after the other.
  function setupStagger(el) {
    var rec = el.__kx;
    observe(el, function () {
      if (!el.classList.contains('kx-wait')) return 0;   // they are on the screen already
      var step = num(el, 'stagger', 80), left = el.children.length, timers = [], view = lookout(rise);
      rec.kids = new Set(el.children);
      function free(kid) {
        kid.classList.remove('kx-late', 'kx-low', 'kx-rise');
        if (kid.getAnimations) kid.getAnimations().forEach(function (a) {   // Firefox lets it rise on, even on paper
          if (/^(opacity|transform)$/.test(a.transitionProperty)) a.cancel();
        });
        unset(kid, ['i']);
      }
      function rise(kids) { if (kids.length) ours(function () {
        var pace = Math.min(1, 6 / (kids.length - 1 || 1));   // however many they are, the last one waits for six steps at most
        kids.forEach(function (kid, i) {
          view.drop(kid);
          set(kid, 'i', String(+(i * pace).toFixed(3)));
          kid.classList.replace('kx-late', 'kx-low');
        });
        el.getBoundingClientRect();   // the browser has to see them low once
        kids.forEach(function (kid) { kid.classList.replace('kx-low', 'kx-rise'); });
        timers.push(setTimeout(function () { ours(function () {
          kids.forEach(free);
          if (!(left -= kids.length)) settle(el);
        }); }, revealTime(el) + step * pace * (kids.length - 1) + 60));
      }); }
      rec.kids.forEach(function (kid) { kid.classList.add('kx-late'); view.add(kid); });
      set(el, 'step', step + 'ms');
      rec.all = function () { rise(Array.from(view.all)); };
      rec.staged.push(function () {
        view.end();
        timers.forEach(clearTimeout);
        rec.kids.forEach(free);
        rec.kids = rec.all = null;
        unset(el, ['step']);
      });
      on(rec.staged, el, 'focusin', function (e) {
        rise(Array.from(view.all).filter(function (kid) { return kid.contains(e.target); }));
      });
      el.classList.remove('kx-wait');
      var now = Array.from(rec.kids).filter(function (kid) {
        var r = kid.getBoundingClientRect();
        return rec.whole || kid.contains(doc.activeElement) || (r.bottom > 0 && r.top < global.innerHeight * 0.92 && r.right > 0 && r.left < global.innerWidth);
      });
      rise(now);
      return left ? Infinity : 0;
    });
  }

  // scramble: decodes the text from random glyphs; replays on hover when data-kx-hover is present.
  function setupScramble(el) {
    var rec = el.__kx;
    observe(el, function () {
      var total = 0, duration = num(el, 'duration', 900);
      if (!(duration > 0)) return 0;
      var parts = textNodes(el).map(function (node) {
        var chars = characters(node.nodeValue);
        total += chars.length;
        return { chars: chars, eye: stage(el, node) };
      });
      tween(el, duration, function (p) {
        var settled = Math.floor(p * total);
        parts.forEach(function (part) {
          part.eye.textContent = part.chars.map(function (c) {
            return settled-- > 0 || !c.trim() ? c : SCRAMBLE_GLYPHS[(Math.random() * SCRAMBLE_GLYPHS.length) | 0];
          }).join('');
        });
      });
      return duration;
    });
    if (el.hasAttribute('data-kx-hover')) on(rec.undo, el, 'pointerenter', function () {
      if (rec.shown && !reduced()) { settle(el); play(el); }
    });
  }

  // Does the language of an element write one and a half as 1.5? Without a lang attribute, yes.
  function dotted(el) {
    var home = el.closest('[lang]');
    try { return (1.5).toLocaleString((home && home.lang) || 'en').charAt(1) === '.'; } catch (err) { return true; }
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
      if (!match || match[0].replace(/\D/g, '').length > 15) {
        if (node) warn(el, 'count needs a number written with the digits 0-9, 15 of them at most');
        return 0;
      }
      if (!(duration > 0)) return 0;
      var text = node.nodeValue, raw = match[0], marks = raw.match(/\D/g) || [], last = marks[marks.length - 1];
      var tail = raw.length - raw.lastIndexOf(last) - 1;
      // Digits after the decimal mark, to show 0.5 and not 5 on the way up. A lone mark before exactly three digits groups:
      // a comma always, a dot where the language of the page writes 1.5 with another mark.
      var decimals = (last === '.' || last === ',') && marks.indexOf(last) === marks.length - 1 &&
        (marks.length > 1 || tail !== 3 || raw.charAt(0) === '0' || (last === '.' && dotted(el))) ? tail : 0;
      var target = parseInt(raw.replace(/\D/g, ''), 10), eye = stage(el, node);
      function write(value) {
        var digits = String(value), out = '';
        while (digits.length <= decimals) digits = '0' + digits;
        for (var i = raw.length - 1, d = digits.length - 1; i >= 0 && d >= 0; i--) {
          out = (/\d/.test(raw.charAt(i)) ? digits.charAt(d--) : raw.charAt(i)) + out;
        }
        return out;
      }
      tween(el, duration, function (p) {
        eye.textContent = p === 1 ? text : text.slice(0, match.index) + write(Math.round(target * (1 - Math.pow(1 - p, 4)))) +
          text.slice(match.index + raw.length);
      });
      return duration;
    });
  }

  // draw: strokes every path/line/polyline/circle inside an <svg> as it enters the view.
  function setupDraw(el) {
    observe(el, function () {
      var step = num(el, 'stagger', 120), shapes = list(el.querySelectorAll('path, line, polyline, polygon, circle, rect, ellipse'));
      if (!shapes.some(function (shape) { return getComputedStyle(shape).stroke !== 'none'; })) {
        warn(el, 'draw needs an <svg> in the page, with shapes that have a stroke');
        return 0;
      }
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

  // From the screen into the px of an element: a box around it may be scaled or turned.
  function inward(el) {
    for (var m = new DOMMatrix(); el; el = el.parentElement) {
      var s = getComputedStyle(el), size = (s.scale || '').split(' ').map(parseFloat);
      m = new DOMMatrix().rotateSelf(parseFloat(s.rotate) || 0).scaleSelf(size[0] || 1, size[1] || size[0] || 1)
        .multiplySelf(new DOMMatrix(s.transform)).multiplySelf(m);
    }
    return new DOMMatrix([m.a, m.b, m.c, m.d, 0, 0]).inverse();
  }
  // The pointer, seen from the middle of an element.
  function pointer(el, e, m) {
    var r = el.getBoundingClientRect();
    return m.transformPoint({ x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 });
  }

  function setupMagnetic(el) {
    if (!finePointer.matches) return;
    var rec = el.__kx, strength = num(el, 'strength', 0.35), run = null, from = [0, 0], to = [0, 0];
    block(el);
    function now() {   // it may still be on its way
      var p = run ? run.effect.getComputedTiming().progress : 0;
      return [from[0] + (to[0] - from[0]) * p, from[1] + (to[1] - from[1]) * p];
    }
    function px(at) { return at[0].toFixed(2) + 'px ' + at[1].toFixed(2) + 'px'; }
    function go(x, y) {
      from = now();
      to = [x, y];
      if (run) run.cancel();
      run = glide(el, px(from), px(to), 450);
    }
    on(rec.undo, el, 'pointermove', function (e) {
      if (reduced()) return;
      var p = pointer(el, e, inward(el.parentElement)), at = now();
      go((p.x + at[0]) * strength, (p.y + at[1]) * strength);
    });
    on(rec.undo, el, 'pointerleave', function () { if (run) go(0, 0); });
    rec.still = function () { if (run) run.cancel(); run = null; };
    rec.undo.push(rec.still);
  }

  function setupTilt(el) {
    if (!finePointer.matches) return;
    var undo = el.__kx.undo, max = num(el, 'max', 10), held = [], r;
    block(el);
    // A card that turns moves its edge away from under the pointer. So the place where it rests counts, not what it covers now.
    function follow(e) {
      var px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height, over = e.composedPath()[0];
      if (reduced() || px < 0 || px > 1 || py < 0 || py > 1 || !(over.contains(el) || el.contains(over))) { flat(); return; }
      set(el, 'rx', ((0.5 - py) * max * 2).toFixed(2) + 'deg');
      set(el, 'ry', ((px - 0.5) * max * 2).toFixed(2) + 'deg');
      set(el, 'gx', (px * 100).toFixed(1) + '%');
      set(el, 'gy', (py * 100).toFixed(1) + '%');
      el.classList.add('kx-tilting');
    }
    function flat() {
      undoAll(held);
      set(el, 'rx', '0deg');
      set(el, 'ry', '0deg');
      el.classList.remove('kx-tilting');
    }
    on(undo, el, 'pointermove', function (e) {
      if (held.length || reduced()) return;
      if (!r || !el.getAnimations || !el.getAnimations().length) r = el.getBoundingClientRect();   // else it is still on its way back
      on(held, doc, 'pointermove', follow);
      on(held, doc.documentElement, 'pointerleave', flat);
      on(held, el, 'pointerleave', function (e) { if (e.pointerType !== 'mouse') flat(); });   // a finger or a pen that was lifted
      on(held, doc, 'scroll', gone, true);
      on(held, global, 'resize', gone);
      follow(e);
    });
    function gone() { flat(); r = null; }
    undo.push(function () { undoAll(held); });
  }

  function setupSpotlight(el) {
    if (!finePointer.matches) return;
    var undo = el.__kx.undo;
    on(undo, el, 'pointermove', function (e) {
      var p = pointer(el, e, inward(el));
      set(el, 'sx', (p.x + el.offsetWidth / 2).toFixed(0) + 'px');
      set(el, 'sy', (p.y + el.offsetHeight / 2).toFixed(0) + 'px');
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

  // parallax: moves an element by its distance from the middle of the screen × speed.
  function setupParallax(el) {
    var rec = el.__kx, speed = num(el, 'speed', 0.2), shift = 0, next = 0, run = null;
    if (speed > 1) {
      warn(el, 'the parallax speed ' + speed + ' is too high; 1 already keeps an element in the middle of the screen');
      speed = 1;
    }
    block(el);
    function move(y) {
      var way = '0 ' + y + 'px';
      shift = y;
      if (!y) { if (run) run.cancel(); run = null; return; }
      if (run) { run.effect.setKeyframes({ translate: [way, way] }); return; }
      run = glide(el, way, way, 1);
      run.pause();   // a finished one could be thrown away by the browser
    }
    follow(el, function (f) {
      if (f.still) { next = 0; return; }
      var r = el.getBoundingClientRect();
      var home = el.offsetParent, zoom = (home && home.getBoundingClientRect().width / home.offsetWidth) || 1;   // of a scaled box around it
      var center = r.top - shift * zoom + r.height / 2 - f.vh / 2;     // where it would be without the effect
      var reach = (f.vh + r.height) / 2 / (1 - speed);           // once it is off the screen it stops moving
      var room = Math.max(0, Math.floor(f.max + f.vh - f.y - r.bottom + shift * zoom));   // to the end of the page, which must not grow
      next = Math.round(Math.min(room, -Math.max(-reach, Math.min(reach, center)) * speed) / zoom * 10) / 10;
    }, function () { if (next !== shift) move(next); });
    rec.still = function () { move(0); };
    rec.undo.push(rec.still);
  }

  // progress: writes how far the page is scrolled, 0 to 1, to --kx-p.
  function setupProgress(el) {
    var last;
    follow(el, function () {}, function (f) {
      var p = f.max > 0 ? Math.max(0, Math.min(1, f.y / f.max)).toFixed(4) : '0';
      if (p !== last) set(el, 'p', last = p);
    });
  }

  // marquee: repeats its row until it covers the box and moves the rows without a seam.
  function setupMarquee(el) {
    var track = el.firstElementChild;
    if (el.children.length !== 1 || list(el.childNodes).some(function (n) { return n.nodeType === 3 && n.nodeValue.trim(); })) {
      warn(el, 'a ticker needs one child, the row with the items: <div data-kx="marquee"><div>…</div></div>');
      return false;
    }
    var FOCUSABLE = 'a[href],button,input,select,textarea,[tabindex]';
    var undo = el.__kx.undo, shown = [], later = [], copies, master, btn = null;
    var least = Math.max(2, num(el, 'copies', 2));
    var speed = num(el, 'speed', 60);              // px per second
    var left = str(el, 'direction', 'left') !== 'right';
    var sizes, fade = '', width = 0, room = 0, rtl = false, offset = 0, boost = 0, hover = false, focus = false, seen = true;

    // True when there is something in the row that a visitor fills in or that is sent with a form.
    function asks(row) {
      return [row].concat(list(row.querySelectorAll('*'))).some(function (n) {
        var made = global.customElements && global.customElements.get(n.localName);
        if (global.customElements && /-/.test(n.localName) && n.matches(':not(:defined)') && later.indexOf(n.localName) < 0) {   // its script is still loading
          later.push(n.localName);
          global.customElements.whenDefined(n.localName).then(function () { if (el.__kx && el.__kx.refresh === build) build(); });
        }
        return n.shadowRoot && list(n.shadowRoot.children).some(asks) || n.matches('input:not([type=button],[type=submit],[type=reset],[type=image]),select,textarea') || n.isContentEditable || made && made.formAssociated;
      });
    }
    function fill() {
      var need = Math.min(100, Math.max(least, width ? Math.ceil(room / width) + 1 : 0));
      if (copies.length + 1 < need) ours(function () {
        while (copies.length + 1 < need) {
          copies.push(master.cloneNode(true));
          el.insertBefore(copies[copies.length - 1], btn);
        }
      });
    }
    // Runs again when the page changes the row, so that a price is the same in every copy.
    function build() {
      undoAll(shown);
      copies = [];
      if (track.parentNode !== el) track = list(el.children).filter(function (n) { return n !== btn; })[0];
      if (!track) { track = doc.createElement('div'); return; }   // the page has taken its row away
      watch();
      var fields = asks(track);
      if (btn) btn.hidden = fields;
      if (fields) {   // what is typed into a copy would be lost, or sent once per copy
        warn(el, 'a ticker with form fields stands still, because its copies cannot be filled in');
        el.removeAttribute('data-kx-run');
        return;
      }
      // copies are for the eye only: silent for readers, out of the tab order, and without a second set of ids
      master = track.cloneNode(true);
      plain(master);
      master.setAttribute('aria-hidden', 'true');
      master.classList.add('kx-copy');
      [master].concat(list(master.querySelectorAll('[id]'))).forEach(function (n) { n.removeAttribute('id'); });
      list(master.querySelectorAll('button,input,output,fieldset,object')).forEach(function (n) { n.setAttribute('form', ''); });   // or form.elements would list them
      list(master.querySelectorAll('label[for]')).forEach(function (n) { n.removeAttribute('for'); });
      list(master.querySelectorAll(FOCUSABLE)).forEach(function (n) { n.setAttribute('tabindex', '-1'); });
      // Links, images and controls stay in the original track for readers and keyboards; only a text ticker
      // is swapped for a twin, so its items are read once as a list ("a, b, c") instead of run together.
      if (!track.querySelector(FOCUSABLE + ',img,svg,video,picture') && !el.hasAttribute('aria-label')) {
        var items = list(master.children).map(function (c) { return c.textContent.trim(); }).filter(Boolean);
        var sr = el.insertBefore(twin(items.length > 1 ? items.join(', ') : readable(master)), track);
        setAttr(shown, track, 'aria-hidden', 'true');
        shown.push(function () { sr.remove(); });
      }
      shown.push(function () { copies.forEach(function (c) { c.remove(); }); });
      fill();
    }
    function watch() {
      state.watcher.observe(track, { attributes: true, childList: true, characterData: true, subtree: true });
      if (sizes) sizes.observe(track);
      room = 0;
    }
    undo.push(function () { undoAll(shown); });
    el.__kx.refresh = build;

    // A copy looks like the original, so a click on it counts as one on the original. A link opened in a new tab works anyway.
    on(undo, el, 'click', function (e) {
      var copy = e.target.closest('.kx-copy');
      if (!copy || (e.ctrlKey || e.metaKey || e.shiftKey) && e.target.closest('a[href]')) return;
      function all(row) { return [row].concat(list(row.querySelectorAll('*')).filter(function (n) { return !/^kx-/i.test(n.nodeName); })); }
      var target = e.target;
      while (/^kx-/i.test(target.nodeName)) target = target.parentNode;   // a letter of an effect inside the ticker
      e.preventDefault();
      e.stopPropagation();
      (all(track)[all(copy).indexOf(target)] || track).dispatchEvent(new MouseEvent('click', e));
    }, true);

    // On a right-to-left page the copies stand to the left of the original, so the row starts one round further right.
    function place() {
      var m = width ? ((offset % width) + width) % width : 0;
      set(el, 'x', ((left ? -m : m - width) + (rtl ? width : 0)).toFixed(2) + 'px');
    }
    // WCAG 2.2.2: motion that runs on its own for more than 5 s needs a way to stop it.
    // The pause button must not hold the ticker itself, neither with the pointer nor with the focus, or "Play" would do nothing.
    on(undo, el, 'pointerover', function (e) { hover = !e.target.closest('.kx-pause'); });
    on(undo, el, 'pointerleave', function () { hover = false; });
    on(undo, el, 'focusin', function (e) {
      if (e.target.closest('.kx-pause')) return;
      focus = true;
      var b = e.target.getBoundingClientRect(), box = el.getBoundingClientRect(), row = track.getBoundingClientRect();
      if (!reduced() && width && track.contains(e.target) && (b.left < box.left || b.right > box.right)) {
        var into = rtl ? row.right - b.right : b.left - row.left;   // bring the link to the edge where reading starts
        offset = left === rtl ? width - into : into;
        place();
      }
    });
    on(undo, el, 'focusout', function () { focus = false; });
    // A ticker moves its row, and a browser scrolling the box would leave a gap. One that stands still has to scroll.
    on(undo, el, 'scroll', function () { if (copies.length && !reduced()) el.scrollLeft = 0; });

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
      sizes = new ResizeObserver(function () { room = 0; });
      sizes.observe(el);
      undo.push(function () { sizes.disconnect(); });
    }
    if (global.IntersectionObserver) {   // off the screen it rests
      var sight = new IntersectionObserver(function (entries) { seen = entries[entries.length - 1].isIntersecting; });
      sight.observe(el);
      undo.push(function () { sight.disconnect(); });
    }
    setAttr(undo, el, 'data-kx-run', '');   // an attribute, because frameworks rewrite the class attribute
    build();

    follow(el, function (f) {
      if (f.still || room || !copies.length) return;
      var was = width, a = track.getBoundingClientRect(), b = copies[0].getBoundingClientRect();
      var step = inward(el).transformPoint({ x: b.left - a.left, y: b.top - a.top }).x;
      rtl = step < 0;
      width = Math.abs(step);   // from one copy to the next, so gaps and margins are part of the round
      room = el.clientWidth;
      // The row fades out in front of the button. Not on a strip with a background or a line of its own, which would fade
      // too, and not on one that is lower than the button, because Safari would cut the button off.
      var s = getComputedStyle(el);
      fade = btn && el.clientHeight >= 32 && el.clientHeight === el.offsetHeight && s.backgroundImage === 'none' &&
        /^(rgba\(0, 0, 0, 0\)|transparent)$/.test(s.backgroundColor) ? 'fade' : '';
      if (was) offset *= width / was;   // keep the same item in the same place
    }, function (f) {
      if (f.still || !copies.length) return;
      fill();
      if (el.getAttribute('data-kx-run') !== fade) el.setAttribute('data-kx-run', fade);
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
      var glyph = doc.createElement('kx-i');   // not a span, which a page may have styled in its ticker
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
  function setPaused(value) { ours(function () {
    state.paused = !!value;
    doc.documentElement.classList.toggle('kx-paused', state.paused);
    holdLoops();
    if (!state.paused) state.held.splice(0).forEach(function (a) { if (a.playState === 'paused') a.play(); });
    list(doc.querySelectorAll('[data-kx-pause]')).forEach(function (btn) { if (btn.__kx) paintPause(btn); });
  }); }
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
    state.watcher = new MutationObserver(changed);
    function onReduce() {
      doc.documentElement.classList.toggle('kx-reduced', reduced());
      if (!reduced()) return;
      if (state.view) state.view.all.forEach(reveal);
      finish();
    }
    function rest() { state.lookouts.forEach(function (l) { l.rest(); }); }
    if (global.IntersectionObserver) state.view = lookout(function (els) { els.forEach(reveal); });
    onReduce();
    if (reduceQuery.addEventListener) on(state.cleanups, reduceQuery, 'change', onReduce);
    on(state.cleanups, global, 'scroll', rest, { passive: true, capture: true });   // capture: boxes that scroll, too
    on(state.cleanups, global, 'resize', rest, { passive: true });
    on(state.cleanups, global, 'beforeprint', finish);
    on(state.cleanups, doc, 'focusin', function (e) {   // the keyboard must not stand on something invisible
      if (state.view) state.view.all.forEach(function (el) { if (el.contains(e.target)) reveal(el); });
    });
    on(state.cleanups, doc, 'animationstart', holdLoops);   // a loop that starts while the page is paused
  }

  // The part of the page a call is about: without an argument all of it. But null is a ref that is not filled yet, or not
  // any more, and certainly not the whole page.
  function scope(root, name) {
    if (root === undefined) return doc;
    if (root === null) console.warn('Kinetik.' + name + '(null) does nothing. Keep the element in a variable: const root = ref.current');
    else if (!root.querySelectorAll) throw new TypeError('Kinetik.' + name + '() needs an element, for example ref.current');
    return root;
  }

  // Sets up root and everything inside it. Safe to call again: elements that are already running are skipped, and those
  // that have left the page since are let go.
  function init(target) {
    var root = scope(target, 'init');
    if (!root) return api;
    start();
    ours(function () {
      state.watcher.observe(root.getRootNode(), { childList: true, characterData: true, subtree: true });
      state.live.slice().forEach(function (el) { if (!el.isConnected && !root.contains(el)) release(el); });
      function each(selector, fn) {
        (root.matches && root.matches(selector) ? [root] : []).concat(list(root.querySelectorAll(selector)))
          .forEach(function (el) { if (!el.__kx && !el.closest('.kx-copy')) fn(el); });
      }
      each('[data-kx]', function (el) {
        var kind = el.getAttribute('data-kx');
        if (!Object.prototype.hasOwnProperty.call(setups, kind)) { warn(el, 'there is no effect called "' + kind + '"'); return; }
        plain(el);
        el.__kx = { undo: [], staged: [] };
        state.live.push(el);
        try { if (setups[kind](el) === false) release(el); } catch (err) {   // one element that cannot be set up must not take the rest of the page with it
          console.error('Kinetik: ' + kind + ' failed, the element stays as it was', el, err);
          release(el);
        }
      });
      each('[data-kx-pause]', bindPause);
    });
    if (state.loop.length && !state.rafId) {
      state.lastT = 0;
      state.lastY = scrollTop();
      state.rafId = requestAnimationFrame(tick);
    }
    return api;
  }

  // Starts the reveals that wait in root, a tab that opens for example.
  function show(target) {
    var root = scope(target, 'reveal');
    if (!root) return;
    var els = state.live.filter(function (el) { return el.__kx.play && root.contains(el); });
    if (!els.length) console.warn('Kinetik.reveal() found nothing to reveal here. Has Kinetik.init() run?', root);
    els.forEach(function (el) {
      el.__kx.whole = true;
      reveal(el);
      if (el.__kx.all) el.__kx.all();
    });
  }

  function release(el) {
    undoAll(el.__kx.undo);
    el.classList.remove('kx-wait', 'kx-in', 'kx-done', 'kx-tilting', 'kx-lit');
    unset(el, ['rx', 'ry', 'gx', 'gy', 'sx', 'sy', 'x', 'p']);
    el.__kx = null;
    state.live = state.live.filter(function (e) { return e !== el; });
  }

  // Puts the markup back as it was before init(): inside root, or on the whole page. init() may be called again after it.
  function destroy(target) {
    var root = scope(target, 'destroy');
    if (!root) return;
    ours(function () {
      state.live.slice().forEach(function (el) { if (el.__kx && (root === doc || root.contains(el))) release(el); });
    });
    if (root === doc) setPaused(false);
    if (state.live.length) return;
    if (state.view) state.view.end();
    if (state.watcher) state.watcher.disconnect();
    cancelAnimationFrame(state.rafId);
    undoAll(state.cleanups);
    state.view = state.watcher = null; state.rafId = 0; state.started = false;
    doc.documentElement.classList.remove('kx-js', 'kx-reduced');
    doc.documentElement.classList.toggle('kx-paused', state.paused);
    if (doc.documentElement.className === '') doc.documentElement.removeAttribute('class');
  }

  var api = {
    init: init, destroy: destroy, reveal: show,
    pause: function () { setPaused(true); }, play: function () { setPaused(false); },
    version: '1.2.0'
  };
  global.Kinetik = api;

  if (doc.currentScript && doc.currentScript.hasAttribute('data-kx-manual')) return;
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { init(); });
  else init();
})(window);
