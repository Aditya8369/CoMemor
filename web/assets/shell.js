// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

/* CoMemor Shared Chrome & Subpage Smooth Scroll — shell.js (v2.2.0)
   Runs across subpages for identical nav parity, GitHub stars formatting, copy buttons, reveals, and smooth anchor stopping. */
(function () {
  'use strict';

  const RM = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, c) => (c || document).querySelector(s);
  const $$ = (s, c) => Array.from((c || document).querySelectorAll(s));

  function copyText(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(txt);
    }
    return new Promise((resolve, reject) => {
      try {
        const ta = document.createElement('textarea');
        ta.value = txt;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        resolve();
      } catch (e) {
        reject(e);
      }
    });
  }

  function flashButton(btn, label) {
    if (!btn) return;
    const target = $('.copy-label', btn) || btn;
    const prev = btn.dataset.prevLabel || target.textContent;
    btn.dataset.prevLabel = prev;
    btn.classList.add('copied');
    target.textContent = label || 'Copied!';
    clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(() => {
      btn.classList.remove('copied');
      target.textContent = btn.dataset.prevLabel;
    }, 1800);
  }

  window.CoMemorShell = {
    copyText,
    flashButton
  };

  /* ---------- Sticky Nav + Scroll Progress ---------- */
  const nav = $('#nav');
  const bar = $('#progress');

  function updateScroll() {
    const sy = window.scrollY || window.pageYOffset || 0;
    if (nav) nav.classList.toggle('scrolled', sy > 8);
    if (bar) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.setProperty('--p', max > 0 ? Math.min(1, Math.max(0, sy / max)).toFixed(4) : '0');
    }
  }
  window.addEventListener('scroll', updateScroll, { passive: true });
  updateScroll();

  /* ---------- Smooth Anchor Stopping on Subpages ---------- */
  function scrollToTarget(target, instant) {
    if (!target) return;
    const navH = nav ? nav.getBoundingClientRect().height : 66;
    const y = Math.max(0, Math.round(target.getBoundingClientRect().top + window.scrollY - navH - 22));
    window.scrollTo({ top: y, behavior: instant || RM ? 'auto' : 'smooth' });
  }

  $$('a[href^="#"]').forEach(a => {
    a.addEventListener('click', e => {
      const href = a.getAttribute('href');
      if (!href || href === '#') return;
      const target = document.getElementById(href.slice(1));
      if (!target) return;
      e.preventDefault();
      scrollToTarget(target, false);
      if (history.pushState) history.pushState(null, '', href);
    });
  });

  if (window.location.hash && window.location.hash.length > 1) {
    const initial = document.getElementById(window.location.hash.slice(1));
    if (initial) {
      requestAnimationFrame(() => scrollToTarget(initial, true));
    }
  }

  /* ---------- Mobile Menu (matches index.html --nav-bottom logic) ---------- */
  const burger = $('#burger');
  const mmenu = $('#mmenu');

  function setMenu(open) {
    if (!burger || !mmenu) return;
    if (open && nav) {
      mmenu.style.setProperty('--nav-bottom', nav.getBoundingClientRect().bottom + 'px');
    }
    document.body.classList.toggle('menu-open', open);
    mmenu.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  if (burger) {
    burger.addEventListener('click', () => setMenu(burger.getAttribute('aria-expanded') !== 'true'));
  }
  if (mmenu) {
    $$('a', mmenu).forEach(a => a.addEventListener('click', () => setMenu(false)));
  }
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') setMenu(false);
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 1020) setMenu(false);
  });

  /* ---------- Copyright Year ---------- */
  const yr = $('#yr');
  if (yr) yr.textContent = String(new Date().getFullYear());

  /* ---------- GitHub Stars Live Count (matches index.html format: Star · X) ---------- */
  const starEl = $('#gh-stars');
  if (starEl) {
    fetch('https://api.github.com/repos/PrasannaSaiS/CoMemor')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (d && typeof d.stargazers_count === 'number') {
          const n = d.stargazers_count;
          starEl.textContent = 'Star \u00b7 ' + (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n));
        }
      })
      .catch(() => {});
  }

  /* ---------- Universal Copy Triggers ---------- */
  $$('[data-copy]').forEach(el => {
    el.addEventListener('click', () => {
      const text = el.dataset.copy;
      if (!text) return;
      copyText(text)
        .then(() => flashButton(el, 'Copied'))
        .catch(() => {});
    });
  });

  $$('.code-copy-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const block = btn.closest('.code-block');
      const code = block ? $('pre code', block) : null;
      if (!code) return;
      copyText(code.innerText)
        .then(() => flashButton(btn, 'Copied!'))
        .catch(() => {});
    });
  });

  /* ---------- Section Reveal Observer ---------- */
  const rvs = $$('.rv');
  if (rvs.length) {
    if (RM || !('IntersectionObserver' in window)) {
      rvs.forEach(el => el.classList.add('in'));
    } else {
      const io = new IntersectionObserver(
        entries => {
          entries.forEach(e => {
            if (e.isIntersecting) {
              e.target.classList.add('in');
              io.unobserve(e.target);
            }
          });
        },
        { threshold: 0.08, rootMargin: '0px 0px -32px 0px' }
      );
      rvs.forEach(el => io.observe(el));
    }
  }

  /* ---------- Doc TOC Active Highlighting ---------- */
  const tocLinks = $$('.doc-toc a[href^="#"]');
  if (tocLinks.length && 'IntersectionObserver' in window) {
    const sections = tocLinks
      .map(a => {
        const target = $(a.getAttribute('href'));
        return target ? { a, target } : null;
      })
      .filter(Boolean);
    if (sections.length) {
      const spy = new IntersectionObserver(
        entries => {
          entries.forEach(entry => {
            if (entry.isIntersecting) {
              tocLinks.forEach(l => l.classList.remove('active'));
              const match = sections.find(s => s.target === entry.target);
              if (match) match.a.classList.add('active');
            }
          });
        },
        { rootMargin: '-20% 0px -65% 0px' }
      );
      sections.forEach(s => spy.observe(s.target));
    }
  }
})();
