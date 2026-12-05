/*! loss-viz.js — training loss descent (terminal-flat).
 *
 * A wordless training curve in the same visual language as arch-viz.js: a
 * noisy raw trace, a smoothed curve with a soft glow and an area under it, a
 * validation curve trailing just above, two schedule drops, and a playhead
 * that sweeps the run from left to right while its head throws off sparks.
 * The run loops: draw, hold, fade, start over. Hover the plot for a
 * crosshair. No numbers on screen.
 *
 * The curve is a deterministic illustration of a decaying loss — it is not
 * data from any particular run.
 *
 * Classic script, no modules, no dependencies, no network.
 * Public API: window.LossViz = { mount(container, opts) -> instance }
 */

(function (global) {
  'use strict';

  /* ------------------------------------------------------------------ *
   * constants
   * ------------------------------------------------------------------ */

  const DRAW_MS = 4600;      // the run is drawn from left to right
  const HOLD_MS = 1500;      // rest on the finished curve
  const FADE_MS = 520;       // clear the plot before the next run
  const TOTAL_MS = DRAW_MS + HOLD_MS + FADE_MS;
  const POINTS = 180;        // steps in the run
  const DROPS = [0.40, 0.70]; // where the schedule drops the loss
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
   * the run — one deterministic loss curve, built once
   * ------------------------------------------------------------------ */

  /** A fast initial drop, then a plateau, a schedule drop, a plateau, a drop. */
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
      // the noise shrinks with the loss, as it does in a real run
      const r = b * (1 + 0.16 * (rnd() - 0.5) * 2 * (0.35 + b));
      raw[i] = r;
      ema += 0.22 * (r - ema);
      smooth[i] = ema;
      // validation trails a little behind and never quite catches up
      const vb = baseLoss(Math.max(0, s - 0.02)) * 1.06 + 0.012;
      vema += 0.3 * (vb * (1 + 0.05 * (rnd() - 0.5) * 2) - vema);
      val[i] = vema;
    }
    return { raw: raw, smooth: smooth, val: val };
  })();

  let Y_MAX = 1;
  for (let i = 0; i < POINTS; i++) if (SERIES.raw[i] > Y_MAX) Y_MAX = SERIES.raw[i];
  Y_MAX *= 1.06;

  /* ------------------------------------------------------------------ *
   * instance
   * ------------------------------------------------------------------ */

  const INSTANCES = new WeakMap();

  class Loss {
    constructor(container, opts) {
      opts = opts || {};
      this.container = container;
      this.full = opts.full === true;
      this.hover = -1;
      this.destroyed = false;
      this._raf = 0;
      this._t0 = 0;
      this._t = 0;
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

    redraw() {
      if (this.destroyed) return;
      const W = Math.floor(this.root.clientWidth || 0);
      if (W <= 0) return;   // not laid out yet — the ResizeObserver will call back
      const L = this._layoutFor(W);
      this._layout = L;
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
        this._t = DRAW_MS;   // the finished curve, and nothing moves
        this._draw();
        return;
      }
      if (this._raf) return;
      this._t0 = now() - this._t;
      const step = () => {
        this._raf = 0;
        if (this.destroyed || document.hidden) return;
        const t = now() - this._t0;
        if (t >= TOTAL_MS) {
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

    _stop() {
      if (this._raf) {
        global.cancelAnimationFrame(this._raf);
        this._raf = 0;
      }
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

    /** The same rule as arch-viz.js, so the two panels line up. */
    _heightFor(W) {
      if (this.full) {
        let h = Math.round(W * 0.5);
        const avail = this._availHeight();
        if (avail > 0) h = Math.min(h, avail);
        return clampInt(h, 300, 640);
      }
      const tall = (global.innerHeight || 0) >= 900;
      return clampInt(Math.round(W * (tall ? 0.42 : 0.36)), 300, tall ? 460 : 380);
    }

    _layoutFor(W) {
      const padL = 44;
      const padR = 14;
      const padT = 16;
      const padB = 30;
      const H = this._heightFor(W);
      const x0 = padL;
      const right = W - padR;
      const top = padT;
      const bottom = H - padB;
      return {
        W: W, H: H, x0: x0, right: right, top: top, bottom: bottom,
        plotW: Math.max(40, right - x0), plotH: Math.max(40, bottom - top)
      };
    }

    /** Where the run stands: how much is drawn, and how far it has faded. */
    _timeline() {
      const t = this._t;
      const u = clamp01(t / DRAW_MS);
      return {
        u: u,
        draw: 1 - Math.pow(1 - u, 1.35),          // fast at first, settling at the end
        fade: clamp01((t - DRAW_MS - HOLD_MS) / FADE_MS),
        live: t < DRAW_MS
      };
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

    _glowStroke(color, alpha, width, spread) {
      if (alpha <= 0) return;
      const ctx = this.ctx;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (spread > 0) {
        ctx.strokeStyle = rgba(color, alpha * 0.24);
        ctx.lineWidth = width + spread;
        ctx.stroke();
      }
      ctx.strokeStyle = rgba(color, alpha);
      ctx.lineWidth = width;
      ctx.stroke();
    }

    _ripple(x, y, r0, r1, color, alpha, t) {
      if (t <= 0 || t >= 1 || alpha <= 0) return;
      const ctx = this.ctx;
      ctx.strokeStyle = rgba(color, alpha * (1 - t));
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, r0 + (r1 - r0) * ease(t), 0, Math.PI * 2);
      ctx.stroke();
    }

    _px(L, i) { return L.x0 + (L.plotW * i) / (POINTS - 1); }
    _py(L, v) { return L.bottom - (L.plotH * v) / Y_MAX; }

    _draw() {
      const ctx = this.ctx;
      const L = this._layout;
      if (!ctx || !L) return;
      const C = this._theme;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.setTransform(this.canvas.width / L.W, 0, 0, this.canvas.height / L.H, 0, 0);
      ctx.textBaseline = 'top';

      const T = this._timeline();
      this._drawBackdrop(L, C);
      this._drawAxes(L, C);
      this._drawSeries(L, C, T);
      this._drawHead(L, C, T);
      this._drawHover(L, C, T);
      this._drawFrame(L, C);
      if (T.fade > 0) {
        // clear the plot back to the bed before the next run
        ctx.globalAlpha = T.fade;
        this._drawBackdrop(L, C);
        ctx.globalAlpha = 1;
      }
    }

    /** The same bed as arch-viz.js: a faint gradient and a plotter grid of dots. */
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

    /** Axes, grid lines, the schedule marks and the legend. */
    _drawAxes(L, C) {
      const ctx = this.ctx;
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
      this._txt('loss', L.x0 - 7, L.top + 1, rgba(C.faint), FS, 'right');
      this._txt('steps', L.right, L.bottom + 12, rgba(C.faint), FS, 'right');

      // legend: two short swatches, no numbers
      const lx = L.right - 54;
      const ly = L.top + 4;
      ctx.fillStyle = rgba(C.blue, 0.9);
      ctx.fillRect(lx, ly + 5, 12, 1.5);
      this._txt('train', lx + 17, ly, rgba(C.dim), FS);
      ctx.fillStyle = rgba(C.amber, 0.85);
      ctx.fillRect(lx, ly + 18, 12, 1.5);
      this._txt('val', lx + 17, ly + 13, rgba(C.dim), FS);
    }

    /** The run itself, up to the playhead. */
    _drawSeries(L, C, T) {
      const ctx = this.ctx;
      const n = Math.max(0, Math.min(POINTS - 1, Math.round(T.draw * (POINTS - 1))));
      if (n < 1) return;
      const px = (i) => this._px(L, i);
      const py = (v) => this._py(L, v);

      // the schedule drops: dashed verticals the head has already passed
      for (let d = 0; d < DROPS.length; d++) {
        const i = Math.round(DROPS[d] * (POINTS - 1));
        if (i > n) continue;
        const x = Math.round(px(i)) + 0.5;
        const y = py(SERIES.smooth[i]);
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
        // the loss gives way here: a ripple as the head crosses
        this._ripple(x, y, 3, 13, C.bright, 0.85, (T.draw - DROPS[d]) / 0.05);
      }

      // the area under the smoothed curve
      const g = ctx.createLinearGradient(0, L.top, 0, L.bottom);
      g.addColorStop(0, rgba(C.blue, 0.3));
      g.addColorStop(1, rgba(C.blue, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(px(0), L.bottom);
      for (let i = 0; i <= n; i++) ctx.lineTo(px(i), py(SERIES.smooth[i]));
      ctx.lineTo(px(n), L.bottom);
      ctx.closePath();
      ctx.fill();

      // every step, noisy
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const x = px(i);
        const y = py(SERIES.raw[i]);
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      this._glowStroke(C.blue, 0.3, 1, 0);

      // validation, trailing just above
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const x = px(i);
        const y = py(SERIES.val[i]);
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      this._glowStroke(C.amber, 0.75, 1, 2);

      // the smoothed training curve, lit
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const x = px(i);
        const y = py(SERIES.smooth[i]);
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      this._glowStroke(C.blue, 0.95, 1.4, 3.5);
    }

    /** The playhead: where the run is right now. */
    _drawHead(L, C, T) {
      const ctx = this.ctx;
      const n = Math.max(0, Math.min(POINTS - 1, Math.round(T.draw * (POINTS - 1))));
      const x = this._px(L, n);
      const y = this._py(L, SERIES.smooth[n]);

      // progress along the axis
      ctx.fillStyle = rgba(C['line-hi'], 0.5);
      ctx.fillRect(L.x0, L.bottom + 8, L.plotW, 1);
      ctx.fillStyle = rgba(C.blue, 0.95);
      ctx.fillRect(L.x0, L.bottom + 7, Math.max(1, x - L.x0), 3);

      ctx.fillStyle = rgba(C.bright, 0.26);
      ctx.fillRect(Math.round(x), y, 1, L.bottom - y);

      // sparks thrown off by the head while the run is still going
      if (T.live) {
        for (let i = 0; i < 5; i++) {
          const age = (T.u * 8 + i * 0.2) % 1;
          const sx = x - age * (6 + i * 3);
          const sy = y + age * (10 + i * 4);
          this._dot(sx, sy, 1.3 * (1 - age * 0.6), C.bright, 0.75 * (1 - age), 2);
        }
      }

      const pulse = T.live ? 1 : 1 + 0.12 * Math.sin(this._t / 180);
      this._glow(x, y, 13 * pulse, C.bright, 0.85);
      this._dot(x, y, 2.5, C.bright, 1, 0);
      ctx.strokeStyle = rgba(C.bright, 0.8);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, 5.4 * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

    /** A crosshair on hover: both curves at that step, still no numbers. */
    _drawHover(L, C, T) {
      const h = this.hover;
      if (h < 0) return;
      const ctx = this.ctx;
      const n = Math.max(0, Math.min(POINTS - 1, Math.round(T.draw * (POINTS - 1))));
      const i = Math.min(n, Math.round(h * (POINTS - 1)));
      const x = Math.round(this._px(L, i)) + 0.5;
      ctx.fillStyle = rgba(C.bright, 0.22);
      ctx.fillRect(x, L.top, 1, L.plotH);
      this._dot(x, this._py(L, SERIES.val[i]), 2, C.amber, 0.95, 3);
      this._dot(x, this._py(L, SERIES.smooth[i]), 2.2, C.blue, 1, 3);
    }

    /* ---------------- hit testing ---------------- */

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

  const LossViz = {
    mount(container, opts) {
      if (!container || container.nodeType !== 1) {
        throw new Error('LossViz.mount: a DOM element is required');
      }
      const existing = INSTANCES.get(container);
      if (existing && !existing.destroyed) return existing;
      const inst = new Loss(container, opts || {});
      INSTANCES.set(container, inst);
      return inst;
    },
    _series: SERIES
  };

  global.LossViz = LossViz;
})(typeof window !== 'undefined' ? window : globalThis);
