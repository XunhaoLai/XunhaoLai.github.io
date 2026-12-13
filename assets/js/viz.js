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
    amber: '#e3b341',
    red: '#ff7b72',
    purple: '#d2a8ff'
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
        if (this.destroyed || !this._visible || !this.root.clientWidth) return;
        this._theme = readTheme(false);
        this._rebuildStatic();
        this._invalidate();
        this._draw();
      };
      document.addEventListener('xh:theme', this._onTheme);

      this._onVisibility = () => {
        if (document.hidden) this._stop();
        else if (this._visible) {
          if (this._theme.v !== readTheme(false).v) this.redraw();
          else this._start();
        }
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
            if (this._visible) {
              if (this._theme.v !== readTheme(false).v) this.redraw();
              else this._start();
            } else {
              this._stop();
            }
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

    pause() {
      this._stop();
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
        if (this.destroyed || document.hidden || !this._visible) return;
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
        if (this.destroyed || document.hidden || !this._visible) return;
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

  /* ================================================================== *
   * PaperViz — interactive article diagrams (MSA2, FlexPrefill, RLA,
   * MiniMax-M4, Ring-SWA) built on VizBase with pause controls & theme sync.
   * ================================================================== */

  const PAPER_INSTANCES = new WeakMap();

  function drawRoundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawBox(ctx, x, y, w, h, fill, stroke, radius, dash) {
    drawRoundRect(ctx, x, y, w, h, radius || 3);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) {
      if (dash) ctx.setLineDash(dash);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (dash) ctx.setLineDash([]);
    }
  }

  function drawArrowHead(ctx, x, y, angle, size, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - size * Math.cos(angle - 0.45), y - size * Math.sin(angle - 0.45));
    ctx.lineTo(x - size * Math.cos(angle + 0.45), y - size * Math.sin(angle + 0.45));
    ctx.closePath();
    ctx.fill();
  }

  function drawMidText(ctx, s, x, y, color, font, align) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s, x, y);
  }

  // Deterministic FlexPrefill attention score maps (16x16 causal block grid)
  const FP_N = 16;
  const FP_SCORES = (function buildFp() {
    const rnd = mulberry32(20250228);
    const vs = [];
    const bs = [];
    for (let r = 0; r < FP_N; r++) {
      const rv = new Float32Array(FP_N);
      const rb = new Float32Array(FP_N);
      for (let c = 0; c <= r; c++) {
        const d = r - c;
        let sv = 0.04 + rnd() * 0.04;
        if (c === 0) sv += 0.56;                         // attention sink col
        if (d <= 1) sv += 0.62;                          // local diagonal
        if (c === 3 || c === 7) sv += 0.28 + rnd() * 0.1; // vertical columns
        if (d === 5 || d === 9) sv += 0.30 + rnd() * 0.08; // slash diagonals
        rv[c] = sv;

        let sb = 0.04 + rnd() * 0.05;
        if (c === 0) sb += 0.35;
        if (d === 0) sb += 0.52;
        const cluster = ((r * 7 + c * 11) % 13 === 0) || ((r * 3 + c * 5) % 17 === 0);
        if (cluster) sb += 0.44 + rnd() * 0.25;          // query-specific scattered blocks
        rb[c] = sb;
      }
      // normalize causal row sums to 1
      let sumV = 0, sumB = 0;
      for (let c = 0; c <= r; c++) { sumV += rv[c]; sumB += rb[c]; }
      for (let c = 0; c <= r; c++) { rv[c] /= sumV; rb[c] /= sumB; }
      vs.push(rv);
      bs.push(rb);
    }
    return { vs, bs };
  })();

  const fpRowCache = new Map();

  function fpSelectedRows(mode, gamma) {
    const key = mode + ':' + gamma;
    const hit = fpRowCache.get(key);
    if (hit) return hit;
    const scores = mode === 'vs' ? FP_SCORES.vs : FP_SCORES.bs;
    const rows = new Array(FP_N);
    let sel = 0;
    let tot = 0;
    for (let r = 0; r < FP_N; r++) {
      const idx = [];
      for (let c = 0; c <= r; c++) idx.push(c);
      idx.sort((a, b) => scores[r][b] - scores[r][a]);
      const mask = new Uint8Array(FP_N);
      let acc = 0;
      let count = 0;
      for (let i = 0; i < idx.length; i++) {
        const c = idx[i];
        mask[c] = 1;
        count++;
        acc += scores[r][c];
        if (acc >= gamma && count >= Math.min(r + 1, 2)) break;
      }
      rows[r] = { mask, count };
      sel += count;
      tot += r + 1;
    }
    const entry = { rows, sel, tot };
    fpRowCache.set(key, entry);
    return entry;
  }

  class PaperDiag extends VizBase {
    constructor(container, opts) {
      super(container, opts || {}, PAPER_INSTANCES);
      this.kind = opts.kind || 'msa2-explorer';
      this.panel = opts.panel || container.closest('.viz-card') || container.parentElement;
      this.mode = opts.mode || this._defaultMode();
      this.param = opts.param !== undefined ? opts.param
        : (this.kind === 'flexprefill-sim' ? 0.90
        : (this.kind === 'msa2-explorer' ? 'msa2'
        : (this.kind === 'treemsa-lab' || this.kind === 'mgraph-lab' ? 'opt' : -1)));
      this.paused = false;
      this.hoverRow = -1;
      this._t0 = 0;
      this._t = 0;
      this._fpKey = '';
      this._foot = this.panel ? this.panel.querySelector('.viz-foot') : null;
      this._pauseBtn = this.panel ? this.panel.querySelector('[data-viz-pause]') : null;

      this._buildDom();
      this._bindControls();
      this._bind();
      this._syncFoot();
      this._syncPauseBtn();
      this.redraw();
    }

    _defaultMode() {
      if (this.kind === 'msa2-explorer') return 'main';
      if (this.kind === 'mflashkv-io') return 'mflashkv';
      if (this.kind === 'flexprefill-sim') return 'vs';
      if (this.kind === 'rla-sim') return 'rla';
      if (this.kind === 'm4-system') return 'serving';
      if (this.kind === 'ring-swa') return 'swa';
      if (this.kind === 'treemsa-lab') return 'packing';
      if (this.kind === 'mgraph-lab') return 'compile';
      return 'default';
    }

    _ariaLabel() {
      switch (this.kind) {
        case 'msa2-explorer':
          return 'Interactive MSA2 five-component architecture lab covering Shared-KV MQA Main Branch, Exp-Free Multi-Head Indexer, 4x Softmax Pool Compression, 2-Layer Lookahead, and MagiSparse Context Parallelism.';
        case 'mflashkv-io':
          return 'Interactive MFlashKV asynchronous GPU-driven RDMA-NVMe timeline comparing 2-stage split issue/finish SSD access against speculative prefetching with critical-path fix-up reads.';
        case 'flexprefill-sim':
          return 'Interactive FlexPrefill sparse attention matrix illustrating query-aware Vertical-Slash and Block-Sparse head patterns under cumulative attention thresholds.';
        case 'rla-sim':
          return 'Interactive Residual Linear Attention diagram contrasting single-token linear attention correction against RLA auxiliary residual-fitting state dynamics.';
        case 'm4-system':
          return 'Interactive MiniMax-M4 architecture flow toggling between MSA2 plus MFlashKV SSD-offloaded serving and Scale-Out to MOPD Scale-In reinforcement learning.';
        case 'ring-swa':
          return 'Interactive Ring Sliding Window Attention simulator animating four context-parallel GPU ranks exchanging KV shards over a causal sliding-window mask.';
        case 'treemsa-lab':
          return 'Interactive Tree-MSA system lab illustrating heavy-first capacity-aware prefix-tree packing, scan-balanced hierarchical context parallelism, and precompiled packed-mask indexer execution.';
        case 'mgraph-lab':
          return 'Interactive MGraph dependency lab illustrating compile-first replica pattern reuse, collective-barrier fault backtracking, and gap-preserving simulation replay.';
        default:
          return 'Interactive technical diagram.';
      }
    }

    _invalidate() {
      this._fpKey = '';
    }

    _needsAnim() {
      if (this.kind === 'ring-swa' && this.param >= 0) return false;
      if (this.kind === 'flexprefill-sim' && this.hoverRow >= 0) return false;
      return true;
    }

    _buildDom() {
      const root = document.createElement('div');
      root.className = 'pv';
      const canvas = document.createElement('canvas');
      canvas.className = 'pv-canvas';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', this._ariaLabel());
      root.appendChild(canvas);
      this.container.appendChild(root);
      this.root = root;
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
    }

    _bindControls() {
      if (!this.panel) return;
      this._onPanelClick = (e) => {
        const modeBtn = e.target.closest('button[data-viz-mode]');
        if (modeBtn) {
          this.mode = modeBtn.dataset.vizMode;
          this.panel.querySelectorAll('button[data-viz-mode]').forEach((b) => {
            b.setAttribute('aria-pressed', String(b === modeBtn));
          });
          this._invalidate();
          this._syncFoot();
          this._draw();
          return;
        }
        const paramBtn = e.target.closest('button[data-viz-param]');
        if (paramBtn) {
          const rawP = paramBtn.dataset.vizParam;
          this.param = (rawP !== '' && !isNaN(Number(rawP))) ? Number(rawP) : rawP;
          this.panel.querySelectorAll('button[data-viz-param]').forEach((b) => {
            b.setAttribute('aria-pressed', String(b === paramBtn));
          });
          this._invalidate();
          this._syncFoot();
          if (this._needsAnim()) this._start();
          else this._stop();
          this._draw();
          return;
        }
        const pauseBtn = e.target.closest('button[data-viz-pause]');
        if (pauseBtn) {
          this.paused = !this.paused;
          this._syncPauseBtn();
          if (this.paused) this._stop();
          else this._start();
          this._draw();
        }
      };
      this.panel.addEventListener('click', this._onPanelClick);
    }

    _syncPauseBtn() {
      if (!this._pauseBtn) return;
      const zh = document.documentElement.getAttribute('data-lang') === 'zh';
      if (zh) {
        this._pauseBtn.textContent = this.paused ? '播放' : '暂停';
        this._pauseBtn.setAttribute('aria-label', this.paused ? '播放动画' : '暂停动画');
      } else {
        this._pauseBtn.textContent = this.paused ? 'play' : 'pause';
        this._pauseBtn.setAttribute('aria-label', this.paused ? 'Play animation' : 'Pause animation');
      }
    }

    _bind() {
      if (this.kind === 'flexprefill-sim') {
        this._onMove = (e) => {
          const r = this._fpRowAt(e);
          if (r === this.hoverRow) return;
          this.hoverRow = r;
          this.canvas.style.cursor = r >= 0 ? 'pointer' : 'default';
          this._invalidate();
          if (r >= 0) this._stop();
          else this._start();
          this._syncFoot();
          this._draw();
        };
        this._onLeave = () => {
          if (this.hoverRow < 0) return;
          this.hoverRow = -1;
          this.canvas.style.cursor = 'default';
          this._invalidate();
          this._syncFoot();
          this._draw();
          this._start();
        };
        this.canvas.addEventListener('pointermove', this._onMove);
        this.canvas.addEventListener('pointerleave', this._onLeave);
      }
      this._onLang = () => {
        this._syncFoot();
        this._syncPauseBtn();
      };
      document.addEventListener('xh:lang', this._onLang);
      this._bindCommon();
    }

    destroy() {
      if (this.destroyed) return;
      if (this.panel && this._onPanelClick) this.panel.removeEventListener('click', this._onPanelClick);
      if (this._onMove) this.canvas.removeEventListener('pointermove', this._onMove);
      if (this._onLeave) this.canvas.removeEventListener('pointerleave', this._onLeave);
      if (this._onLang) document.removeEventListener('xh:lang', this._onLang);
      this._destroyCommon();
    }

    _onLayout() {}

    _layoutFor(W) {
      const compact = W < 540;
      let H = 268;
      if (this.kind === 'msa2-explorer') H = compact ? 378 : 268;
      else if (this.kind === 'mflashkv-io') H = compact ? 256 : 262;
      else if (this.kind === 'flexprefill-sim') H = compact ? 290 : 272;
      else if (this.kind === 'rla-sim') H = compact ? 276 : 264;
      else if (this.kind === 'm4-system') H = compact ? 268 : 252;
      else if (this.kind === 'ring-swa') H = compact ? 286 : 262;
      else if (this.kind === 'treemsa-lab') H = compact ? 360 : 268;
      else if (this.kind === 'mgraph-lab') H = compact ? 360 : 272;
      return { W, H, compact };
    }

    _rebuildStatic() {
      const L = this._layout;
      if (!L || !this.canvas.width || !this.canvas.height) return;
      const C = this._theme;
      const st = makeLayer(this.canvas.width, this.canvas.height);
      const ctx = st.getContext('2d');
      ctx.setTransform(this.canvas.width / L.W, 0, 0, this.canvas.height / L.H, 0, 0);
      drawBackdrop(ctx, L.W, L.H, C);
      drawFrame(ctx, L.W, L.H, C);
      this._staticCanvas = st;
    }

    _start() {
      if (this.destroyed || this.paused || this._visible === false || !this._layout || !this._needsAnim()) return;
      if (this.reducedMotion()) {
        this._t = 2400;
        this._draw();
        return;
      }
      if (this._raf) return;
      this._t0 = now() - this._t;
      const step = () => {
        this._raf = 0;
        if (this.destroyed || this.paused || document.hidden || !this._visible || !this._needsAnim()) return;
        this._t = (now() - this._t0) % 60000;
        if (this.kind === 'flexprefill-sim') {
          const row = Math.floor(((this._t % 6400) / 6400) * FP_N);
          const fk = this.mode + ':' + this.param + ':' + row;
          if (fk !== this._fpKey) {
            this._fpKey = fk;
            this._draw();
          }
        } else {
          this._draw();
        }
        this._raf = global.requestAnimationFrame(step);
      };
      this._raf = global.requestAnimationFrame(step);
    }

    _syncFoot() {
      if (!this._foot) return;
      const zh = document.documentElement.getAttribute('data-lang') === 'zh';
      if (this.kind === 'msa2-explorer') {
        const isMsa2 = this.param !== 'base';
        if (this.mode === 'main') {
          this._foot.innerHTML = zh
            ? (isMsa2
              ? '<span>主分支：<b class="tag-ok">Shared-KV MQA (Hq=128, Hkv=1, dh=256)</b></span>'
                + '<span>Value：<b>192 维免旋转共享</b></span>'
                + '<span>块粒度：<b>16 tok = 4 KB FP8 = 1 个 SSD 页（KV 降 4×）</b></span>'
              : '<span>基线：<b class="tag-warn">MSA v1 GQA（K/V 分离存储）</b></span>'
                + '<span>块粒度：<b>128 tok / 组</b></span>'
                + '<span>瓶颈：<b>查询复用率 G 受限 · 2× KV 读流量</b></span>')
            : (isMsa2
              ? '<span>main: <b class="tag-ok">Shared-KV MQA (Hq=128, Hkv=1, dh=256)</b></span>'
                + '<span>value: <b>192-d rotary-free</b></span>'
                + '<span>unit: <b>16 tok = 4 KB FP8 = 1 SSD page (4× less KV)</b></span>'
              : '<span>baseline: <b class="tag-warn">MSA v1 GQA (separate K/V)</b></span>'
                + '<span>block: <b>128 tok / group</b></span>'
                + '<span>bottleneck: <b>lower query reuse G · 2× KV reads</b></span>');
        } else if (this.mode === 'indexer') {
          this._foot.innerHTML = zh
            ? (isMsa2
              ? '<span>索引器：<b class="tag-ok">16 头 · 无指数 Max-Max</b></span>'
                + '<span>跨头校准：<b>共享 L̄（ℒ_distill + ℒ_head）</b></span>'
                + '<span>SFU 开销：<b>推理零 exp()</b></span>'
              : '<span>基线：<b class="tag-err">独立单头 L_h（无 ℒ_head）</b></span>'
                + '<span>问题：<b>头偏置 +c_h 翻转原始 Max-Max 胜者</b></span>'
                + '<span>后果：<b>块排序偏离真实 Softmax</b></span>')
            : (isMsa2
              ? '<span>indexer: <b class="tag-ok">16 heads · exp-free Max-Max</b></span>'
                + '<span>alignment: <b>shared L̄ (ℒ_distill + ℒ_head)</b></span>'
                + '<span>SFU cost: <b>0 exp() at inference</b></span>'
              : '<span>baseline: <b class="tag-err">per-head L_h (no ℒ_head)</b></span>'
                + '<span>failure: <b>head bias +c_h flips raw Max-Max winner</b></span>'
                + '<span>effect: <b>ranking diverges from softmax</b></span>');
        } else if (this.mode === 'compress') {
          this._foot.innerHTML = zh
            ? (isMsa2
              ? '<span>压缩方式：<b class="tag-ok">4× Softmax Pool（可学习探针 q̂）</b></span>'
                + '<span>1M 预填充：<b>索引 FLOPs 与显存同步降 4×</b></span>'
                + '<span>RULER-24K MK：<b>99.2%（基线 98.6%）</b></span>'
              : '<span>基线：<b class="tag-err">4× 均匀 AvgPool</b></span>'
                + '<span>问题：<b>0.25 等权平均稀释显著目标键</b></span>'
                + '<span>RULER-32K MK：<b>召回率 81.8% → 28.2%</b></span>')
            : (isMsa2
              ? '<span>compression: <b class="tag-ok">4× Softmax Pool (probe q̂)</b></span>'
                + '<span>1M prefill: <b>4× less index FLOPs &amp; HBM</b></span>'
                + '<span>RULER-24K MK: <b>99.2% (vs 98.6% baseline)</b></span>'
              : '<span>baseline: <b class="tag-err">4× Uniform AvgPool</b></span>'
                + '<span>failure: <b>0.25 equal weights dilute salient key</b></span>'
                + '<span>RULER-32K MK: <b>drops 81.8% → 28.2%</b></span>');
        } else if (this.mode === 'lookahead') {
          this._foot.innerHTML = zh
            ? (isMsa2
              ? '<span>暴露停顿：<b class="tag-ok">0 ms 暴露延迟</b></span>'
                + '<span>输入来源：<b>梯度截断 MoE 前状态 X′_(n−2)</b></span>'
                + '<span>掩盖窗口：<b>索引 ∥ MoE_(n−2) · KV 预取 ∥ Layer_(n−1)</b></span>'
              : '<span>暴露停顿：<b class="tag-err">索引与 KV 拉取直接阻塞关键路径</b></span>'
                + '<span>通信重叠：<b>无</b></span>'
                + '<span>后果：<b>Attn n 必须空等 H2D/SSD 完成</b></span>')
            : (isMsa2
              ? '<span>stall: <b class="tag-ok">0 exposed latency</b></span>'
                + '<span>source: <b>detached pre-MoE X′_(n−2)</b></span>'
                + '<span>window: <b>Idx ∥ MoE_(n−2) · KV fetch ∥ Layer_(n−1)</b></span>'
              : '<span>stall: <b class="tag-err">Idx n + KV fetch on critical path</b></span>'
                + '<span>overlap: <b>none</b></span>'
                + '<span>effect: <b>Attn n blocks until H2D/SSD completes</b></span>');
        } else {
          this._foot.innerHTML = zh
            ? (isMsa2
              ? '<span>负载均衡：<b class="tag-ok">零填充 · fragment_indices 共享前缀复用</b></span>'
                + '<span>裁剪 + 二阶段：<b>总量 −68.7% · 跨节点再降 −77.2%</b></span>'
                + '<span>三阶段单网卡峰值：<b>266.9K → 39.2K（−85.3%）</b></span>'
              : '<span>基线：<b class="tag-err">直传 All-Gather 上下文并行</b></span>'
                + '<span>负载倾斜：<b>前序块网卡单层发送高达 266.9K token</b></span>'
                + '<span>扩展上限：<b>512K 以上无法掩盖通信延迟</b></span>')
            : (isMsa2
              ? '<span>balance: <b class="tag-ok">zero padding · fragment_indices prefix reuse</b></span>'
                + '<span>clip + 2-stage: <b>−68.7% vol · −77.2% inter-node</b></span>'
                + '<span>3-stage NIC max: <b>266.9K → 39.2K (−85.3%)</b></span>'
              : '<span>baseline: <b class="tag-err">direct all-gather CP</b></span>'
                + '<span>skew: <b>early-chunk NICs send 266.9K tok/layer</b></span>'
                + '<span>limit: <b>cannot overlap beyond 512K</b></span>');
        }
      } else if (this.kind === 'mflashkv-io') {
        if (this.mode === 'mflashkv') {
          this._foot.innerHTML = zh
            ? '<span>读停顿占比：<b class="tag-ok">0.8% @ 1,152 并发会话</b></span>'
              + '<span>≤25ms TPOT：<b>53.8K tok/s（1.39× 全 HBM）</b></span>'
              + '<span>远端存储 CPU：<b>零逐笔开销 · 无常驻 GPU 轮询核</b></span>'
            : '<span>read stall: <b class="tag-ok">0.8% @ 1,152 sessions</b></span>'
              + '<span>≤25ms TPOT: <b>53.8K tok/s (1.39× All-HBM)</b></span>'
              + '<span>remote CPU: <b>0 per-I/O work · no GPU poller</b></span>';
        } else {
          this._foot.innerHTML = zh
            ? '<span>读停顿占比：<b class="tag-err">23.4%（二次精确索引 + 补读阻塞）</b></span>'
              + '<span>推测误判率：<b>中位 12.4–18% · 最差层高达 54%</b></span>'
              + '<span>性能差距：<b>吞吐低 1.5–1.8× · TPOT 高 48–52%</b></span>'
            : '<span>read stall: <b class="tag-err">23.4% (2nd indexer pass + fix-up)</b></span>'
              + '<span>miss rate: <b>12.4–18% median · up to 54% worst layer</b></span>'
              + '<span>gap: <b>1.5–1.8× lower throughput · +48–52% TPOT</b></span>';
        }
      } else if (this.kind === 'flexprefill-sim') {
        const gamma = Number(this.param) || 0.90;
        const { sel, tot } = fpSelectedRows(this.mode, gamma);
        const sp = ((1 - sel / tot) * 100).toFixed(0);
        const jsd = this.mode === 'vs' ? '0.04 < τ (0.10)' : '0.18 ≥ τ (0.10)';
        const pat = this.mode === 'vs' ? 'Vertical-Slash' : 'Block-Sparse';
        this._foot.innerHTML = zh
          ? '<span>模式：<b>' + pat + '</b></span>'
            + '<span>JSD：<b class="' + (this.mode === 'vs' ? 'tag-ok' : 'tag-warn') + '">' + jsd + '</b></span>'
            + '<span>γ = <b>' + gamma.toFixed(2) + '</b></span>'
            + '<span>选中块：<b>' + sel + '/' + tot + ' 块</b>（稀疏度 ' + sp + '%）</span>'
          : '<span>pattern: <b>' + pat + '</b></span>'
            + '<span>JSD: <b class="' + (this.mode === 'vs' ? 'tag-ok' : 'tag-warn') + '">' + jsd + '</b></span>'
            + '<span>γ = <b>' + gamma.toFixed(2) + '</b></span>'
            + '<span>active: <b>' + sel + '/' + tot + ' blocks</b> (' + sp + '% sparse)</span>';
      } else if (this.kind === 'rla-sim') {
        if (this.mode === 'rla') {
          this._foot.innerHTML = zh
            ? '<span>循环状态：<b class="tag-ok">基础状态 S_t + 残差状态 R_t</b></span>'
              + '<span>门控：<b>α（衰减）· β（写入）· γ（残差）</b></span>'
              + '<span>复杂度：<b>O(N) 时间 · O(d²) 状态</b></span>'
            : '<span>states: <b class="tag-ok">base S_t + residual R_t</b></span>'
              + '<span>gates: <b>α (decay) · β (write) · γ (residual)</b></span>'
              + '<span>complexity: <b>O(N) time · O(d²) state</b></span>';
        } else {
          this._foot.innerHTML = zh
            ? '<span>循环状态：<b class="tag-warn">仅单一状态 S_t</b></span>'
              + '<span>更新方式：<b>单步瞬时误差校正</b></span>'
              + '<span>瓶颈：<b>长距联想召回中预测残差持续累积</b></span>'
            : '<span>states: <b class="tag-warn">single state S_t only</b></span>'
              + '<span>correction: <b>single-token update</b></span>'
              + '<span>bottleneck: <b>residual errors accumulate on long recall</b></span>';
        }
      } else if (this.kind === 'm4-system') {
        if (this.mode === 'serving') {
          this._foot.innerHTML = zh
            ? '<span>模型规模：<b>2.74T 总参 / 66B 激活</b></span>'
              + '<span>KV 层级：<b class="tag-ok">MFlashKV 池化 SSD + MSA2 前瞻</b></span>'
              + '<span>昇腾 950DT：<b>1,589 tps/卡 @ 100 tps/用户</b></span>'
            : '<span>model: <b>2.74T total / 66B active</b></span>'
              + '<span>KV tier: <b class="tag-ok">SSD via MFlashKV + MSA2 lookahead</b></span>'
              + '<span>Ascend 950DT: <b>1,589 tps/chip @ 100 tps/user</b></span>';
        } else {
          this._foot.innerHTML = zh
            ? '<span>横向扩展：<b>28 个垂域专精 RL 专家</b></span>'
              + '<span>纵向融合：<b class="tag-ok">MOPD 多教师在策略统一蒸馏</b></span>'
              + '<span>算力扩展：<b>最高 100× RL 算力持续不饱和提升</b></span>'
            : '<span>scale out: <b>28 domain-specialized RL experts</b></span>'
              + '<span>scale in: <b class="tag-ok">MOPD unified consolidation</b></span>'
              + '<span>RL scaling: <b>non-saturating gains up to 100× compute</b></span>';
        }
      } else if (this.kind === 'ring-swa') {
        const rd = this.param >= 0
          ? (zh ? '第 ' + this.param + ' 轮' : 'round r = ' + this.param)
          : (zh ? '自动循环 r = 0..2' : 'auto cycle r = 0..2');
        const modeLbl = this.mode === 'stream'
          ? (zh ? '滑窗 SWA + 第 0 列注意力汇聚' : 'SWA + Col-0 Attention Sink')
          : (zh ? '滑动窗口（W = 1.5M）' : 'Sliding Window (W = 1.5M)');
        this._foot.innerHTML = zh
          ? '<span>模式：<b class="tag-ok">' + modeLbl + '</b></span>'
            + '<span>通信轮次：<b>C = min(⌈W/M⌉, cp−1) = 2</b></span>'
            + '<span>当前状态：<b>' + rd + '</b></span>'
          : '<span>mode: <b class="tag-ok">' + modeLbl + '</b></span>'
            + '<span>comm rounds: <b>C = min(⌈W/M⌉, cp−1) = 2</b></span>'
            + '<span>state: <b>' + rd + '</b></span>';
      } else if (this.kind === 'treemsa-lab') {
        const isOpt = this.param !== 'base';
        if (this.mode === 'packing') {
          this._foot.innerHTML = zh
            ? (isOpt
              ? '<span>分组顺序：<b class="tag-ok">Heavy-First 子树优先</b></span>'
                + '<span>总块数（M=7）：<b>9 块 · 仅复制根祖先 A</b></span>'
                + '<span>上下文管理树复制率：<b>4.3%（14K tok）</b></span>'
              : '<span>基线：<b class="tag-err">插入顺序（Insertion Order）</b></span>'
                + '<span>总块数（M=7）：<b>11 块 · 切裂主干路径</b></span>'
                + '<span>上下文管理树复制率：<b>31.3%（104K tok）</b></span>')
            : (isOpt
              ? '<span>grouping: <b class="tag-ok">Heavy-First DFS</b></span>'
                + '<span>storage (M=7): <b>9 blocks · only root A replicated</b></span>'
                + '<span>context-mgmt replication: <b>4.3% (14K tok)</b></span>'
              : '<span>baseline: <b class="tag-err">Insertion Order</b></span>'
                + '<span>storage (M=7): <b>11 blocks · splits main line</b></span>'
                + '<span>context-mgmt replication: <b>31.3% (104K tok)</b></span>');
        } else if (this.mode === 'cp') {
          this._foot.innerHTML = zh
            ? (isOpt
              ? '<span>负载均衡：<b class="tag-ok">Scan-Balanced W(C)（Max/mean 1.05）</b></span>'
                + '<span>分级通信：<b>跨节点流量 −77%（98K → 12K/卡）</b></span>'
                + '<span>端到端收益：<b>索引耗时 −40% · 纯通信 −45–58%</b></span>'
              : '<span>基线：<b class="tag-err">连续分块 + 节点间直传</b></span>'
                + '<span>负载倾斜：<b>Max/mean 达 1.65（树）/ 1.88（因果）</b></span>'
                + '<span>跨节点冗余：<b>单卡拉取峰值 98K · 重复传输共享祖先</b></span>')
            : (isOpt
              ? '<span>balance: <b class="tag-ok">Scan-Balanced W(C) (1.05 max/mean)</b></span>'
                + '<span>exchange: <b>hierarchical (−77% cross-node · 12K peak)</b></span>'
                + '<span>impact: <b>−40% indexer · −45–58% comm time</b></span>'
              : '<span>baseline: <b class="tag-err">Contiguous Split + Direct Fetch</b></span>'
                + '<span>skew: <b>1.65 max/mean on trees (1.88 causal)</b></span>'
                + '<span>traffic: <b>98K peak/GPU · redundant ancestor pulls</b></span>');
        } else {
          this._foot.innerHTML = zh
            ? (isOpt
              ? '<span>Tile 规划：<b class="tag-ok">Full 无掩码 · Empty 跳过 · Partial 位解包</b></span>'
                + '<span>MSA2 索引器（CP=64）：<b>整体加速 3.09×（重分词 4.41×）</b></span>'
                + '<span>主分支算子：<b>零修改复用现有 MSA / MSA2 稀疏算子</b></span>'
              : '<span>基线：<b class="tag-err">路径展开（Expanded Paths）</b></span>'
                + '<span>冗余计算：<b>每次分支均重复扫描共享前缀 KV</b></span>'
                + '<span>相对性能：<b>1.00× 基线 · 25–83% 训练 token 浪费</b></span>')
            : (isOpt
              ? '<span>planner: <b class="tag-ok">Full unmasked · Empty skip · Partial bit-decode</b></span>'
                + '<span>MSA2 indexer (CP=64): <b>3.09× overall (4.41× re-tok)</b></span>'
                + '<span>sparse attn: <b>zero changes to MSA / MSA2 kernels</b></span>'
              : '<span>baseline: <b class="tag-err">Expanded Paths</b></span>'
                + '<span>overhead: <b>recomputes shared prefixes on every fork</b></span>'
                + '<span>speed: <b>1.00× · 25–83% redundant training tokens</b></span>');
        }
      } else if (this.kind === 'mgraph-lab') {
        const isOpt = this.param !== 'base';
        if (this.mode === 'compile') {
          this._foot.innerHTML = zh
            ? (isOpt
              ? '<span>编译范式：<b class="tag-ok">先静态编译结构 + 对称 Rank 模板复用</b></span>'
                + '<span>100K GPU 规模：<b>276.7M 节点 · 41.8 s 编译 · 仅 7.4 MB</b></span>'
                + '<span>线上采样开销：<b>每 20 步采集 &lt;0.1% 端到端开销</b></span>'
              : '<span>基线：<b class="tag-err">运行时 Trace 推导 + 逐 Rank 存图</b></span>'
                + '<span>存储与稳健性：<b>100K GPU 约 46.4 GB · 丢事件/时钟偏移即断链</b></span>'
                + '<span>全量 Kernel 追踪：<b>高运行时开销难以常驻生产</b></span>')
            : (isOpt
              ? '<span>paradigm: <b class="tag-ok">Compile-First + Replica Pattern Reuse</b></span>'
                + '<span>100K-GPU scale: <b>276.7M nodes · 41.8 s · 7.4 MB</b></span>'
                + '<span>prod overhead: <b>&lt;0.1% end-to-end (every 20 steps)</b></span>'
              : '<span>baseline: <b class="tag-err">Trace-Inferred Per-Rank Graph</b></span>'
                + '<span>footprint &amp; risk: <b>~46.4 GB @ 100K GPUs · brittle to drops/skew</b></span>'
                + '<span>profiling cost: <b>continuous kernel tracing too heavy for prod</b></span>');
        } else if (this.mode === 'diag') {
          this._foot.innerHTML = zh
            ? (isOpt
              ? '<span>回溯剪枝：<b class="tag-ok">跳过汇合等待者 · 670×–7,000× 剪枝至单机</b></span>'
                + '<span>双维证据：<b>Fault A 单卡 Δd ~95% · Fault B 整机 Δg ~75%</b></span>'
                + '<span>诊断时延：<b>5.7–44.0 s · 低至 2.4% 降频稳定排第一</b></span>'
              : '<span>基线：<b class="tag-err">仅按耗时排序（忽略依赖与 Start Gap）</b></span>'
                + '<span>Fault A 误报：<b>混淆根因卡与 101 个等待 Combine 的受害卡</b></span>'
                + '<span>Fault B 漏报：<b>遗漏 39.1% 根因节点 · 错过主机 ECC 中断风暴</b></span>')
            : (isOpt
              ? '<span>backtrack: <b class="tag-ok">Skips barrier waiters · 670×–7,000× pruning</b></span>'
                + '<span>evidence: <b>Fault A GPU Δd (~95%) · Fault B Host Δg (~75%)</b></span>'
                + '<span>latency: <b>5.7–44.0 s · #1 down to 2.4% clock throttling</b></span>'
              : '<span>baseline: <b class="tag-err">Duration-Only Ranking (No Dependencies / Δg)</b></span>'
                + '<span>Fault A error: <b>confuses culprit with 101 waiting victim ranks</b></span>'
                + '<span>Fault B miss: <b>misses 39.1% root causes · blind to ECC host stall</b></span>');
        } else {
          this._foot.innerHTML = zh
            ? (isOpt
              ? '<span>回放机制：<b class="tag-ok">保 Start Gap + 集合通信汇合重算 + 对称 A/B 实验</b></span>'
                + '<span>部署前预测：<b>5/5 方向全中（过滤零收益 Job B）· MAE ~1.9 pp</b></span>'
                + '<span>生产成效：<b>累计提升单卡有效 TFLOPs &gt;15%</b></span>'
              : '<span>基线：<b class="tag-err">忽略集合汇合 / 压缩抹除 Start Gap</b></span>'
                + '<span>无汇合误差：<b>MoE 均衡误判为 −0.83% 变慢 · 拆分高估 4.8×</b></span>'
                + '<span>无 Gap 误差：<b>将主机发射延迟当免费空隙 · 高估 MoE 收益 1.6×</b></span>')
            : (isOpt
              ? '<span>replay: <b class="tag-ok">Gap-Preserving + Rendezvous + Symmetric A/B</b></span>'
                + '<span>accuracy: <b>5/5 direction match (screens Job B) · ~1.9 pp MAE</b></span>'
                + '<span>prod impact: <b>&gt;15% cumulative per-GPU effective TFLOPs</b></span>'
              : '<span>baseline: <b class="tag-err">No Rendezvous / Compact Zero-Gap Replay</b></span>'
                + '<span>no-rendezvous: <b>false −0.83% on MoE · 4.8× error on attn split</b></span>'
                + '<span>no-gap error: <b>erases host launch gaps · 1.6× MoE overestimate</b></span>');
        }
      }
    }

    _fpRowAt(e) {
      const L = this._layout;
      if (!L || !this._fpBox) return -1;
      const r = this.canvas.getBoundingClientRect();
      if (!r.width || !r.height) return -1;
      const x = (e.clientX - r.left) * (L.W / r.width);
      const y = (e.clientY - r.top) * (L.H / r.height);
      const b = this._fpBox;
      if (x < b.x || x > b.x + b.s || y < b.y || y > b.y + b.s) return -1;
      return clampInt(Math.floor((y - b.y) / (b.s / FP_N)), 0, FP_N - 1);
    }

    _draw() {
      const ctx = this.ctx;
      const L = this._layout;
      if (!ctx || !L || !this._staticCanvas) return;
      const C = this._theme;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this._staticCanvas, 0, 0);
      ctx.setTransform(this.canvas.width / L.W, 0, 0, this.canvas.height / L.H, 0, 0);

      if (this.kind === 'msa2-explorer') this._drawMsa2Explorer(ctx, L, C);
      else if (this.kind === 'mflashkv-io') this._drawMflashkv(ctx, L, C);
      else if (this.kind === 'flexprefill-sim') this._drawFlexPrefill(ctx, L, C);
      else if (this.kind === 'rla-sim') this._drawRla(ctx, L, C);
      else if (this.kind === 'm4-system') this._drawM4(ctx, L, C);
      else if (this.kind === 'ring-swa') this._drawRingSwa(ctx, L, C);
      else if (this.kind === 'treemsa-lab') this._drawTreeMsaLab(ctx, L, C);
      else if (this.kind === 'mgraph-lab') this._drawMGraphLab(ctx, L, C);
    }

    /* ── 1. MSA2 Five-Component Architecture Explorer ───────────────── */
    _drawMsa2Explorer(ctx, L, C) {
      const isMsa2 = this.param !== 'base';
      if (this.mode === 'lookahead') {
        this._drawMsa2Lookahead(ctx, L, C, isMsa2);
        return;
      }
      if (this.mode === 'main') {
        this._drawMsa2Main(ctx, L, C, isMsa2);
        return;
      }
      if (this.mode === 'indexer') {
        this._drawMsa2Indexer(ctx, L, C, isMsa2);
        return;
      }
      if (this.mode === 'compress') {
        this._drawMsa2Compress(ctx, L, C, isMsa2);
        return;
      }
      this._drawMsa2MagiSparse(ctx, L, C, isMsa2);
    }

    _drawMsa2Main(ctx, L, C, isMsa2) {
      const W = L.W, H = L.H;
      const fSmall = '400 ' + (L.compact ? 9 : 10.5) + 'px ' + C.mono;
      const fBold = '500 ' + (L.compact ? 9.5 : 11) + 'px ' + C.mono;
      const u = (this._t % 2600) / 2600;
      const pad = L.compact ? 12 : 16;
      const stacked = L.compact;
      const splitX = stacked ? W - pad : Math.round(W * 0.53);
      const lw = stacked ? (W - pad * 2) : (splitX - pad - 10);

      drawText(ctx, isMsa2
        ? (stacked ? 'MSA2 Main: Shared-KV MQA (Hq=128, dh=256)' : 'MSA2 Main: Shared-KV MQA (Hq=128, Hkv=1, dh=256)')
        : (stacked ? 'Baseline: Separate-KV GQA (128-tok blocks)' : 'MSA v1 Baseline: Separate-KV GQA (128-tok blocks)'),
        pad, 13, rgba(isMsa2 ? C.green : C.amber), fBold);

      // Query fan-in to KV block layout (caption placed cleanly ABOVE heads)
      drawText(ctx, isMsa2
        ? '128 Query Heads reuse 1 loaded KV tile'
        : 'Query groups load separate K & V buffers',
        pad, 31, rgba(C.dim), fSmall);

      const qY = 46;
      const qH = stacked ? 26 : 32;
      const nHeads = 8;
      const gap = 3;
      const hw = (lw - gap * (nHeads - 1)) / nHeads;
      for (let i = 0; i < nHeads; i++) {
        const hx = pad + i * (hw + gap);
        const pulse = Math.sin((u * TAU) + i * 0.55) * 0.5 + 0.5;
        drawBox(ctx, hx, qY, hw, qH, rgba(C.blue, 0.14 + pulse * 0.16), rgba(C.blue, 0.72), 3);
        drawMidText(ctx, isMsa2 ? ('q' + (i * 16 + 1)) : ('g' + (i + 1)), hx + hw * 0.5, qY + qH * 0.5, rgba(C.bright), fSmall);
      }

      const kvY = stacked ? 96 : 112;
      const kvH = stacked ? 44 : 52;
      if (isMsa2) {
        const midX = pad + lw * 0.5;
        ctx.strokeStyle = rgba(C.blue, 0.45);
        ctx.lineWidth = 1.1;
        for (let i = 0; i < nHeads; i++) {
          const hx = pad + i * (hw + gap) + hw * 0.5;
          ctx.beginPath();
          ctx.moveTo(hx, qY + qH);
          ctx.bezierCurveTo(hx, qY + qH + 14, midX, kvY - 12, midX, kvY);
          ctx.stroke();
          if (i % 2 === 0) {
            const p = (u + i * 0.12) % 1;
            drawDot(ctx, hx + (midX - hx) * p, (qY + qH) + (kvY - qY - qH) * p, 2.2, C.blue, 0.9, 2.5);
          }
        }
        const ropeW = Math.round(lw * 0.25);
        const valW = lw - ropeW;
        drawBox(ctx, pad, kvY, ropeW - 2, kvH, rgba(C.amber, 0.18), rgba(C.amber, 0.85), 4);
        drawMidText(ctx, 'RoPE', pad + (ropeW - 2) * 0.5, kvY + kvH * 0.36, rgba(C.amber), fBold);
        drawMidText(ctx, '64d K', pad + (ropeW - 2) * 0.5, kvY + kvH * 0.70, rgba(C.dim), fSmall);

        drawBox(ctx, pad + ropeW + 2, kvY, valW - 2, kvH, rgba(C.green, 0.18), rgba(C.green, 0.88), 4);
        drawMidText(ctx, 'Rotary-Free Shared K & V', pad + ropeW + 2 + (valW - 2) * 0.5, kvY + kvH * 0.36, rgba(C.bright), fBold);
        drawMidText(ctx, stacked ? '192d · zero inv-RoPE error' : '192 dims · zero BF16/FP8 inv-RoPE error', pad + ropeW + 2 + (valW - 2) * 0.5, kvY + kvH * 0.70, rgba(C.green), fSmall);

        const ssdY = kvY + kvH + (stacked ? 8 : 14);
        const ssdH = stacked ? 34 : 40;
        drawBox(ctx, pad, ssdY, lw, ssdH, rgba(C.purple, 0.14), rgba(C.purple, 0.78), 4);
        drawMidText(ctx, stacked ? '16 tok × 256 FP8 = 4 KB = 1 SSD Page' : '16 tok × 256 FP8 = 4,096 B = 1 NVMe SSD Page', pad + lw * 0.5, ssdY + ssdH * 0.34, rgba(C.bright), fSmall);
        drawMidText(ctx, stacked ? 'k=128 (2,048 tok) · 4× smaller KV' : 'k = 128 blocks (2,048 tok budget) · 4× smaller KV vs M3', pad + lw * 0.5, ssdY + ssdH * 0.72, rgba(C.dim), fSmall);
      } else {
        const halfW = (lw - 10) * 0.5;
        drawBox(ctx, pad, kvY, halfW, kvH, rgba(C.amber, 0.14), rgba(C.amber, 0.7), 4);
        drawMidText(ctx, 'Key Cache (GQA)', pad + halfW * 0.5, kvY + kvH * 0.36, rgba(C.bright), fBold);
        drawMidText(ctx, 'separate H_kv heads', pad + halfW * 0.5, kvY + kvH * 0.70, rgba(C.dim), fSmall);

        drawBox(ctx, pad + halfW + 10, kvY, halfW, kvH, rgba(C.red, 0.14), rgba(C.red, 0.7), 4);
        drawMidText(ctx, 'Value Cache (GQA)', pad + halfW + 10 + halfW * 0.5, kvY + kvH * 0.36, rgba(C.bright), fBold);
        drawMidText(ctx, '2× HBM read traffic', pad + halfW + 10 + halfW * 0.5, kvY + kvH * 0.70, rgba(C.dim), fSmall);

        const ssdY = kvY + kvH + (stacked ? 8 : 14);
        const ssdH = stacked ? 34 : 40;
        drawBox(ctx, pad, ssdY, lw, ssdH, rgba(C.raise, 0.8), rgba(C.line), 4, [4, 3]);
        drawMidText(ctx, stacked ? '128-tok blocks for tensor-core occupancy' : '128-tok coarse blocks required for tensor-core occupancy', pad + lw * 0.5, ssdY + ssdH * 0.34, rgba(C.text), fSmall);
        drawMidText(ctx, stacked ? '4× larger KV · high SSD read amp.' : '4× larger KV footprint · high read amplification on SSD', pad + lw * 0.5, ssdY + ssdH * 0.72, rgba(C.dim), fSmall);
      }

      // Roofline telemetry gauges (right column on desktop, bottom band on mobile)
      const rx = stacked ? pad : (splitX + 10);
      const rw = stacked ? (W - pad * 2) : (W - rx - pad);
      const ry0 = stacked ? 198 : 38;
      drawText(ctx, 'GPU Hardware Roofline Metrics', rx, ry0, rgba(C.dim), fSmall);

      const bars = [
        { lbl: stacked ? 'Arithmetic Intensity' : 'Arithmetic Intensity (F_MMA/IO)', val: isMsa2 ? 'G=128 · shared' : 'GQA baseline', pct: isMsa2 ? 0.94 : 0.30, col: C.green },
        { lbl: stacked ? 'MMA / Exp 2(dh+dv)' : 'MMA / Exp Ratio  2(dh+dv)', val: isMsa2 ? '896 FLOP/exp' : '512 FLOP/exp', pct: isMsa2 ? 0.88 : 0.50, col: C.blue },
        { lbl: stacked ? 'FP8 Prefill TFLOP/s' : 'FP8 Prefill Kernel TFLOP/s', val: isMsa2 ? '4.48× vs MSA' : '1.00× (MSA)', pct: isMsa2 ? 0.78 : 0.18, col: C.amber },
        { lbl: stacked ? 'FP8 Decode TFLOP/s' : 'FP8 Decode Kernel TFLOP/s', val: isMsa2 ? '8.00× vs MSA' : '1.00× (MSA)', pct: isMsa2 ? 0.96 : 0.13, col: C.purple }
      ];
      let by = ry0 + 20;
      const stepY = stacked ? 23 : 26;
      bars.forEach((b, i) => {
        drawText(ctx, b.lbl, rx, by, rgba(C.text), fSmall);
        drawText(ctx, b.val, rx + rw, by, rgba(isMsa2 ? b.col : C.dim), fBold, 'right');
        by += 14;
        drawBox(ctx, rx, by, rw, 9, rgba(C.raise, 0.9), rgba(C.line), 2);
        const breath = isMsa2 ? (0.02 * Math.sin(u * TAU + i)) : 0;
        drawBox(ctx, rx + 1, by + 1, Math.max(8, (rw - 2) * (b.pct + breath)), 7, rgba(isMsa2 ? b.col : C.dim, isMsa2 ? 0.82 : 0.55), null, 2);
        by += stepY;
      });
    }

    _drawMsa2Indexer(ctx, L, C, isMsa2) {
      const W = L.W, H = L.H;
      const fSmall = '400 ' + (L.compact ? 9 : 10.5) + 'px ' + C.mono;
      const fBold = '500 ' + (L.compact ? 9.5 : 11) + 'px ' + C.mono;
      const u = (this._t % 2600) / 2600;
      const pad = L.compact ? 12 : 16;

      drawText(ctx, isMsa2
        ? (L.compact ? 'Shared LSE L̄: Raw Max-Max = Softmax' : 'Shared LSE L̄ (ℒ_distill + ℒ_head): Raw Max-Max Matches Softmax')
        : (L.compact ? 'Per-Head L_h: Bias +c_h Flips Winner!' : 'Per-Head LSE L_h (w/o ℒ_head): Additive Bias +c_h Flips Winner!'),
        pad, 14, rgba(isMsa2 ? C.green : C.red), fBold);

      const midGap = L.compact ? 42 : 66;
      const panelW = Math.floor((W - pad * 2 - midGap) * 0.5);
      const lx = pad;
      const rx = pad + panelW + midGap;
      const chartY = L.compact ? 72 : 58;
      const chartH = L.compact ? Math.min(200, H - 150) : (H - 114);

      const drawHeadChart = (x0, title, groups, winGroup, showBias) => {
        drawMidText(ctx, title, x0 + panelW * 0.5, chartY - 16, rgba(C.dim), fSmall);
        ctx.fillStyle = rgba(C['line-hi'], 0.85);
        ctx.fillRect(x0 + 4, chartY, 1, chartH);
        ctx.fillRect(x0 + 4, chartY + chartH, panelW - 8, 1);

        const gGap = L.compact ? 10 : 18;
        const innerW = panelW - (L.compact ? 16 : 28);
        const gW = (innerW - gGap) * 0.5;
        groups.forEach((g, gi) => {
          const gx = x0 + (L.compact ? 10 : 16) + gi * (gW + gGap);
          const bGap = L.compact ? 2 : 4;
          const bw = (gW - bGap * 2) / 3;
          const biasH = (showBias && gi === 1) ? Math.round(chartH * 0.34) : 0;

          g.vals.forEach((v, bi) => {
            const bx = gx + bi * (bw + bGap);
            const bh = Math.round(chartH * v);
            const by = chartY + chartH - bh;
            const isWin = (gi === winGroup && bi === g.maxIdx);
            const col = isWin ? (isMsa2 ? C.purple : C.red) : (isMsa2 ? C.blue : C.amber);
            drawBox(ctx, bx, by, bw, bh, rgba(col, isWin ? 0.72 : 0.25), rgba(col, isWin ? 0.98 : 0.5), 2);
            if (isWin) {
              drawMidText(ctx, 'max', bx + bw * 0.5, by - 9, rgba(isMsa2 ? C.green : C.red), fBold);
            }
          });
          if (biasH > 0) {
            drawBox(ctx, gx - 2, chartY + chartH - biasH, gW + 4, biasH, rgba(C.red, 0.16), rgba(C.red, 0.78), 2, [3, 2]);
            drawMidText(ctx, L.compact ? '+c₂' : '+bias c₂', gx + gW * 0.5, chartY + chartH - biasH * 0.5, rgba(C.red), fSmall);
          }
          drawMidText(ctx, L.compact ? ('H' + (gi + 1)) : g.name, gx + gW * 0.5, chartY + chartH + 13, rgba(C.text), fSmall);
        });
      };

      if (isMsa2) {
        drawHeadChart(lx, L.compact ? 'Raw Logits (0 exp)' : 'Raw Index Logits s_{h,j} (0 exp)', [
          { name: 'Head 1', vals: [0.84, 0.30, 0.20], maxIdx: 0 },
          { name: 'Head 2', vals: [0.44, 0.58, 0.42], maxIdx: 1 }
        ], 0, false);
        drawHeadChart(rx, L.compact ? 'Softmax Prob' : 'True Softmax Prob p_{h,j}', [
          { name: 'Head 1', vals: [0.82, 0.12, 0.08], maxIdx: 0 },
          { name: 'Head 2', vals: [0.28, 0.42, 0.26], maxIdx: 1 }
        ], 0, false);
      } else {
        drawHeadChart(lx, L.compact ? 'Raw Max-Max' : 'Raw Index Logits s_{h,j} (Max-Max)', [
          { name: 'Head 1', vals: [0.46, 0.14, 0.10], maxIdx: 0 },
          { name: 'Head 2', vals: [0.74, 0.86, 0.72], maxIdx: 1 }
        ], 1, true);
        drawHeadChart(rx, L.compact ? 'After Softmax' : 'After Softmax (bias cancels)', [
          { name: 'Head 1', vals: [0.80, 0.12, 0.08], maxIdx: 0 },
          { name: 'Head 2', vals: [0.24, 0.42, 0.22], maxIdx: 1 }
        ], 0, false);
      }

      const ax1 = lx + panelW + 4;
      const ax2 = rx - 4;
      const ay = chartY + chartH * 0.5;
      ctx.strokeStyle = rgba(isMsa2 ? C.green : C.red, 0.85);
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(ax1, ay); ctx.lineTo(ax2, ay); ctx.stroke();
      drawArrowHead(ctx, ax2, ay, 0, 4.5, rgba(isMsa2 ? C.green : C.red));
      drawMidText(ctx, 'softmax', (ax1 + ax2) * 0.5, ay - 11, rgba(C.dim), fSmall);
      drawMidText(ctx, isMsa2 ? 'same' : 'flips', (ax1 + ax2) * 0.5, ay + 12, rgba(isMsa2 ? C.green : C.red), fSmall);
      drawDot(ctx, ax1 + (ax2 - ax1) * u, ay, 2.3, isMsa2 ? C.green : C.red, 0.95, 3);

      drawMidText(ctx, isMsa2
        ? (L.compact ? 'H_I=16 · consistent (H1 → H1) · 0 exp()' : 'H_I=16 heads (d_I=128) · consistent (H1 → H1) · pure low-precision GEMM + Max-Max')
        : (L.compact ? 'Ranking flips (H2 → H1) without shared L̄' : 'Ranking flips (H2 → H1)! Head bias fools raw Max-Max unless regularized by shared L̄'),
        W * 0.5, H - 20, rgba(isMsa2 ? C.green : C.red), fSmall);
    }

    _drawMsa2Compress(ctx, L, C, isMsa2) {
      const W = L.W, H = L.H;
      const fSmall = '400 ' + (L.compact ? 9 : 10.5) + 'px ' + C.mono;
      const fBold = '500 ' + (L.compact ? 9.5 : 11) + 'px ' + C.mono;
      const u = (this._t % 2600) / 2600;
      const pad = L.compact ? 12 : 16;
      const stacked = L.compact;
      const splitX = stacked ? (W - pad) : Math.round(W * 0.58);

      drawText(ctx, isMsa2
        ? (stacked ? '4× Softmax Pool (probe q̂): Keeps Needle' : '4× Softmax Pool (C=4, learnable probe q̂): Preserves Salient Key')
        : (stacked ? '4× Uniform AvgPool: Dilutes Needle Key' : '4× Uniform AvgPool (C=4): Equal 0.25 Weights Dilute Needle Key'),
        pad, 13, rgba(isMsa2 ? C.purple : C.red), fBold);

      // Left / Top: 4-token window -> pooled representative key
      const weights = isMsa2 ? [0.06, 0.82, 0.07, 0.05] : [0.25, 0.25, 0.25, 0.25];
      const keyW = stacked ? 34 : 34;
      const keyGap = stacked ? 10 : 12;
      const startX = pad + 6;
      const wTopY = 56;
      const wMaxH = 38;
      const keyY = 108;
      const keyH = stacked ? 54 : 66;

      drawText(ctx, stacked ? '4-token window W_g (16-tok block)' : '4-token window W_g (1 of 4 windows in 16-tok block)', startX, 32, rgba(C.dim), fSmall);

      weights.forEach((w, i) => {
        const kx = startX + i * (keyW + keyGap);
        const isNeedle = i === 1;
        const wh = Math.max(6, Math.round(wMaxH * w));
        const wCol = isMsa2 ? (isNeedle ? C.purple : C.blue) : C.red;
        drawBox(ctx, kx, wTopY + (wMaxH - wh), keyW, wh, rgba(wCol, isNeedle && isMsa2 ? 0.78 : 0.35), rgba(wCol, 0.85), 2);
        drawMidText(ctx, w.toFixed(2), kx + keyW * 0.5, wTopY + (wMaxH - wh) - 8, rgba(isNeedle ? C.bright : C.dim), fSmall);

        drawBox(ctx, kx, keyY, keyW, keyH,
          rgba(isNeedle ? C.purple : C.raise, isNeedle ? 0.52 : 0.85),
          rgba(isNeedle ? C.purple : C.line, isNeedle ? 0.95 : 0.85), 3);
        drawMidText(ctx, 'k' + i, kx + keyW * 0.5, keyY + keyH * 0.5, rgba(isNeedle ? C.bright : C.dim), isNeedle ? fBold : fSmall);
      });
      drawText(ctx, '▲ salient key', startX + 1 * (keyW + keyGap) - 6, keyY + keyH + 10, rgba(C.purple), fSmall);

      const grpRight = startX + 4 * keyW + 3 * keyGap + 8;
      const poolW = 36;
      const poolX = Math.min(splitX - poolW - 6, grpRight + (stacked ? 42 : 54));
      const pCol = isMsa2 ? C.purple : C.red;

      ctx.fillStyle = rgba(pCol, 0.14);
      ctx.beginPath();
      ctx.moveTo(grpRight, keyY + 6);
      ctx.lineTo(poolX - 4, keyY + 16);
      ctx.lineTo(poolX - 4, keyY + keyH - 16);
      ctx.lineTo(grpRight, keyY + keyH - 6);
      ctx.closePath();
      ctx.fill();
      drawMidText(ctx, isMsa2 ? 'q̂ pool' : 'avg', (grpRight + poolX - 4) * 0.5, keyY + keyH * 0.5, rgba(pCol), fSmall);
      drawDot(ctx, grpRight + (poolX - 4 - grpRight) * u, keyY + keyH * 0.5, 2.5, pCol, 0.95, 3);

      drawBox(ctx, poolX, keyY + 4, poolW, keyH - 8, rgba(pCol, isMsa2 ? 0.55 : 0.22), rgba(pCol, 0.9), 4, isMsa2 ? null : [3, 2]);
      drawMidText(ctx, 'k̄_g', poolX + poolW * 0.5, keyY + keyH * 0.5, rgba(C.bright), fBold);
      drawMidText(ctx, '4→1', poolX + poolW * 0.5, keyY + keyH + 10, rgba(C.dim), fSmall);

      // Right / Bottom: Window Score Preservation + 1M Prefill Impact
      const rx = stacked ? pad : (splitX + 12);
      const rw = stacked ? (W - pad * 2) : (W - rx - pad);
      const topR = stacked ? 196 : 32;
      drawText(ctx, 'Window Score Retention', rx, topR, rgba(C.dim), fSmall);

      const bY = topR + 22;
      const bH = stacked ? 74 : 92;
      ctx.fillStyle = rgba(C['line-hi'], 0.85);
      ctx.fillRect(rx, bY + bH, rw, 1);
      ctx.strokeStyle = rgba(C.purple, 0.65);
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(rx, bY + 10); ctx.lineTo(rx + rw, bY + 10); ctx.stroke();
      ctx.setLineDash([]);

      const colW = Math.min(54, (rw - 24) * 0.42);
      const bx1 = rx + 12;
      const bx2 = bx1 + colW + 20;
      const origH = bH - 10;
      const poolH = isMsa2 ? Math.round(origH * 0.93) : Math.round(origH * 0.27);

      drawBox(ctx, bx1, bY + bH - origH, colW, origH, rgba(C.dim, 0.2), rgba(C.dim, 0.6), 3, [3, 2]);
      drawMidText(ctx, 'Orig.', bx1 + colW * 0.5, bY + bH + 12, rgba(C.dim), fSmall);

      drawBox(ctx, bx2, bY + bH - poolH, colW, poolH, rgba(pCol, 0.65), rgba(pCol, 0.95), 3);
      drawMidText(ctx, isMsa2 ? 'Softmax' : 'AvgPool', bx2 + colW * 0.5, bY + bH + 12, rgba(pCol), fBold);
      drawMidText(ctx, isMsa2 ? 'Peak kept' : 'Diluted!', bx2 + colW * 0.5, bY + bH - poolH - 9, rgba(pCol), fSmall);

      const mY = bY + bH + 26;
      drawBox(ctx, rx, mY, rw, 52, rgba(C.raise, 0.85), rgba(C.line), 4);
      drawText(ctx, '1M Prefill Indexer Share:', rx + 9, mY + 8, rgba(C.dim), fSmall);
      drawText(ctx, isMsa2 ? '66.0% → 4× less FLOPs & HBM' : '66.0% → fast, but recall drops', rx + 9, mY + 23, rgba(isMsa2 ? C.green : C.red), fBold);
      drawText(ctx, isMsa2 ? 'RULER-24K MK: 99.2% vs 98.6%' : 'RULER-32K MK: 81.8% → 28.2%', rx + 9, mY + 38, rgba(C.text), fSmall);
    }

    _drawMsa2MagiSparse(ctx, L, C, isMsa2) {
      const W = L.W, H = L.H;
      const fSmall = '400 ' + (L.compact ? 9 : 10.5) + 'px ' + C.mono;
      const fBold = '500 ' + (L.compact ? 9.5 : 11) + 'px ' + C.mono;
      const u = (this._t % 3000) / 3000;
      const pad = L.compact ? 12 : 16;
      const stacked = L.compact;
      const splitX = stacked ? (W - pad) : Math.round(W * 0.45);

      drawText(ctx, isMsa2
        ? (stacked ? 'MagiSparse CP: Zero-Pad + 3-Stage Hierarchy' : 'MagiSparse CP: Zero-Padding Balance + 3-Stage Hierarchy')
        : (stacked ? 'Direct CP: Causal Load Skew & NIC Bottleneck' : 'Direct All-Gather CP: Causal Load Skew & NIC Bottleneck'),
        pad, 13, rgba(isMsa2 ? C.green : C.red), fBold);

      const triSize = stacked ? 94 : Math.min(144, splitX - pad * 2 - 14);
      const tx = pad + (stacked ? 6 : 14);
      const ty = stacked ? 44 : 46;

      drawText(ctx, isMsa2 ? 'Balanced Chunks (CP0 = CP1)' : 'Contiguous Split (Skewed)', tx, 31, rgba(C.dim), fSmall);

      ctx.fillStyle = rgba(C.raise, 0.7);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx, ty + triSize);
      ctx.lineTo(tx + triSize, ty + triSize);
      ctx.closePath();
      ctx.fill();

      const band = (y0f, y1f, col, alpha) => {
        ctx.fillStyle = rgba(col, alpha);
        ctx.beginPath();
        ctx.moveTo(tx, ty + triSize * y0f);
        ctx.lineTo(tx + triSize * y0f, ty + triSize * y0f);
        ctx.lineTo(tx + triSize * y1f, ty + triSize * y1f);
        ctx.lineTo(tx, ty + triSize * y1f);
        ctx.closePath();
        ctx.fill();
      };

      const metaX = stacked ? (tx + triSize + 14) : tx;
      const metaY = stacked ? (ty + 18) : (ty + triSize + 10);

      if (isMsa2) {
        band(0.0, 0.22, C.amber, 0.55);
        band(0.22, 0.52, C.blue, 0.55);
        band(0.52, 0.72, C.amber, 0.55);
        band(0.72, 0.88, C.blue, 0.55);
        band(0.88, 1.0, C.amber, 0.55);
        ctx.strokeStyle = rgba(C.green, 0.9);
        ctx.lineWidth = 1.6;
        ctx.strokeRect(tx + 1, ty + triSize * 0.52, triSize * 0.22, triSize * 0.20);
        drawText(ctx, 'CP0: 45,180 pairs', metaX, metaY, rgba(C.blue), fSmall);
        drawText(ctx, 'CP1: 45,180 pairs · 0 pad', metaX, metaY + 16, rgba(C.amber), fSmall);
        drawText(ctx, stacked ? 'fragment_indices reuse' : 'fragment_indices shares prefix', metaX, metaY + 32, rgba(C.green), fSmall);
      } else {
        band(0.0, 0.50, C.blue, 0.45);
        band(0.50, 1.0, C.red, 0.48);
        drawText(ctx, 'CP0: 25% causal (idle)', metaX, metaY, rgba(C.blue), fSmall);
        drawText(ctx, 'CP1: 75% causal (heavy)', metaX, metaY + 16, rgba(C.red), fSmall);
        drawText(ctx, stacked ? 'zigzag → high padding' : 'or zigzag splits → high padding', metaX, metaY + 32, rgba(C.dim), fSmall);
      }

      // Right / Bottom: CP=64 (512K) Inter-Node KV Sent per-NIC Max Reduction
      const rx = stacked ? pad : (splitX + 12);
      const rw = stacked ? (W - pad * 2) : (W - rx - pad);
      const ry0 = stacked ? 158 : 36;
      drawText(ctx, 'CP=64 (512K) Inter-Node KV Sent / NIC Max', rx, ry0, rgba(C.dim), fSmall);

      const rows = [
        { lbl: 'Direct All-Gather', val: '266.9K tok', pct: 1.00, col: C.red, hi: !isMsa2 },
        { lbl: 'Varlen Mask Clip', val: '−68.7% vol', pct: 0.52, col: C.amber, hi: false },
        { lbl: '2-Stage Node Coalesce', val: '51.4K (−80.8%)', pct: 0.24, col: C.blue, hi: false },
        { lbl: '3-Stage Pre-Balance', val: '39.2K (−85.3%)', pct: 0.16, col: C.green, hi: isMsa2 }
      ];
      let ry = ry0 + 20;
      const stepY = stacked ? 23 : 25;
      rows.forEach((r) => {
        drawText(ctx, r.lbl, rx, ry, rgba(r.hi ? C.bright : C.text), r.hi ? fBold : fSmall);
        drawText(ctx, r.val, rx + rw, ry, rgba(r.hi ? r.col : C.dim), r.hi ? fBold : fSmall, 'right');
        ry += 14;
        drawBox(ctx, rx, ry, rw, 10, rgba(C.raise, 0.9), rgba(r.hi ? r.col : C.line, r.hi ? 0.9 : 0.7), 2);
        const wFill = Math.max(10, (rw - 2) * r.pct);
        drawBox(ctx, rx + 1, ry + 1, wFill, 8, rgba(r.col, r.hi ? 0.88 : 0.45), null, 2);
        if (r.hi) {
          drawDot(ctx, rx + 2 + wFill * u, ry + 5, 2.2, C.bright, 0.9, 2.5);
        }
        ry += stepY;
      });

      drawBox(ctx, rx, ry + 2, rw, 28, rgba(isMsa2 ? C.green : C.red, 0.10), rgba(isMsa2 ? C.green : C.red, 0.55), 3);
      drawMidText(ctx, isMsa2
        ? (stacked ? 'Idx exch ∥ Main proj · KV exch ∥ Idx' : 'Index exch ∥ Main proj · Main KV exch ∥ Indexer')
        : (stacked ? 'Cannot overlap gather beyond 512K' : 'Cannot overlap all-gather beyond 512K context'),
        rx + rw * 0.5, ry + 16, rgba(isMsa2 ? C.green : C.red), fSmall);
    }

    /* ── 1b. MSA2 2-Layer Lookahead Timeline ────────────────────────── */
    _drawMsa2Lookahead(ctx, L, C, isLookahead) {
      const W = L.W, H = L.H;
      const lblW = L.compact ? 74 : 106;
      const padR = 16;
      const x0 = lblW + 10;
      const trackW = Math.max(160, W - x0 - padR);
      const topY = 44;
      const laneH = 44;
      const gap = 14;
      const lanes = [
        { name: L.compact ? 'Main' : 'Main Stream', y: topY },
        { name: L.compact ? 'Aux' : 'Aux Stream', y: topY + laneH + gap },
        { name: L.compact ? 'Copy H2D' : 'Copy Engine', y: topY + (laneH + gap) * 2 }
      ];
      const fSmall = '400 ' + (L.compact ? 9.5 : 10.5) + 'px ' + C.mono;
      const fBold = '500 ' + (L.compact ? 9.5 : 10.5) + 'px ' + C.mono;

      // lane beds & labels
      lanes.forEach((ln) => {
        drawBox(ctx, x0, ln.y, trackW, laneH, rgba(C.raise, 0.55), rgba(C.line, 0.75), 3);
        drawMidText(ctx, ln.name, x0 - 8, ln.y + laneH * 0.5, rgba(C.dim), fSmall, 'right');
      });

      const cycle = (this._t % 5600) / 5600;
      const sweepX = x0 + cycle * trackW;

      const block = (laneIdx, u0, u1, label, col, hi, dashed) => {
        const bx = x0 + u0 * trackW;
        const bw = Math.max(12, (u1 - u0) * trackW - 2);
        const by = lanes[laneIdx].y + 6;
        const bh = laneH - 12;
        const active = sweepX >= bx && sweepX <= bx + bw;
        const fillA = hi ? (active ? 0.34 : 0.22) : (active ? 0.24 : 0.14);
        drawBox(ctx, bx, by, bw, bh, rgba(col, fillA), rgba(col, active ? 0.95 : 0.7), 3, dashed);
        if (bw > 34) {
          drawMidText(ctx, label, bx + bw * 0.5, by + bh * 0.5, rgba(active ? C.bright : C.text), hi ? fBold : fSmall);
        }
        return { x: bx, y: by, w: bw, h: bh };
      };

      if (isLookahead) {
        // Layer headers
        const layers = [
          { u0: 0.01, u1: 0.33, t: 'Layer n−2' },
          { u0: 0.34, u1: 0.66, t: 'Layer n−1' },
          { u0: 0.67, u1: 0.99, t: 'Layer n' }
        ];
        layers.forEach((ly) => {
          const lx = x0 + ly.u0 * trackW;
          const lw = (ly.u1 - ly.u0) * trackW;
          ctx.fillStyle = rgba(C.line, 0.9);
          ctx.fillRect(lx, topY - 12, lw - 2, 1);
          drawMidText(ctx, ly.t, lx + lw * 0.5, topY - 21, rgba(C.dim), fSmall);
        });

        // Main stream: continuous Attn + MegaMoE with zero idle bubbles
        block(0, 0.01, 0.13, 'Attn n−2', C.blue, false);
        block(0, 0.14, 0.33, 'MegaMoE n−2', C.purple, false);
        block(0, 0.34, 0.46, 'Attn n−1', C.blue, false);
        block(0, 0.47, 0.66, 'MegaMoE n−1', C.purple, false);
        const attnN = block(0, 0.67, 0.79, 'Attn n', C.green, true);
        block(0, 0.80, 0.99, 'MegaMoE n', C.purple, false);

        // Aux stream: Shared Expert + Lookahead Indexer overlapped with MoE EP
        block(1, 0.14, 0.25, L.compact ? 'Shared' : 'Shared Exp', C.dim, false);
        const idxN = block(1, 0.255, 0.33, 'Idx n', C.amber, true);
        block(1, 0.47, 0.58, L.compact ? 'Shared' : 'Shared Exp', C.dim, false);
        block(1, 0.585, 0.66, 'Idx n+1', C.amber, false);
        block(1, 0.80, 0.91, L.compact ? 'Shared' : 'Shared Exp', C.dim, false);
        block(1, 0.915, 0.99, 'Idx n+2', C.amber, false);

        // Copy engine: async KV prefetch from Host/SSD
        block(2, 0.01, 0.33, 'KV Transfer n−1', C.dim, false);
        const kvN = block(2, 0.34, 0.66, 'KV Transfer n (4KB SSD pages)', C.green, true);
        block(2, 0.67, 0.99, 'KV Transfer n+1', C.dim, false);

        // Dependency arrows: Idx n -> KV Transfer n -> Attn n
        const p1x = idxN.x + idxN.w * 0.5, p1y = idxN.y + idxN.h;
        const p2x = kvN.x + 8, p2y = kvN.y;
        ctx.strokeStyle = rgba(C.amber, 0.88);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(p1x, p1y);
        ctx.bezierCurveTo(p1x, p1y + 12, p2x, p2y - 12, p2x, p2y);
        ctx.stroke();
        drawArrowHead(ctx, p2x, p2y, Math.PI * 0.5, 5, rgba(C.amber, 0.95));

        const p3x = kvN.x + kvN.w - 6, p3y = kvN.y;
        const p4x = attnN.x + 10, p4y = attnN.y + attnN.h;
        ctx.strokeStyle = rgba(C.green, 0.9);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p3x, p3y);
        ctx.bezierCurveTo(p3x + 16, p3y - 26, p4x - 14, p4y + 26, p4x, p4y);
        ctx.stroke();
        drawArrowHead(ctx, p4x, p4y, -Math.PI * 0.5, 5, rgba(C.green, 0.95));

        // Animated pulse dot along dependency chain
        const u = (this._t % 2400) / 2400;
        if (u < 0.5) {
          const s = ease(u * 2);
          drawDot(ctx, p1x + (p2x - p1x) * s, p1y + (p2y - p1y) * s, 2.5, C.amber, 0.95, 3);
        } else {
          const s = ease((u - 0.5) * 2);
          drawDot(ctx, p3x + (p4x - p3x) * s, p3y + (p4y - p3y) * s, 2.5, C.green, 0.95, 3);
        }

        drawMidText(ctx, '0ms exposed KV stall — prefetch hidden inside Layer n−1', x0 + trackW * 0.5, H - 18, rgba(C.green, 0.92), fSmall);
      } else {
        // Naive mode: Idx n -> stall waiting for KV Transfer n -> Attn n -> MegaMoE n
        drawMidText(ctx, 'Single Layer n (Critical Path Exposed)', x0 + trackW * 0.5, topY - 20, rgba(C.red, 0.9), fSmall);
        const idxN = block(0, 0.02, 0.14, 'Idx n', C.amber, true);
        const stallX = x0 + 0.15 * trackW;
        const stallW = 0.37 * trackW - 2;
        const stallY = lanes[0].y + 6;
        const stallH = laneH - 12;
        drawBox(ctx, stallX, stallY, stallW, stallH, rgba(C.red, 0.14), rgba(C.red, 0.75), 3, [4, 3]);
        drawMidText(ctx, L.compact ? 'IDLE STALL' : 'EXPOSED LATENCY (GPU IDLE)', stallX + stallW * 0.5, stallY + stallH * 0.5, rgba(C.red, 0.95), fBold);

        const attnN = block(0, 0.53, 0.69, 'Attn n', C.blue, true);
        block(0, 0.70, 0.97, 'MegaMoE n', C.purple, false);
        block(1, 0.70, 0.87, L.compact ? 'Shared' : 'Shared Exp', C.dim, false);
        const kvN = block(2, 0.15, 0.52, 'KV Transfer n (blocking H2D / SSD)', C.red, true);

        ctx.strokeStyle = rgba(C.red, 0.8);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(idxN.x + idxN.w * 0.5, idxN.y + idxN.h);
        ctx.lineTo(kvN.x + 8, kvN.y);
        ctx.moveTo(kvN.x + kvN.w - 4, kvN.y);
        ctx.lineTo(attnN.x + 8, attnN.y + attnN.h);
        ctx.stroke();
        drawArrowHead(ctx, attnN.x + 8, attnN.y + attnN.h, -Math.PI * 0.5, 5, rgba(C.red, 0.9));

        drawMidText(ctx, 'Main stream stalls per layer waiting for index & KV fetch', x0 + trackW * 0.5, H - 18, rgba(C.red, 0.9), fSmall);
      }

      // Sweep cursor
      ctx.strokeStyle = rgba(C.bright, 0.25);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sweepX, topY - 6);
      ctx.lineTo(sweepX, lanes[2].y + laneH + 4);
      ctx.stroke();
    }

    /* ── 1c. MFlashKV GPU-Driven RDMA–NVMe Async I/O Timeline ───────── */
    _drawMflashkv(ctx, L, C) {
      const W = L.W, H = L.H;
      const lblW = L.compact ? 44 : 102;
      const x0 = lblW + 10;
      const trackW = Math.max(160, W - x0 - 14);
      const topY = 38;
      const laneH = 38;
      const gap = 10;
      const lanes = [
        { name: L.compact ? 'GPU' : 'Serving GPU', y: topY },
        { name: L.compact ? 'RDMA' : 'RDMA NICs', y: topY + laneH + gap },
        { name: L.compact ? 'NVMe' : 'NVMe SQ/CQ', y: topY + (laneH + gap) * 2 },
        { name: L.compact ? 'SSDs' : 'NVMe SSDs', y: topY + (laneH + gap) * 3 }
      ];
      const fSmall = '400 ' + (L.compact ? 8.8 : 10.2) + 'px ' + C.mono;
      const fBold = '500 ' + (L.compact ? 9 : 10.5) + 'px ' + C.mono;
      const cycle = (this._t % 5400) / 5400;
      const sweepX = x0 + cycle * trackW;

      lanes.forEach((ln) => {
        drawBox(ctx, x0, ln.y, trackW, laneH, rgba(C.raise, 0.55), rgba(C.line, 0.72), 3);
        drawMidText(ctx, ln.name, x0 - 7, ln.y + laneH * 0.5, rgba(C.dim), fSmall, 'right');
      });

      const blk = (li, u0, u1, lbl, col, hi, dashed) => {
        const bx = x0 + u0 * trackW;
        const bw = Math.max(12, (u1 - u0) * trackW - 2);
        const by = lanes[li].y + 5;
        const bh = laneH - 10;
        const act = sweepX >= bx && sweepX <= bx + bw;
        drawBox(ctx, bx, by, bw, bh, rgba(col, hi ? (act ? 0.34 : 0.22) : (act ? 0.24 : 0.13)), rgba(col, act ? 0.96 : 0.72), 3, dashed);
        if (bw > 22) drawMidText(ctx, lbl, bx + bw * 0.5, by + bh * 0.5, rgba(act ? C.bright : C.text), hi ? fBold : fSmall);
        return { x: bx, y: by, w: bw, h: bh };
      };

      const hdrX = L.compact ? W * 0.5 : (x0 + trackW * 0.5);

      if (this.mode === 'mflashkv') {
        drawMidText(ctx, L.compact
          ? 'MFlashKV: Split issue / finish (0 Remote CPU)'
          : 'MFlashKV: GPU-Driven Split issue / finish (Zero Remote CPU · No Resident Poller)',
          hdrX, 19, rgba(C.green, 0.95), fSmall);

        // GPU lane: Planner -> issue -> Layer ℓ-1 Compute -> finish -> Attn ℓ
        blk(0, 0.01, 0.13, L.compact ? 'Plan' : 'Planner', C.purple, false);
        const iss = blk(0, 0.14, 0.24, L.compact ? 'iss' : 'issue', C.amber, true);
        blk(0, 0.25, 0.67, L.compact ? 'Layer ℓ−1 (free)' : 'Layer ℓ−1 Attn + MoE (GPU free, no poller)', C.blue, false);
        const fin = blk(0, 0.68, 0.81, L.compact ? 'fin' : 'finish', C.green, true);
        blk(0, 0.82, 0.99, L.compact ? 'Attn ℓ' : 'Attn ℓ (ready)', C.green, true);

        // RDMA lane
        const r1 = blk(1, 0.15, 0.32, L.compact ? 'SQE+DB' : 'SQEs + DB', C.amber, false);
        const r2 = blk(1, 0.64, 0.82, L.compact ? 'CQ+KV' : 'CQEs + 4KB KV', C.green, true);

        // NVMe SQ/CQ/Staging lane
        blk(2, 0.24, 0.38, L.compact ? 'SQ' : 'SQ tail', C.amber, false);
        blk(2, 0.53, 0.70, L.compact ? 'Stage' : 'Staging + CQE', C.purple, false);

        // SSD lane
        const ssd = blk(3, 0.28, 0.66, L.compact ? '4 KiB SSD reads' : 'NVMe SSDs read 4 KiB pages autonomously', C.purple, true);

        // Connecting edges
        ctx.strokeStyle = rgba(C.amber, 0.82);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(iss.x + iss.w * 0.5, iss.y + iss.h);
        ctx.lineTo(r1.x + r1.w * 0.4, r1.y);
        ctx.moveTo(r1.x + r1.w * 0.7, r1.y + r1.h);
        ctx.lineTo(ssd.x + 8, ssd.y);
        ctx.stroke();

        ctx.strokeStyle = rgba(C.green, 0.88);
        ctx.beginPath();
        ctx.moveTo(ssd.x + ssd.w - 8, ssd.y);
        ctx.lineTo(r2.x + r2.w * 0.3, r2.y + r2.h);
        ctx.moveTo(r2.x + r2.w * 0.6, r2.y);
        ctx.lineTo(fin.x + fin.w * 0.5, fin.y + fin.h);
        ctx.stroke();
        drawArrowHead(ctx, fin.x + fin.w * 0.5, fin.y + fin.h, -Math.PI * 0.5, 4.5, rgba(C.green));

        drawMidText(ctx, L.compact
          ? '0.8% stall · 0 remote CPU · Graph replayable'
          : '0.8% read stall · remote CPU bypassed · CUDA Graph / ACL Graph replayable',
          hdrX, H - 15, rgba(C.green, 0.92), fSmall);
      } else {
        drawMidText(ctx, L.compact
          ? 'Janus (d=1): 2nd Pass + Fix-Up Stall'
          : 'Janus (Speculative d=1): 2nd Indexer Pass + Critical-Path Fix-Up Reads',
          hdrX, 19, rgba(C.red, 0.92), fSmall);

        blk(0, 0.01, 0.13, L.compact ? 'Spec' : 'Spec Idx', C.amber, false);
        blk(0, 0.14, 0.39, L.compact ? 'Layer ℓ−1' : 'Layer ℓ−1 Compute', C.blue, false);
        blk(0, 0.40, 0.52, L.compact ? 'Exact' : 'Exact Idx', C.amber, true);
        const st = blk(0, 0.53, 0.81, L.compact ? 'STALL 23%' : 'MISS FIX-UP STALL (23.4% decode)', C.red, true, [4, 3]);
        blk(0, 0.82, 0.99, 'Attn ℓ', C.blue, false);

        blk(1, 0.14, 0.37, L.compact ? 'Prefetch' : 'Prefetch (misses 12–54%)', C.dim, false);
        blk(1, 0.53, 0.81, L.compact ? 'Fix-Up' : 'Sync Fix-Up Reads (blocking)', C.red, true);
        blk(2, 0.16, 0.38, L.compact ? 'CPU' : 'CPU relay', C.dim, false);
        blk(2, 0.55, 0.78, L.compact ? 'CPU+Q' : 'CPU relay + miss Q', C.red, false);
        blk(3, 0.19, 0.37, L.compact ? 'SSD' : 'SSD prefetch', C.dim, false);
        const s2 = blk(3, 0.55, 0.79, L.compact ? 'Miss 4K' : 'Missed 4 KiB reads', C.red, true);

        ctx.strokeStyle = rgba(C.red, 0.82);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(s2.x + s2.w - 6, s2.y);
        ctx.lineTo(st.x + st.w - 6, st.y + st.h);
        ctx.stroke();

        drawMidText(ctx, L.compact
          ? '23.4% stall · 1.5–1.8× slower vs MFlashKV'
          : '23.4% read stall · 1.5–1.8× lower throughput & +48–52% higher TPOT vs MFlashKV',
          hdrX, H - 15, rgba(C.red, 0.92), fSmall);
      }

      ctx.strokeStyle = rgba(C.bright, 0.24);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sweepX, topY - 4);
      ctx.lineTo(sweepX, lanes[3].y + laneH + 4);
      ctx.stroke();
    }

    /* ── 2. FlexPrefill Context-Aware Sparsity Matrix ───────────────── */
    _drawFlexPrefill(ctx, L, C) {
      const W = L.W, H = L.H;
      const pad = 18;
      const matSize = Math.min(L.compact ? 176 : 204, H - 56);
      const mx = pad + 18;
      const my = Math.round((H - matSize) * 0.5) + 4;
      this._fpBox = { x: mx, y: my, s: matSize };

      const scores = this.mode === 'vs' ? FP_SCORES.vs : FP_SCORES.bs;
      const gamma = Number(this.param) || 0.90;
      const { rows } = fpSelectedRows(this.mode, gamma);
      const cell = matSize / FP_N;
      const activeRow = this.hoverRow >= 0
        ? this.hoverRow
        : Math.floor(((this._t % 6400) / 6400) * FP_N);
      const fSmall = '400 ' + (L.compact ? 9.5 : 10.5) + 'px ' + C.mono;
      const fBold = '500 ' + (L.compact ? 10 : 11) + 'px ' + C.mono;

      drawMidText(ctx, 'Key / Value Blocks (j ≤ i)', mx + matSize * 0.5, my - 13, rgba(C.dim), fSmall);
      drawMidText(ctx, 'Q', mx - 12, my + matSize * 0.5, rgba(C.dim), fSmall);

      let rowSelCount = 0;
      for (let r = 0; r < FP_N; r++) {
        const { mask, count } = rows[r];
        if (r === activeRow) rowSelCount = count;
        for (let c = 0; c < FP_N; c++) {
          const x = mx + c * cell;
          const y = my + r * cell;
          if (c > r) {
            ctx.fillStyle = rgba(C.line, 0.16);
            ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
            continue;
          }
          const on = mask[c] === 1;
          const isCur = r === activeRow;
          if (on) {
            const col = this.mode === 'vs' ? (c === 0 || r - c <= 1 ? C.blue : C.green) : C.amber;
            const alpha = isCur ? 0.92 : (0.34 + Math.min(0.42, scores[r][c] * 1.4));
            ctx.fillStyle = rgba(col, alpha);
          } else {
            ctx.fillStyle = rgba(C.raise, isCur ? 0.9 : 0.65);
          }
          ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        }
      }

      // Highlight active query row
      ctx.strokeStyle = rgba(C.bright, 0.72);
      ctx.lineWidth = 1;
      ctx.strokeRect(mx + 0.5, my + activeRow * cell + 0.5, (activeRow + 1) * cell - 1, cell - 1);

      // Right info panel (JSD switch + dynamic budget bar)
      const rx = mx + matSize + (L.compact ? 16 : 28);
      const rw = Math.max(120, W - rx - 18);
      let ry = my + 4;

      drawText(ctx, '1. Pattern Determination', rx, ry, rgba(C.dim), fSmall);
      ry += 18;
      const isVS = this.mode === 'vs';
      drawBox(ctx, rx, ry, rw, 40, rgba(isVS ? C.blue : C.amber, 0.13), rgba(isVS ? C.blue : C.amber, 0.65), 4);
      drawText(ctx, isVS ? 'Vertical-Slash Pattern' : 'Block-Sparse Pattern', rx + 10, ry + 7, rgba(C.bright), fBold);
      drawText(ctx, isVS ? 'JSD = 0.04 < τ (0.10) → fast VS index' : 'JSD = 0.18 ≥ τ (0.10) → query-specific', rx + 10, ry + 23, rgba(C.dim), fSmall);
      ry += 56;

      drawText(ctx, '2. Cumulative Budget (Row q' + activeRow + ')', rx, ry, rgba(C.dim), fSmall);
      ry += 18;
      const barH = 14;
      const ratio = rowSelCount / (activeRow + 1);
      drawBox(ctx, rx, ry, rw, barH, rgba(C.raise, 0.9), rgba(C.line), 3);
      drawBox(ctx, rx + 1, ry + 1, Math.max(6, (rw - 2) * ratio), barH - 2, rgba(isVS ? C.green : C.amber, 0.8), null, 2);
      ry += 22;
      drawText(ctx, rowSelCount + ' / ' + (activeRow + 1) + ' blocks kept  (' + Math.round((1 - ratio) * 100) + '% skipped)', rx, ry, rgba(C.text), fSmall);
      ry += 26;

      drawText(ctx, '3. Threshold γ = ' + gamma.toFixed(2), rx, ry, rgba(C.dim), fSmall);
      ry += 16;
      drawText(ctx, 'Hover matrix rows to inspect per-query', rx, ry, rgba(C.faint), fSmall);
      ry += 14;
      drawText(ctx, 'block selection under adaptive budgets.', rx, ry, rgba(C.faint), fSmall);
    }

    /* ── 3. RLA Prediction–Correction State Dynamics ────────────────── */
    _drawRla(ctx, L, C) {
      const W = L.W, H = L.H;
      const isRla = this.mode === 'rla';
      const fSmall = '400 ' + (L.compact ? 9.5 : 10.5) + 'px ' + C.mono;
      const fBold = '500 ' + (L.compact ? 10 : 11) + 'px ' + C.mono;

      // Left side: State diagram; Right side: Recall fidelity / residual curve
      const splitX = L.compact ? Math.round(W * 0.52) : Math.round(W * 0.50);
      const px = 16, pw = splitX - 24;

      drawText(ctx, isRla ? 'Dual-State Residual Update (RLA/RDN)' : 'Single-Token Update (Base Linear Attn)', px, 16, rgba(C.dim), fSmall);

      const boxH = 34;
      const inY = H - 56;
      const baseY = 92;
      const resY = 148;
      const outY = 38;

      const bw = Math.min(148, pw * 0.52);
      const bx = px + 6;
      const rw = Math.min(150, pw * 0.46);
      const rx = px + pw - rw;

      // Input token box
      drawBox(ctx, bx, inY, bw, 30, rgba(C.raise, 0.9), rgba(C.line), 3);
      drawMidText(ctx, 'token (q_t, k_t, v_t)', bx + bw * 0.5, inY + 15, rgba(C.text), fSmall);

      // Base state S_t
      drawBox(ctx, bx, baseY, bw, boxH, rgba(C.blue, 0.16), rgba(C.blue, 0.8), 4);
      drawMidText(ctx, 'Base State S_t (α, β)', bx + bw * 0.5, baseY + boxH * 0.5, rgba(C.bright), fBold);

      // Output merge
      drawBox(ctx, bx, outY, bw + (isRla ? 36 : 0), 30, rgba(C.green, isRla ? 0.18 : 0.10), rgba(C.green, isRla ? 0.85 : 0.45), 4);
      drawMidText(ctx, isRla ? 'o_t = S_t q_t + R_t q_t' : 'o_t = S_t q_t', bx + (bw + (isRla ? 36 : 0)) * 0.5, outY + 15, rgba(C.bright), fSmall);

      // Residual state R_t (dimmed in base mode)
      const rCol = isRla ? C.purple : C.faint;
      drawBox(ctx, rx, resY, rw, 44, rgba(rCol, isRla ? 0.18 : 0.05), rgba(rCol, isRla ? 0.88 : 0.35), 4, isRla ? null : [4, 3]);
      drawMidText(ctx, 'Residual State R_t', rx + rw * 0.5, resY + 15, rgba(isRla ? C.bright : C.faint), fBold);
      drawMidText(ctx, isRla ? 'clip(v−Sᵀk) · gate γ' : '(inactive in base)', rx + rw * 0.5, resY + 31, rgba(isRla ? C.purple : C.faint), fSmall);

      // Wires + pulse packets
      const u = (this._t % 2200) / 2200;
      ctx.strokeStyle = rgba(C.blue, 0.75);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(bx + bw * 0.5, inY);
      ctx.lineTo(bx + bw * 0.5, baseY + boxH);
      ctx.moveTo(bx + bw * 0.5, baseY);
      ctx.lineTo(bx + bw * 0.5, outY + 30);
      ctx.stroke();
      drawDot(ctx, bx + bw * 0.5, inY - (inY - (baseY + boxH)) * u, 2.4, C.blue, 0.95, 3);

      // Residual dashed arrow path
      ctx.strokeStyle = rgba(rCol, isRla ? 0.9 : 0.28);
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = isRla ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(bx + bw, baseY + boxH * 0.75);
      ctx.lineTo(rx + rw * 0.5, baseY + boxH * 0.75);
      ctx.lineTo(rx + rw * 0.5, resY);
      ctx.moveTo(rx + rw * 0.5, resY);
      ctx.lineTo(rx + rw * 0.5, outY + 15);
      ctx.lineTo(bx + bw + (isRla ? 36 : 0), outY + 15);
      ctx.stroke();
      ctx.setLineDash([]);
      if (isRla) {
        const py = resY - (resY - (outY + 15)) * u;
        drawDot(ctx, rx + rw * 0.5, py, 2.6, C.purple, 0.98, 4);
      }

      // Right plot: Recall fidelity vs sequence length
      const gx = splitX + 18;
      const gw = W - gx - 18;
      const gy = 44;
      const gh = H - 84;

      drawText(ctx, 'Long-Range Recall Signal', gx, 16, rgba(C.dim), fSmall);
      ctx.fillStyle = rgba(C.line, 0.55);
      for (let i = 1; i <= 3; i++) ctx.fillRect(gx, gy + gh * i * 0.25, gw, 1);
      ctx.fillStyle = rgba(C['line-hi'], 0.85);
      ctx.fillRect(gx, gy, 1, gh);
      ctx.fillRect(gx, gy + gh, gw, 1);
      drawText(ctx, 'context step t →', gx + gw, gy + gh + 8, rgba(C.faint), fSmall, 'right');

      const prog = 0.25 + 0.75 * ((this._t % 4200) / 4200);
      const pts = 56;
      const maxI = Math.max(2, Math.floor(prog * pts));

      // Base curve (decays faster due to single-token bottleneck)
      ctx.beginPath();
      for (let i = 0; i <= maxI; i++) {
        const s = i / pts;
        const val = 0.88 * Math.exp(-s * 1.45) + 0.10 + 0.03 * Math.sin(s * 14);
        const x = gx + s * gw;
        const y = gy + gh * (1 - val);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      drawGlowStroke(ctx, isRla ? C.dim : C.amber, isRla ? 0.55 : 0.92, isRla ? 1.2 : 1.7, isRla ? 0 : 2.5, true);

      // RLA curve (maintains higher recall via auxiliary residual correction)
      if (isRla) {
        ctx.beginPath();
        for (let i = 0; i <= maxI; i++) {
          const s = i / pts;
          const val = 0.30 * Math.exp(-s * 0.9) + 0.64 + 0.025 * Math.sin(s * 11);
          const x = gx + s * gw;
          const y = gy + gh * (1 - val);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        drawGlowStroke(ctx, C.green, 0.95, 1.8, 3, true);
        const lastS = maxI / pts;
        const lastY = gy + gh * (1 - (0.30 * Math.exp(-lastS * 0.9) + 0.64 + 0.025 * Math.sin(lastS * 11)));
        drawDot(ctx, gx + lastS * gw, lastY, 2.8, C.green, 1, 4);
      }
      // Legend
      drawText(ctx, 'RLA / RDN', gx + gw - 4, gy + 6, rgba(isRla ? C.green : C.faint), fSmall, 'right');
      drawText(ctx, 'Base Linear', gx + gw - 4, gy + 21, rgba(isRla ? C.dim : C.amber), fSmall, 'right');
    }

    /* ── 4. MiniMax-M4 Serving Stack & Scale-Out RL Flow ─────────────── */
    _drawM4(ctx, L, C) {
      const W = L.W, H = L.H;
      const fSmall = '400 ' + (L.compact ? 9 : 10.5) + 'px ' + C.mono;
      const fBold = '500 ' + (L.compact ? 9.5 : 11) + 'px ' + C.mono;
      const u = (this._t % 2800) / 2800;

      if (this.mode === 'serving') {
        drawMidText(ctx, 'M4 Long-Context Serving: SSD Offload via MFlashKV + MSA2 Lookahead', W * 0.5, 22, rgba(C.dim), fSmall);
        const stages = [
          { t: 'SSD / NVMe', s: '1M KV · 4KB FP8', c: C.purple },
          { t: 'MFlashKV I/O', s: 'GPU-driven async', c: C.amber },
          { t: 'HBM Buffer', s: 'k=128 · 2048 tok', c: C.blue },
          { t: 'MSA2 + MoE', s: '66B / 2.74T', c: C.green }
        ];
        const pad = 16;
        const gap = L.compact ? 12 : 22;
        const nw = (W - pad * 2 - gap * (stages.length - 1)) / stages.length;
        const nh = 74;
        const ny = 64;

        stages.forEach((st, i) => {
          const nx = pad + i * (nw + gap);
          drawBox(ctx, nx, ny, nw, nh, rgba(st.c, 0.14), rgba(st.c, 0.78), 5);
          drawMidText(ctx, st.t, nx + nw * 0.5, ny + 26, rgba(C.bright), fBold);
          drawMidText(ctx, st.s, nx + nw * 0.5, ny + 48, rgba(C.dim), fSmall);

          if (i < stages.length - 1) {
            const x1 = nx + nw + 2;
            const x2 = nx + nw + gap - 2;
            const ym = ny + nh * 0.5;
            ctx.strokeStyle = rgba(C['line-hi'], 0.9);
            ctx.lineWidth = 1.4;
            ctx.beginPath(); ctx.moveTo(x1, ym); ctx.lineTo(x2, ym); ctx.stroke();
            drawArrowHead(ctx, x2, ym, 0, 5, rgba(st.c, 0.95));
            const p = (u + i * 0.22) % 1;
            drawDot(ctx, x1 + (x2 - x1) * p, ym, 2.6, st.c, 0.95, 3);
          }
        });

        // Bottom throughput callout strip (Ascend 950DT vs GB300 peers)
        const by = ny + nh + 24;
        const bh = H - by - 18;
        drawBox(ctx, pad, by, W - pad * 2, bh, rgba(C.raise, 0.8), rgba(C.line), 4);
        drawText(ctx, 'Ascend 950DT (0.5× HBM Cap / BW vs GB300)', pad + 12, by + 10, rgba(C.dim), fSmall);
        drawText(ctx, '1,589 tps/chip @ 100 tps/user', W - pad - 12, by + 10, rgba(C.green), fBold, 'right');

        const bx = pad + 12, bw = W - pad * 2 - 24, barY = by + 32;
        drawBox(ctx, bx, barY, bw, 10, rgba(C.bg, 0.9), rgba(C.line), 2);
        const pulseW = bw * (0.86 + 0.03 * Math.sin(u * TAU));
        drawBox(ctx, bx + 1, barY + 1, pulseW, 8, rgba(C.green, 0.82), null, 2);
        drawText(ctx, '4× smaller KV footprint + SSD offloading unlocks high concurrency on domestic silicon', bx, barY + 18, rgba(C.faint), fSmall);
      } else {
        drawMidText(ctx, 'Scale-Out → Scale-In: 28 Domain RL Experts → MOPD Consolidation', W * 0.5, 22, rgba(C.dim), fSmall);
        const pad = 16;
        const leftW = L.compact ? 74 : 98;
        const midW = L.compact ? 102 : 140;
        const rightW = L.compact ? 94 : 132;
        const col1 = pad;
        const col2 = pad + leftW + (L.compact ? 22 : 42);
        const col3 = W - pad - rightW;
        const mopdX = col2 + midW + (col3 - (col2 + midW)) * 0.5 - 32;

        // M4 Base
        drawBox(ctx, col1, 78, leftW, 92, rgba(C.blue, 0.14), rgba(C.blue, 0.8), 4);
        drawMidText(ctx, 'M4 Base', col1 + leftW * 0.5, 112, rgba(C.bright), fBold);
        drawMidText(ctx, '+ SFT Cold', col1 + leftW * 0.5, 134, rgba(C.dim), fSmall);

        // Domain experts
        const domains = ['Code & SWE', 'Reasoning', 'Design', 'Computer Use', 'Agent (28×)'];
        const topD = 46;
        const stepD = 36;
        domains.forEach((d, i) => {
          const dy = topD + i * stepD;
          drawBox(ctx, col2, dy, midW, 26, rgba(C.purple, 0.14), rgba(C.purple, 0.72), 3);
          drawMidText(ctx, d, col2 + midW * 0.5, dy + 13, rgba(C.text), fSmall);

          // Fan-out curve
          ctx.strokeStyle = rgba(C.blue, 0.5);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(col1 + leftW, 124);
          ctx.bezierCurveTo(col1 + leftW + 18, 124, col2 - 18, dy + 13, col2, dy + 13);
          ctx.stroke();

          // Fan-in to MOPD
          ctx.strokeStyle = rgba(C.amber, 0.65);
          ctx.beginPath();
          ctx.moveTo(col2 + midW, dy + 13);
          ctx.bezierCurveTo(col2 + midW + 18, dy + 13, mopdX - 16, 124, mopdX, 124);
          ctx.stroke();

          const p = (u + i * 0.18) % 1;
          drawDot(ctx, col2 + midW + (mopdX - col2 - midW) * p, (dy + 13) * (1 - p) + 124 * p, 2.2, C.amber, 0.9, 2.5);
        });

        // MOPD badge
        drawBox(ctx, mopdX, 92, 64, 64, rgba(C.amber, 0.18), rgba(C.amber, 0.85), 4);
        drawMidText(ctx, 'MOPD', mopdX + 32, 116, rgba(C.bright), fBold);
        drawMidText(ctx, 'On-Policy', mopdX + 32, 134, rgba(C.amber), fSmall);

        // Arrow to unified M4
        ctx.strokeStyle = rgba(C.green, 0.9);
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(mopdX + 64, 124); ctx.lineTo(col3 - 4, 124); ctx.stroke();
        drawArrowHead(ctx, col3 - 2, 124, 0, 5.5, rgba(C.green));

        // Unified M4
        drawBox(ctx, col3, 74, rightW, 100, rgba(C.green, 0.18), rgba(C.green, 0.9), 5);
        drawMidText(ctx, 'MiniMax-M4', col3 + rightW * 0.5, 108, rgba(C.bright), fBold);
        drawMidText(ctx, 'Unified Frontier', col3 + rightW * 0.5, 128, rgba(C.green), fSmall);
        drawMidText(ctx, 'Coding & Agent', col3 + rightW * 0.5, 146, rgba(C.dim), fSmall);
      }
    }

    /* ── 5. Ring Sliding Window & StreamingLLM CP Simulator ─────────── */
    _drawRingSwa(ctx, L, C) {
      const W = L.W, H = L.H;
      const fSmall = '400 ' + (L.compact ? 9.5 : 10.5) + 'px ' + C.mono;
      const fBold = '500 ' + (L.compact ? 10 : 11) + 'px ' + C.mono;
      const isStream = this.mode === 'stream';
      const round = this.param >= 0 ? this.param : Math.floor(((this._t % 4800) / 4800) * 3);
      const frac = this.param >= 0 ? 0.5 : ((this._t % 1600) / 1600);
      const cols = [C.red, C.green, C.blue, C.amber];

      // Left: 4 GPU ranks passing KV shards downward in a ring
      const rx = 20;
      const rw = L.compact ? 96 : 124;
      const rh = 34;
      const rGap = 14;
      const startY = 44;
      drawText(ctx, 'CP Ranks (round r=' + round + ')', rx, 18, rgba(C.dim), fSmall);

      for (let i = 0; i < 4; i++) {
        const y = startY + i * (rh + rGap);
        const heldKv = i - round;
        const active = heldKv >= 0;
        drawBox(ctx, rx, y, rw, rh, rgba(cols[i], active ? 0.17 : 0.06), rgba(cols[i], active ? 0.85 : 0.35), 4);
        drawText(ctx, 'rank ' + i, rx + 10, y + 6, rgba(C.bright), fBold);
        const kvTxt = active ? 'holds kv' + heldKv : (isStream ? 'sink kv0' : 'idle');
        drawText(ctx, kvTxt, rx + 10, y + 19, rgba(active ? cols[heldKv] : (isStream ? C.purple : C.faint)), fSmall);

        // Send arc to next rank
        if (i < 3) {
          const ax = rx + rw + 6;
          const y1 = y + rh * 0.5;
          const y2 = y + rh + rGap + rh * 0.5;
          ctx.strokeStyle = rgba(cols[i], round < 2 ? 0.78 : 0.3);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(ax, y1);
          ctx.quadraticCurveTo(ax + 24, (y1 + y2) * 0.5, ax, y2);
          ctx.stroke();
          drawArrowHead(ctx, ax, y2, Math.PI * 0.72, 4.5, rgba(cols[i], 0.9));
          if (round < 2) {
            const py = y1 + (y2 - y1) * frac;
            const px = ax + Math.sin(frac * Math.PI) * 12;
            drawDot(ctx, px, py, 2.3, cols[i], 0.95, 2.5);
          }
        }
      }

      // Right: 4x4 distributed causal sliding-window mask grid
      const gridSize = Math.min(184, H - 64);
      const gx = Math.max(rx + rw + 48, W - gridSize - 26);
      const gy = startY + 2;
      const cell = gridSize / 4;

      drawMidText(ctx, 'Distributed Block Mask (q_i × kv_j)', gx + gridSize * 0.5, 22, rgba(C.dim), fSmall);

      for (let r = 0; r < 4; r++) {
        drawMidText(ctx, 'q' + r, gx - 14, gy + r * cell + cell * 0.5, rgba(cols[r]), fSmall);
        drawMidText(ctx, 'kv' + r, gx + r * cell + cell * 0.5, gy + gridSize + 13, rgba(cols[r]), fSmall);
        for (let c = 0; c < 4; c++) {
          const x = gx + c * cell;
          const y = gy + r * cell;
          const d = r - c;
          const inWindow = d >= 0 && d <= 2;
          const isSink = isStream && c === 0 && d > 2;
          const isCurrent = (d === round) || (isStream && round === 2 && isSink);

          drawBox(ctx, x + 2, y + 2, cell - 4, cell - 4,
            rgba(C.raise, 0.55),
            rgba(isCurrent ? C.bright : C.line, isCurrent ? 0.9 : 0.7), 3);

          if (d === 0) {
            // Diagonal causal SWA triangle
            ctx.fillStyle = rgba(C.blue, isCurrent ? 0.55 : 0.24);
            ctx.beginPath();
            ctx.moveTo(x + 4, y + 4);
            ctx.lineTo(x + 4, y + cell - 4);
            ctx.lineTo(x + cell - 4, y + cell - 4);
            ctx.closePath();
            ctx.fill();
            drawMidText(ctx, 'diag', x + cell * 0.5, y + cell * 0.65, rgba(isCurrent ? C.bright : C.dim), fSmall);
          } else if (d === 1) {
            // Full window overlap
            ctx.fillStyle = rgba(C.green, isCurrent ? 0.45 : 0.20);
            ctx.fillRect(x + 4, y + 4, cell - 8, cell - 8);
            drawMidText(ctx, 'full', x + cell * 0.5, y + cell * 0.5, rgba(isCurrent ? C.bright : C.dim), fSmall);
          } else if (d === 2) {
            // Upper-right trailing window corner
            ctx.fillStyle = rgba(C.amber, isCurrent ? 0.5 : 0.22);
            ctx.beginPath();
            ctx.moveTo(x + 4, y + 4);
            ctx.lineTo(x + cell - 4, y + 4);
            ctx.lineTo(x + cell - 4, y + cell - 4);
            ctx.closePath();
            ctx.fill();
            drawMidText(ctx, 'tail', x + cell * 0.58, y + cell * 0.36, rgba(isCurrent ? C.bright : C.dim), fSmall);
          } else if (isSink) {
            // StreamingLLM sink strip on col 0
            ctx.fillStyle = rgba(C.purple, isCurrent ? 0.65 : 0.32);
            ctx.fillRect(x + 4, y + 4, 10, cell - 8);
            drawMidText(ctx, 'sink', x + cell * 0.6, y + cell * 0.5, rgba(C.purple), fSmall);
          } else if (!inWindow && d > 0) {
            drawMidText(ctx, 'skip', x + cell * 0.5, y + cell * 0.5, rgba(C.faint, 0.55), fSmall);
          }
        }
      }
    }

    /* ── 6. Tree-MSA System Lab (Packing · Scan-Balanced CP · Kernel) ── */
    _drawTreeMsaLab(ctx, L, C) {
      const isOpt = this.param !== 'base';
      if (this.mode === 'packing') {
        this._drawTreeMsaPacking(ctx, L, C, isOpt);
      } else if (this.mode === 'cp') {
        this._drawTreeMsaCp(ctx, L, C, isOpt);
      } else {
        this._drawTreeMsaKernel(ctx, L, C, isOpt);
      }
    }

    _drawTreeMsaPacking(ctx, L, C, isOpt) {
      const W = L.W, H = L.H;
      const stacked = L.compact;
      const pad = 16;
      const fSmall = '400 ' + (stacked ? 9 : 10) + 'px ' + C.mono;
      const fBold = '500 ' + (stacked ? 9.5 : 10.5) + 'px ' + C.mono;
      const u = (this._t % 3600) / 3600;
      const splitX = Math.round(W * 0.44);

      // Left: Prefix tree topology (A-C-E-G-H main line + B, D, F forks)
      const lx = pad, lw = stacked ? (W - pad * 2) : (splitX - pad - 10);
      drawText(ctx, 'Trajectory Prefix Tree (M = 7 blocks)', lx, 16, rgba(C.dim), fSmall);

      const nw = stacked ? 26 : 30, nh = 22;
      const stepX = Math.min(stacked ? 44 : 50, (lw - nw - 12) / 4);
      const t0x = lx + 10;
      const row0y = 48;
      const row1y = 94;
      const mainLabels = ['A', 'C', 'E', 'G', 'H'];
      const forkLabels = ['B', 'D', 'F'];

      // Draw edges first
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 4; i++) {
        ctx.strokeStyle = rgba(C.blue, 0.7);
        ctx.beginPath();
        ctx.moveTo(t0x + i * stepX + nw, row0y + nh * 0.5);
        ctx.lineTo(t0x + (i + 1) * stepX, row0y + nh * 0.5);
        ctx.stroke();
      }
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = rgba(C.amber, 0.7);
        ctx.beginPath();
        ctx.moveTo(t0x + i * stepX + nw * 0.5, row0y + nh);
        ctx.lineTo(t0x + (i + 1) * stepX + nw * 0.5 - 6, row1y);
        ctx.stroke();
      }

      // Main-line nodes
      mainLabels.forEach((lbl, i) => {
        const nx = t0x + i * stepX;
        const pulse = (Math.floor(u * 5) === i) ? 0.30 : 0.16;
        drawBox(ctx, nx, row0y, nw, nh, rgba(C.blue, pulse), rgba(C.blue, 0.85), 4);
        drawMidText(ctx, lbl, nx + nw * 0.5, row0y + nh * 0.5, rgba(C.bright), fBold);
      });
      // Fork nodes
      forkLabels.forEach((lbl, i) => {
        const nx = t0x + (i + 1) * stepX - 6;
        drawBox(ctx, nx, row1y, nw, nh, rgba(C.amber, 0.18), rgba(C.amber, 0.8), 4);
        drawMidText(ctx, lbl, nx + nw * 0.5, row1y + nh * 0.5, rgba(C.bright), fBold);
        drawMidText(ctx, 'P' + (i + 1), nx + nw * 0.5, row1y + nh + 11, rgba(C.faint), fSmall);
      });
      drawText(ctx, 'P4', t0x + 4 * stepX + nw + 6, row0y + 5, rgba(C.blue), fSmall);

      // Context-management replication comparison mini-bars on left bottom (desktop)
      const statY = stacked ? 136 : 144;
      drawText(ctx, 'Context-Mgmt Replication Share', lx, statY, rgba(C.dim), fSmall);
      const reps = [
        { lbl: 'Insertion', pct: 1.0, val: '31.3% (104K)', col: C.red, hi: !isOpt },
        { lbl: 'Deepest', pct: 0.45, val: '14.2% (47K)', col: C.amber, hi: false },
        { lbl: 'Heavy-1st', pct: 0.14, val: '4.3% (14K)', col: C.green, hi: isOpt }
      ];
      reps.forEach((r, idx) => {
        const ry = statY + 20 + idx * 24;
        const barX = lx + 68;
        const barW = Math.max(40, lw - 154);
        drawText(ctx, r.lbl, lx, ry + 1, rgba(r.hi ? C.bright : C.dim), fSmall);
        drawBox(ctx, barX, ry + 2, barW, 10, rgba(C.raise, 0.9), rgba(r.hi ? r.col : C.line, 0.8), 2);
        drawBox(ctx, barX + 1, ry + 3, Math.max(6, (barW - 2) * r.pct), 8, rgba(r.col, r.hi ? 0.82 : 0.35), null, 2);
        drawText(ctx, r.val, lx + lw, ry + 1, rgba(r.hi ? r.col : C.faint), fSmall, 'right');
      });

      // Right: Packed fixed-capacity rows (M = 7 slots per row)
      const rx = stacked ? pad : (splitX + 10);
      const ry0 = stacked ? 228 : 16;
      const rw = stacked ? (W - pad * 2) : (W - rx - pad);

      drawText(ctx,
        isOpt ? 'Heavy-First Order · 9 blocks (1 dup)' : 'Insertion Order · 11 blocks (3 dups)',
        rx, ry0, rgba(isOpt ? C.green : C.red), fBold);

      const rows = isOpt
        ? [
            { tag: 'Row 0 (P4,P3,P2)', items: [
              { t: 'A', c: C.blue }, { t: 'C', c: C.blue }, { t: 'E', c: C.blue },
              { t: 'G', c: C.blue }, { t: 'H', c: C.blue }, { t: 'F', c: C.amber }, { t: 'D', c: C.amber }
            ], dupCount: 0 },
            { tag: 'Row 1 (P1 + free)', items: [
              { t: 'A*', c: C.red }, { t: 'B', c: C.amber }
            ], dupCount: 1 }
          ]
        : [
            { tag: 'Row 0 (P1,P2,P3)', items: [
              { t: 'A', c: C.blue }, { t: 'B', c: C.amber }, { t: 'C', c: C.blue },
              { t: 'D', c: C.amber }, { t: 'E', c: C.blue }, { t: 'F', c: C.amber }
            ], dupCount: 0 },
            { tag: 'Row 1 (P4 split!)', items: [
              { t: 'A*', c: C.red }, { t: 'C*', c: C.red }, { t: 'E*', c: C.red },
              { t: 'G', c: C.blue }, { t: 'H', c: C.blue }
            ], dupCount: 3 }
          ];

      const cellGap = 5;
      const cellW = Math.min(44, Math.floor((rw - cellGap * 6 - 10) / 7));
      const cellH = 28;
      const rowStep = stacked ? 54 : 74;

      rows.forEach((row, rIdx) => {
        const y = ry0 + 26 + rIdx * rowStep;
        drawText(ctx, row.tag, rx, y, rgba(C.dim), fSmall);
        const by = y + 16;
        // Draw capacity outline for 7 slots
        for (let s = 0; s < 7; s++) {
          const cx = rx + s * (cellW + cellGap);
          if (s < row.items.length) {
            const it = row.items[s];
            const isDup = it.t.indexOf('*') >= 0;
            const hi = Math.floor(u * 7) === s;
            drawBox(ctx, cx, by, cellW, cellH,
              rgba(it.c, hi ? 0.34 : (isDup ? 0.24 : 0.16)),
              rgba(it.c, isDup ? 0.95 : 0.82), 4, isDup ? [3, 2] : null);
            drawMidText(ctx, it.t, cx + cellW * 0.5, by + cellH * 0.5, rgba(C.bright), fBold);
          } else {
            drawBox(ctx, cx, by, cellW, cellH, rgba(C.raise, 0.35), rgba(C.line, 0.7), 4, [3, 3]);
            if (rIdx === 1 && s === 4 && isOpt) {
              drawMidText(ctx, 'free', cx + cellW * 0.5, by + cellH * 0.5, rgba(C.faint), fSmall);
            }
          }
        }
        // Capacity cap line M=7
        const capX = rx + 7 * (cellW + cellGap) - 1;
        ctx.strokeStyle = rgba(C['line-hi'], 0.85);
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(capX, by - 4); ctx.lineTo(capX, by + cellH + 4); ctx.stroke();
        ctx.setLineDash([]);
      });

      if (!stacked) {
        const fy = ry0 + 26 + 2 * rowStep + 4;
        drawBox(ctx, rx, fy, rw, 34, rgba(isOpt ? C.green : C.red, 0.10), rgba(isOpt ? C.green : C.red, 0.55), 4);
        drawText(ctx,
          isOpt
            ? 'Heavy-first packs continuing subtree first → only 1 root block A* replicated'
            : 'Insertion order fills Row 0 with early forks → A*, C*, E* duplicated across rows',
          rx + 10, fy + 11, rgba(isOpt ? C.green : C.red), fSmall);
      }
    }

    _drawTreeMsaCp(ctx, L, C, isOpt) {
      const W = L.W, H = L.H;
      const stacked = L.compact;
      const pad = 16;
      const fSmall = '400 ' + (stacked ? 9 : 10) + 'px ' + C.mono;
      const fBold = '500 ' + (stacked ? 9.5 : 10.5) + 'px ' + C.mono;
      const u = (this._t % 3200) / 3200;
      const splitX = Math.round(W * 0.50);

      // Left panel: Scan-balanced vs Contiguous indexer load across 8 CP ranks
      const lw = stacked ? (W - pad * 2) : (splitX - pad - 12);
      const lh = stacked ? 132 : (H - 54);
      drawText(ctx,
        isOpt ? 'Indexer Load / Mean (Scan-Balanced: 1.05 max)' : 'Indexer Load / Mean (Contiguous: 1.65 max)',
        pad, 16, rgba(isOpt ? C.green : C.amber), fBold);

      const loads = isOpt
        ? [1.01, 1.03, 0.98, 1.05, 0.99, 1.02, 0.97, 1.04]
        : [0.52, 0.74, 1.18, 0.68, 1.42, 0.95, 1.65, 0.86];
      const maxVal = 1.9;
      const chartY = 40;
      const chartH = lh - 30;
      const barGap = 8;
      const barW = Math.max(14, (lw - barGap * 7 - 12) / 8);

      // Mean = 1.0 dashed reference
      const meanY = chartY + chartH * (1 - 1.0 / maxVal);
      ctx.strokeStyle = rgba(C.dim, 0.45);
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(pad, meanY); ctx.lineTo(pad + lw, meanY); ctx.stroke();
      ctx.setLineDash([]);
      drawText(ctx, 'mean 1.0', pad + lw, meanY - 12, rgba(C.faint), fSmall, 'right');

      const activeRank = Math.floor(u * 8);
      loads.forEach((v, i) => {
        const bx = pad + i * (barW + barGap);
        const bh = Math.max(8, chartH * (v / maxVal));
        const by = chartY + chartH - bh;
        const col = isOpt ? C.blue : (v > 1.35 ? C.red : C.amber);
        const hi = i === activeRank;
        drawBox(ctx, bx, by, barW, bh, rgba(col, hi ? 0.55 : 0.28), rgba(col, hi ? 0.98 : 0.78), 3);
        drawMidText(ctx, 'r' + i, bx + barW * 0.5, chartY + chartH + 11, rgba(C.dim), fSmall);
      });

      // Right panel: Hierarchical vs Direct Cross-Node History Exchange
      const rx = stacked ? pad : (splitX + 12);
      const ry0 = stacked ? 186 : 16;
      const rw = stacked ? (W - pad * 2) : (W - rx - pad);

      drawText(ctx,
        isOpt ? 'Hierarchical Exchange (12K peak · −77%)' : 'Direct GPU Exchange (98K peak / GPU)',
        rx, ry0, rgba(isOpt ? C.green : C.red), fBold);

      const n0x = rx + 6;
      const n1x = rx + rw - (stacked ? 102 : 122);
      const nw = stacked ? 96 : 116;
      const ny = ry0 + 28;
      const nh = stacked ? 104 : 156;

      drawBox(ctx, n0x, ny, nw, nh, rgba(C.raise, 0.7), rgba(C.blue, 0.6), 5);
      drawBox(ctx, n1x, ny, nw, nh, rgba(C.raise, 0.7), rgba(C.purple, 0.6), 5);
      drawMidText(ctx, 'Node 0 (r0–7)', n0x + nw * 0.5, ny + 14, rgba(C.blue), fSmall);
      drawMidText(ctx, 'Node 1 (r8–15)', n1x + nw * 0.5, ny + 14, rgba(C.purple), fSmall);

      const gStep = (nh - 34) / 4;
      for (let g = 0; g < 4; g++) {
        const gy = ny + 26 + g * gStep;
        const gh = Math.max(14, gStep - 6);
        drawBox(ctx, n0x + 8, gy, nw - 16, gh, rgba(C.blue, 0.14), rgba(C.blue, 0.55), 3);
        drawMidText(ctx, 'GPU ' + g, n0x + nw * 0.5, gy + gh * 0.5, rgba(C.text), fSmall);
        drawBox(ctx, n1x + 8, gy, nw - 16, gh, rgba(C.purple, 0.14), rgba(C.purple, 0.55), 3);
        drawMidText(ctx, 'GPU ' + (g + 8), n1x + nw * 0.5, gy + gh * 0.5, rgba(C.text), fSmall);
      }

      const xFrom = n0x + nw;
      const xTo = n1x;
      const ym = ny + nh * 0.5;
      if (isOpt) {
        // Single deduplicated inter-node link + intra-node fan-out
        ctx.strokeStyle = rgba(C.green, 0.9);
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(xFrom, ym); ctx.lineTo(xTo - 4, ym); ctx.stroke();
        drawArrowHead(ctx, xTo - 2, ym, 0, 5.5, rgba(C.green));
        drawDot(ctx, xFrom + (xTo - xFrom) * u, ym, 3.2, C.green, 0.95, 4);
        drawMidText(ctx, '1× merged', (xFrom + xTo) * 0.5, ym - 14, rgba(C.green), fBold);
        drawMidText(ctx, '155K tok', (xFrom + xTo) * 0.5, ym + 14, rgba(C.dim), fSmall);
      } else {
        // Redundant direct cross-node arrows saturating NICs
        for (let g = 0; g < 4; g++) {
          const gy = ny + 26 + g * gStep + (gStep - 6) * 0.5;
          ctx.strokeStyle = rgba(C.red, 0.65);
          ctx.lineWidth = 1.3;
          ctx.beginPath(); ctx.moveTo(xFrom, gy); ctx.lineTo(xTo - 4, gy); ctx.stroke();
          drawArrowHead(ctx, xTo - 2, gy, 0, 4.5, rgba(C.red, 0.85));
          const p = (u + g * 0.23) % 1;
          drawDot(ctx, xFrom + (xTo - xFrom) * p, gy, 2.3, C.red, 0.9, 2.5);
        }
        drawMidText(ctx, '4× duplicate', (xFrom + xTo) * 0.5, ny - 4, rgba(C.red), fSmall);
        drawMidText(ctx, '661K tok', (xFrom + xTo) * 0.5, ny + nh + 12, rgba(C.red), fSmall);
      }

      if (!stacked) {
        const fy = ny + nh + 18;
        drawBox(ctx, rx, fy, rw, 34, rgba(isOpt ? C.green : C.red, 0.10), rgba(isOpt ? C.green : C.red, 0.55), 4);
        drawText(ctx,
          isOpt ? 'Node-level dedup + one-sided overlap hides remaining comm' : 'Direct transfers resend identical prefix blocks to every GPU',
          rx + 10, fy + 11, rgba(isOpt ? C.green : C.red), fSmall);
      }
    }

    _drawTreeMsaKernel(ctx, L, C, isOpt) {
      const W = L.W, H = L.H;
      const stacked = L.compact;
      const pad = 16;
      const fSmall = '400 ' + (stacked ? 9 : 10) + 'px ' + C.mono;
      const fBold = '500 ' + (stacked ? 9.5 : 10.5) + 'px ' + C.mono;
      const u = (this._t % 3600) / 3600;

      // Tree mask 8x8 tile matrix on left: A, C, E, G, H, F, D, B
      const labels = ['A', 'C', 'E', 'G', 'H', 'F', 'D', 'B'];
      const vis = [
        [1,0,0,0,0,0,0,0], // A
        [2,1,0,0,0,0,0,0], // C
        [2,2,1,0,0,0,0,0], // E
        [2,2,2,1,0,0,0,0], // G
        [2,2,2,2,1,0,0,0], // H
        [2,2,2,0,0,1,0,0], // F (ancestor A,C,E + self F)
        [2,2,0,0,0,0,1,0], // D (ancestor A,C + self D)
        [2,0,0,0,0,0,0,1]  // B (ancestor A + self B)
      ]; // 2=Full, 1=Partial, 0=Empty
      const gridSize = stacked ? 140 : 168;
      const gx = pad + 18;
      const gy = 46;
      const cell = gridSize / 8;
      const hiRow = 5; // Highlight row F

      drawText(ctx, isOpt ? 'Precompiled Tree-Mask Tiles' : 'Expanded Paths (No Sharing)', pad, 14, rgba(isOpt ? C.blue : C.amber), fBold);

      for (let r = 0; r < 8; r++) {
        drawMidText(ctx, labels[r], gx - 10, gy + r * cell + cell * 0.5, rgba(r === hiRow ? C.bright : C.dim), fSmall);
        drawMidText(ctx, labels[r], gx + r * cell + cell * 0.5, gy - 8, rgba(C.dim), fSmall);
        for (let c = 0; c < 8; c++) {
          const x = gx + c * cell;
          const y = gy + r * cell;
          const t = vis[r][c];
          let fill = rgba(C.raise, 0.35);
          if (isOpt) {
            if (t === 2) fill = rgba(C.blue, 0.42);
            else if (t === 1) fill = rgba(C.amber, 0.50);
          } else {
            if (c <= r) fill = rgba(C.red, 0.25); // expanded causal recomputation
          }
          drawBox(ctx, x + 1, y + 1, cell - 2, cell - 2, fill, rgba(C.line, 0.65), 2);
        }
      }
      // Highlight row F
      drawBox(ctx, gx - 1, gy + hiRow * cell - 1, gridSize + 2, cell + 2, null, rgba(C.green, 0.95), 2);

      // Legend under grid
      const legY = gy + gridSize + 10;
      if (isOpt) {
        drawBox(ctx, gx, legY, 10, 10, rgba(C.blue, 0.5), rgba(C.blue, 0.9), 2);
        drawText(ctx, 'Full', gx + 14, legY, rgba(C.dim), fSmall);
        drawBox(ctx, gx + 52, legY, 10, 10, rgba(C.amber, 0.55), rgba(C.amber, 0.9), 2);
        drawText(ctx, 'Partial', gx + 66, legY, rgba(C.dim), fSmall);
        drawBox(ctx, gx + 122, legY, 10, 10, rgba(C.raise, 0.4), rgba(C.line), 2);
        drawText(ctx, 'Skip', gx + 136, legY, rgba(C.dim), fSmall);
      } else {
        drawText(ctx, 'Recomputes A, C, E per path', gx, legY, rgba(C.red), fSmall);
      }

      // Right: Packed-mask bit decode for row F (or speedup bars)
      const rx = stacked ? pad : (gx + gridSize + 30);
      const ry = stacked ? (legY + 26) : 22;
      const rw = W - rx - pad;

      if (isOpt) {
        drawText(ctx, 'Row F Packed Bits → Accumulator Predicates', rx, ry, rgba(C.green), fBold);
        const bits = [1, 1, 1, 0, 0, 1, 0, 0];
        const bGap = 4;
        const bW = Math.min(36, (rw - bGap * 7) / 8);
        const bitY = ry + 26;
        const predY = ry + 78;
        const scanIdx = Math.floor(u * 8);

        bits.forEach((b, i) => {
          const bx = rx + i * (bW + bGap);
          const on = b === 1;
          const active = i === scanIdx;
          drawMidText(ctx, labels[i], bx + bW * 0.5, bitY - 9, rgba(C.faint), fSmall);
          drawBox(ctx, bx, bitY, bW, 22,
            rgba(on ? C.blue : C.raise, active ? 0.5 : (on ? 0.25 : 0.45)),
            rgba(on ? C.blue : C.line, active ? 1.0 : 0.8), 3);
          drawMidText(ctx, String(b), bx + bW * 0.5, bitY + 11, rgba(on ? C.bright : C.faint), fBold);

          // Arrow down to accumulator
          ctx.strokeStyle = rgba(on ? C.green : C.line, on ? 0.75 : 0.45);
          ctx.lineWidth = 1.1;
          ctx.beginPath(); ctx.moveTo(bx + bW * 0.5, bitY + 23); ctx.lineTo(bx + bW * 0.5, predY - 3); ctx.stroke();

          drawBox(ctx, bx, predY, bW, 22,
            rgba(on ? C.green : C.raise, on ? 0.22 : 0.35),
            rgba(on ? C.green : C.line, on ? 0.85 : 0.55), 3);
          drawMidText(ctx, on ? ('a' + i) : '×', bx + bW * 0.5, predY + 11, rgba(on ? C.bright : C.faint), fSmall);
        });

        // MSA2 indexer speedup bars (CP=64, 512K)
        const spY = predY + 38;
        drawText(ctx, 'MSA2 Indexer Forward Speedup (CP=64, 512K)', rx, spY, rgba(C.dim), fSmall);
        const sps = [
          { lbl: 'Re-tok', val: '4.41×', pct: 1.0, col: C.green },
          { lbl: 'Overall', val: '3.09×', pct: 0.70, col: C.blue },
          { lbl: 'Compaction', val: '2.49×', pct: 0.56, col: C.purple }
        ];
        sps.forEach((s, idx) => {
          const y = spY + 18 + idx * 20;
          const bx = rx + 76;
          const bw = Math.max(40, rw - 122);
          drawText(ctx, s.lbl, rx, y, rgba(C.text), fSmall);
          drawBox(ctx, bx, y + 1, bw, 9, rgba(C.raise, 0.9), rgba(C.line), 2);
          drawBox(ctx, bx + 1, y + 2, (bw - 2) * s.pct, 7, rgba(s.col, 0.8), null, 2);
          drawText(ctx, s.val, rx + rw, y, rgba(s.col), fBold, 'right');
        });
      } else {
        drawText(ctx, 'Baseline: Expanded-Path Recomputation', rx, ry, rgba(C.red), fBold);
        const paths = ['Path P1: [A][B]', 'Path P2: [A][C][D]', 'Path P3: [A][C][E][F]', 'Path P4: [A][C][E][G][H]'];
        paths.forEach((p, idx) => {
          const y = ry + 26 + idx * 32;
          drawBox(ctx, rx, y, rw, 24, rgba(C.red, 0.12), rgba(C.red, 0.65), 4);
          drawText(ctx, p, rx + 10, y + 6, rgba(C.bright), fSmall);
          drawText(ctx, idx === 0 ? '1×' : 'recomputes prefix!', rx + rw - 10, y + 6, rgba(idx === 0 ? C.dim : C.red), fSmall, 'right');
        });
        const fy = ry + 162;
        if (fy + 30 < H) {
          drawBox(ctx, rx, fy, rw, 34, rgba(C.red, 0.10), rgba(C.red, 0.55), 4);
          drawText(ctx, '1.00× baseline · 25–83% wasted tokens across agent RL', rx + 10, fy + 11, rgba(C.red), fSmall);
        }
      }
    }

    /* ── 7. MGraph Dependency Lab (Compile · Diagnosis · Replay) ────── */
    _drawMGraphLab(ctx, L, C) {
      const isOpt = this.param !== 'base';
      if (this.mode === 'compile') {
        this._drawMGraphCompile(ctx, L, C, isOpt);
      } else if (this.mode === 'diag') {
        this._drawMGraphDiag(ctx, L, C, isOpt);
      } else {
        this._drawMGraphSim(ctx, L, C, isOpt);
      }
    }

    _drawMGraphCompile(ctx, L, C, isOpt) {
      const W = L.W, H = L.H;
      const stacked = L.compact;
      const pad = 16;
      const fSmall = '400 ' + (stacked ? 9 : 10) + 'px ' + C.mono;
      const fBold = '500 ' + (stacked ? 9.5 : 10.5) + 'px ' + C.mono;
      const u = (this._t % 3600) / 3600;

      // Top strip: Unified timing model equation & node lifecycle
      drawText(ctx,
        isOpt ? 'Compile Structure First, Bind Timing Afterward' : 'Baseline: Trace-Inferred Per-Rank Graphs',
        pad, 14, rgba(isOpt ? C.blue : C.red), fBold);

      const boxY = 38;
      const boxH = stacked ? 94 : 98;
      if (isOpt) {
        const c1w = stacked ? (W - pad * 2) * 0.45 : (W - pad * 2) * 0.31;
        const c2w = stacked ? (W - pad * 2) * 0.48 : (W - pad * 2) * 0.31;
        const c3w = (W - pad * 2) - c1w - c2w - 28;
        const x1 = pad, x2 = x1 + c1w + 14, x3 = x2 + c2w + 14;

        drawBox(ctx, x1, boxY, c1w, boxH, rgba(C.blue, 0.13), rgba(C.blue, 0.78), 5);
        drawText(ctx, '1. Static Pattern IR', x1 + 10, boxY + 10, rgba(C.blue), fBold);
        drawText(ctx, 'PipelineIR → OperationIR', x1 + 10, boxY + 30, rgba(C.text), fSmall);
        drawText(ctx, 'PP distinct patterns', x1 + 10, boxY + 48, rgba(C.dim), fSmall);
        drawText(ctx, '100K GPUs = 7.4 MB', x1 + 10, boxY + 68, rgba(C.green), fBold);

        drawBox(ctx, x2, boxY, c2w, boxH, rgba(C.purple, 0.13), rgba(C.purple, 0.78), 5);
        drawText(ctx, '2. Semantic Binding', x2 + 10, boxY + 10, rgba(C.purple), fBold);
        drawText(ctx, 'EventTracker (~0.6%)', x2 + 10, boxY + 30, rgba(C.text), fSmall);
        drawText(ctx, 'KernelTracker (0.38%)', x2 + 10, boxY + 48, rgba(C.dim), fSmall);
        drawText(ctx, '<0.1% prod overhead', x2 + 10, boxY + 68, rgba(C.green), fBold);

        if (!stacked) {
          drawBox(ctx, x3, boxY, c3w, boxH, rgba(C.green, 0.13), rgba(C.green, 0.78), 5);
          drawText(ctx, '3. Immutable X', x3 + 10, boxY + 10, rgba(C.green), fBold);
          drawText(ctx, 'Observation passes', x3 + 10, boxY + 30, rgba(C.text), fSmall);
          drawText(ctx, 'Diagnosis backtrack', x3 + 10, boxY + 48, rgba(C.text), fSmall);
          drawText(ctx, 'Copy-on-write replay', x3 + 10, boxY + 68, rgba(C.text), fSmall);
        }

        // Animated flow arrows
        const ym = boxY + boxH * 0.5;
        ctx.strokeStyle = rgba(C.blue, 0.9); ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(x1 + c1w + 1, ym); ctx.lineTo(x2 - 3, ym); ctx.stroke();
        drawArrowHead(ctx, x2 - 1, ym, 0, 5, rgba(C.blue));
        drawDot(ctx, x1 + c1w + 12 * u, ym, 2.5, C.blue, 0.95, 3);
        if (!stacked) {
          ctx.strokeStyle = rgba(C.purple, 0.9);
          ctx.beginPath(); ctx.moveTo(x2 + c2w + 1, ym); ctx.lineTo(x3 - 3, ym); ctx.stroke();
          drawArrowHead(ctx, x3 - 1, ym, 0, 5, rgba(C.purple));
          drawDot(ctx, x2 + c2w + 12 * ((u + 0.5) % 1), ym, 2.5, C.purple, 0.95, 3);
        }
      } else {
        drawBox(ctx, pad, boxY, W - pad * 2, boxH, rgba(C.red, 0.10), rgba(C.red, 0.65), 5, [4, 3]);
        drawText(ctx, 'Trace-Inferred Graph Problems at Scale', pad + 12, boxY + 12, rgba(C.red), fBold);
        drawText(ctx, '• 100K separate rank graphs ≈ 46.4 GB (>6,000× larger than MGraph)', pad + 12, boxY + 34, rgba(C.text), fSmall);
        drawText(ctx, '• Dropped event or sub-ms clock skew breaks inferred cross-rank links', pad + 12, boxY + 54, rgba(C.text), fSmall);
        drawText(ctx, '• Combined 1F1B stream interleaving hides true causal wait reasons', pad + 12, boxY + 74, rgba(C.dim), fSmall);
      }

      // Bottom strip: Unified Timing Model breakdown
      const ty = boxY + boxH + 22;
      const th = H - ty - 16;
      drawBox(ctx, pad, ty, W - pad * 2, th, rgba(C.raise, 0.85), rgba(C.line), 5);
      drawText(ctx, 'Unified Timing Model:  s_v = r_v + g_v   ·   e_v = s_v + d_v   ·   T_end = max_C Σ (d_v + g_v)',
        pad + 12, ty + 10, rgba(C.bright), fSmall);

      const barY = ty + 34;
      const barH = 30;
      const bx0 = pad + 12;
      const bw = W - pad * 2 - 24;
      const wPred = bw * 0.22;
      const wGap = bw * 0.18;
      const wWait = bw * 0.24;
      const wBody = bw - wPred - wGap - wWait;

      drawBox(ctx, bx0, barY, wPred - 2, barH, rgba(C.line, 0.5), rgba(C['line-hi']), 3);
      drawMidText(ctx, 'pred (e_u ≤ r_v)', bx0 + wPred * 0.5, barY + barH * 0.5, rgba(C.dim), fSmall);

      drawBox(ctx, bx0 + wPred, barY, wGap - 2, barH, rgba(C.amber, 0.22), rgba(C.amber, 0.85), 3, [3, 2]);
      drawMidText(ctx, 'start gap g_v', bx0 + wPred + wGap * 0.5, barY + barH * 0.5, rgba(C.amber), fBold);

      drawBox(ctx, bx0 + wPred + wGap, barY, wWait - 2, barH, rgba(C.purple, 0.16), rgba(C.purple, 0.75), 3, [4, 2]);
      drawMidText(ctx, 'barrier wait w_p', bx0 + wPred + wGap + wWait * 0.5, barY + barH * 0.5, rgba(C.purple), fSmall);

      drawBox(ctx, bx0 + wPred + wGap + wWait, barY, wBody, barH, rgba(C.blue, 0.24), rgba(C.blue, 0.9), 3);
      drawMidText(ctx, 'exec / comm body c_p', bx0 + wPred + wGap + wWait + wBody * 0.5, barY + barH * 0.5, rgba(C.bright), fBold);

      // Animated sweep cursor
      const scanX = bx0 + bw * u;
      drawDot(ctx, scanX, barY + barH + 10, 2.8, isOpt ? C.green : C.red, 0.95, 3);
      drawText(ctx, 'r_v', bx0 + wPred - 4, barY + barH + 6, rgba(C.faint), fSmall);
      drawText(ctx, 's_v', bx0 + wPred + wGap - 4, barY + barH + 6, rgba(C.amber), fSmall);
      drawText(ctx, 'ρ_K', bx0 + wPred + wGap + wWait - 4, barY + barH + 6, rgba(C.purple), fSmall);
      drawText(ctx, 'e_v', bx0 + bw - 14, barY + barH + 6, rgba(C.blue), fSmall);
    }

    _drawMGraphDiag(ctx, L, C, isOpt) {
      const W = L.W, H = L.H;
      const stacked = L.compact;
      const pad = 16;
      const fSmall = '400 ' + (stacked ? 8.8 : 9.8) + 'px ' + C.mono;
      const fBold = '500 ' + (stacked ? 9.3 : 10.3) + 'px ' + C.mono;
      const u = (this._t % 3800) / 3800;
      const splitX = Math.round(W * 0.62);

      // Left: 5 ranks (rank 0 throttled MLP → ranks 1-3 wait in combine → rank 4 PP bubble)
      const lw = stacked ? (W - pad * 2) : (splitX - pad - 12);
      drawText(ctx,
        isOpt ? 'Rendezvous Backtracking (Skips Barrier Waiters)' : 'Baseline: Duration-Only Ranking',
        pad, 14, rgba(isOpt ? C.green : C.red), fBold);

      const x0 = pad + 44;
      const tw = lw - 48;
      const rowH = 26;
      const rowGap = 7;
      const startY = 38;
      const wAttn = tw * 0.16;
      const wMlp = tw * 0.18;
      const wExtra = tw * 0.30;
      const wComb = tw * 0.18;
      const wFwd = tw * 0.16;
      const xComb = x0 + wAttn + wMlp + wExtra;

      for (let r = 0; r < 4; r++) {
        const y = startY + r * (rowH + rowGap);
        drawText(ctx, 'rank ' + r, pad, y + 7, rgba(r === 0 ? C.bright : C.dim), fSmall);
        drawBox(ctx, x0, y, wAttn - 2, rowH, rgba(C.blue, 0.16), rgba(C.blue, 0.55), 3);
        drawMidText(ctx, 'attn', x0 + wAttn * 0.5, y + rowH * 0.5, rgba(C.text), fSmall);

        if (r === 0) {
          drawBox(ctx, x0 + wAttn, y, wMlp + wExtra - 2, rowH,
            rgba(C.red, isOpt ? 0.30 : 0.16), rgba(C.red, isOpt ? 0.95 : 0.65), 3);
          drawMidText(ctx, 'MLP + throttled (Δd)', x0 + wAttn + (wMlp + wExtra) * 0.5, y + rowH * 0.42, rgba(C.bright), fBold);
        } else {
          drawBox(ctx, x0 + wAttn, y, wMlp - 2, rowH, rgba(C.blue, 0.16), rgba(C.blue, 0.55), 3);
          drawMidText(ctx, 'mlp', x0 + wAttn + wMlp * 0.5, y + rowH * 0.5, rgba(C.text), fSmall);
          drawBox(ctx, x0 + wAttn + wMlp, y, wExtra - 2, rowH,
            rgba(isOpt ? C.line : C.amber, isOpt ? 0.35 : 0.24),
            rgba(isOpt ? C.dim : C.red, isOpt ? 0.55 : 0.85), 3, [3, 2]);
          drawMidText(ctx, isOpt ? 'wait (skipped)' : 'blamed!', x0 + wAttn + wMlp + wExtra * 0.5, y + rowH * 0.5,
            rgba(isOpt ? C.faint : C.red), fSmall);
        }
        drawBox(ctx, xComb, y, wComb - 2, rowH, rgba(C.purple, 0.22), rgba(C.purple, 0.8), 3);
        drawMidText(ctx, 'combine', xComb + wComb * 0.5, y + rowH * 0.5, rgba(C.bright), fSmall);
      }

      // Rank 4 downstream PP stage
      const y4 = startY + 4 * (rowH + rowGap) + 4;
      drawText(ctx, 'rank 4', pad, y4 + 7, rgba(C.dim), fSmall);
      drawBox(ctx, x0, y4, xComb + wComb - x0 - 2, rowH, rgba(C.line, 0.35), rgba(C.dim, 0.5), 3, [4, 3]);
      drawMidText(ctx, 'PP stage 1 bubble (propagated)', x0 + (xComb + wComb - x0) * 0.5, y4 + rowH * 0.5, rgba(C.faint), fSmall);
      drawBox(ctx, xComb + wComb, y4, wFwd, rowH, rgba(C.blue, 0.20), rgba(C.blue, 0.75), 3);
      drawMidText(ctx, 'fwd', xComb + wComb + wFwd * 0.5, y4 + rowH * 0.5, rgba(C.bright), fSmall);

      if (isOpt) {
        // Animated backward backtrack path: rank4 fwd -> rank3 combine -> jump up to rank0 combine -> rank0 MLP!
        const p1 = { x: xComb + wComb + wFwd * 0.5, y: y4 };
        const p2 = { x: xComb - 1, y: startY + 3 * (rowH + rowGap) + rowH };
        const p3 = { x: xComb - 1, y: startY + rowH - 2 };
        const p4 = { x: x0 + wAttn + 8, y: startY + rowH - 2 };

        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
        drawGlowStroke(ctx, C.amber, 0.9, 2.0, 4, true);
        drawArrowHead(ctx, p4.x, p4.y, Math.PI, 6, rgba(C.amber));

        // Animated tracer dot traveling backward
        let dx, dy;
        if (u < 0.33) {
          const s = u / 0.33; dx = p1.x + (p2.x - p1.x) * s; dy = p1.y + (p2.y - p1.y) * s;
        } else if (u < 0.66) {
          const s = (u - 0.33) / 0.33; dx = p2.x + (p3.x - p2.x) * s; dy = p2.y + (p3.y - p2.y) * s;
        } else {
          const s = (u - 0.66) / 0.34; dx = p3.x + (p4.x - p3.x) * s; dy = p3.y + (p4.y - p3.y) * s;
        }
        drawDot(ctx, dx, dy, 3.2, C.amber, 0.98, 4);
      }

      // Right: 2x2 Fault Taxonomy & Production Fault A vs Fault B profile
      const rx = stacked ? pad : (splitX + 8);
      const ry0 = stacked ? (y4 + rowH + 16) : 14;
      const rw = W - rx - pad;
      drawText(ctx, 'Evidence Profile (Δd vs Δg)', rx, ry0, rgba(C.dim), fBold);

      const cards = [
        {
          title: 'Fault A · 1 Throttled GPU',
          detail: '2.23M → 3,342 nodes · 99.5% on r_A',
          bar: 0.95, lbl: 'Δd ~95%', col: C.blue,
          status: isOpt ? 'GPU clock throttle ✓' : '101 victims mixed ✗'
        },
        {
          title: 'Fault B · Host ECC Storm',
          detail: '30.78M → 4,426 · all GPUs on 1 host',
          bar: 0.75, lbl: 'Δg ~75%', col: C.amber,
          status: isOpt ? 'Host CPU stall ✓' : '39.1% missed ✗'
        }
      ];
      cards.forEach((cd, idx) => {
        const cy = ry0 + 24 + idx * (stacked ? 56 : 104);
        const ch = stacked ? 50 : 94;
        drawBox(ctx, rx, cy, rw, ch, rgba(cd.col, 0.10), rgba(isOpt ? cd.col : C.red, 0.7), 5);
        drawText(ctx, cd.title, rx + 10, cy + 8, rgba(C.bright), fBold);
        if (!stacked) drawText(ctx, cd.detail, rx + 10, cy + 26, rgba(C.dim), fSmall);
        const by = stacked ? (cy + 27) : (cy + 48);
        const bw = rw - 82;
        drawBox(ctx, rx + 10, by, bw, 10, rgba(C.raise, 0.9), rgba(C.line), 2);
        drawBox(ctx, rx + 11, by + 1, (bw - 2) * cd.bar, 8, rgba(cd.col, 0.85), null, 2);
        drawText(ctx, cd.lbl, rx + rw - 10, by - 1, rgba(cd.col), fSmall, 'right');
        if (!stacked) drawText(ctx, cd.status, rx + 10, cy + 68, rgba(isOpt ? C.green : C.red), fBold);
      });
    }

    _drawMGraphSim(ctx, L, C, isOpt) {
      const W = L.W, H = L.H;
      const stacked = L.compact;
      const pad = 16;
      const fSmall = '400 ' + (stacked ? 8.8 : 9.8) + 'px ' + C.mono;
      const fBold = '500 ' + (stacked ? 9.3 : 10.3) + 'px ' + C.mono;
      const u = (this._t % 3600) / 3600;
      const splitX = Math.round(W * 0.56);

      const lw = stacked ? (W - pad * 2) : (splitX - pad - 10);
      drawText(ctx,
        isOpt ? 'Gap-Preserving Replay Across Rendezvous' : 'Baseline: No Rendezvous / Zero Start-Gap',
        pad, 14, rgba(isOpt ? C.green : C.red), fBold);

      // Two scenarios stacked on left: (a) Shorten off-path C -> absorbed; (b) Shorten on-path B -> step faster
      const scens = [
        {
          lbl: 'Edit 1: Shorten off-path C (rank 1)',
          r0: [0.22, 0.34, 0.18, 0.16], // A, B, body, D
          r1C: 0.14, r1Gap: isOpt ? 0.08 : 0.0, r1Wait: isOpt ? 0.34 : 0.16,
          endDelta: isOpt ? 'unchanged (absorbed by wait)' : 'false speedup!'
        },
        {
          lbl: 'Edit 2: Shorten critical-path B (rank 0)',
          r0: [0.22, 0.22, 0.18, 0.16], // B shortened by 0.12
          r1C: 0.22, r1Gap: isOpt ? 0.08 : 0.0, r1Wait: isOpt ? 0.14 : 0.26,
          endDelta: isOpt ? 'step ends −12% earlier ✓' : 'wrong barrier shift!'
        }
      ];

      const x0 = pad + 42;
      const tw = lw - 46;
      const rh = 20;
      const origEndX = x0 + tw * 0.90;

      scens.forEach((sc, idx) => {
        const sy = 38 + idx * 102;
        drawText(ctx, sc.lbl, pad, sy, rgba(C.dim), fSmall);
        drawText(ctx, sc.endDelta, pad + lw, sy, rgba(isOpt ? (idx === 1 ? C.green : C.dim) : C.red), fSmall, 'right');

        // Original step end dashed line
        ctx.strokeStyle = rgba(C['line-hi'], 0.65);
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(origEndX, sy + 16); ctx.lineTo(origEndX, sy + 64); ctx.stroke();
        ctx.setLineDash([]);

        // Rank 0
        const y0 = sy + 18;
        drawText(ctx, 'r0', pad, y0 + 4, rgba(C.dim), fSmall);
        let cx = x0;
        const r0Lbls = ['A', 'B', 'body', 'D'];
        const r0Cols = [C.blue, idx === 1 ? C.green : C.blue, C.purple, C.blue];
        sc.r0.forEach((frac, j) => {
          const w = tw * frac;
          drawBox(ctx, cx, y0, w - 2, rh, rgba(r0Cols[j], j === 1 && idx === 1 ? 0.30 : 0.18), rgba(r0Cols[j], 0.8), 3);
          drawMidText(ctx, r0Lbls[j], cx + w * 0.5, y0 + rh * 0.5, rgba(C.bright), fSmall);
          cx += w;
        });
        const newEndX = cx;

        // Rank 1
        const y1 = y0 + rh + 6;
        drawText(ctx, 'r1', pad, y1 + 4, rgba(C.dim), fSmall);
        let x1 = x0;
        const wC = tw * sc.r1C;
        drawBox(ctx, x1, y1, wC - 2, rh, rgba(idx === 0 ? C.amber : C.blue, 0.24), rgba(idx === 0 ? C.amber : C.blue, 0.85), 3);
        drawMidText(ctx, 'C', x1 + wC * 0.5, y1 + rh * 0.5, rgba(C.bright), fSmall);
        x1 += wC;

        if (sc.r1Gap > 0) {
          const wG = tw * sc.r1Gap;
          drawBox(ctx, x1, y1, wG - 2, rh, rgba(C.amber, 0.16), rgba(C.amber, 0.8), 3, [2, 2]);
          drawMidText(ctx, 'g', x1 + wG * 0.5, y1 + rh * 0.5, rgba(C.amber), fSmall);
          x1 += wG;
        }

        const wW = tw * sc.r1Wait;
        drawBox(ctx, x1, y1, wW - 2, rh, rgba(C.line, 0.35), rgba(C.dim, 0.55), 3, [3, 2]);
        drawMidText(ctx, 'wait', x1 + wW * 0.5, y1 + rh * 0.5, rgba(C.faint), fSmall);
        x1 += wW;

        const wB = tw * 0.18;
        drawBox(ctx, x1, y1, wB - 2, rh, rgba(C.purple, 0.20), rgba(C.purple, 0.8), 3);
        drawMidText(ctx, 'body', x1 + wB * 0.5, y1 + rh * 0.5, rgba(C.bright), fSmall);
        x1 += wB;
        const wE = tw * 0.14;
        drawBox(ctx, x1, y1, wE - 2, rh, rgba(C.blue, 0.18), rgba(C.blue, 0.8), 3);
        drawMidText(ctx, 'E', x1 + wE * 0.5, y1 + rh * 0.5, rgba(C.bright), fSmall);

        // Animated gain arrow on Edit 2
        if (idx === 1 && isOpt) {
          const ay = y0 + rh + 2;
          ctx.strokeStyle = rgba(C.green, 0.9); ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(origEndX, ay); ctx.lineTo(newEndX + 3, ay); ctx.stroke();
          drawArrowHead(ctx, newEndX + 1, ay, Math.PI, 5, rgba(C.green));
          drawDot(ctx, origEndX - (origEndX - newEndX) * u, ay, 2.5, C.green, 0.95, 3);
        }
      });

      // Right: Ablation comparison (Full vs No Gap vs No Rendezvous on MoE balancing)
      const rx = stacked ? pad : (splitX + 12);
      const ry0 = stacked ? 242 : 14;
      const rw = W - rx - pad;
      drawText(ctx, 'MoE Load-Balance Replay Ablation', rx, ry0, rgba(C.dim), fBold);

      const abls = [
        { lbl: 'Full (Gap + Rend.)', val: '+6.28%', pct: 0.61, col: C.green, hi: isOpt },
        { lbl: 'No Start Gap', val: '+10.33% (1.6×)', pct: 1.0, col: C.amber, hi: !isOpt },
        { lbl: 'No Rendezvous', val: '−0.83% (wrong!)', pct: 0.12, col: C.red, hi: !isOpt }
      ];
      abls.forEach((a, idx) => {
        const y = ry0 + 28 + idx * (stacked ? 28 : 48);
        drawText(ctx, a.lbl, rx, y, rgba(a.hi ? C.bright : C.dim), fSmall);
        drawText(ctx, a.val, rx + rw, y, rgba(a.col), fBold, 'right');
        const by = y + 14;
        drawBox(ctx, rx, by, rw, 10, rgba(C.raise, 0.9), rgba(a.hi ? a.col : C.line, 0.8), 2);
        drawBox(ctx, rx + 1, by + 1, Math.max(8, (rw - 2) * a.pct), 8, rgba(a.col, a.hi ? 0.85 : 0.35), null, 2);
      });

      if (!stacked) {
        const fy = ry0 + 178;
        drawBox(ctx, rx, fy, rw, 60, rgba(isOpt ? C.green : C.red, 0.10), rgba(isOpt ? C.green : C.red, 0.6), 5);
        drawText(ctx, isOpt ? 'Pre-Deployment Validation' : 'Why Ablated Replay Fails', rx + 10, fy + 10, rgba(isOpt ? C.green : C.red), fBold);
        drawText(ctx, isOpt ? '5/5 direction match (incl. 0-gain Job B)' : 'No rendezvous flips sign; no gap over-', rx + 10, fy + 28, rgba(C.text), fSmall);
        drawText(ctx, isOpt ? '~1.9 pp MAE · >15% prod TFLOPs gain' : 'states MoE gains by 1.6× on real traces', rx + 10, fy + 43, rgba(C.dim), fSmall);
      }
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

  global.PaperViz = {
    mount(container, opts) {
      if (!container || container.nodeType !== 1) {
        throw new Error('PaperViz.mount: a DOM element is required');
      }
      const existing = PAPER_INSTANCES.get(container);
      if (existing && !existing.destroyed) return existing;
      const inst = new PaperDiag(container, opts || {});
      PAPER_INSTANCES.set(container, inst);
      return inst;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
