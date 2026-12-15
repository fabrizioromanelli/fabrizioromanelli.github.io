/* ==========================================================================
   Fabrizio Romanelli — site interactions (no dependencies)
   ========================================================================== */
(() => {
  'use strict';

  const root = document.documentElement;
  window.__vpBooted = true;
  root.classList.add('vp-ready');

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const hash = (i) => { const t = Math.sin(i * 12.9898) * 43758.5453; return t - Math.floor(t); };
  const year = new Date().getFullYear();

  $$('[data-year]').forEach((el) => { el.textContent = year; });

  /* ------------------------------------------------------------------------
     1. Headings: words become lines that slide up, letters can glow
     ------------------------------------------------------------------------ */
  function splitHeading(el) {
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    const letterClass = el.dataset.split || '';
    el.setAttribute('aria-label', text);
    el.textContent = '';
    text.split(' ').forEach((word, i, words) => {
      const line = document.createElement('span');
      line.className = 'vp-line';
      line.setAttribute('aria-hidden', 'true');
      const inner = document.createElement('span');
      inner.style.setProperty('--i', i);
      for (const ch of word) {
        const s = document.createElement('span');
        s.dataset.glow = '';
        if (letterClass) s.className = letterClass;
        s.textContent = ch;
        inner.appendChild(s);
      }
      line.appendChild(inner);
      el.appendChild(line);
      if (i < words.length - 1) el.appendChild(document.createTextNode(' '));
    });
  }

  function splitLetters(el) {
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    el.textContent = '';
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = text;
    const vis = document.createElement('span');
    vis.setAttribute('aria-hidden', 'true');
    text.split(' ').forEach((word, i, words) => {
      const w = document.createElement('span');
      w.className = 'word';
      for (const ch of word) {
        const s = document.createElement('span');
        s.dataset.glow = '';
        s.textContent = ch;
        w.appendChild(s);
      }
      vis.appendChild(w);
      if (i < words.length - 1) vis.appendChild(document.createTextNode(' '));
    });
    el.append(sr, vis);
  }

  $$('[data-split]').forEach(splitHeading);
  $$('[data-letters]').forEach(splitLetters);

  /* ------------------------------------------------------------------------
     2. Pixel buckets: a grid of black cells that dissolves from the centre
     ------------------------------------------------------------------------ */
  function buildBuckets(host) {
    const [cols, rows] = (host.dataset.buckets || '8x5').split('x').map(Number);
    const step = Number(host.dataset.step || 22);
    const base = Number(host.dataset.delay || 0);
    const cx = (cols - 1) / 2;
    const cy = (rows - 1) / 2;
    const cells = [];
    for (let i = 0; i < cols * rows; i++) {
      const x = i % cols;
      const y = Math.floor(i / cols);
      cells.push({ i, d: Math.hypot((x - cx) / cols, (y - cy) / rows) + hash(i) * 0.12 });
    }
    const rank = new Array(cells.length);
    cells.slice().sort((a, b) => a.d - b.d).forEach((c, r) => { rank[c.i] = r; });
    const grid = document.createElement('div');
    grid.className = 'vp-buckets';
    grid.setAttribute('aria-hidden', 'true');
    grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    grid.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
    const frag = document.createDocumentFragment();
    rank.forEach((r) => {
      const s = document.createElement('span');
      s.className = 'vp-bucket';
      s.style.setProperty('--d', `${base + r * step}ms`);
      frag.appendChild(s);
    });
    grid.appendChild(frag);
    host.appendChild(grid);
    host.classList.add('has-buckets');
    grid.maxDelay = base + (cells.length - 1) * step;
    return grid;
  }
  const bucketGrids = new Map();
  $$('[data-buckets]').forEach((host) => bucketGrids.set(host, buildBuckets(host)));

  /* ------------------------------------------------------------------------
     3. In-view reveals
     ------------------------------------------------------------------------ */
  function markIn(el) {
    if (el.classList.contains('is-in')) return;
    el.classList.add('is-in');
    if (el.classList.contains('vp-reveal')) {
      const n = el.querySelectorAll('.vp-line').length;
      setTimeout(() => el.classList.add('vp-settled'), reduced ? 0 : 1100 + n * 70 + 150);
    }
    el.dispatchEvent(new CustomEvent('vp:in'));
  }
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { io.unobserve(e.target); markIn(e.target); }
      });
    }, { rootMargin: '0px 0px -12% 0px' })
    : null;
  const watch = (el) => { if (io) io.observe(el); else markIn(el); };

  /* ------------------------------------------------------------------------
     4. Letters glow and lift when the pointer comes close
     ------------------------------------------------------------------------ */
  function glow(container) {
    if (reduced || !finePointer) return;
    let letters = [];
    let centers = [];
    let vals = [];
    let box = null;
    let radius = 46;
    let frame = 0;
    let stamp = 0;
    let queued = false;
    let visible = false;
    let px = -1e5;
    let py = -1e5;

    const measure = () => {
      queued = false;
      stamp = performance.now();
      letters = $$('[data-glow]', container);
      if (vals.length !== letters.length) vals = new Array(letters.length).fill(0);
      const fs = parseFloat(getComputedStyle(letters[0] || container).fontSize) || 16;
      radius = Math.max(46, fs * 1.15);
      box = container.getBoundingClientRect();
      centers = letters.map((l) => {
        const r = l.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
    };
    const requeue = () => {
      if (visible && !queued) { queued = true; requestAnimationFrame(measure); }
    };
    const tick = () => {
      let moving = false;
      for (let i = 0; i < letters.length; i++) {
        const el = letters[i];
        const c = centers[i];
        if (!el || !c) continue;
        const target = Math.max(0, 1 - Math.hypot(px - c.x, py - c.y) / radius);
        vals[i] += (target - vals[i]) * 0.2;
        if (Math.abs(target - vals[i]) > 0.003) moving = true;
        const v = vals[i];
        if (v < 0.004) {
          if (el.style.transform) { el.style.transform = ''; el.style.filter = ''; el.style.willChange = ''; }
          continue;
        }
        const e = v * v * (3 - 2 * v);
        if (!el.style.willChange) el.style.willChange = 'transform, filter';
        el.style.transform = `translateY(${(-e * 5).toFixed(2)}px) scale(${(1 + e * 0.18).toFixed(4)})`;
        el.style.filter = `drop-shadow(0 0 ${(6 + 16 * e).toFixed(1)}px rgba(214,0,175,${(0.7 * e).toFixed(3)})) drop-shadow(0 0 ${(18 + 34 * e).toFixed(1)}px rgba(124,40,190,${(0.6 * e).toFixed(3)}))`;
      }
      frame = moving ? requestAnimationFrame(tick) : 0;
    };
    const onMove = (ev) => {
      if (!visible) return;
      if (performance.now() - stamp > 500) measure();
      const inside = box
        && ev.clientX > box.left - radius && ev.clientX < box.right + radius
        && ev.clientY > box.top - radius && ev.clientY < box.bottom + radius;
      if (inside) { px = ev.clientX; py = ev.clientY; } else if (px !== -1e5) { px = -1e5; py = -1e5; } else return;
      if (!frame) frame = requestAnimationFrame(tick);
    };
    if (io) {
      new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) requeue(); }).observe(container);
    } else visible = true;
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('scroll', requeue, { passive: true });
    window.addEventListener('resize', requeue);
    if (document.fonts) document.fonts.ready.then(requeue);
  }

  /* ------------------------------------------------------------------------
     5. Cursor label (only on a mouse)
     ------------------------------------------------------------------------ */
  let refreshCursor = () => {};
  (function cursorLabel() {
    const el = $('.cursor');
    if (!el || !finePointer || reduced) return;
    const label = el.firstElementChild;
    let tx = -200;
    let ty = -200;
    let x = tx;
    let y = ty;
    let frame = 0;
    let hovered = null;
    const tick = () => {
      x += (tx - x) * 0.25;
      y += (ty - y) * 0.25;
      el.style.transform = `translate3d(${(x + 18).toFixed(1)}px, ${(y + 18).toFixed(1)}px, 0)`;
      frame = Math.abs(tx - x) + Math.abs(ty - y) > 0.3 ? requestAnimationFrame(tick) : 0;
    };
    const set = (target) => {
      hovered = target;
      const text = target ? target.getAttribute('data-cursor') : '';
      if (text) label.textContent = text;
      el.classList.toggle('is-on', !!text);
    };
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      tx = e.clientX;
      ty = e.clientY;
      if (!frame) frame = requestAnimationFrame(tick);
    }, { passive: true });
    window.addEventListener('pointerover', (e) => {
      set(e.target.closest ? e.target.closest('[data-cursor]') : null);
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => el.classList.remove('is-on'));
    refreshCursor = (target) => { if (hovered === target) set(target); };
  })();

  /* ------------------------------------------------------------------------
     6. Header, mobile menu, current section and progress
     ------------------------------------------------------------------------ */
  const header = $('.site-header');
  const menu = $('#menu');
  const menuBtn = $('.menu-btn');

  function setMenu(open, restoreFocus = true) {
    if (!menu) return;
    menuBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      menu.hidden = false;
      document.body.style.overflow = 'hidden';
      requestAnimationFrame(() => menu.classList.add('is-open'));
      $('.menu-close', menu).focus();
    } else {
      menu.classList.remove('is-open');
      document.body.style.overflow = '';
      setTimeout(() => { if (!menu.classList.contains('is-open')) menu.hidden = true; }, reduced ? 0 : 350);
      if (restoreFocus) menuBtn.focus();
    }
  }
  if (menu && menuBtn) {
    menuBtn.addEventListener('click', () => setMenu(true));
    $('.menu-close', menu).addEventListener('click', () => setMenu(false));
    $$('a', menu).forEach((a) => a.addEventListener('click', () => setMenu(false, false)));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hidden) setMenu(false);
    });
  }

  const sections = $$('[data-section]');
  const bbIndex = $('.bb-index');
  const bbName = $('.bb-name');
  const bbFill = $('.bb-fill');
  const bbPct = $('.bb-pct');
  const navLinks = $$('.nav a, .menu-nav a');
  let current;

  function track() {
    const line = window.innerHeight * 0.45;
    let cur = null;
    for (const s of sections) if (s.getBoundingClientRect().top <= line) cur = s;
    if (cur !== current) {
      current = cur;
      if (bbIndex) bbIndex.textContent = cur ? cur.dataset.index : '';
      if (bbName) bbName.textContent = cur ? cur.dataset.section : 'Fabrizio Romanelli';
      navLinks.forEach((a) => {
        if (cur && a.getAttribute('href') === `#${cur.id}`) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    }
    const max = root.scrollHeight - window.innerHeight;
    const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    if (bbFill) bbFill.style.transform = `scaleX(${p.toFixed(4)})`;
    if (bbPct) bbPct.textContent = `${pad(Math.round(p * 100), 3)}%`;
  }

  const band = $('.stats-band');
  const bandImg = band && $('.stats-bg', band);
  function parallax() {
    if (!bandImg || reduced) return;
    const r = band.getBoundingClientRect();
    const vh = window.innerHeight;
    if (r.bottom < 0 || r.top > vh) return;
    const p = (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2);
    bandImg.style.transform = `translate3d(0, ${(p * 8).toFixed(2)}%, 0)`;
  }

  let scrollQueued = false;
  function onScroll() {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      scrollQueued = false;
      if (header) header.classList.toggle('is-scrolled', window.scrollY > 40);
      track();
      parallax();
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  /* ------------------------------------------------------------------------
     7. Hero: title settles, the frame cycles through four photographs
     ------------------------------------------------------------------------ */
  const heroTitle = $('.hero-title');
  if (heroTitle) {
    const letters = heroTitle.querySelectorAll('[data-glow]').length;
    setTimeout(() => heroTitle.classList.add('vp-settled'), reduced ? 0 : 1400 + letters * 45);
    glow(heroTitle);
  }

  (function heroSlides() {
    const frame = $('.frame');
    if (!frame) return;
    const slides = $$('.frame-slide', frame);
    const words = $$('.hero-words .w');
    const dots = $$('.frame-dots .pill');
    const counter = $('.frame-count', frame);
    const grid = bucketGrids.get(frame);
    const total = slides.length;
    let index = 0;
    let timer = 0;
    let busy = false;
    let inView = true;

    const show = (i) => {
      slides.forEach((s, k) => s.classList.toggle('is-active', k === i));
      // The three phrases build up one sentence, slide after slide.
      words.forEach((w, k) => {
        w.classList.toggle('is-on', k < i);
        w.classList.toggle('is-current', k === i - 1);
      });
      dots.forEach((d, k) => d.setAttribute('aria-pressed', String(k === i)));
      if (counter) counter.textContent = `${pad(i + 1)} / ${pad(total)}`;
    };
    const go = (to) => {
      const i = ((to % total) + total) % total;
      if (busy || i === index) return;
      if (reduced || !grid) { index = i; show(i); return; }
      busy = true;
      grid.classList.add('is-out');
      setTimeout(() => {
        index = i;
        show(i);
        grid.classList.remove('is-out');
        setTimeout(() => { busy = false; }, grid.maxDelay + 480);
      }, grid.maxDelay * 0.55 + 360);
    };
    const schedule = () => {
      clearTimeout(timer);
      if (reduced) return;
      timer = setTimeout(() => {
        if (inView && !document.hidden) go(index + 1);
        schedule();
      }, 5500);
    };
    dots.forEach((d, k) => d.addEventListener('click', () => { go(k); schedule(); }));
    if (io) new IntersectionObserver(([e]) => { inView = e.isIntersecting; }).observe(frame);
    show(0);
    setTimeout(schedule, 1500);
  })();

  /* ------------------------------------------------------------------------
     8. Accordions
     ------------------------------------------------------------------------ */
  $$('.acc-btn').forEach((btn) => {
    const panel = document.getElementById(btn.getAttribute('aria-controls'));
    if (!panel) return;
    const inner = panel.firstElementChild;
    const sync = (open) => {
      btn.setAttribute('aria-expanded', String(open));
      panel.classList.toggle('is-open', open);
      inner.inert = !open;
      btn.dataset.cursor = open ? 'Close' : 'Open';
    };
    sync(btn.getAttribute('aria-expanded') === 'true');
    btn.addEventListener('click', () => {
      sync(btn.getAttribute('aria-expanded') !== 'true');
      refreshCursor(btn);
    });
  });

  /* ------------------------------------------------------------------------
     9. Counters
     ------------------------------------------------------------------------ */
  $$('[data-count]').forEach((el) => {
    if (reduced || !io) return;
    const to = Number(el.dataset.count);
    const host = el.closest('.vp-fade, [data-inview]') || el;
    el.textContent = '0';
    host.addEventListener('vp:in', () => {
      const t0 = performance.now();
      const dur = 1800;
      const step = (t) => {
        const k = Math.min(1, (t - t0) / dur);
        const e = k === 1 ? 1 : 1 - Math.pow(2, -10 * k);
        el.textContent = String(Math.round(to * e));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, { once: true });
  });

  /* ------------------------------------------------------------------------
     10. Toast + copyright protection on the photographs
     ------------------------------------------------------------------------ */
  const toastEl = $('.toast');
  let toastTimer = 0;
  function toast(text) {
    if (!toastEl) return;
    const lbOpen = $('.lightbox[open]');
    const host = lbOpen || document.body;
    if (toastEl.parentElement !== host) host.appendChild(toastEl);
    $('.toast-text', toastEl).textContent = text;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 2600);
  }
  const protectedSel = '.ph-media, .vp-float, .lb-figure, .portrait, .frame';
  document.addEventListener('contextmenu', (e) => {
    if (e.target.closest && e.target.closest(protectedSel)) {
      e.preventDefault();
      toast(`Copyright © ${year} Fabrizio Romanelli`);
    }
  });
  document.addEventListener('dragstart', (e) => {
    if (e.target.closest && e.target.closest(protectedSel)) e.preventDefault();
  });

  /* ------------------------------------------------------------------------
     11. Lightbox
     ------------------------------------------------------------------------ */
  const lb = $('.lightbox');
  const lbImg = lb && $('.lb-img', lb);
  let lbList = [];
  let lbIndex = 0;
  let lbReturn = null;

  function setLightbox(i) {
    lbIndex = ((i % lbList.length) + lbList.length) % lbList.length;
    const p = lbList[lbIndex];
    const token = lbIndex;
    lbImg.classList.remove('is-hd');
    $('.lb-hd', lb).classList.remove('is-hd');
    lbImg.style.animation = 'none';
    void lbImg.offsetWidth;
    lbImg.style.animation = '';
    lbImg.src = p.thumb;
    lbImg.alt = p.alt;
    $('.lb-count', lb).textContent = `${pad(lbIndex + 1)} / ${pad(lbList.length)}`;
    $('.lb-cap', lb).textContent = p.caption;
    const full = new Image();
    full.src = p.full;
    const swap = () => {
      if (token !== lbIndex || !lb.open) return;
      lbImg.src = p.full;
      $('.lb-hd', lb).classList.add('is-hd');
    };
    (full.decode ? full.decode() : Promise.resolve()).then(swap, () => { full.onload = swap; });
  }
  function openLightbox(list, i, from) {
    if (!lb) return;
    lbList = list;
    lbReturn = from || null;
    setLightbox(i);
    if (!lb.open) {
      if (lb.showModal) lb.showModal(); else lb.setAttribute('open', '');
      document.body.style.overflow = 'hidden';
    }
  }
  if (lb) {
    $('.lb-close', lb).addEventListener('click', () => lb.close());
    $('.lb-prev', lb).addEventListener('click', () => setLightbox(lbIndex - 1));
    $('.lb-next', lb).addEventListener('click', () => setLightbox(lbIndex + 1));
    lb.addEventListener('close', () => {
      document.body.style.overflow = '';
      if (toastEl && toastEl.parentElement === lb) document.body.appendChild(toastEl);
      if (lbReturn) lbReturn.focus({ preventScroll: true });
    });
    lb.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') setLightbox(lbIndex - 1);
      if (e.key === 'ArrowRight') setLightbox(lbIndex + 1);
    });
    lb.addEventListener('click', (e) => {
      if (e.target === lb || e.target.classList.contains('lb-stage')) lb.close();
    });
    let sx = null;
    lb.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') sx = e.clientX; });
    lb.addEventListener('pointerup', (e) => {
      if (sx === null) return;
      const dx = e.clientX - sx;
      sx = null;
      if (Math.abs(dx) > 50) setLightbox(lbIndex + (dx < 0 ? 1 : -1));
    });
  }

  /* ------------------------------------------------------------------------
     12. Room: the photographs float on a ring in 3D space
     ------------------------------------------------------------------------ */
  const TAU = Math.PI * 2;
  const AUTO_SPIN = 0.028; // rad/s
  const rnd = (e) => { const t = Math.sin(e * 91.3458 + 17.17) * 47453.5453; return t - Math.floor(t); };
  const wrapAngle = (a) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;

  class Room {
    constructor(el, onOpen) {
      this.el = el;
      this.onOpen = onOpen;
      this.stage = $('.room-stage', el);
      this.dotsG = $('.room-map-dots', el);
      this.countEl = $('.room-count', el);
      this.capEl = $('.room-cap', el);
      this.mobile = window.matchMedia('(max-width: 639px)');
      this.tiles = [];
      this.dots = [];
      this.slots = [];
      this.photos = [];
      this.R = 560;
      this.visible = false;
      this.active = false;
      this.raf = 0;
      this.last = performance.now();
      this.s = { rot: 0, vel: 0, target: null, dragging: false, moved: 0, lastX: 0, hover: -1, t: 0, introAt: -1, front: -1, still: [], prev: [] };
      this.tick = this.tick.bind(this);

      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const s = this.s;
        s.dragging = true;
        s.moved = 0;
        s.lastX = e.clientX;
        s.vel = 0;
        s.target = null;
        s.pid = e.pointerId;
        this.kick();
      });
      el.addEventListener('pointermove', (e) => {
        const s = this.s;
        if (!s.dragging) return;
        const dx = e.clientX - s.lastX;
        s.lastX = e.clientX;
        s.moved += Math.abs(dx);
        if (s.moved > 4 && !el.hasPointerCapture(e.pointerId)) {
          el.setPointerCapture(e.pointerId);
          el.classList.add('is-dragging');
          this.setHover(-1);
        }
        const k = 1 / (this.R * 1.1);
        s.rot += dx * k;
        s.vel = dx * k;
        this.kick();
      });
      const end = (cancel) => () => {
        const s = this.s;
        if (!s.dragging) return;
        s.dragging = false;
        el.classList.remove('is-dragging');
        if (cancel) s.moved = 99;
        this.kick();
      };
      el.addEventListener('pointerup', end(false));
      el.addEventListener('pointercancel', end(true));
      el.addEventListener('click', (e) => {
        if (this.s.moved > 6) return;
        const tile = e.target.closest('.vp-float');
        if (tile) this.onOpen(Number(tile.dataset.i), tile);
      });
      el.addEventListener('focusin', (e) => {
        const tile = e.target.closest('.vp-float');
        if (tile) this.focusTile(Number(tile.dataset.i));
      });
      el.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const next = (this.s.front + (e.key === 'ArrowRight' ? 1 : -1) + this.tiles.length) % this.tiles.length;
        this.tiles[next].focus({ preventScroll: true });
      });
      $$('[data-room-step]', el).forEach((b) => b.addEventListener('click', () => {
        const s = this.s;
        const step = TAU / Math.max(1, Math.ceil(this.tiles.length / this.rows));
        s.target = (s.target ?? s.rot) + Number(b.dataset.roomStep) * step;
        s.vel = 0;
        this.kick();
      }));
      if (io) {
        new IntersectionObserver(([e]) => {
          this.visible = e.isIntersecting || this.checkVisible();
          if (this.visible && this.s.introAt < 0) this.s.introAt = performance.now();
          this.kick();
        }, { rootMargin: '120px 0px' }).observe(el);
      } else this.visible = true;
      window.addEventListener('scroll', () => { if (this.active && !this.raf) this.kick(); }, { passive: true });
      this.mobile.addEventListener('change', () => { this.layout(); this.kick(); });
    }

    load(photos) {
      this.photos = photos;
      this.stage.textContent = '';
      this.dotsG.textContent = '';
      this.tiles = photos.map((p, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'vp-float';
        b.dataset.i = i;
        b.dataset.cursor = 'View';
        b.setAttribute('aria-label', `Open photo ${i + 1} of ${photos.length}: ${p.caption}`);
        b.innerHTML = '<img alt="" decoding="async" draggable="false" data-graded>'
          + '<span class="vp-brackets"></span>'
          + `<span class="vp-float-label"><span></span><span>${pad(i + 1)}</span></span>`;
        // the browser's lazy loading does not see 3D-transformed tiles: load them when the room is in view
        b.querySelector('img').dataset.src = p.thumb;
        b.querySelector('.vp-float-label span').textContent = p.caption;
        b.addEventListener('pointerenter', () => { if (!this.s.dragging) this.setHover(i); });
        b.addEventListener('pointerleave', () => { if (this.s.hover === i) this.setHover(-1); });
        this.stage.appendChild(b);
        return b;
      });
      this.dots = photos.map(() => {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('r', '2.6');
        c.setAttribute('class', 'dot');
        this.dotsG.appendChild(c);
        return c;
      });
      const s = this.s;
      s.still = photos.map(() => 0);
      s.prev = photos.map(() => ({ transform: '', filter: '', z: 0 }));
      s.hover = -1;
      s.front = -1;
      s.rot = 0;
      s.vel = 0;
      s.target = null;
      s.introAt = this.visible ? performance.now() : -1;
      this.loaded = false;
      this.layout();
      this.kick();
    }

    layout() {
      const n = this.photos.length;
      const mobile = this.mobile.matches;
      const rows = n <= 10 ? 1 : n <= 26 ? 2 : 3;
      const cols = Math.max(1, Math.ceil(n / rows));
      const a = mobile ? (rows === 3 ? 112 : 132) : (rows === 3 ? 200 : rows === 2 ? 250 : 290);
      const R = Math.max(mobile ? 280 : 560, (cols * a * 1.55) / TAU);
      const gap = a * (mobile ? 1.3 : 1.18);
      this.R = R;
      this.rows = rows;
      this.blurMax = mobile ? 2.5 : 5;
      this.slots = this.photos.map((p, t) => {
        const row = t % rows;
        const col = Math.floor(t / rows);
        const ratio = p.w / p.h || 1;
        let w = a;
        let h = w / ratio;
        if (h > a * 1.25) { h = a * 1.25; w = h * ratio; }
        return {
          theta: (col / cols) * TAU + (row % 2 ? TAU / cols / 2 : 0) + (rnd(t) - 0.5) * 0.14,
          y: (row - (rows - 1) / 2) * gap + (rnd(t + 7) - 0.5) * a * 0.28,
          r: R * (0.9 + rnd(t + 13) * 0.2),
          w: Math.round(w),
          h: Math.round(h),
          phase: rnd(t + 21) * TAU,
        };
      });
      this.tiles.forEach((tile, i) => {
        const sl = this.slots[i];
        tile.style.width = `${sl.w}px`;
        tile.style.height = `${sl.h}px`;
        tile.style.marginLeft = `${-sl.w / 2}px`;
        tile.style.marginTop = `${-sl.h / 2}px`;
      });
    }

    place(sl, still, intro) {
      const s = this.s;
      const a = sl.theta + s.rot;
      const x = Math.sin(a) * sl.r;
      const z = Math.cos(a) * sl.r - this.R - (1 - intro) * 900;
      const back = (1 - Math.cos(a)) / 2;
      const d = 1 - still;
      const t = s.t;
      const fy = Math.sin(t * 0.55 + sl.phase) * 9 * d;
      const fx = Math.cos(t * 0.41 + sl.phase * 1.3) * 6 * d;
      const rz = Math.sin(t * 0.3 + sl.phase) * 1.8 * d;
      const ry = Math.cos(t * 0.36 + sl.phase) * 6 * d;
      const blur = Math.round(back * this.blurMax * d * 2) / 2;
      const bright = Math.round((0.28 + (1 - back) * 0.72 + still * 0.08) * 25) / 25;
      return {
        transform: `translate3d(${(x + fx).toFixed(1)}px, ${(sl.y + fy).toFixed(1)}px, ${z.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg) scale(${(1 + still * 0.08).toFixed(3)})`,
        filter: blur > 0 || bright < 1 ? `blur(${blur}px) brightness(${bright})` : 'none',
        z: Math.round(4000 + z) + (still > 0.5 ? 4000 : 0),
      };
    }

    setHover(i) {
      const s = this.s;
      if (s.hover >= 0 && this.tiles[s.hover]) this.tiles[s.hover].classList.remove('is-hover');
      s.hover = i;
      if (i >= 0 && this.tiles[i]) this.tiles[i].classList.add('is-hover');
      this.kick();
    }

    focusTile(i) {
      const sl = this.slots[i];
      if (!sl) return;
      const s = this.s;
      s.target = s.rot + wrapAngle(-sl.theta - s.rot);
      s.vel = 0;
      const tile = this.tiles[i];
      tile.classList.remove('is-found');
      void tile.offsetWidth;
      tile.classList.add('is-found');
      setTimeout(() => tile.classList.remove('is-found'), 1600);
      this.kick();
    }

    setActive(on) {
      this.active = on;
      clearInterval(this.watchdog);
      // Safety net: while the room is shown but idle, look again now and then.
      if (on) this.watchdog = setInterval(() => { if (!this.raf) this.kick(); }, 700);
      this.kick();
    }

    checkVisible() {
      const r = this.el.getBoundingClientRect();
      return r.height > 0 && r.bottom > -120 && r.top < window.innerHeight + 120;
    }

    kick() {
      // The observer can miss the first entry of an element that started out hidden,
      // so the position is also checked directly.
      if (this.active && !this.visible && this.checkVisible()) {
        this.visible = true;
        if (this.s.introAt < 0) this.s.introAt = performance.now();
      }
      if (!this.raf && this.active && this.visible) {
        this.last = performance.now();
        this.raf = requestAnimationFrame(this.tick);
      }
    }

    tick() {
      // One clock for everything (rAF timestamps and performance.now() can differ).
      const now = performance.now();
      this.raf = 0;
      if (!this.loaded) {
        this.loaded = true;
        this.tiles.forEach((t) => { const img = t.firstElementChild; if (img.dataset.src) img.src = img.dataset.src; });
      }
      const s = this.s;
      const n = this.tiles.length;
      const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
      this.last = now;
      if (!reduced) s.t += dt;
      if (!s.dragging) {
        if (s.target !== null) {
          const diff = s.target - s.rot;
          s.rot += diff * (reduced ? 1 : 0.085);
          if (Math.abs(diff) < 8e-4) { s.rot = s.target; s.target = null; }
        } else if (Math.abs(s.vel) > 5e-5) {
          s.rot += s.vel;
          s.vel *= 0.93;
        } else if (!reduced && s.hover < 0) {
          s.rot += AUTO_SPIN * dt;
        }
      }
      let best = -2;
      let front = 0;
      for (let i = 0; i < n; i++) {
        const tile = this.tiles[i];
        const sl = this.slots[i];
        s.still[i] += ((s.hover === i ? 1 : 0) - s.still[i]) * (reduced ? 1 : 0.12);
        const k = s.introAt < 0 || reduced ? 1 : Math.min(1, Math.max(0, (now - s.introAt - i * 35) / 900));
        const intro = 1 - (1 - k) ** 3;
        const p = this.place(sl, s.still[i], intro);
        const prev = s.prev[i];
        tile.style.transform = p.transform;
        if (p.filter !== prev.filter) tile.style.filter = p.filter;
        if (p.z !== prev.z) tile.style.zIndex = String(p.z);
        tile.style.opacity = intro < 1 ? intro.toFixed(3) : '';
        s.prev[i] = p;
        const a = sl.theta + s.rot;
        const c = Math.cos(a);
        if (c > best) { best = c; front = i; }
        const dot = this.dots[i];
        dot.setAttribute('cx', (50 + Math.sin(a) * 38).toFixed(2));
        dot.setAttribute('cy', (50 + c * 38).toFixed(2));
      }
      if (front !== s.front) {
        if (this.dots[s.front]) this.dots[s.front].classList.remove('is-front');
        s.front = front;
        if (this.dots[front]) this.dots[front].classList.add('is-front');
        if (this.countEl) this.countEl.textContent = `${pad(front + 1)} / ${pad(n)}`;
        if (this.capEl && this.photos[front]) this.capEl.textContent = this.photos[front].caption;
      }
      const busy = s.dragging || s.target !== null || Math.abs(s.vel) > 5e-5
        || (s.introAt > 0 && now - s.introAt < 900 + n * 35);
      if (this.active && this.visible && (!reduced || busy)) this.raf = requestAnimationFrame(this.tick);
    }
  }

  /* ------------------------------------------------------------------------
     13. Photography: collections, grid / room, grade, load more
     ------------------------------------------------------------------------ */
  (function gallery() {
    const wrap = $('#gallery');
    if (!wrap) return;
    const PAGE = 12;
    const figures = $$('.ph', wrap);
    const photos = figures.map((f, i) => {
      const img = $('img', f);
      return {
        i,
        cat: f.dataset.cat,
        full: f.dataset.full,
        caption: f.dataset.caption,
        thumb: img.getAttribute('src'),
        alt: img.alt,
        w: Number(img.getAttribute('width')) || 3,
        h: Number(img.getAttribute('height')) || 2,
        fig: f,
      };
    });
    const tabs = $$('[role="tab"]', wrap);
    const viewBtns = $$('[data-view]', wrap);
    const gradeBtns = $$('[data-grade-btn]', wrap);
    const grid = $('.photo-grid', wrap);
    const roomEl = $('.room', wrap);
    const moreWrap = $('.load-more-wrap', wrap);
    const more = $('.load-more', wrap);

    let cat = (tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0]).dataset.cat;
    let shown = PAGE;
    let view = finePointer && !reduced && window.innerWidth >= 768 ? 'room' : 'grid';
    const inCat = () => photos.filter((p) => p.cat === cat);

    const room = new Room(roomEl, (i, tile) => openLightbox(inCat(), i, tile));

    function renderGrid(animate) {
      const list = inCat();
      let n = 0;
      photos.forEach((p) => {
        const visible = p.cat === cat && list.indexOf(p) < shown;
        const wasHidden = p.fig.hidden;
        p.fig.hidden = !visible;
        if (visible && (wasHidden || animate)) {
          p.fig.classList.remove('is-in');
          p.fig.style.setProperty('--delay', `${(n % PAGE) * 55}ms`);
          n += 1;
          if (reduced) markIn(p.fig);
          else requestAnimationFrame(() => requestAnimationFrame(() => markIn(p.fig)));
        }
      });
      moreWrap.hidden = view !== 'grid' || shown >= list.length;
    }

    function setView(v) {
      view = v;
      viewBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
      grid.hidden = v !== 'grid';
      roomEl.hidden = v !== 'room';
      room.setActive(v === 'room');
      if (v === 'room') room.load(inCat());
      renderGrid(v === 'grid');
    }

    function setCat(c) {
      cat = c;
      shown = PAGE;
      tabs.forEach((t) => {
        const on = t.dataset.cat === c;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
      });
      if (view === 'room') room.load(inCat());
      renderGrid(true);
    }

    tabs.forEach((t, k) => {
      t.addEventListener('click', () => setCat(t.dataset.cat));
      t.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const next = tabs[(k + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
        next.focus();
        setCat(next.dataset.cat);
      });
    });
    viewBtns.forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
    gradeBtns.forEach((b) => b.addEventListener('click', () => {
      gradeBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      wrap.dataset.grade = b.dataset.gradeBtn;
      if (lb) lb.dataset.grade = b.dataset.gradeBtn;
    }));
    more.addEventListener('click', () => {
      shown += PAGE;
      renderGrid(false);
    });
    figures.forEach((f, i) => {
      $('.ph-btn', f).addEventListener('click', (e) => {
        const list = inCat();
        openLightbox(list, list.indexOf(photos[i]), e.currentTarget);
      });
    });

    tabs.forEach((t) => { t.tabIndex = t.dataset.cat === cat ? 0 : -1; });
    figures.forEach((f) => f.classList.add('vp-fade'));
    setView(view);
  })();

  /* ------------------------------------------------------------------------
     14. Wire up the reveals and the glow
     ------------------------------------------------------------------------ */
  $$('.vp-fade, .vp-reveal, [data-inview], [data-buckets]').forEach((el) => {
    if (el.closest('#gallery .photo-grid')) return; // the grid handles its own entrances
    if (el.matches('[data-buckets]') && el.closest('.hero')) {
      setTimeout(() => markIn(el), reduced ? 0 : 250);
      return;
    }
    watch(el);
  });
  $$('.sec-title, .acc-title').forEach(glow);
})();
