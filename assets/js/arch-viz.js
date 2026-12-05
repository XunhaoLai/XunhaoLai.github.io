/*! arch-viz.js — causal transformer decode visualiser (terminal-flat).
 *
 * A wordless diagram of autoregressive decoding. A short context of tokens
 * sits at the bottom; the newest one is the query. Its hidden state climbs a
 * residual stream through a few layers, and every layer is an attention band
 * followed by a Mixture-of-Experts band:
 *
 *   out      the emitted token, which then drops back into the sequence
 *   layer 3  moe   [    ][    ][    ][    ][    ][    ]   top-k experts fire
 *            attn  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·     sparse, causal: leftwards only
 *   layer 2  moe / attn
 *   layer 1  moe / attn
 *   tokens   ●  ●  ●  ●  ●  ○  ○  ○  ○  ○  ○
 *            arcs under the row show which earlier tokens the active layer read
 *
 * The pass loops by itself: lift, climb (attention then experts in every
 * layer), emit, return. When the row is full the sequence slides left by one
 * token and decoding carries on. Click a token to pin it as the query and
 * replay that step; click the pinned token again to let the loop move on.
 *
 * No numbers and no prose on screen. The patterns are deterministic
 * illustrations of causal sparse attention (a local window behind the query,
 * the first token as a sink, one or two long-range links) and top-k expert
 * routing — they are not measurements of any particular model.
 *
 * Classic script, no modules, no dependencies, no network.
 * Public API: window.ArchViz = { mount(container, opts) -> instance }
 */

(function (global) {
  'use strict';

  /* ------------------------------------------------------------------ *
   * constants
   * ------------------------------------------------------------------ */

  const PASS_MS = 3200;      // one decode step: lift → climb → emit → return
  const HOLD_MS = 420;       // rest on the finished frame
  const F_LIFT = 0.07;       // the residual stream grows out of the token row
  const F_CLIMB = 0.76;      // ...then climbs every layer
  const F_EMIT = 0.84;       // ...the next token is emitted at the top
  const F_RET = 0.94;        // ...it drops back into the sequence
  const ATTN_SPLIT = 0.55;   // inside one layer: attention first, then experts
  const LAYERS = 3;
  const START_FILLED = 6;    // tokens already in the context when the loop starts
  const TOP_K = 2;           // experts one layer routes a token to
  const FS = 10.5;           // label size (px)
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

  /* ------------------------------------------------------------------ *
   * helpers
   * ------------------------------------------------------------------ */

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function clamp01(v) { return clamp(v, 0, 1); }
  function clampInt(v, lo, hi) {
    let n = Math.round(Number(v));
    if (!isFinite(n)) n = lo;
    return clamp(n, lo, hi);
  }
  function ease(t) { t = clamp01(t); return t * t * (3 - 2 * t); }

  function now() {
    return (global.performance && global.performance.now) ? global.performance.now() : Date.now();
  }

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
      return { r: r, g: g, b: b, a: a };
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

  /** Read every token fresh — nothing is cached across a theme switch. */
  function readTheme() {
    const root = (typeof document !== 'undefined' && document.documentElement) || null;
    const out = {};
    Object.keys(COLOR_FALLBACK).forEach((k) => {
      let raw = '';
      if (root && typeof global.getComputedStyle === 'function') {
        try { raw = global.getComputedStyle(root).getPropertyValue('--' + k); } catch (e) { raw = ''; }
      }
      out[k] = parseColor(raw) || parseColor(COLOR_FALLBACK[k]) || { r: 0, g: 0, b: 0, a: 1 };
    });
    let mono = '';
    if (root && typeof global.getComputedStyle === 'function') {
      try { mono = global.getComputedStyle(root).getPropertyValue('--mono'); } catch (e) { mono = ''; }
    }
    out.mono = String(mono || '').trim() || MONO_FALLBACK;
    return out;
  }

  /* ------------------------------------------------------------------ *
   * deterministic patterns — pure functions of (step, layer, query, cols)
   * ------------------------------------------------------------------ */

  const attnCache = new Map();
  const expertCache = new Map();

  function remember(cache, key, value) {
    if (cache.size > 4000) cache.clear();
    cache.set(key, value);
    return value;
  }

  /**
   * Which columns one layer reads for one query. Causal: nothing to the right
   * of the query ever lights up. Sparse: the query itself, the first token as
   * a sink, a short window right behind the query, and a long-range link or
   * two into the earlier context.
   */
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
    // a short window right behind the query, and one or two long-range links:
    // both scale with the context, so a short row stays visibly sparse
    const win = Math.min(2 + (layer % 2), Math.max(1, Math.round(q * 0.3)));
    for (let d = 1; d <= win; d++) add(q - d, 0.92 - d * 0.13);
    const extra = Math.min(1 + Math.floor(rnd() * 2), Math.max(0, Math.round(q * 0.2)));
    for (let i = 0; i < extra; i++) add(Math.floor(rnd() * (q + 1)), 0.35 + rnd() * 0.4);

    const out = Array.from(set.entries())
      .map((e) => ({ c: e[0], w: e[1] }))
      .sort((a, b) => a.c - b.c);
    return remember(attnCache, key, out);
  }

  /** The top-k experts one layer routes a token to, out of the whole bank. */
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
      out.push({ e: e, w: 0.55 + rnd() * 0.45 });
    }
    out.sort((a, b) => a.e - b.e);
    return remember(expertCache, key, out);
  }

  /* ------------------------------------------------------------------ *
   * instance
   * ------------------------------------------------------------------ */

  const INSTANCES = new WeakMap();

  class Arch {
    constructor(container, opts) {
      opts = opts || {};
      this.container = container;
      this.full = opts.full === true;
      this.step = 0;                 // how many tokens have been decoded so far
      this.filled = START_FILLED;    // tokens in the row; the query is the last one
      this._seeded = false;
      this.pinned = false;
      this.hover = -1;
      this.destroyed = false;
      this._raf = 0;
      this._t0 = 0;
      this._p = 0;
      this._layout = null;
      this._theme = readTheme();

      this._buildDom();
      this._bind();
      this.redraw();
      this._start();
    }

    /* ---------------- DOM ---------------- */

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
      live.className = 'av-live';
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
        this._draw();
      };
      this._onLeave = () => {
        if (this.hover < 0) return;
        this.hover = -1;
        this.canvas.style.cursor = 'default';
        this._draw();
      };
      this.canvas.addEventListener('click', this._onClick);
      this.canvas.addEventListener('pointermove', this._onMove);
      this.canvas.addEventListener('pointerleave', this._onLeave);

      this._onTheme = () => {
        this._theme = readTheme();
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
        this._onMq = () => { this._stop(); this._start(); };
        if (typeof this._mq.addEventListener === 'function') this._mq.addEventListener('change', this._onMq);
        else if (typeof this._mq.addListener === 'function') this._mq.addListener(this._onMq);
      } catch (e) { this._mq = null; }

      if (typeof global.ResizeObserver === 'function') {
        this._ro = new global.ResizeObserver(() => { this.redraw(); });
        this._ro.observe(this.container);
      }

      // a panel in a hidden view, or one scrolled out of sight, must not keep painting
      this._visible = true;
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

    /* ---------------- public ---------------- */

    reducedMotion() {
      return !!(this._mq && this._mq.matches);
    }

    /** Pin one column as the query and replay that step until released. */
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

    redraw() {
      if (this.destroyed) return;
      const W = Math.floor(this.root.clientWidth || 0);
      if (W <= 0) return;   // not laid out yet — the ResizeObserver will call back
      const L = this._layoutFor(W);
      this._layout = L;
      if (!this._seeded) {
        // the first layout decides how long the starting context is
        this._seeded = true;
        this.filled = clampInt(START_FILLED, 1, L.cols - 2);
      } else {
        this.filled = clampInt(this.filled, 1, L.cols - 1);
      }
      this._theme = readTheme();

      const dpr = clamp(global.devicePixelRatio || 1, 1, 3);
      const pw = Math.round(L.W * dpr);
      const ph = Math.round(L.H * dpr);
      if (this.canvas.width !== pw || this.canvas.height !== ph) {
        this.canvas.width = pw;
        this.canvas.height = ph;
      }
      this.canvas.style.width = '100%';
      this.canvas.style.height = L.H + 'px';
      this._draw();
    }

    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      this._stop();
      this.canvas.removeEventListener('click', this._onClick);
      this.canvas.removeEventListener('pointermove', this._onMove);
      this.canvas.removeEventListener('pointerleave', this._onLeave);
      document.removeEventListener('xh:theme', this._onTheme);
      document.removeEventListener('visibilitychange', this._onVisibility);
      if (this._mq) {
        try {
          if (typeof this._mq.removeEventListener === 'function') this._mq.removeEventListener('change', this._onMq);
          else if (typeof this._mq.removeListener === 'function') this._mq.removeListener(this._onMq);
        } catch (e) { /* noop */ }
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
      this.ctx = null;
      INSTANCES.delete(this.container);
    }

    /* ---------------- animation ---------------- */

    _start() {
      if (this.destroyed) return;
      if (this._visible === false) return;
      if (this.reducedMotion()) {
        this._p = F_EMIT;     // the finished climb, and nothing moves
        this._draw();
        return;
      }
      if (this._raf) return;
      this._t0 = now();
      const step = () => {
        this._raf = 0;
        if (this.destroyed || document.hidden) return;
        const t = now() - this._t0;
        if (t >= PASS_MS + HOLD_MS) {
          this._commit();
          this._t0 = now();
          this._p = 0;
        } else {
          this._p = Math.min(1, t / PASS_MS);
        }
        this._draw();
        this._raf = global.requestAnimationFrame(step);
      };
      this._raf = global.requestAnimationFrame(step);
    }

    _stop() {
      if (this._raf) {
        global.cancelAnimationFrame(this._raf);
        this._raf = 0;
      }
    }

    _restart() {
      this._t0 = now();
      this._p = 0;
      if (this._raf) this._draw();
      else this._start();
    }

    /** The emitted token joins the sequence; a full row slides left by one. */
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

    /* ---------------- layout ---------------- */

    /** Height the canvas may use; 0 means "no constraint". */
    _availHeight() {
      const c = this.container;
      if (!c || typeof global.getComputedStyle !== 'function') return 0;
      let cs = null;
      try { cs = global.getComputedStyle(c); } catch (e) { return 0; }
      const mh = parseFloat(cs.maxHeight);
      if (!isFinite(mh) || mh <= 0) return 0;
      return Math.max(0, mh - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0));
    }

    _heightFor(W) {
      if (this.full) {
        let h = Math.round(W * 0.5);
        const avail = this._availHeight();
        if (avail > 0) h = Math.min(h, avail);
        return clampInt(h, 300, 640);
      }
      // a tall window may give the diagram more room; a short one keeps it
      // above the fold next to the hero
      const tall = (global.innerHeight || 0) >= 900;
      return clampInt(Math.round(W * (tall ? 0.42 : 0.36)), 300, tall ? 460 : 380);
    }

    _layoutFor(W) {
      const pad = 14;
      const labelW = 46;
      const x0 = pad + labelW;
      const right = W - pad;
      const gridW = Math.max(60, right - x0);
      const cols = clampInt(Math.round(gridW / 56), 8, 12);
      const cw = gridW / cols;
      const H = this._heightFor(W);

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
        W: W, H: H, pad: pad, labelW: labelW, x0: x0, right: right, gridW: gridW,
        cols: cols, cw: cw,
        layers: layers, layerGap: layerGap, subGap: subGap, inner: inner,
        attnH: attnH, moeH: moeH, bandsTop: bandsTop, bandsH: bandsH,
        outY: outY, outH: outH, tokY: tokY, tokH: tokH, arcsY: arcsY, arcsH: arcsH,
        experts: experts, egap: egap, ew: ew
      };
    }

    /** Layer 0 is the bottom one: the stream climbs upwards. */
    _layerTop(L, i) { return L.bandsTop + (L.layers - 1 - i) * (L.inner + L.layerGap); }
    _moeY(L, i) { return this._layerTop(L, i); }
    _attnY(L, i) { return this._layerTop(L, i) + L.moeH + L.subGap; }
    _colMid(L, c) { return L.x0 + c * L.cw + (L.cw - 1) / 2; }
    _expX(L, e) { return L.x0 + e * (L.ew + L.egap); }

    /** Where the pass stands right now, as fractions of one step. */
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
        p: p, q: q, next: next,
        lift: lift, climb: climb, emit: emit, ret: ret, slide: slide,
        li: li, sub: sub, inMoe: inMoe, subT: subT,
        fade: 1 - ret,                                  // the trail clears on the way home
        sliding: !this.pinned && next >= L.cols - 1     // the row is full: slide it left
      };
    }

    /** The hidden state travelling up the residual stream. */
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

    /* ---------------- drawing ---------------- */

    _txt(s, x, y, color, size, align) {
      const ctx = this.ctx;
      ctx.font = '400 ' + (size || FS) + 'px ' + this._theme.mono;
      ctx.fillStyle = color;
      ctx.textAlign = align || 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(s, x, y);
    }

    _label(text, yMid, C) {
      this._txt(text, this._layout.pad, yMid - FS / 2, rgba(C.faint), FS);
    }

    /** A soft round glow: a radial falloff, no blur filter. */
    _glow(x, y, r, color, alpha) {
      if (alpha <= 0 || r <= 0) return;
      const ctx = this.ctx;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(color, alpha));
      g.addColorStop(0.35, rgba(color, alpha * 0.4));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    /** A dot with a cheap two-step halo — enough light for the small stuff. */
    _dot(x, y, r, color, alpha, halo) {
      if (alpha <= 0 || r <= 0) return;
      const ctx = this.ctx;
      if (halo > 0) {
        ctx.fillStyle = rgba(color, alpha * 0.2);
        ctx.beginPath(); ctx.arc(x, y, r + halo, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = rgba(color, alpha * 0.38);
        ctx.beginPath(); ctx.arc(x, y, r + halo * 0.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = rgba(color, alpha);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }

    /** Two stepped halos around a rectangle — cheap, and it reads as light. */
    _haloRect(x, y, w, h, color, alpha, spread) {
      if (alpha <= 0) return;
      const ctx = this.ctx;
      ctx.fillStyle = rgba(color, alpha * 0.55);
      ctx.fillRect(x - spread, y - spread * 0.5, w + spread * 2, h + spread);
      ctx.fillStyle = rgba(color, alpha * 0.2);
      ctx.fillRect(x - spread * 2.2, y - spread, w + spread * 4.4, h + spread * 2);
    }

    /** Stroke the current path twice: a wide faint pass, then the line itself. */
    _glowStroke(color, alpha, width, spread) {
      if (alpha <= 0) return;
      const ctx = this.ctx;
      ctx.lineCap = 'round';
      ctx.strokeStyle = rgba(color, alpha * 0.24);
      ctx.lineWidth = width + spread;
      ctx.stroke();
      ctx.strokeStyle = rgba(color, alpha);
      ctx.lineWidth = width;
      ctx.stroke();
    }

    /** A ring that expands and fades: something just happened here. */
    _ripple(x, y, r0, r1, color, alpha, t) {
      if (t <= 0 || t >= 1 || alpha <= 0) return;
      const ctx = this.ctx;
      ctx.strokeStyle = rgba(color, alpha * (1 - t));
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, r0 + (r1 - r0) * ease(t), 0, Math.PI * 2);
      ctx.stroke();
    }

    _draw() {
      const ctx = this.ctx;
      const L = this._layout;
      if (!ctx || !L) return;
      const C = this._theme;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.setTransform(this.canvas.width / L.W, 0, 0, this.canvas.height / L.H, 0, 0);
      ctx.textBaseline = 'top';

      const S = this._phase(L);
      this._drawBackdrop(L, C);
      this._drawStream(L, C, S);
      this._drawBands(L, C, S);
      this._drawAttn(L, C, S);
      this._drawMoe(L, C, S);
      this._drawActiveMark(L, C, S);
      this._drawArcs(L, C, S);
      this._drawTokens(L, C, S);
      this._drawOut(L, C, S);
      this._drawHover(L, C, S);
      this._drawFrame(L, C);
    }

    /** The bed the diagram sits on: a faint gradient and a plotter grid of dots. */
    _drawBackdrop(L, C) {
      const ctx = this.ctx;
      const g = ctx.createLinearGradient(0, 0, 0, L.H);
      g.addColorStop(0, rgba(C.bg));
      g.addColorStop(1, rgba(C.win));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, L.W, L.H);
      ctx.fillStyle = rgba(C.line, 0.6);
      const step = 22;
      for (let y = step * 0.5; y < L.H; y += step) {
        for (let x = step * 0.5; x < L.W; x += step) {
          ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
        }
      }
    }

    /** Corner ticks, like a viewfinder. */
    _drawFrame(L, C) {
      const ctx = this.ctx;
      const m = 5;
      const t = 9;
      ctx.strokeStyle = rgba(C['line-hi'], 0.75);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(m, m + t); ctx.lineTo(m, m); ctx.lineTo(m + t, m);
      ctx.moveTo(L.W - m - t, m); ctx.lineTo(L.W - m, m); ctx.lineTo(L.W - m, m + t);
      ctx.moveTo(L.W - m, L.H - m - t); ctx.lineTo(L.W - m, L.H - m); ctx.lineTo(L.W - m - t, L.H - m);
      ctx.moveTo(m + t, L.H - m); ctx.lineTo(m, L.H - m); ctx.lineTo(m, L.H - m - t);
      ctx.stroke();
    }

    /** The query column and the residual stream the hidden state climbs. */
    _drawStream(L, C, S) {
      const ctx = this.ctx;
      const x = this._colMid(L, S.q);
      const cellW = L.cw - 1;
      const yBot = L.tokY + L.tokH / 2;
      const a = 1 - S.ret;
      if (a <= 0) return;

      ctx.fillStyle = rgba(C.bright, 0.05 * a);
      ctx.fillRect(L.x0 + S.q * L.cw, L.bandsTop, cellW, L.tokY + L.tokH - L.bandsTop);

      const y = this._pulseY(L, S);
      ctx.beginPath();
      ctx.moveTo(x, yBot);
      ctx.lineTo(x, y);
      this._glowStroke(C.bright, 0.32 * a, 1, 3);

      // state keeps flowing up the stream behind the head
      const span = yBot - y;
      if (span > 6) {
        for (let i = 0; i < 4; i++) {
          const u = (S.p * 2.6 + i * 0.25) % 1;
          this._dot(x, yBot - span * u, 1.1, C.bright, 0.55 * a * (1 - Math.abs(u - 0.5) * 1.3), 2);
        }
      }

      if (S.emit < 1) {
        const ha = a * (1 - S.emit);
        this._glow(x, y, 11, C.bright, 0.8 * ha);
        this._dot(x, y, 2.1, C.bright, 0.95 * ha, 0);
      }
    }

    /** The still structure: masked attention cells and the bank of experts. */
    _drawBands(L, C, S) {
      const ctx = this.ctx;
      const cellW = L.cw - 1;
      const bx = L.right + 5;
      for (let i = 0; i < L.layers; i++) {
        const top = this._layerTop(L, i);
        const ay = this._attnY(L, i);
        const my = this._moeY(L, i);
        this._label('attn', ay + L.attnH / 2, C);
        this._label('moe', my + L.moeH / 2, C);
        for (let c = 0; c < L.cols; c++) {
          // the future is masked: nothing right of the query can ever be read
          ctx.fillStyle = rgba(C.line, c <= S.q ? 0.36 : 0.15);
          ctx.fillRect(L.x0 + c * L.cw, ay, cellW, L.attnH);
        }
        for (let e = 0; e < L.experts; e++) {
          ctx.fillStyle = rgba(C.line, 0.36);
          ctx.fillRect(this._expX(L, e), my, L.ew, L.moeH);
        }
        // a bracket ties attention and experts into one layer
        const live = S.climb > 0 && S.climb < 1 && i === S.li;
        ctx.strokeStyle = rgba(live ? C.bright : C['line-hi'], live ? 0.8 : 0.5);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx - 3, top + 0.5);
        ctx.lineTo(bx + 0.5, top + 0.5);
        ctx.lineTo(bx + 0.5, top + L.inner - 0.5);
        ctx.lineTo(bx - 3, top + L.inner - 0.5);
        ctx.stroke();
      }
      this._label('out', L.outY + L.outH / 2, C);
      this._label('tokens', L.tokY + L.tokH / 2, C);
    }

    /** Sparse causal attention: only columns left of the query light up. */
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
        // a cell flashes as the pulse reaches it, then settles
        const flash = cur && !S.inMoe ? (1 - S.subT) * 0.65 : 0;
        for (let k = 0; k < set.length; k++) {
          const cx = L.x0 + set[k].c * L.cw;
          const w = set[k].w;
          this._haloRect(cx, y, cellW, L.attnH, C.blue, 0.2 * a, 2);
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

    /** Top-k routing: the token is dispatched to a few experts out of the bank. */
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
            const cx = (xq + xe) / 2;
            const ey = my + L.moeH * 0.5;
            ctx.beginPath();
            ctx.moveTo(xq, yb);
            const steps = 16;
            let hx = xq;
            let hy = yb;
            for (let s = 1; s <= steps; s++) {
              const tt = (s / steps) * t;
              const mt = 1 - tt;
              hx = mt * mt * xq + 2 * mt * tt * cx + tt * tt * xe;
              hy = mt * mt * yb + 2 * mt * tt * yb + tt * tt * ey;
              ctx.lineTo(hx, hy);
            }
            this._glowStroke(C.amber, 0.85 * S.fade, 1, 3);
            this._glow(hx, hy, 8, C.bright, 0.85 * S.fade);
            this._dot(hx, hy, 1.7, C.bright, 0.95 * S.fade, 0);
            if (t >= 1) {
              // the token lands in the expert: a ripple, then the block works
              this._ripple(xe, ey, 2, 12, C.amber, 0.9 * S.fade, (S.subT - 0.5 - k * 0.13) / 0.5);
              this._dot(xe, ey, 1.5, C.bright, 0.6 * S.fade, 0);
            }
          }
        }

        const base = cur ? S.fade : 0.32 * S.fade;
        for (let k = 0; k < pick.length; k++) {
          const lit = cur ? (S.inMoe ? clamp01(S.subT * 1.6 - k * 0.2) : 0) : 1;
          if (lit <= 0) continue;
          const x = this._expX(L, pick[k].e);
          const w = 0.4 + 0.6 * pick[k].w;
          this._haloRect(x, my, L.ew, L.moeH, C.amber, 0.26 * base * lit, 3);
          ctx.fillStyle = rgba(C.amber, base * lit * w);
          ctx.fillRect(x, my, L.ew, L.moeH);
          ctx.strokeStyle = rgba(C.amber, 0.95 * base * lit);
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, my + 0.5, L.ew - 1, L.moeH - 1);
          if (cur) {
            // a bar of work sweeps across the expert that is live right now
            const u = ((S.p * 4.5 + k * 0.37) % 1) * (L.ew + 26) - 13;
            const sx = clamp(u, 0, Math.max(0, L.ew - 12));
            ctx.fillStyle = rgba(C.bright, 0.3 * base * lit);
            ctx.fillRect(x + sx, my + 1, 12, L.moeH - 2);
          }
        }
      }
    }

    /** A hairline under the band the pulse is crossing right now. */
    _drawActiveMark(L, C, S) {
      if (S.climb <= 0 || S.climb >= 1) return;
      const ctx = this.ctx;
      const y = S.inMoe ? this._moeY(L, S.li) + L.moeH : this._attnY(L, S.li) + L.attnH;
      ctx.fillStyle = rgba(C.bright, 0.3);
      ctx.fillRect(L.x0, y, L.gridW, 1);
    }

    /** Arcs under the row: the earlier tokens the active layer reads. */
    _drawArcs(L, C, S) {
      if (S.climb <= 0 || S.fade <= 0) return;
      const ctx = this.ctx;
      const y0 = L.arcsY + 3;
      const maxDepth = L.arcsH - 8;
      const xq = this._colMid(L, S.q);

      const draw = (set, alpha, t, live) => {
        if (alpha <= 0 || t <= 0) return;
        const list = set.filter((a) => a.c < S.q);
        for (let i = 0; i < list.length; i++) {
          const a = list[i];
          const xk = this._colMid(L, a.c);
          // the farther the token, the deeper the arc: the fan never crosses itself
          const depth = maxDepth * (0.26 + 0.74 * (list.length - i) / list.length);
          const mx = (xq + xk) / 2;
          const my = y0 + depth * 2;
          const at = (u) => {
            const mt = 1 - u;
            return {
              x: mt * mt * xq + 2 * mt * u * mx + u * u * xk,
              y: mt * mt * y0 + 2 * mt * u * my + u * u * y0
            };
          };
          ctx.beginPath();
          ctx.moveTo(xq, y0);
          const steps = 18;
          for (let s = 1; s <= steps; s++) {
            const pt = at((s / steps) * t);
            ctx.lineTo(pt.x, pt.y);
          }
          this._glowStroke(C.blue, alpha * (0.3 + 0.55 * a.w), 1, 2.5);
          if (live) {
            // a packet of attention travelling back to the token
            const u = (S.subT * 1.4 + i * 0.21) % 1;
            if (u <= t) {
              const pt = at(u);
              this._dot(pt.x, pt.y, 1.3, C.bright, 0.85 * alpha, 2.5);
            }
          }
          if (t < 1) {
            const pt = at(t);
            this._glow(pt.x, pt.y, 8, C.bright, 0.85 * alpha);
            this._dot(pt.x, pt.y, 1.6, C.bright, 0.95 * alpha, 0);
          }
        }
      };

      if (S.li > 0) {
        const prev = attentionFor(this.step, S.li - 1, S.q, L.cols);
        draw(prev, (S.inMoe ? 0.28 : 0.28 * (1 - S.subT)) * S.fade, 1, false);
      }
      const cur = attentionFor(this.step, S.li, S.q, L.cols);
      draw(cur, S.fade, S.inMoe ? 1 : clamp01(S.subT), true);
    }

    /** The context: the query ringed, the tokens it reads lit, the rest dim. */
    _drawTokens(L, C, S) {
      const ctx = this.ctx;
      const cy = L.tokY + L.tokH / 2;
      const tau = Math.PI * 2;
      const shift = S.sliding ? ease(S.slide) * L.cw : 0;
      const lit = new Set();
      if (S.climb > 0) {
        const set = attentionFor(this.step, S.li, S.q, L.cols);
        for (let k = 0; k < set.length; k++) lit.add(set[k].c);
      }
      const reading = S.climb > 0 && S.fade > 0;

      // the sequence line the tokens sit on
      ctx.fillStyle = rgba(C['line-hi'], 0.55);
      ctx.fillRect(L.x0, L.tokY + L.tokH + 2, L.gridW, 1);

      for (let c = 0; c < S.next; c++) {
        const x = this._colMid(L, c) - shift;
        const a = c === 0 && S.sliding ? 1 - ease(S.slide) : 1;
        if (a <= 0) continue;
        if (c === S.q) {
          const breathe = 5.2 + 0.9 * Math.sin(S.p * Math.PI * 4);
          this._glow(x, cy, 13, C.bright, 0.6 * a);
          this._dot(x, cy, 2.6, C.bright, a, 0);
          ctx.strokeStyle = rgba(C.bright, 0.85 * a);
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(x, cy, breathe, 0, tau); ctx.stroke();
        } else if (reading && lit.has(c)) {
          this._dot(x, cy, 2.3, C.blue, 0.95 * a * S.fade, 3);
        } else {
          this._dot(x, cy, 1.8, C.dim, 0.55 * a, 0);
        }
      }
    }

    /** The emitted token: it appears at the top, then drops into the sequence. */
    _drawOut(L, C, S) {
      if (S.emit <= 0) return;
      const ctx = this.ctx;
      const tau = Math.PI * 2;
      const xq = this._colMid(L, S.q);
      const xt = this._colMid(L, S.next);
      const yOut = L.outY + L.outH / 2;
      const yTok = L.tokY + L.tokH / 2;
      const shift = S.sliding ? ease(S.slide) * L.cw : 0;
      const c1x = xt, c1y = yOut;
      const c2x = xt, c2y = yOut + (yTok - yOut) * 0.45;
      const at = (t) => {
        const mt = 1 - t;
        const a = mt * mt * mt, b = 3 * mt * mt * t, c = 3 * mt * t * t, d = t * t * t;
        return {
          x: a * xq + b * c1x + c * c2x + d * xt,
          y: a * yOut + b * c1y + c * c2y + d * yTok
        };
      };

      // the token is emitted
      this._ripple(xq, yOut, 4, 20, C.green, 0.9, S.emit);

      const t = ease(S.ret);
      if (S.ret > 0 && S.slide < 1) {
        ctx.beginPath();
        ctx.moveTo(xq, yOut);
        const steps = 24;
        for (let s = 1; s <= steps; s++) {
          const pt = at((s / steps) * t);
          ctx.lineTo(pt.x, pt.y);
        }
        this._glowStroke(C.green, 0.45 * (1 - S.slide), 1, 3);
      }

      let pos;
      if (S.ret >= 1) pos = { x: xt - shift, y: yTok };
      else if (S.ret > 0) pos = at(t);
      else pos = { x: xq, y: yOut };

      // a comet tail while it flies home
      if (S.ret > 0 && S.ret < 1) {
        for (let i = 1; i <= 3; i++) {
          const pt = at(Math.max(0, t - i * 0.035));
          this._dot(pt.x, pt.y, 2.2 - i * 0.4, C.green, 0.5 - i * 0.12, 0);
        }
      }
      if (S.ret >= 1) this._ripple(pos.x, pos.y, 5, 16, C.green, 0.9, S.slide);

      const grow = clamp01(S.emit * 1.3);
      this._glow(pos.x, pos.y, 12, C.green, 0.7 * grow);
      this._dot(pos.x, pos.y, 2.6 * grow, C.green, 0.95, 0);
      ctx.strokeStyle = rgba(C.green, 0.8);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, 5.2 * grow, 0, tau); ctx.stroke();
    }

    _drawHover(L, C, S) {
      const c = this.hover;
      if (c < 0 || c >= S.next) return;
      const ctx = this.ctx;
      const cellW = L.cw - 1;
      ctx.fillStyle = rgba(C.bright, 0.05);
      ctx.fillRect(L.x0 + c * L.cw, L.bandsTop, cellW, L.tokY + L.tokH - L.bandsTop);
      ctx.fillStyle = rgba(C.bright, 0.9);
      ctx.beginPath();
      ctx.arc(this._colMid(L, c), L.tokY + L.tokH / 2, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    /* ---------------- hit testing ---------------- */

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

  /* ------------------------------------------------------------------ *
   * public surface
   * ------------------------------------------------------------------ */

  const ArchViz = {
    mount(container, opts) {
      if (!container || container.nodeType !== 1) {
        throw new Error('ArchViz.mount: a DOM element is required');
      }
      const existing = INSTANCES.get(container);
      if (existing && !existing.destroyed) return existing;
      const inst = new Arch(container, opts || {});
      INSTANCES.set(container, inst);
      return inst;
    },
    _patterns: {
      attentionFor: attentionFor,
      expertsFor: expertsFor,
      mulberry32: mulberry32
    }
  };

  global.ArchViz = ArchViz;
})(typeof window !== 'undefined' ? window : globalThis);
