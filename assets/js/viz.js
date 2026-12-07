/*! viz.js — terminal-flat visualisers: ArchViz (causal transformer decode) & LossViz (training loss).
 *
 * Shared theme cache, canvas primitives, offscreen static layers and lifecycle
 * management (ResizeObserver, IntersectionObserver, visibilitychange, reduced motion).
 * Classic script, no modules, no dependencies, no network.
 * Public API:
 *   window.ArchViz = { mount(container, opts) -> instance, _patterns }
 *   window.LossViz = { mount(container, opts) -> instance, _series }
 */

(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const FS = 10.5;
  const MONO_FALLBACK = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

  const COLOR_FALLBACK = {
    bg: '#0f1116',
    win: '#14171e',
    raise: '#171b24',
    line: '#262b36',
    'line-hi': '#3a4252',
    text: '#d5dbe6',
    bright: '#ffffff',
    dim: '#7f8999',
    faint: '#4d5565',
    green: '#7ee787',
    blue: '#79c0ff',
    amber: '#e3b341'
  };
  const COLOR_KEYS = Object.keys(COLOR_FALLBACK);

  /* ------------------------------------------------------------------ *
   * shared helpers & theme cache
   * ------------------------------------------------------------------ */

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function clampInt(v, lo, hi) {
    let n = Math.round(Number(v));
    if (!isFinite(n)) n = lo;
    return clamp(n, lo, hi);
  }
  function ease(t) { t = clamp01(t); return t * t * (3 - 2 * t); }
  function now() { return global.performance ? global.performance.now() : Date.now(); }

  function mulberry32(a) {
    let t = a >>> 0;
    return function () {
      t = (t + 0x6D2B79F5) >>> 0;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  function parseColor(str) {
    if (!str) return null;
    str = String(str).trim();
    if (str.charAt(0) === '#') {
      let h = str.slice(1);
      if (h.length === 3 || h.length === 4) {
        h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2] + (h.length === 4 ? h[3] + h[3] : '');
      }
      if (h.length < 6) return null;
      const r = parseInt(h.slice(0, 2), 16);
      const g = parseInt(h.slice(2, 4), 16);
      const b = parseInt(h.slice(4, 6), 16);
      let a = 1;
      if (h.length >= 8) {
        const av = parseInt(h.slice(6, 8), 16);
        if (!isNaN(av)) a = av / 255;
      }
      if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
      return { r, g, b, a };
    }
    const m = str.match(/rgba?\(([^)]+)\)/i);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
      if (p.length >= 3 && !isNaN(p[0]) && !isNaN(p[1]) && !isNaN(p[2])) {
        return { r: p[0], g: p[1], b: p[2], a: p.length > 3 && !isNaN(p[3]) ? p[3] : 1 };
      }
    }
    return null;
  }

  function rgba(c, alpha) {
    if (!c) return 'rgba(0,0,0,0)';
    const a = alpha === undefined ? c.a : alpha;
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')';
  }

  // Single shared theme snapshot refreshed on demand / on xh:theme, calling getComputedStyle once.
  let sharedTheme = null;
  let themeVersion = 0;

  function readTheme(force) {
    if (sharedTheme && !force) return sharedTheme;
    const root = typeof document !== 'undefined' ? document.documentElement : null;
    let cs = null;
    if (root && typeof global.getComputedStyle === 'function') {
      try { cs = global.getComputedStyle(root); } catch (e) { cs = null; }
    }
    const out = {};
    for (let i = 0; i < COLOR_KEYS.length; i++) {
      const k = COLOR_KEYS[i];
      const raw = cs ? cs.getPropertyValue('--' + k) : '';
      out[k] = parseColor(raw) || parseColor(COLOR_FALLBACK[k]) || { r: 0, g: 0, b: 0, a: 1 };
    }
    const mono = cs ? cs.getPropertyValue('--mono') : '';
    out.mono = String(mono || '').trim() || MONO_FALLBACK;
    out.font = '400 ' + FS + 'px ' + out.mono;
    out.v = ++themeVersion;
    sharedTheme = out;
    return out;
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('xh:theme', () => { readTheme(true); }, true);
  }

  /* ------------------------------------------------------------------ *
   * shared canvas primitives
   * ------------------------------------------------------------------ */

  function drawText(ctx, s, x, y, color, font, align) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(s, x, y);
  }

  function drawBackdrop(ctx, W, H, C) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rgba(C.bg));
    g.addColorStop(1, rgba(C.win));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = rgba(C.line, 0.6);
    const step = 22;
    for (let y = step * 0.5; y < H; y += step) {
      const ry = Math.round(y);
      for (let x = step * 0.5; x < W; x += step) {
        ctx.fillRect(Math.round(x), ry, 1, 1);
      }
    }
  }

  function drawFrame(ctx, W, H, C) {
    const m = 5;
    const t = 9;
    ctx.strokeStyle = rgba(C['line-hi'], 0.75);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(m, m + t); ctx.lineTo(m, m); ctx.lineTo(m + t, m);
    ctx.moveTo(W - m - t, m); ctx.lineTo(W - m, m); ctx.lineTo(W - m, m + t);
    ctx.moveTo(W - m, H - m - t); ctx.lineTo(W - m, H - m); ctx.lineTo(W - m - t, H - m);
    ctx.moveTo(m + t, H - m); ctx.lineTo(m, H - m); ctx.lineTo(m, H - m - t);
    ctx.stroke();
  }

  function drawGlow(ctx, x, y, r, color, alpha) {
    if (alpha <= 0 || r <= 0) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(color, alpha));
    g.addColorStop(0.35, rgba(color, alpha * 0.4));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  function drawDot(ctx, x, y, r, color, alpha, halo) {
    if (alpha <= 0 || r <= 0) return;
    if (halo > 0) {
      ctx.fillStyle = rgba(color, alpha * 0.2);
      ctx.beginPath(); ctx.arc(x, y, r + halo, 0, TAU); ctx.fill();
      ctx.fillStyle = rgba(color, alpha * 0.38);
      ctx.beginPath(); ctx.arc(x, y, r + halo * 0.5, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = rgba(color, alpha);
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }

  function drawHaloRect(ctx, x, y, w, h, color, alpha, spread) {
    if (alpha <= 0) return;
    ctx.fillStyle = rgba(color, alpha * 0.55);
    ctx.fillRect(x - spread, y - spread * 0.5, w + spread * 2, h + spread);
    ctx.fillStyle = rgba(color, alpha * 0.2);
    ctx.fillRect(x - spread * 2.2, y - spread, w + spread * 4.4, h + spread * 2);
  }

  function drawGlowStroke(ctx, color, alpha, width, spread, roundJoin) {
    if (alpha <= 0) return;
    ctx.lineCap = 'round';
    if (roundJoin) ctx.lineJoin = 'round';
    if (spread > 0) {
      ctx.strokeStyle = rgba(color, alpha * 0.24);
      ctx.lineWidth = width + spread;
      ctx.stroke();
    }
    ctx.strokeStyle = rgba(color, alpha);
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function drawRipple(ctx, x, y, r0, r1, color, alpha, t) {
    if (t <= 0 || t >= 1 || alpha <= 0) return;
    ctx.strokeStyle = rgba(color, alpha * (1 - t));
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, r0 + (r1 - r0) * ease(t), 0, TAU);
    ctx.stroke();
  }

  function makeLayer(w, h) {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    return cv;
  }

  function availHeight(container) {
    if (!container || typeof global.getComputedStyle !== 'function') return 0;
    let cs = null;
    try { cs = global.getComputedStyle(container); } catch (e) { return 0; }
    const mh = parseFloat(cs.maxHeight);
    if (!isFinite(mh) || mh <= 0) return 0;
    return Math.max(0, mh - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0));
  }

  function heightFor(container, full, W) {
    if (full) {
      let h = Math.round(W * 0.5);
      const avail = availHeight(container);
      if (avail > 0) h = Math.min(h, avail);
      return clampInt(h, 300, 640);
    }
    const tall = (global.innerHeight || 0) >= 900;
    return clampInt(Math.round(W * (tall ? 0.42 : 0.36)), 300, tall ? 460 : 380);
  }

  /* ------------------------------------------------------------------ *
   * shared lifecycle base class
   * ------------------------------------------------------------------ */

  class VizBase {
    constructor(container, opts, registry) {
      this.container = container;
      this.full = opts.full === true;
      this._registry = registry;
      this.destroyed = false;
      this._raf = 0;
      this._resizeRaf = 0;
      this._layout = null;
      this._theme = readTheme(false);
      this._visible = true;
      this._dpr = 1;
      this._staticCanvas = null;
    }

    _bindCommon() {
      this._onTheme = () => {
        this._theme = readTheme(false);
        this._rebuildStatic();
        this._invalidate();
        this._draw();
      };
      document.addEventListener('xh:theme', this._onTheme);

      this._onVisibility = () => {
        if (document.hidden) this._stop();
        else this._start();
      };
      document.addEventListener('visibilitychange', this._onVisibility);

      this._mq = null;
      try {
        this._mq = global.matchMedia('(prefers-reduced-motion: reduce)');
        this._onMq = () => { this._stop(); this._invalidate(); this._start(); };
        this._mq.addEventListener('change', this._onMq);
      } catch (e) { this._mq = null; }

      if (typeof global.ResizeObserver === 'function') {
        this._ro = new global.ResizeObserver(() => {
          if (this._resizeRaf) return;
          this._resizeRaf = global.requestAnimationFrame(() => {
            this._resizeRaf = 0;
            this.redraw();
          });
        });
        this._ro.observe(this.container);
      }

      this._io = null;
      if (typeof global.IntersectionObserver === 'function') {
        try {
          this._io = new global.IntersectionObserver((entries) => {
            this._visible = entries.some((e) => e.isIntersecting);
            if (this._visible) this._start(); else this._stop();
          });
          this._io.observe(this.root);
        } catch (e) { this._io = null; }
      }
    }

    reducedMotion() {
      return !!(this._mq && this._mq.matches);
    }

    _invalidate() { /* overridden by subclasses when needed */ }

    _stop() {
      if (this._raf) {
        global.cancelAnimationFrame(this._raf);
        this._raf = 0;
      }
    }

    redraw() {
      if (this.destroyed) return;
      const W = Math.floor(this.root.clientWidth || 0);
      if (W <= 0) return;
      const L = this._layoutFor(W);
      const dpr = clamp(global.devicePixelRatio || 1, 1, 2);
      const pw = Math.round(L.W * dpr);
      const ph = Math.round(L.H * dpr);
      const theme = readTheme(false);

      const same = this._layout
        && this._layout.W === L.W
        && this._layout.H === L.H
        && this._dpr === dpr
        && this._theme.v === theme.v
        && this.canvas.width === pw
        && this.canvas.height === ph
        && this._staticCanvas;

      this._layout = L;
      this._dpr = dpr;
      this._theme = theme;
      this._onLayout(L);

      if (!same) {
        if (this.canvas.width !== pw || this.canvas.height !== ph) {
          this.canvas.width = pw;
          this.canvas.height = ph;
        }
        this.canvas.style.width = '100%';
        this.canvas.style.height = L.H + 'px';
        this._rebuildStatic();
      }
      this._invalidate();
      this._draw();
      if (!this._raf && this._visible && !document.hidden) this._start();
    }

    _destroyCommon() {
      this.destroyed = true;
      this._stop();
      if (this._resizeRaf) {
        global.cancelAnimationFrame(this._resizeRaf);
        this._resizeRaf = 0;
      }
      document.removeEventListener('xh:theme', this._onTheme);
      document.removeEventListener('visibilitychange', this._onVisibility);
      if (this._mq) {
        try { this._mq.removeEventListener('change', this._onMq); } catch (e) { /* noop */ }
        this._mq = null;
      }
      if (this._ro) {
        try { this._ro.disconnect(); } catch (e) { /* noop */ }
        this._ro = null;
      }
      if (this._io) {
        try { this._io.disconnect(); } catch (e) { /* noop */ }
        this._io = null;
      }
      if (this.root && this.root.parentNode) this.root.parentNode.removeChild(this.root);
      this._layout = null;
      this._staticCanvas = null;
      this.ctx = null;
      this._registry.delete(this.container);
    }
  }

  /* ================================================================== *
   * ArchViz — causal transformer decode visualiser
   * ================================================================== */

  const ARCH_PASS_MS = 3200;
  const ARCH_HOLD_MS = 420;
  const F_LIFT = 0.07;
  const F_CLIMB = 0.76;
  const F_EMIT = 0.84;
  const F_RET = 0.94;
  const ATTN_SPLIT = 0.55;
  const LAYERS = 3;
  const START_FILLED = 6;
  const TOP_K = 2;

  const attnCache = new Map();
  const expertCache = new Map();

  function remember(cache, key, value) {
    if (cache.size > 4000) cache.clear();
    cache.set(key, value);
    return value;
  }

  function attentionFor(step, layer, q, cols) {
    const key = step + ':' + layer + ':' + q + ':' + cols;
    const hit = attnCache.get(key);
    if (hit) return hit;

    const rnd = mulberry32((step + 1) * 7919 + (layer + 1) * 104729 + cols * 31);
    const set = new Map();
    const add = (c, w) => {
      c = clampInt(c, 0, q);
      if (w > (set.get(c) || 0)) set.set(c, w);
    };

    add(q, 1);
    add(0, 0.85);
    const win = Math.min(2 + (layer % 2), Math.max(1, Math.round(q * 0.3)));
    for (let d = 1; d <= win; d++) add(q - d, 0.92 - d * 0.13);
    const extra = Math.min(1 + Math.floor(rnd() * 2), Math.max(0, Math.round(q * 0.2)));
    for (let i = 0; i < extra; i++) add(Math.floor(rnd() * (q + 1)), 0.35 + rnd() * 0.4);

    const out = Array.from(set.entries())
      .map((e) => ({ c: e[0], w: e[1] }))
      .sort((a, b) => a.c - b.c);
    return remember(attnCache, key, out);
  }

  function expertsFor(step, layer, n) {
    const key = step + ':' + layer + ':' + n;
    const hit = expertCache.get(key);
    if (hit) return hit;

    const rnd = mulberry32((step + 3) * 15485863 + (layer + 7) * 32452843 + n);
    const seen = new Set();
    const out = [];
    const want = Math.min(TOP_K, n);
    let guard = 0;
    while (out.length < want && guard++ < 80) {
      const e = Math.floor(rnd() * n);
      if (seen.has(e)) continue;
      seen.add(e);
      out.push({ e, w: 0.55 + rnd() * 0.45 });
    }
    out.sort((a, b) => a.e - b.e);
    return remember(expertCache, key, out);
  }

  const ARCH_INSTANCES = new WeakMap();

  class Arch extends VizBase {
    constructor(container, opts) {
      super(container, opts || {}, ARCH_INSTANCES);
      this.step = 0;
      this.filled = START_FILLED;
      this._seeded = false;
      this.pinned = false;
      this.hover = -1;
      this._t0 = 0;
      this._p = 0;
      this._holdKey = '';
      this._lit = new Uint8Array(16);

      this._buildDom();
      this._bind();
      this.redraw();
    }

    _buildDom() {
      const root = document.createElement('div');
      root.className = 'av';

      const canvas = document.createElement('canvas');
      canvas.className = 'av-canvas';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label',
        'Animated causal transformer: the newest token attends sparsely to earlier tokens '
        + 'and routes to a few experts in every layer, then the next token is emitted and '
        + 'joins the sequence. Click a token to pin it as the query.');
      root.appendChild(canvas);

      const live = document.createElement('p');
      live.className = 'vh';
      live.setAttribute('role', 'status');
      live.setAttribute('aria-live', 'polite');
      root.appendChild(live);

      this.container.appendChild(root);
      this.root = root;
      this.canvas = canvas;
      this.live = live;
      this.ctx = canvas.getContext('2d');
    }

    _bind() {
      this._onClick = (e) => {
        const c = this._colAt(e);
        if (c < 0) return;
        if (c === this.filled - 1 && this.pinned) this.release();
        else this.pin(c);
      };
      this._onMove = (e) => {
        const c = this._colAt(e);
        if (c === this.hover) return;
        this.hover = c;
        this.canvas.style.cursor = c >= 0 ? 'pointer' : 'default';
        this._invalidate();
        this._draw();
      };
      this._onLeave = () => {
        if (this.hover < 0) return;
        this.hover = -1;
        this.canvas.style.cursor = 'default';
        this._invalidate();
        this._draw();
      };
      this.canvas.addEventListener('click', this._onClick);
      this.canvas.addEventListener('pointermove', this._onMove);
      this.canvas.addEventListener('pointerleave', this._onLeave);
      this._bindCommon();
    }

    _invalidate() { this._holdKey = ''; }

    _onLayout(L) {
      if (!this._seeded) {
        this._seeded = true;
        this.filled = clampInt(START_FILLED, 1, L.cols - 2);
      } else {
        this.filled = clampInt(this.filled, 1, L.cols - 1);
      }
    }

    _rebuildStatic() {
      const L = this._layout;
      if (!L || !this.canvas.width || !this.canvas.height) return;
      const C = this._theme;
      const cv = makeLayer(this.canvas.width, this.canvas.height);
      const ctx = cv.getContext('2d');
      ctx.setTransform(this.canvas.width / L.W, 0, 0, this.canvas.height / L.H, 0, 0);

      drawBackdrop(ctx, L.W, L.H, C);
      const faint = rgba(C.faint);
      for (let i = 0; i < L.layers; i++) {
        drawText(ctx, 'attn', L.pad, this._attnY(L, i) + L.attnH / 2 - FS / 2, faint, C.font);
        drawText(ctx, 'moe', L.pad, this._moeY(L, i) + L.moeH / 2 - FS / 2, faint, C.font);
      }
      drawText(ctx, 'out', L.pad, L.outY + L.outH / 2 - FS / 2, faint, C.font);
      drawText(ctx, 'tokens', L.pad, L.tokY + L.tokH / 2 - FS / 2, faint, C.font);

      // sequence baseline under tokens
      ctx.fillStyle = rgba(C['line-hi'], 0.55);
      ctx.fillRect(L.x0, L.tokY + L.tokH + 2, L.gridW, 1);

      drawFrame(ctx, L.W, L.H, C);
      this._staticCanvas = cv;
    }

    pin(c) {
      const L = this._layout;
      if (!L) return;
      this.filled = clampInt(c, 0, L.cols - 2) + 1;
      this.pinned = true;
      this._restart();
      this._say('query token ' + this.filled + ' of ' + L.cols + ' pinned');
    }

    release() {
      this.pinned = false;
      this._restart();
      this._say('query token released');
    }

    setQuery(c) {
      const L = this._layout;
      if (!L) return;
      this.filled = clampInt(c, 0, L.cols - 2) + 1;
      this._restart();
    }

    state() {
      const L = this._layout;
      return {
        query: this.filled - 1,
        pinned: this.pinned,
        cols: L ? L.cols : 0,
        rows: L ? L.layers : 0,
        experts: L ? L.experts : 0,
        filled: this.filled,
        step: this.step,
        progress: this._p,
        animating: !!this._raf,
        reducedMotion: this.reducedMotion(),
        mounted: !!this.root
      };
    }

    destroy() {
      if (this.destroyed) return;
      this.canvas.removeEventListener('click', this._onClick);
      this.canvas.removeEventListener('pointermove', this._onMove);
      this.canvas.removeEventListener('pointerleave', this._onLeave);
      this._destroyCommon();
    }

    _start() {
      if (this.destroyed || this._visible === false || !this._layout) return;
      if (this.reducedMotion()) {
        this._p = F_EMIT;
        this._draw();
        return;
      }
      if (this._raf) return;
      this._t0 = now();
      const step = () => {
        this._raf = 0;
        if (this.destroyed || document.hidden) return;
        const t = now() - this._t0;
        if (t >= ARCH_PASS_MS + ARCH_HOLD_MS) {
          this._commit();
          this._t0 = now();
          this._p = 0;
          this._holdKey = '';
        } else {
          this._p = t >= ARCH_PASS_MS ? 1 : t / ARCH_PASS_MS;
        }
        // Skip redundant repaints during the static hold window
        if (this._p === 1) {
          const hk = this.step + ':' + this.filled + ':' + this.hover;
          if (hk !== this._holdKey) {
            this._holdKey = hk;
            this._draw();
          }
        } else {
          this._draw();
        }
        this._raf = global.requestAnimationFrame(step);
      };
      this._raf = global.requestAnimationFrame(step);
    }

    _restart() {
      this._t0 = now();
      this._p = 0;
      this._holdKey = '';
      if (this._raf) this._draw();
      else this._start();
    }

    _commit() {
      if (this.pinned) return;
      const L = this._layout;
      if (!L) return;
      this.step++;
      if (this.filled < L.cols - 1) this.filled++;
    }

    _say(text) {
      if (this.live) this.live.textContent = text;
    }

    _layoutFor(W) {
      const pad = 14;
      const labelW = 46;
      const x0 = pad + labelW;
      const right = W - pad;
      const gridW = Math.max(60, right - x0);
      const cols = clampInt(Math.round(gridW / 56), 8, 12);
      const cw = gridW / cols;
      const H = heightFor(this.container, this.full, W);

      const padT = 10;
      const padB = 10;
      const outH = 22;
      const outGap = 8;
      const tokH = 16;
      const tokGap = 10;
      const arcsH = clamp(Math.round(H * 0.2), 34, 78);
      const bandsH = Math.max(70, H - padT - padB - outH - outGap - tokH - tokGap - arcsH);
      const layers = LAYERS;
      const layerGap = 8;
      const subGap = 4;
      const inner = (bandsH - (layers - 1) * layerGap) / layers;
      const moeH = (inner - subGap) * 0.56;
      const attnH = inner - subGap - moeH;

      const outY = padT;
      const bandsTop = outY + outH + outGap;
      const tokY = bandsTop + bandsH + tokGap;
      const arcsY = tokY + tokH;

      const experts = clampInt(Math.round(gridW / 130), 4, 7);
      const egap = 6;
      const ew = (gridW - (experts - 1) * egap) / experts;

      return {
        W, H, pad, labelW, x0, right, gridW, cols, cw,
        layers, layerGap, subGap, inner, attnH, moeH, bandsTop, bandsH,
        outY, outH, tokY, tokH, arcsY, arcsH, experts, egap, ew
      };
    }

    _layerTop(L, i) { return L.bandsTop + (L.layers - 1 - i) * (L.inner + L.layerGap); }
    _moeY(L, i) { return this._layerTop(L, i); }
    _attnY(L, i) { return this._layerTop(L, i) + L.moeH + L.subGap; }
    _colMid(L, c) { return L.x0 + c * L.cw + (L.cw - 1) / 2; }
    _expX(L, e) { return L.x0 + e * (L.ew + L.egap); }

    _phase(L) {
      const p = this._p;
      const q = this.filled - 1;
      const next = this.filled;
      const lift = clamp01(p / F_LIFT);
      const climb = clamp01((p - F_LIFT) / (F_CLIMB - F_LIFT));
      const emit = clamp01((p - F_CLIMB) / (F_EMIT - F_CLIMB));
      const ret = clamp01((p - F_EMIT) / (F_RET - F_EMIT));
      const slide = clamp01((p - F_RET) / (1 - F_RET));
      const lf = climb * L.layers;
      const li = Math.min(L.layers - 1, Math.floor(lf));
      const sub = lf - li;
      const inMoe = sub >= ATTN_SPLIT;
      const subT = inMoe ? (sub - ATTN_SPLIT) / (1 - ATTN_SPLIT) : sub / ATTN_SPLIT;
      return {
        p, q, next, lift, climb, emit, ret, slide, li, sub, inMoe, subT,
        fade: 1 - ret,
        sliding: !this.pinned && next >= L.cols - 1
      };
    }

    _pulseY(L, S) {
      const yTok = L.tokY + L.tokH / 2;
      const yOut = L.outY + L.outH / 2;
      if (S.climb <= 0) {
        const y1 = this._attnY(L, 0) + L.attnH;
        return yTok + (y1 - yTok) * ease(S.lift);
      }
      if (S.climb >= 1) return yOut;
      const i = S.li;
      if (!S.inMoe) {
        const y0 = this._attnY(L, i) + L.attnH;
        return y0 + (this._attnY(L, i) - y0) * S.subT;
      }
      const y0 = this._moeY(L, i) + L.moeH;
      return y0 + (this._moeY(L, i) - y0) * S.subT;
    }

    _draw() {
      const ctx = this.ctx;
      const L = this._layout;
      if (!ctx || !L || !this._staticCanvas) return;
      const C = this._theme;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this._staticCanvas, 0, 0);
      ctx.setTransform(this.canvas.width / L.W, 0, 0, this.canvas.height / L.H, 0, 0);

      const S = this._phase(L);
      this._drawStream(L, C, S);
      this._drawBands(L, C, S);
      this._drawAttn(L, C, S);
      this._drawMoe(L, C, S);
      this._drawActiveMark(L, C, S);
      this._drawArcs(L, C, S);
      this._drawTokens(L, C, S);
      this._drawOut(L, C, S);
      this._drawHover(L, C, S);
    }

    _drawStream(L, C, S) {
      const a = 1 - S.ret;
      if (a <= 0) return;
      const ctx = this.ctx;
      const x = this._colMid(L, S.q);
      const cellW = L.cw - 1;
      const yBot = L.tokY + L.tokH / 2;

      ctx.fillStyle = rgba(C.bright, 0.05 * a);
      ctx.fillRect(L.x0 + S.q * L.cw, L.bandsTop, cellW, L.tokY + L.tokH - L.bandsTop);

      const y = this._pulseY(L, S);
      ctx.beginPath();
      ctx.moveTo(x, yBot);
      ctx.lineTo(x, y);
      drawGlowStroke(ctx, C.bright, 0.32 * a, 1, 3, false);

      const span = yBot - y;
      if (span > 6) {
        for (let i = 0; i < 4; i++) {
          const u = (S.p * 2.6 + i * 0.25) % 1;
          drawDot(ctx, x, yBot - span * u, 1.1, C.bright, 0.55 * a * (1 - Math.abs(u - 0.5) * 1.3), 2);
        }
      }

      if (S.emit < 1) {
        const ha = a * (1 - S.emit);
        drawGlow(ctx, x, y, 11, C.bright, 0.8 * ha);
        drawDot(ctx, x, y, 2.1, C.bright, 0.95 * ha, 0);
      }
    }

    _drawBands(L, C, S) {
      const ctx = this.ctx;
      const cellW = L.cw - 1;
      const bx = L.right + 5;
      const colPast = rgba(C.line, 0.36);
      const colFuture = rgba(C.line, 0.15);
      const brkIdle = rgba(C['line-hi'], 0.5);
      const brkLive = rgba(C.bright, 0.8);

      for (let i = 0; i < L.layers; i++) {
        const top = this._layerTop(L, i);
        const ay = this._attnY(L, i);
        const my = this._moeY(L, i);

        ctx.fillStyle = colPast;
        for (let c = 0; c <= S.q; c++) ctx.fillRect(L.x0 + c * L.cw, ay, cellW, L.attnH);
        for (let e = 0; e < L.experts; e++) ctx.fillRect(this._expX(L, e), my, L.ew, L.moeH);

        ctx.fillStyle = colFuture;
        for (let c = S.q + 1; c < L.cols; c++) ctx.fillRect(L.x0 + c * L.cw, ay, cellW, L.attnH);

        const live = S.climb > 0 && S.climb < 1 && i === S.li;
        ctx.strokeStyle = live ? brkLive : brkIdle;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx - 3, top + 0.5);
        ctx.lineTo(bx + 0.5, top + 0.5);
        ctx.lineTo(bx + 0.5, top + L.inner - 0.5);
        ctx.lineTo(bx - 3, top + L.inner - 0.5);
        ctx.stroke();
      }
    }

    _drawAttn(L, C, S) {
      if (S.climb <= 0 || S.fade <= 0) return;
      const ctx = this.ctx;
      const cellW = L.cw - 1;
      for (let i = 0; i <= S.li; i++) {
        const cur = i === S.li;
        const on = cur ? (S.inMoe ? 1 : 0.35 + 0.65 * S.subT) : 1;
        const a = (cur ? 1 : 0.38) * S.fade * on;
        if (a <= 0) continue;
        const y = this._attnY(L, i);
        const set = attentionFor(this.step, i, S.q, L.cols);
        const flash = cur && !S.inMoe ? (1 - S.subT) * 0.65 : 0;
        for (let k = 0; k < set.length; k++) {
          const cx = L.x0 + set[k].c * L.cw;
          const w = set[k].w;
          drawHaloRect(ctx, cx, y, cellW, L.attnH, C.blue, 0.2 * a, 2);
          ctx.fillStyle = rgba(C.blue, a * (0.3 + 0.7 * w));
          ctx.fillRect(cx, y, cellW, L.attnH);
          if (flash > 0) {
            ctx.fillStyle = rgba(C.bright, flash * a * (0.35 + 0.65 * w));
            ctx.fillRect(cx, y, cellW, L.attnH);
          }
          ctx.fillStyle = rgba(C.bright, 0.5 * a * w);
          ctx.fillRect(cx, y, cellW, 1);
        }
      }
    }

    _drawMoe(L, C, S) {
      if (S.climb <= 0 || S.fade <= 0) return;
      const ctx = this.ctx;
      const xq = this._colMid(L, S.q);
      for (let i = 0; i <= S.li; i++) {
        const cur = i === S.li;
        const my = this._moeY(L, i);
        const yb = my + L.moeH;
        const pick = expertsFor(this.step, i, L.experts);

        if (cur && S.inMoe) {
          for (let k = 0; k < pick.length; k++) {
            const t = clamp01(S.subT * 1.5 - k * 0.2);
            if (t <= 0) continue;
            const xe = this._expX(L, pick[k].e) + L.ew / 2;
            const cx = (xq + xe) * 0.5;
            const ey = my + L.moeH * 0.5;
            ctx.beginPath();
            ctx.moveTo(xq, yb);
            let hx = xq;
            let hy = yb;
            for (let s = 1; s <= 16; s++) {
              const tt = (s / 16) * t;
              const mt = 1 - tt;
              hx = mt * mt * xq + 2 * mt * tt * cx + tt * tt * xe;
              hy = mt * mt * yb + 2 * mt * tt * yb + tt * tt * ey;
              ctx.lineTo(hx, hy);
            }
            drawGlowStroke(ctx, C.amber, 0.85 * S.fade, 1, 3, false);
            drawGlow(ctx, hx, hy, 8, C.bright, 0.85 * S.fade);
            drawDot(ctx, hx, hy, 1.7, C.bright, 0.95 * S.fade, 0);
            if (t >= 1) {
              drawRipple(ctx, xe, ey, 2, 12, C.amber, 0.9 * S.fade, (S.subT - 0.5 - k * 0.13) / 0.5);
              drawDot(ctx, xe, ey, 1.5, C.bright, 0.6 * S.fade, 0);
            }
          }
        }

        const base = cur ? S.fade : 0.32 * S.fade;
        for (let k = 0; k < pick.length; k++) {
          const lit = cur ? (S.inMoe ? clamp01(S.subT * 1.6 - k * 0.2) : 0) : 1;
          if (lit <= 0) continue;
          const x = this._expX(L, pick[k].e);
          const w = 0.4 + 0.6 * pick[k].w;
          drawHaloRect(ctx, x, my, L.ew, L.moeH, C.amber, 0.26 * base * lit, 3);
          ctx.fillStyle = rgba(C.amber, base * lit * w);
          ctx.fillRect(x, my, L.ew, L.moeH);
          ctx.strokeStyle = rgba(C.amber, 0.95 * base * lit);
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, my + 0.5, L.ew - 1, L.moeH - 1);
          if (cur) {
            const u = ((S.p * 4.5 + k * 0.37) % 1) * (L.ew + 26) - 13;
            const sx = clamp(u, 0, Math.max(0, L.ew - 12));
            ctx.fillStyle = rgba(C.bright, 0.3 * base * lit);
            ctx.fillRect(x + sx, my + 1, 12, L.moeH - 2);
          }
        }
      }
    }

    _drawActiveMark(L, C, S) {
      if (S.climb <= 0 || S.climb >= 1) return;
      const y = S.inMoe ? this._moeY(L, S.li) + L.moeH : this._attnY(L, S.li) + L.attnH;
      this.ctx.fillStyle = rgba(C.bright, 0.3);
      this.ctx.fillRect(L.x0, y, L.gridW, 1);
    }

    _drawArcSet(L, C, S, set, alpha, t, live) {
      if (alpha <= 0 || t <= 0) return;
      let count = 0;
      for (let i = 0; i < set.length; i++) {
        if (set[i].c < S.q) count++;
        else break;
      }
      if (!count) return;

      const ctx = this.ctx;
      const y0 = L.arcsY + 3;
      const maxDepth = L.arcsH - 8;
      const xq = this._colMid(L, S.q);

      for (let i = 0; i < count; i++) {
        const a = set[i];
        const xk = this._colMid(L, a.c);
        const depth = maxDepth * (0.26 + 0.74 * (count - i) / count);
        const mx = (xq + xk) * 0.5;
        const my = y0 + depth * 2;

        ctx.beginPath();
        ctx.moveTo(xq, y0);
        for (let s = 1; s <= 18; s++) {
          const u = (s / 18) * t;
          const mt = 1 - u;
          ctx.lineTo(
            mt * mt * xq + 2 * mt * u * mx + u * u * xk,
            mt * mt * y0 + 2 * mt * u * my + u * u * y0
          );
        }
        drawGlowStroke(ctx, C.blue, alpha * (0.3 + 0.55 * a.w), 1, 2.5, false);

        if (live) {
          const u = (S.subT * 1.4 + i * 0.21) % 1;
          if (u <= t) {
            const mt = 1 - u;
            drawDot(ctx,
              mt * mt * xq + 2 * mt * u * mx + u * u * xk,
              mt * mt * y0 + 2 * mt * u * my + u * u * y0,
              1.3, C.bright, 0.85 * alpha, 2.5);
          }
        }
        if (t < 1) {
          const mt = 1 - t;
          const px = mt * mt * xq + 2 * mt * t * mx + t * t * xk;
          const py = mt * mt * y0 + 2 * mt * t * my + t * t * y0;
          drawGlow(ctx, px, py, 8, C.bright, 0.85 * alpha);
          drawDot(ctx, px, py, 1.6, C.bright, 0.95 * alpha, 0);
        }
      }
    }

    _drawArcs(L, C, S) {
      if (S.climb <= 0 || S.fade <= 0) return;
      if (S.li > 0) {
        const prev = attentionFor(this.step, S.li - 1, S.q, L.cols);
        this._drawArcSet(L, C, S, prev, (S.inMoe ? 0.28 : 0.28 * (1 - S.subT)) * S.fade, 1, false);
      }
      const cur = attentionFor(this.step, S.li, S.q, L.cols);
      this._drawArcSet(L, C, S, cur, S.fade, S.inMoe ? 1 : clamp01(S.subT), true);
    }

    _drawTokens(L, C, S) {
      const ctx = this.ctx;
      const cy = L.tokY + L.tokH / 2;
      const shift = S.sliding ? ease(S.slide) * L.cw : 0;
      const lit = this._lit;
      lit.fill(0);
      const reading = S.climb > 0 && S.fade > 0;
      if (reading) {
        const set = attentionFor(this.step, S.li, S.q, L.cols);
        for (let k = 0; k < set.length; k++) lit[set[k].c] = 1;
      }

      for (let c = 0; c < S.next; c++) {
        const x = this._colMid(L, c) - shift;
        const a = c === 0 && S.sliding ? 1 - ease(S.slide) : 1;
        if (a <= 0) continue;
        if (c === S.q) {
          const breathe = 5.2 + 0.9 * Math.sin(S.p * Math.PI * 4);
          drawGlow(ctx, x, cy, 13, C.bright, 0.6 * a);
          drawDot(ctx, x, cy, 2.6, C.bright, a, 0);
          ctx.strokeStyle = rgba(C.bright, 0.85 * a);
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(x, cy, breathe, 0, TAU); ctx.stroke();
        } else if (reading && lit[c]) {
          drawDot(ctx, x, cy, 2.3, C.blue, 0.95 * a * S.fade, 3);
        } else {
          drawDot(ctx, x, cy, 1.8, C.dim, 0.55 * a, 0);
        }
      }
    }

    _drawOut(L, C, S) {
      if (S.emit <= 0) return;
      const ctx = this.ctx;
      const xq = this._colMid(L, S.q);
      const xt = this._colMid(L, S.next);
      const yOut = L.outY + L.outH / 2;
      const yTok = L.tokY + L.tokH / 2;
      const shift = S.sliding ? ease(S.slide) * L.cw : 0;
      const c2y = yOut + (yTok - yOut) * 0.45;

      drawRipple(ctx, xq, yOut, 4, 20, C.green, 0.9, S.emit);

      const t = ease(S.ret);
      if (S.ret > 0 && S.slide < 1) {
        ctx.beginPath();
        ctx.moveTo(xq, yOut);
        for (let s = 1; s <= 24; s++) {
          const u = (s / 24) * t;
          const mt = 1 - u;
          const a = mt * mt * mt, b = 3 * mt * mt * u, c = 3 * mt * u * u, d = u * u * u;
          ctx.lineTo(a * xq + (b + c + d) * xt, (a + b) * yOut + c * c2y + d * yTok);
        }
        drawGlowStroke(ctx, C.green, 0.45 * (1 - S.slide), 1, 3, false);
      }

      let px = xq, py = yOut;
      if (S.ret >= 1) {
        px = xt - shift; py = yTok;
      } else if (S.ret > 0) {
        const mt = 1 - t;
        const a = mt * mt * mt, b = 3 * mt * mt * t, c = 3 * mt * t * t, d = t * t * t;
        px = a * xq + (b + c + d) * xt;
        py = (a + b) * yOut + c * c2y + d * yTok;
        for (let i = 1; i <= 3; i++) {
          const u = Math.max(0, t - i * 0.035);
          const mu = 1 - u;
          const a1 = mu * mu * mu, b1 = 3 * mu * mu * u, c1 = 3 * mu * u * u, d1 = u * u * u;
          drawDot(ctx, a1 * xq + (b1 + c1 + d1) * xt, (a1 + b1) * yOut + c1 * c2y + d1 * yTok,
            2.2 - i * 0.4, C.green, 0.5 - i * 0.12, 0);
        }
      }
      if (S.ret >= 1) drawRipple(ctx, px, py, 5, 16, C.green, 0.9, S.slide);

      const grow = clamp01(S.emit * 1.3);
      drawGlow(ctx, px, py, 12, C.green, 0.7 * grow);
      drawDot(ctx, px, py, 2.6 * grow, C.green, 0.95, 0);
      ctx.strokeStyle = rgba(C.green, 0.8);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(px, py, 5.2 * grow, 0, TAU); ctx.stroke();
    }

    _drawHover(L, C, S) {
      const c = this.hover;
      if (c < 0 || c >= S.next) return;
      const ctx = this.ctx;
      ctx.fillStyle = rgba(C.bright, 0.05);
      ctx.fillRect(L.x0 + c * L.cw, L.bandsTop, L.cw - 1, L.tokY + L.tokH - L.bandsTop);
      ctx.fillStyle = rgba(C.bright, 0.9);
      ctx.beginPath();
      ctx.arc(this._colMid(L, c), L.tokY + L.tokH / 2, 2.4, 0, TAU);
      ctx.fill();
    }

    _colAt(e) {
      const L = this._layout;
      if (!L) return -1;
      const r = this.canvas.getBoundingClientRect();
      if (!r.width || !r.height) return -1;
      const x = (e.clientX - r.left) * (L.W / r.width);
      const y = (e.clientY - r.top) * (L.H / r.height);
      if (y < L.tokY - 8 || y > L.tokY + L.tokH + 8) return -1;
      if (x < L.x0 || x > L.right) return -1;
      return clampInt(Math.floor((x - L.x0) / L.cw), 0, L.cols - 2);
    }
  }

  /* ================================================================== *
   * LossViz — training loss descent visualiser
   * ================================================================== */

  const LOSS_DRAW_MS = 4600;
  const LOSS_HOLD_MS = 1500;
  const LOSS_FADE_MS = 520;
  const LOSS_TOTAL_MS = LOSS_DRAW_MS + LOSS_HOLD_MS + LOSS_FADE_MS;
  const POINTS = 180;
  const DROPS = [0.40, 0.70];

  function baseLoss(s) {
    return 0.07
      + 0.60 * Math.exp(-s / 0.09)
      + 0.17 * (s >= DROPS[0] ? Math.exp(-(s - DROPS[0]) / 0.05) : 1)
      + 0.08 * (s >= DROPS[1] ? Math.exp(-(s - DROPS[1]) / 0.05) : 1);
  }

  const SERIES = (function build() {
    const rnd = mulberry32(20261205);
    const raw = new Array(POINTS);
    const smooth = new Array(POINTS);
    const val = new Array(POINTS);
    let ema = baseLoss(0);
    let vema = baseLoss(0) * 1.06 + 0.012;
    for (let i = 0; i < POINTS; i++) {
      const s = i / (POINTS - 1);
      const b = baseLoss(s);
      const r = b * (1 + 0.16 * (rnd() - 0.5) * 2 * (0.35 + b));
      raw[i] = r;
      ema += 0.22 * (r - ema);
      smooth[i] = ema;
      const vb = baseLoss(Math.max(0, s - 0.02)) * 1.06 + 0.012;
      vema += 0.3 * (vb * (1 + 0.05 * (rnd() - 0.5) * 2) - vema);
      val[i] = vema;
    }
    return { raw, smooth, val };
  })();

  let Y_MAX = 1;
  for (let i = 0; i < POINTS; i++) if (SERIES.raw[i] > Y_MAX) Y_MAX = SERIES.raw[i];
  Y_MAX *= 1.06;

  const LOSS_INSTANCES = new WeakMap();

  class Loss extends VizBase {
    constructor(container, opts) {
      super(container, opts || {}, LOSS_INSTANCES);
      this.hover = -1;
      this._t0 = 0;
      this._t = 0;
      this._bgCanvas = null;
      this._areaGrad = null;
      this._xs = new Float32Array(POINTS);
      this._ysRaw = new Float32Array(POINTS);
      this._ysSmooth = new Float32Array(POINTS);
      this._ysVal = new Float32Array(POINTS);

      this._buildDom();
      this._bind();
      this.redraw();
    }

    _buildDom() {
      const root = document.createElement('div');
      root.className = 'lv';

      const canvas = document.createElement('canvas');
      canvas.className = 'lv-canvas';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label',
        'Animated training loss: a noisy raw trace and a smoothed curve fall from left to '
        + 'right, with a validation curve trailing just above and two schedule drops.');
      root.appendChild(canvas);

      this.container.appendChild(root);
      this.root = root;
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
    }

    _bind() {
      this._onMove = (e) => {
        const f = this._fracAt(e);
        if (f === this.hover) return;
        this.hover = f;
        this.canvas.style.cursor = f >= 0 ? 'crosshair' : 'default';
        this._draw();
      };
      this._onLeave = () => {
        if (this.hover < 0) return;
        this.hover = -1;
        this.canvas.style.cursor = 'default';
        this._draw();
      };
      this.canvas.addEventListener('pointermove', this._onMove);
      this.canvas.addEventListener('pointerleave', this._onLeave);
      this._bindCommon();
    }

    _onLayout(L) {
      const xs = this._xs, yr = this._ysRaw, ys = this._ysSmooth, yv = this._ysVal;
      const scaleX = L.plotW / (POINTS - 1);
      const scaleY = L.plotH / Y_MAX;
      for (let i = 0; i < POINTS; i++) {
        xs[i] = L.x0 + i * scaleX;
        yr[i] = L.bottom - SERIES.raw[i] * scaleY;
        ys[i] = L.bottom - SERIES.smooth[i] * scaleY;
        yv[i] = L.bottom - SERIES.val[i] * scaleY;
      }
    }

    _rebuildStatic() {
      const L = this._layout;
      if (!L || !this.canvas.width || !this.canvas.height) return;
      const C = this._theme;
      const sx = this.canvas.width / L.W;
      const sy = this.canvas.height / L.H;

      // 1. Plain backdrop bed (reused on fade-out with a single drawImage)
      const bg = makeLayer(this.canvas.width, this.canvas.height);
      const bctx = bg.getContext('2d');
      bctx.setTransform(sx, 0, 0, sy, 0, 0);
      drawBackdrop(bctx, L.W, L.H, C);
      this._bgCanvas = bg;

      // 2. Full static layer: backdrop + axes + grid + ticks + legend + corner frame
      const st = makeLayer(this.canvas.width, this.canvas.height);
      const ctx = st.getContext('2d');
      ctx.drawImage(bg, 0, 0);
      ctx.setTransform(sx, 0, 0, sy, 0, 0);

      ctx.fillStyle = rgba(C.line, 0.5);
      for (let i = 1; i <= 3; i++) {
        ctx.fillRect(L.x0, Math.round(L.bottom - (L.plotH * i) / 4), L.plotW, 1);
      }
      ctx.fillStyle = rgba(C['line-hi'], 0.85);
      ctx.fillRect(L.x0, L.top, 1, L.plotH + 1);
      ctx.fillRect(L.x0, L.bottom, L.plotW, 1);
      ctx.fillStyle = rgba(C['line-hi'], 0.6);
      for (let i = 0; i <= 10; i++) {
        ctx.fillRect(Math.round(L.x0 + (L.plotW * i) / 10), L.bottom + 1, 1, i % 5 === 0 ? 5 : 3);
      }
      const faint = rgba(C.faint);
      const dim = rgba(C.dim);
      drawText(ctx, 'loss', L.x0 - 7, L.top + 1, faint, C.font, 'right');
      drawText(ctx, 'steps', L.right, L.bottom + 12, faint, C.font, 'right');

      const lx = L.right - 54;
      const ly = L.top + 4;
      ctx.fillStyle = rgba(C.blue, 0.9);
      ctx.fillRect(lx, ly + 5, 12, 1.5);
      drawText(ctx, 'train', lx + 17, ly, dim, C.font);
      ctx.fillStyle = rgba(C.amber, 0.85);
      ctx.fillRect(lx, ly + 18, 12, 1.5);
      drawText(ctx, 'val', lx + 17, ly + 13, dim, C.font);

      drawFrame(ctx, L.W, L.H, C);
      this._staticCanvas = st;

      // 3. Cached vertical gradient for the area fill under the smoothed curve
      const g = this.ctx.createLinearGradient(0, L.top, 0, L.bottom);
      g.addColorStop(0, rgba(C.blue, 0.3));
      g.addColorStop(1, rgba(C.blue, 0));
      this._areaGrad = g;
    }

    state() {
      const T = this._timeline();
      return {
        progress: T.draw,
        fade: T.fade,
        points: POINTS,
        animating: !!this._raf,
        reducedMotion: this.reducedMotion(),
        mounted: !!this.root
      };
    }

    destroy() {
      if (this.destroyed) return;
      this.canvas.removeEventListener('pointermove', this._onMove);
      this.canvas.removeEventListener('pointerleave', this._onLeave);
      this._bgCanvas = null;
      this._areaGrad = null;
      this._destroyCommon();
    }

    _start() {
      if (this.destroyed || this._visible === false || !this._layout) return;
      if (this.reducedMotion()) {
        this._t = LOSS_DRAW_MS;
        this._draw();
        return;
      }
      if (this._raf) return;
      this._t0 = now() - this._t;
      const step = () => {
        this._raf = 0;
        if (this.destroyed || document.hidden) return;
        const t = now() - this._t0;
        if (t >= LOSS_TOTAL_MS) {
          this._t0 = now();
          this._t = 0;
        } else {
          this._t = t;
        }
        this._draw();
        this._raf = global.requestAnimationFrame(step);
      };
      this._raf = global.requestAnimationFrame(step);
    }

    _layoutFor(W) {
      const padL = 44;
      const padR = 14;
      const padT = 16;
      const padB = 30;
      const H = heightFor(this.container, this.full, W);
      const x0 = padL;
      const right = W - padR;
      const top = padT;
      const bottom = H - padB;
      return {
        W, H, x0, right, top, bottom,
        plotW: Math.max(40, right - x0),
        plotH: Math.max(40, bottom - top)
      };
    }

    _timeline() {
      const t = this._t;
      const u = clamp01(t / LOSS_DRAW_MS);
      return {
        u,
        draw: 1 - Math.pow(1 - u, 1.35),
        fade: clamp01((t - LOSS_DRAW_MS - LOSS_HOLD_MS) / LOSS_FADE_MS),
        live: t < LOSS_DRAW_MS
      };
    }

    _draw() {
      const ctx = this.ctx;
      const L = this._layout;
      if (!ctx || !L || !this._staticCanvas) return;
      const C = this._theme;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this._staticCanvas, 0, 0);
      ctx.setTransform(this.canvas.width / L.W, 0, 0, this.canvas.height / L.H, 0, 0);

      const T = this._timeline();
      const n = Math.max(0, Math.min(POINTS - 1, Math.round(T.draw * (POINTS - 1))));
      this._drawSeries(L, C, T, n);
      this._drawHead(L, C, T, n);
      this._drawHover(L, C, n);

      if (T.fade > 0 && this._bgCanvas) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = T.fade;
        ctx.drawImage(this._bgCanvas, 0, 0);
        ctx.globalAlpha = 1;
      }
    }

    _drawSeries(L, C, T, n) {
      if (n < 1) return;
      const ctx = this.ctx;
      const xs = this._xs, yr = this._ysRaw, ys = this._ysSmooth, yv = this._ysVal;

      for (let d = 0; d < DROPS.length; d++) {
        const i = Math.round(DROPS[d] * (POINTS - 1));
        if (i > n) continue;
        const x = Math.round(xs[i]) + 0.5;
        const y = ys[i];
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = rgba(C['line-hi'], 0.8);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, L.bottom);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = rgba(C['line-hi'], 0.9);
        ctx.fillRect(x - 2, L.bottom - 1, 5, 1);
        drawRipple(ctx, x, y, 3, 13, C.bright, 0.85, (T.draw - DROPS[d]) / 0.05);
      }

      // area under smoothed curve
      ctx.fillStyle = this._areaGrad;
      ctx.beginPath();
      ctx.moveTo(xs[0], L.bottom);
      for (let i = 0; i <= n; i++) ctx.lineTo(xs[i], ys[i]);
      ctx.lineTo(xs[n], L.bottom);
      ctx.closePath();
      ctx.fill();

      // noisy raw trace
      ctx.beginPath();
      ctx.moveTo(xs[0], yr[0]);
      for (let i = 1; i <= n; i++) ctx.lineTo(xs[i], yr[i]);
      drawGlowStroke(ctx, C.blue, 0.3, 1, 0, true);

      // validation curve
      ctx.beginPath();
      ctx.moveTo(xs[0], yv[0]);
      for (let i = 1; i <= n; i++) ctx.lineTo(xs[i], yv[i]);
      drawGlowStroke(ctx, C.amber, 0.75, 1, 2, true);

      // smoothed training curve
      ctx.beginPath();
      ctx.moveTo(xs[0], ys[0]);
      for (let i = 1; i <= n; i++) ctx.lineTo(xs[i], ys[i]);
      drawGlowStroke(ctx, C.blue, 0.95, 1.4, 3.5, true);
    }

    _drawHead(L, C, T, n) {
      const ctx = this.ctx;
      const x = this._xs[n];
      const y = this._ysSmooth[n];

      ctx.fillStyle = rgba(C['line-hi'], 0.5);
      ctx.fillRect(L.x0, L.bottom + 8, L.plotW, 1);
      ctx.fillStyle = rgba(C.blue, 0.95);
      ctx.fillRect(L.x0, L.bottom + 7, Math.max(1, x - L.x0), 3);

      ctx.fillStyle = rgba(C.bright, 0.26);
      ctx.fillRect(Math.round(x), y, 1, L.bottom - y);

      if (T.live) {
        for (let i = 0; i < 5; i++) {
          const age = (T.u * 8 + i * 0.2) % 1;
          drawDot(ctx, x - age * (6 + i * 3), y + age * (10 + i * 4),
            1.3 * (1 - age * 0.6), C.bright, 0.75 * (1 - age), 2);
        }
      }

      const pulse = T.live ? 1 : 1 + 0.12 * Math.sin(this._t / 180);
      drawGlow(ctx, x, y, 13 * pulse, C.bright, 0.85);
      drawDot(ctx, x, y, 2.5, C.bright, 1, 0);
      ctx.strokeStyle = rgba(C.bright, 0.8);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, 5.4 * pulse, 0, TAU);
      ctx.stroke();
    }

    _drawHover(L, C, n) {
      const h = this.hover;
      if (h < 0) return;
      const ctx = this.ctx;
      const i = Math.min(n, Math.round(h * (POINTS - 1)));
      const x = Math.round(this._xs[i]) + 0.5;
      ctx.fillStyle = rgba(C.bright, 0.22);
      ctx.fillRect(x, L.top, 1, L.plotH);
      drawDot(ctx, x, this._ysVal[i], 2, C.amber, 0.95, 3);
      drawDot(ctx, x, this._ysSmooth[i], 2.2, C.blue, 1, 3);
    }

    _fracAt(e) {
      const L = this._layout;
      if (!L) return -1;
      const r = this.canvas.getBoundingClientRect();
      if (!r.width || !r.height) return -1;
      const x = (e.clientX - r.left) * (L.W / r.width);
      const y = (e.clientY - r.top) * (L.H / r.height);
      if (y < L.top - 6 || y > L.bottom + 10) return -1;
      if (x < L.x0 || x > L.right) return -1;
      return clamp01((x - L.x0) / L.plotW);
    }
  }

  /* ------------------------------------------------------------------ *
   * public surface
   * ------------------------------------------------------------------ */

  global.ArchViz = {
    mount(container, opts) {
      if (!container || container.nodeType !== 1) {
        throw new Error('ArchViz.mount: a DOM element is required');
      }
      const existing = ARCH_INSTANCES.get(container);
      if (existing && !existing.destroyed) return existing;
      const inst = new Arch(container, opts || {});
      ARCH_INSTANCES.set(container, inst);
      return inst;
    },
    _patterns: { attentionFor, expertsFor, mulberry32 }
  };

  global.LossViz = {
    mount(container, opts) {
      if (!container || container.nodeType !== 1) {
        throw new Error('LossViz.mount: a DOM element is required');
      }
      const existing = LOSS_INSTANCES.get(container);
      if (existing && !existing.destroyed) return existing;
      const inst = new Loss(container, opts || {});
      LOSS_INSTANCES.set(container, inst);
      return inst;
    },
    _series: SERIES
  };
})(typeof window !== 'undefined' ? window : globalThis);
