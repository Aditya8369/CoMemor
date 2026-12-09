// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

/* CoMemor home page — home.js. External file (the site CSP blocks inline scripts). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var qa = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var CONFIG = { githubRepo: 'PrasannaSaiS/CoMemor' };

  /* ---------- tiny helpers ---------- */
  function copyText(text, btn) {
    function done() {
      if (!btn) return;
      var lbl = btn.querySelector('.lbl'); var old = lbl ? lbl.textContent : '';
      btn.classList.add('ok'); if (lbl) lbl.textContent = 'Copied';
      setTimeout(function () { btn.classList.remove('ok'); if (lbl) lbl.textContent = old; }, 1600);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ }
      document.body.removeChild(ta);
    }
  }
  function tabs(listEl, tabSel, paneOf, onSelect) {
    if (!listEl) return;
    var items = qa(tabSel, listEl);
    function select(i, focus) {
      items.forEach(function (t, k) {
        var on = k === i;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        var p = paneOf(t);
        if (p) { p.classList.toggle('on', on); if (on) p.removeAttribute('hidden'); else p.setAttribute('hidden', ''); }
      });
      if (focus) items[i].focus();
      if (onSelect) onSelect(i);
    }
    items.forEach(function (t, i) {
      t.addEventListener('click', function () { select(i); });
      t.addEventListener('keydown', function (e) {
        var k = e.key, n = items.length;
        if (k === 'ArrowDown' || k === 'ArrowRight') { e.preventDefault(); select((i + 1) % n, true); }
        else if (k === 'ArrowUp' || k === 'ArrowLeft') { e.preventDefault(); select((i - 1 + n) % n, true); }
        else if (k === 'Home') { e.preventDefault(); select(0, true); }
        else if (k === 'End') { e.preventDefault(); select(n - 1, true); }
      });
    });
  }

  /* ---------- footer year, copy buttons, stars ---------- */
  var yr = $('yr'); if (yr) yr.textContent = new Date().getFullYear();
  qa('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () { copyText(b.getAttribute('data-copy'), b); });
  });
  var hc = $('handCopy');
  if (hc) hc.addEventListener('click', function () { copyText($('handText').innerText.trim(), hc); });
  try {
    fetch('https://api.github.com/repos/' + CONFIG.githubRepo).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (d && typeof d.stargazers_count === 'number') {
        var n = d.stargazers_count, el = $('gh-stars');
        if (el) el.textContent = 'Star · ' + (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : n);
      }
    }).catch(function () { });
  } catch (e) { /* ignore */ }

  /* ---------- nav, magnetic smooth scroll, progress & scroll-linked FX ---------- */
  var nav = $('nav'), prog = $('progress'), burger = $('burger'), mm = $('mmenu');
  var navLinks = qa('.nav-links a[href^="#"]');
  var navIds = navLinks.map(function (a) { return a.getAttribute('href').slice(1); });
  var sectionIds = ['top', 'problem', 'cost', 'how', 'impact', 'trust', 'install', 'voices', 'pricing', 'faq'];

  function getNavH() {
    return nav ? Math.ceil(nav.getBoundingClientRect().height) : 66;
  }

  function getTargetScrollY(id) {
    if (!id || id === 'top') return 0;
    var el = $(id);
    if (!el) return null;
    var navH = getNavH();
    var rectTop = el.getBoundingClientRect().top + (window.scrollY || 0);
    var padTop = parseFloat(getComputedStyle(el).paddingTop) || 0;
    if (padTop >= 24) return Math.max(0, Math.round(rectTop - navH));
    return Math.max(0, Math.round(rectTop - navH - 28));
  }

  /* Continuous scrub word wrap initialized before scroll sync */
  var sc = $('scrub'), ws = [];
  if (sc) {
    var words = sc.textContent.trim().split(/\s+/);
    sc.setAttribute('aria-label', sc.textContent.trim());
    sc.innerHTML = '';
    words.forEach(function (w, i) {
      var s = document.createElement('span'); s.className = 'w'; s.setAttribute('aria-hidden', 'true'); s.textContent = w;
      if (RM) { s.classList.add('on'); s.style.setProperty('--wp', '1'); }
      sc.appendChild(s); if (i < words.length - 1) sc.appendChild(document.createTextNode(' '));
    });
    ws = qa('.w', sc);
  }

  /* Scroll-linked parallax & depth elements */
  var fxNodes = [];
  if (!RM) {
    [
      ['#duel', 1],
      ['.tax', [-8, -14, -8]],
      ['.calc-grid > .panel', 12],
      ['.calc-out', -12],
      ['.steps-grid .rail', 10],
      ['.stage', -12],
      ['.imp', [-6, -12, -6, -12]],
      ['#consoleMock', -10],
      ['.start .hand', -10],
      ['.price', [10, -10]]
    ].forEach(function (spec) {
      qa(spec[0]).forEach(function (el, idx) {
        el.classList.add('sc-fx');
        var py = Array.isArray(spec[1]) ? spec[1][idx % spec[1].length] : spec[1];
        if (typeof py === 'number' && spec[0] !== '#duel') el.style.setProperty('--py', py + 'px');
        fxNodes.push(el);
      });
    });
  }

  function revealSection(id) {
    var sec = $(id);
    if (sec) qa('.rv', sec).forEach(function (el) { el.classList.add('in'); });
  }

  function syncScrollVisuals(y) {
    var scrollY = typeof y === 'number' ? y : (window.scrollY || 0);
    var vh = window.innerHeight || 900;
    var max = document.documentElement.scrollHeight - vh;

    if (nav) nav.classList.toggle('scrolled', scrollY > 8);
    if (prog) prog.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0) + ')';

    /* Active nav pill synced cleanly with viewport focus line */
    if (navLinks.length) {
      var probe = scrollY + getNavH() + Math.min(180, vh * 0.25);
      var activeId = '';
      for (var k = 0; k < navIds.length; k++) {
        var s = $(navIds[k]);
        if (!s) continue;
        var top = s.getBoundingClientRect().top + scrollY;
        if (probe >= top - 42) activeId = navIds[k];
      }
      navLinks.forEach(function (a) {
        a.classList.toggle('on', a.getAttribute('href') === '#' + activeId);
      });
    }

    /* Continuous liquid scrub words */
    if (sc && ws.length) {
      var r = sc.getBoundingClientRect();
      var p = RM ? 1 : Math.max(0, Math.min(1, (vh * 0.84 - r.top) / (vh * 0.5 + r.height * 0.45)));
      var n = p * ws.length;
      for (var i = 0; i < ws.length; i++) {
        var wp = Math.max(0, Math.min(1, n - i));
        ws[i].style.setProperty('--wp', wp.toFixed(3));
        ws[i].classList.toggle('on', wp > 0.45);
      }
    }

    /* GPU-composited viewport depth parallax (--vp in [-1, 1]) */
    if (!RM && fxNodes.length) {
      var halfVh = vh * 0.5;
      for (var j = 0; j < fxNodes.length; j++) {
        var el = fxNodes[j];
        var rect = el.getBoundingClientRect();
        if (rect.bottom < -120 || rect.top > vh + 120) continue;
        var center = rect.top + rect.height * 0.5;
        var vp = Math.max(-1, Math.min(1, (center - halfVh) / (vh * 0.65)));
        el.style.setProperty('--vp', vp.toFixed(4));
      }
    }
  }

  /* Silky inertia wheel + smooth anchor glide + gentle magnetic settle */
  var curY = window.scrollY || 0;
  var tgtY = curY;
  var wheelRaf = 0, glideRaf = 0, magnetTimer = 0;
  var programmatic = false, userMoved = false;
  var isFinePointer = window.matchMedia && matchMedia('(pointer: fine)').matches;

  function stopMotion() {
    if (wheelRaf) { cancelAnimationFrame(wheelRaf); wheelRaf = 0; }
    if (glideRaf) { cancelAnimationFrame(glideRaf); glideRaf = 0; }
    clearTimeout(magnetTimer);
  }

  function glideTo(destY, duration) {
    stopMotion();
    var startY = window.scrollY || 0;
    var dist = destY - startY;
    curY = startY; tgtY = destY;
    if (RM || Math.abs(dist) < 2) {
      programmatic = true; window.scrollTo(0, destY); programmatic = false;
      curY = tgtY = destY; syncScrollVisuals(destY); return;
    }
    var t0 = performance.now(), dur = duration || Math.min(820, Math.max(420, Math.abs(dist) * 0.36));
    function step(now) {
      var p = Math.min(1, (now - t0) / dur);
      var ease = 1 - Math.pow(1 - p, 3.2);
      curY = startY + dist * ease;
      programmatic = true; window.scrollTo(0, curY); programmatic = false;
      syncScrollVisuals(curY);
      if (p < 1) { glideRaf = requestAnimationFrame(step); }
      else { glideRaf = 0; curY = tgtY = destY; syncScrollVisuals(destY); }
    }
    glideRaf = requestAnimationFrame(step);
  }

  function scheduleMagnetSettle() {
    clearTimeout(magnetTimer);
    if (RM || !isFinePointer) return;
    magnetTimer = setTimeout(function () {
      if (wheelRaf || glideRaf) return;
      if (document.body.classList.contains('wl-open') || document.body.classList.contains('menu-open')) return;
      var y = window.scrollY || 0;
      var bestStop = null, bestDist = 999;
      for (var i = 0; i < sectionIds.length; i++) {
        var stop = getTargetScrollY(sectionIds[i]);
        if (stop === null) continue;
        var d = Math.abs(stop - y);
        if (d < bestDist) { bestDist = d; bestStop = stop; }
      }
      if (bestStop !== null && bestDist >= 6 && bestDist <= 68) {
        glideTo(bestStop, 380);
      }
    }, 170);
  }

  function wheelStep() {
    var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    tgtY = Math.max(0, Math.min(max, tgtY));
    var diff = tgtY - curY;
    curY += diff * 0.15;
    if (Math.abs(diff) < 0.45) curY = tgtY;
    programmatic = true; window.scrollTo(0, curY); programmatic = false;
    syncScrollVisuals(curY);
    if (Math.abs(tgtY - curY) >= 0.45) {
      wheelRaf = requestAnimationFrame(wheelStep);
    } else {
      wheelRaf = 0;
      scheduleMagnetSettle();
    }
  }

  if (!RM && isFinePointer) {
    addEventListener('wheel', function (e) {
      if (e.ctrlKey || document.body.classList.contains('wl-open') || document.body.classList.contains('menu-open')) return;
      if (e.target && e.target.closest && e.target.closest('dialog, pre, select, [data-no-smooth]')) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (max <= 0) return;
      e.preventDefault();
      userMoved = true;
      clearTimeout(magnetTimer);
      if (glideRaf) { cancelAnimationFrame(glideRaf); glideRaf = 0; curY = tgtY = window.scrollY || 0; }
      if (!wheelRaf) { curY = tgtY = window.scrollY || 0; }
      var dy = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * window.innerHeight * 0.85 : e.deltaY;
      tgtY = Math.max(0, Math.min(max, tgtY + dy));
      if (!wheelRaf) wheelRaf = requestAnimationFrame(wheelStep);
    }, { passive: false });
  }

  addEventListener('scroll', function () {
    if (!programmatic && !wheelRaf && !glideRaf) {
      curY = tgtY = window.scrollY || 0;
      syncScrollVisuals(curY);
      scheduleMagnetSettle();
    }
  }, { passive: true });

  addEventListener('pointerdown', function () {
    userMoved = true;
    if (!wheelRaf && !glideRaf) clearTimeout(magnetTimer);
  }, { passive: true });

  addEventListener('resize', function () { syncScrollVisuals(); }, { passive: true });

  function setMenu(open) {
    if (!burger || !mm) return;
    if (open && nav) mm.style.setProperty('--nav-bottom', nav.getBoundingClientRect().bottom + 'px');
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    mm.classList.toggle('open', open); document.body.classList.toggle('menu-open', open);
  }
  if (burger) burger.addEventListener('click', function () { setMenu(burger.getAttribute('aria-expanded') !== 'true'); });
  if (mm) qa('a', mm).forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
  addEventListener('keydown', function (e) {
    if (e.key === 'Escape') setMenu(false);
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].indexOf(e.key) !== -1) {
      userMoved = true; stopMotion(); curY = tgtY = window.scrollY || 0;
    }
  });
  addEventListener('resize', function () { if (innerWidth > 1180) setMenu(false); });

  /* Intercept all same-page #anchor links for exact nav-aware stop */
  qa('a[href^="#"]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      var href = a.getAttribute('href');
      if (!href || href === '#' || a.hasAttribute('data-wl-open')) return;
      var id = href.slice(1);
      var y = getTargetScrollY(id);
      if (y === null) return;
      e.preventDefault();
      userMoved = true;
      setMenu(false);
      revealSection(id);
      if (history.pushState && window.location.hash !== href) history.pushState(null, '', href);
      glideTo(y, 680);
    });
  });

  function applyInitialHash(smooth) {
    var h = window.location.hash;
    if (!h || h.length < 2 || h === '#team-cloud-waitlist' || h === '#waitlist') return;
    var id = h.slice(1);
    var y = getTargetScrollY(id);
    if (y === null) return;
    revealSection(id);
    if (smooth) glideTo(y, 580);
    else {
      programmatic = true; window.scrollTo(0, y); programmatic = false;
      curY = tgtY = y; syncScrollVisuals(y);
    }
  }
  if (window.location.hash) {
    requestAnimationFrame(function () { applyInitialHash(false); });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { if (!userMoved) applyInitialHash(false); });
    }
    addEventListener('load', function () { if (!userMoved) applyInitialHash(false); });
  }
  addEventListener('hashchange', function () { applyInitialHash(true); });

  /* ---------- reveal on scroll ---------- */
  var rv = qa('.rv');
  if ('IntersectionObserver' in window && !RM) {
    var ro = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); ro.unobserve(e.target); } });
    }, { threshold: 0.1, rootMargin: '0px 0px -5% 0px' });
    rv.forEach(function (el) { ro.observe(el); });
  } else rv.forEach(function (el) { el.classList.add('in'); });
  syncScrollVisuals();

  /* ---------- hero: rotating headline ---------- */
  var typer = $('typer');
  if (typer && !RM) {
    var phrases = ['fix the same bug twice.', 're-learn your codebase.', 'repeat old mistakes.', 'pay twice for one fix.'];
    var pi = 0, ci = phrases[0].length, del = true;
    function tick() {
      var p = phrases[pi];
      if (del) {
        ci--; typer.textContent = p.slice(0, ci);
        if (ci <= 0) { del = false; pi = (pi + 1) % phrases.length; return setTimeout(tick, 320); }
        return setTimeout(tick, 28);
      }
      ci++; typer.textContent = phrases[pi].slice(0, ci);
      if (ci >= phrases[pi].length) { del = true; return setTimeout(tick, 2400); }
      setTimeout(tick, 52);
    }
    // hold the full sentence first so the first impression is complete
    setTimeout(tick, 3200);
  }

  /* ---------- hero: same bug, three days ---------- */
  var duel = $('duel');
  function runDuel() {
    if (!duel) return;
    var bars = qa('.track i', duel), totals = qa('[data-total]', duel);
    bars.forEach(function (b) { b.style.transition = 'none'; b.style.width = '0'; });
    totals.forEach(function (t) { t.textContent = '0' + t.getAttribute('data-unit'); });
    void duel.offsetWidth;
    var lanes = qa('.lane', duel);
    lanes.forEach(function (lane) {
      qa('.ev', lane).forEach(function (ev, k) {
        setTimeout(function () {
          var b = ev.querySelector('.track i'); b.style.transition = ''; b.style.width = b.getAttribute('data-w') + '%';
        }, RM ? 0 : 500 + k * 900);
      });
    });
    totals.forEach(function (t) {
      var to = +t.getAttribute('data-total'), unit = t.getAttribute('data-unit'), t0 = performance.now(), dur = RM ? 1 : 3200;
      (function f(now) {
        var p = Math.min(1, (now - t0 - 400) / dur); if (p < 0) p = 0;
        t.textContent = Math.round(to * p) + unit;
        if (p < 1) requestAnimationFrame(f);
      })(t0);
    });
  }
  if (duel && 'IntersectionObserver' in window) {
    var started = false;
    new IntersectionObserver(function (es, o) {
      es.forEach(function (e) { if (e.isIntersecting && !started) { started = true; runDuel(); o.disconnect(); } });
    }, { threshold: 0.35 }).observe(duel);
  } else runDuel();
  var rp = $('replay'); if (rp) rp.addEventListener('click', runDuel);

  /* ---------- calculator ---------- */
  var cEng = $('c-eng');
  if (cEng) {
    var ids = ['eng', 'rep', 'min', 'rate', 'tok', 'share'];
    var el = {}; ids.forEach(function (k) { el[k] = $('c-' + k); });
    var money = function (n) { return '$' + Math.round(n).toLocaleString('en-US'); };
    var calc = function () {
      var eng = +el.eng.value, rep = +el.rep.value, min = +el.min.value, rate = +el.rate.value, tok = +el.tok.value, share = +el.share.value / 100;
      ids.forEach(function (k) {
        var inp = el[k], pct = (inp.value - inp.min) / (inp.max - inp.min) * 100;
        inp.style.setProperty('--p', pct + '%');
      });
      $('o-eng').textContent = eng; $('o-rep').textContent = rep; $('o-min').textContent = min + ' min';
      $('o-rate').textContent = money(rate); $('o-tok').textContent = '$' + tok.toFixed(2); $('o-share').textContent = Math.round(share * 100) + '%';
      var repeats = eng * rep * 4.33;
      var hours = repeats * min / 60;
      var leak = hours * rate + repeats * tok;
      var save = leak * share;
      $('r-leak').textContent = money(leak);
      $('r-leak-sub').textContent = 'about ' + Math.round(repeats).toLocaleString('en-US') + ' repeat investigations · ' + Math.round(hours).toLocaleString('en-US') + ' engineer-hours';
      $('r-save').textContent = money(save);
      $('r-save-sub').textContent = 'if memory answers ' + Math.round(share * 100) + '% of repeats';
      var back = hours * share;
      $('r-hours').textContent = Math.round(back).toLocaleString('en-US') + ' h';
      $('r-year').textContent = money(save * 12);
    };
    ids.forEach(function (k) { el[k].addEventListener('input', calc); }); calc();
  }

  /* ---------- how it works: auto-advancing stepper ---------- */
  var sg = $('steps');
  if (sg) {
    var steps = qa('.step', sg), scenes = qa('.scene', sg), cur = 0, timer = null, DUR = 6000;
    sg.style.setProperty('--dur', DUR / 1000 + 's');
    var show = function (i, user) {
      cur = i;
      steps.forEach(function (s, k) {
        var on = k === i; s.classList.toggle('on', on); s.setAttribute('aria-pressed', on ? 'true' : 'false');
        var bar = s.querySelector('.bar i'); if (bar) { bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = ''; }
      });
      scenes.forEach(function (s, k) { s.classList.toggle('on', k === i); });
      clearTimeout(timer);
      if (!RM && !user && !sg.classList.contains('paused') && !sg.getAttribute('data-stop')) timer = setTimeout(function () { show((cur + 1) % steps.length); }, DUR);
      if (user) sg.setAttribute('data-stop', '1');
    };
    steps.forEach(function (s, i) { s.addEventListener('click', function () { show(i, true); }); });
    sg.addEventListener('mouseenter', function () { sg.classList.add('paused'); clearTimeout(timer); });
    sg.addEventListener('mouseleave', function () { sg.classList.remove('paused'); if (!sg.getAttribute('data-stop')) show(cur); });
    if (RM) { steps.forEach(function (s) { var b = s.querySelector('.bar'); if (b) b.style.display = 'none'; }); }
    var seen = false;
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es, o) { es.forEach(function (e) { if (e.isIntersecting && !seen) { seen = true; show(0); o.disconnect(); } }); }, { threshold: 0.4 }).observe(sg);
    } else show(0);
  }

  /* ---------- impact: day 1 vs day 90 ---------- */
  var seg = $('daySeg');
  if (seg) {
    var D = {
      1: { l: 'Day 1', t: 'Your agents start from zero, like everyone else’s. The first failure still costs a full investigation — but it’s the last time you pay for that one.', w: 4, m: 'Just getting started', c: 'a' },
      90: { l: 'Day 90', t: 'Your repo now holds a growing record of its own quirks. Most “new” errors turn out to be old friends, and agents recognise them instantly.', w: 68, m: 'Growing with every fix', c: 'b' }
    };
    qa('button', seg).forEach(function (b) {
      b.addEventListener('click', function () {
        var d = D[b.getAttribute('data-day')];
        qa('button', seg).forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        $('dayLabel').textContent = d.l; $('dayText').textContent = d.t; $('dayMeterL').textContent = d.m;
        $('dayBar').style.width = d.w + '%'; var m = $('dayMeter'); m.classList.remove('a', 'b'); m.classList.add(d.c);
      });
    });
  }

  /* ---------- trust: founder questions ---------- */
  tabs($('qList'), '.q', function (t) { return $('ta' + t.getAttribute('data-q')); });
  tabs($('people'), '.person', function (t) { return $('tp' + t.getAttribute('data-p')); });

  /* ---------- Memory Console mock ---------- */
  var rowsEl = $('cRows'), detEl = $('cDetail');
  if (rowsEl && detEl) {
    var R = [
      { t: 'Missing module · path alias', s: 'ab41…', st: ['Verified', 'g'], conf: '94%', reused: '12 times', ver: 'This month', fix: 'Add the missing path alias to the shared project config.' },
      { t: 'Network reset during install', s: 'c9d0…', st: ['Verified', 'g'], conf: '88%', reused: '7 times', ver: 'Last month', fix: 'Switch to the team’s package mirror and retry.' },
      { t: 'Dependency version conflict', s: '77e2…', st: ['Pending review', 'b'], conf: '71%', reused: '2 times', ver: 'Not yet verified', fix: 'Pin the shared library to the version the lockfile expects.' },
      { t: 'Disk full on build machine', s: 'e508…', st: ['Stale', 'y'], conf: '52%', reused: '3 times', ver: '2 months ago', fix: 'Clear the build cache. Flagged stale: the project setup has changed since.' },
      { t: 'Instruction-like text in output', s: '1f3a…', st: ['Quarantined', 'r'], conf: '—', reused: 'Blocked', ver: 'Never trusted', fix: 'Withheld from agents. Needs a human to review before it can be used.' }
    ];
    var mk = function (tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; };
    var pick = function (i) {
      qa('.row', rowsEl).forEach(function (r, k) { r.setAttribute('aria-pressed', k === i ? 'true' : 'false'); });
      var d = R[i]; detEl.innerHTML = '';
      detEl.appendChild(mk('h4', '', d.t));
      detEl.appendChild(mk('span', 'chip ' + d.st[1], d.st[0]));
      var dl = mk('dl'); [['Confidence', d.conf], ['Reused', d.reused], ['Last verified', d.ver], ['Fix', d.fix]].forEach(function (p) { dl.appendChild(mk('dt', '', p[0])); dl.appendChild(mk('dd', '', p[1])); });
      detEl.appendChild(dl);
    };
    R.forEach(function (d, i) {
      var b = mk('button', 'row'); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
      var left = mk('span'); left.appendChild(mk('span', 't', d.t)); left.appendChild(mk('span', 's mono', d.s)); b.appendChild(left);
      b.appendChild(mk('span', 'chip ' + d.st[1], d.st[0]));
      b.addEventListener('click', function () { pick(i); }); rowsEl.appendChild(b);
    });
    pick(0);
  }

  /* ---------- FAQ accordion ---------- */
  qa('.acc-q').forEach(function (q) {
    q.addEventListener('click', function () {
      var item = q.parentNode, open = !item.classList.contains('open');
      qa('.acc-i.open').forEach(function (o) { if (o !== item) { o.classList.remove('open'); o.querySelector('.acc-q').setAttribute('aria-expanded', 'false'); } });
      item.classList.toggle('open', open); q.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });
})();

/* =====================================================================
   WAITLIST MODAL & DIRECT PAGE CONTROLLER — behaviour identical to assets/main.js
   (endpoint, fields and payload unchanged)
   ===================================================================== */
(function () {
  'use strict';
  const WAITLIST_CONFIG = {
    endpoint: '/api/waitlist',
    userGroup: 'team-cloud-waitlist',
    source: 'comemor-waitlist'
  };
  const $ = id => document.getElementById(id);
  const dlg = $('wlDialog');
  const form = $('wlForm'), card = $('wlCard'), submit = $('wlSubmit'), status = $('wlStatus');
  if (!form || !card || !submit || !status) return;

  const fields = {
    firstName: { el: $('wlFirstName'), err: $('wlFirstNameErr') },
    lastName: { el: $('wlLastName'), err: $('wlLastNameErr') },
    email: { el: $('wlEmail'), err: $('wlEmailErr') },
    teamSize: { el: $('wlTeam'), err: $('wlTeamErr') },
    primaryHost: { el: $('wlHost'), err: $('wlHostErr') }
  };
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasNative = dlg && typeof dlg.showModal === 'function';
  let lastTrigger = null, busy = false;

  function focusFirstField() {
    const first = fields.firstName.el || fields.email.el;
    if (first && first.focus) first.focus();
  }

  function open(trigger) {
    lastTrigger = trigger || null;
    if (dlg) {
      if (hasNative) { if (!dlg.open) dlg.showModal(); }
      else { dlg.setAttribute('open', ''); dlg.classList.add('wl-fallback'); }
      document.body.classList.add('wl-open');
    }
    setTimeout(focusFirstField, 30);
  }
  function close() {
    if (dlg) {
      if (hasNative) { if (dlg.open) dlg.close(); }
      else { dlg.removeAttribute('open'); dlg.classList.remove('wl-fallback'); }
      document.body.classList.remove('wl-open');
      if (lastTrigger && lastTrigger.focus) lastTrigger.focus();
    } else {
      card.classList.remove('done');
      setStatus('');
      focusFirstField();
    }
  }

  if (dlg) {
    document.querySelectorAll('[data-wl-open]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); open(a); }));
    const closeBtn = $('wlClose');
    if (closeBtn) closeBtn.addEventListener('click', close);
    dlg.addEventListener('close', () => document.body.classList.remove('wl-open'));
    dlg.addEventListener('click', e => { if (e.target === dlg || e.target === $('wlShell')) close(); });
    if (!hasNative) addEventListener('keydown', e => { if (e.key === 'Escape' && dlg.hasAttribute('open')) close(); });
  } else {
    setTimeout(focusFirstField, 60);
  }
  const doneBtn = $('wlDone');
  if (doneBtn) doneBtn.addEventListener('click', close);

  function handleWaitlistAnchor() {
    const h = window.location.hash;
    if (h !== '#team-cloud-waitlist' && h !== '#waitlist') return;
    const target = $('team-cloud-waitlist') || $('pricing');
    if (target) {
      target.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'center' });
      target.classList.add('wl-highlight');
      setTimeout(() => target.classList.remove('wl-highlight'), 2400);
    }
    if (dlg) open();
  }
  if (window.location.hash === '#team-cloud-waitlist' || window.location.hash === '#waitlist') {
    setTimeout(handleWaitlistAnchor, 80);
  }
  addEventListener('hashchange', handleWaitlistAnchor);

  function check(name) {
    const f = fields[name];
    if (!f || !f.el) return true;
    const v = f.el.value.trim(); let msg = '';
    if (name === 'firstName') {
      if (!v) msg = 'Please enter your first name.';
      else if (v.length > 100) msg = 'First name must be 100 characters or fewer.';
    } else if (name === 'lastName') {
      if (!v) msg = 'Please enter your last name.';
      else if (v.length > 100) msg = 'Last name must be 100 characters or fewer.';
    } else if (name === 'email') {
      if (!v) msg = 'Please enter your email address.';
      else if (v.length > 254 || !EMAIL_RE.test(v)) msg = 'Please enter a valid email address.';
    } else if (!v) {
      msg = name === 'teamSize' ? 'Please select your team size.' : 'Please select your primary host.';
    }
    f.err.textContent = msg;
    f.el.closest('.wl-field').classList.toggle('bad', !!msg);
    f.el.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (msg) f.el.setAttribute('aria-describedby', f.err.id); else f.el.removeAttribute('aria-describedby');
    return !msg;
  }
  Object.keys(fields).forEach(n => {
    const f = fields[n];
    if (!f || !f.el) return;
    f.el.addEventListener('blur', () => { if (f.el.value || f.el.closest('.wl-field').classList.contains('bad')) check(n); });
    f.el.addEventListener('input', () => { if (f.el.closest('.wl-field').classList.contains('bad')) check(n); });
    f.el.addEventListener('change', () => check(n));
  });
  function setStatus(msg) { status.textContent = msg || ''; status.classList.toggle('show', !!msg); }
  function setBusy(b) { busy = b; submit.disabled = b; submit.textContent = b ? 'Joining\u2026' : 'Join the waitlist'; }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    setStatus('');
    const results = Object.keys(fields).map(check);
    if (results.includes(false)) {
      const first = Object.keys(fields).find(n => fields[n].el && fields[n].el.getAttribute('aria-invalid') === 'true');
      if (first) fields[first].el.focus();
      return;
    }
    if ($('wlHp') && $('wlHp').value) { card.classList.add('done'); return; }

    const data = new FormData(form);
    const body = new URLSearchParams({
      firstName: String(data.get('firstName') || '').trim(),
      lastName: String(data.get('lastName') || '').trim(),
      email: String(data.get('email') || '').trim().toLowerCase(),
      teamSize: String(data.get('teamSize') || ''),
      primaryHost: String(data.get('primaryHost') || ''),
      website: ($('wlHp') && $('wlHp').value) || '',
      userGroup: WAITLIST_CONFIG.userGroup,
      source: WAITLIST_CONFIG.source
    }).toString();

    setBusy(true);
    try {
      const res = await fetch(WAITLIST_CONFIG.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      });
      let json = null; try { json = await res.json(); } catch (_) { }
      if (res.ok && (!json || json.success !== false)) {
        card.classList.add('done');
        form.reset();
      } else if (res.status === 429) {
        setStatus('Too many attempts. Please wait a moment and try again.');
      } else {
        setStatus((json && json.message) || 'Something went wrong. Please try again.');
      }
    } catch (err) {
      setStatus('Network error. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  });
})();
