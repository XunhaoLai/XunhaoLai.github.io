/* Terminal-style homepage — interaction layer.
   The HTML already contains every view; this file decides which one is on screen
   and plays it back as a terminal session: the command is typed, then the output
   is revealed line by line. Switching a component refreshes the screen instead of
   stacking output. */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;

  const viewScroll = $('#view-scroll');
  const views = $$('.view');
  const treeItems = $$('#tree a');
  const cmdInput = $('#cmd');
  const cmdMsg = $('#cmd-msg');
  const sbCwd = $('#sb-cwd');
  const cmdCwd = $('#cmd-cwd');
  const metric = $('#sb-metric');
  const spark = $('#spark');
  const sparkCtx = spark ? spark.getContext('2d') : null;
  const live = $('#live');
  const themeBtn = $('#theme-toggle');
  const langBtn = $('#lang-toggle');
  const themeMeta = $('meta[name="theme-color"]');
  const drawerBtn = $('#drawer-open');
  const backdrop = $('#drawer-backdrop');
  const treePane = $('#tree-pane');
  const viewPane = $('#view');

  /* ── view registry ─────────────────────────────────────────────────── */

  const keyOf = (v) => ((v.dataset.view === 'paper' || v.dataset.view === 'project')
    ? v.dataset.view + ':' + v.dataset.slug
    : v.dataset.view);
  const viewByKey = new Map(views.map((v) => [keyOf(v), v]));
  const slugs = views.filter((v) => v.dataset.view === 'paper').map((v) => v.dataset.slug);
  const projectSlugs = views.filter((v) => v.dataset.view === 'project').map((v) => v.dataset.slug);
  const outView = viewByKey.get('out') || null;
  const outBody = $('#out-body');
  let currentKey = null;
  let cursor = 0;
  let cwd = '~';

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const token = (name, fallback) => getComputedStyle(root).getPropertyValue(name).trim() || fallback;

  /* ── theme & language ──────────────────────────────────────────────── */

  const THEME_KEY = 'xh-theme';
  const LANG_KEY = 'xh-lang';
  const themeName = () => (root.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
  const isZh = () => (window.XHI18n ? window.XHI18n.isZh() : root.getAttribute('data-lang') === 'zh');
  let sparkColor = token('--blue', '#79c0ff');
  let i18nPromise = null;
  let langSeq = 0;

  function loadI18n() {
    if (window.XHI18n) return Promise.resolve(window.XHI18n);
    if (i18nPromise) return i18nPromise;
    i18nPromise = new Promise((resolve, reject) => {
      const existing = window.__xhI18nScript;
      const reuse = !!(existing && !existing.dataset.err);
      const s = reuse ? existing : document.createElement('script');
      const onLoad = () => {
        if (window.XHI18n) resolve(window.XHI18n);
        else { i18nPromise = null; reject(new Error('XHI18n missing')); }
      };
      const onErr = () => {
        i18nPromise = null;
        reject(new Error('i18n load failed'));
      };
      s.addEventListener('load', onLoad, { once: true });
      s.addEventListener('error', onErr, { once: true });
      if (!reuse) {
        s.src = '/assets/js/i18n.js';
        s.async = true;
        document.head.appendChild(s);
      }
    });
    return i18nPromise;
  }

  function paintThemeButton() {
    if (!themeBtn) return;
    const t = themeName();
    if (isZh()) {
      const label = '主题: ' + (t === 'light' ? '浅色' : '深色');
      themeBtn.textContent = label;
      themeBtn.setAttribute('aria-label', label + ' — 切换为' + (t === 'light' ? '深色' : '浅色') + '主题');
    } else {
      const label = 'theme: ' + t;
      themeBtn.textContent = label;
      themeBtn.setAttribute('aria-label', label + ' — switch to ' + (t === 'light' ? 'dark' : 'light') + ' theme');
    }
  }

  function paintLangButton() {
    if (!langBtn) return;
    if (isZh()) {
      langBtn.textContent = '语言: 中文';
      langBtn.setAttribute('aria-label', '语言: 中文 — 切换为英文');
    } else {
      langBtn.textContent = 'lang: EN';
      langBtn.setAttribute('aria-label', 'lang: EN — switch to Chinese');
    }
  }

  function syncLangChrome() {
    paintLangButton();
    paintThemeButton();
    setFilter();
    const active = currentKey ? viewByKey.get(currentKey) : null;
    if (active) syncTitle(active);
  }

  function applyTheme(t) {
    root.setAttribute('data-theme', t);
    if (themeMeta) themeMeta.setAttribute('content', t === 'light' ? '#f4f6f9' : '#0f1116');
    sparkColor = token('--blue', '#79c0ff');
    paintThemeButton();
    drawSpark();
    document.dispatchEvent(new CustomEvent('xh:theme', { detail: { theme: t } }));
  }

  function setTheme(t) {
    if (t !== 'light' && t !== 'dark') return false;
    try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* storage unavailable */ }
    applyTheme(t);
    return true;
  }

  function applyLangState(l, persist) {
    if (l !== 'en' && l !== 'zh') return false;
    const seq = ++langSeq;
    if (persist) {
      try { localStorage.setItem(LANG_KEY, l); } catch (e) { /* storage unavailable */ }
    }
    if (window.XHI18n) {
      window.XHI18n.applyLang(l);
      syncLangChrome();
      return true;
    }
    root.setAttribute('data-lang', l);
    root.setAttribute('lang', l === 'zh' ? 'zh-CN' : 'en');
    syncLangChrome();
    if (l === 'zh') {
      loadI18n().then((i18n) => {
        if (seq !== langSeq) return;
        i18n.applyLang('zh');
        syncLangChrome();
      }).catch(() => {
        if (seq !== langSeq) return;
        root.setAttribute('data-lang', 'en');
        root.setAttribute('lang', 'en');
        syncLangChrome();
        flash('failed to load Chinese translations');
      });
    }
    return true;
  }

  function setLang(l) {
    return applyLangState(l, true);
  }

  if (themeBtn) {
    themeBtn.addEventListener('click', () => setTheme(themeName() === 'light' ? 'dark' : 'light'));
  }
  if (langBtn) {
    langBtn.addEventListener('click', () => {
      const next = isZh() ? 'en' : 'zh';
      setLang(next);
      flash(next === 'zh' ? '语言: 中文' : 'lang: EN', 'note');
    });
  }

  window.addEventListener('storage', (e) => {
    if (e.key === THEME_KEY && (e.newValue === 'light' || e.newValue === 'dark')) applyTheme(e.newValue);
    if (e.key === LANG_KEY && (e.newValue === 'en' || e.newValue === 'zh')) {
      applyLangState(e.newValue, false);
    }
  });

  /* ── render timing + sparkline ─────────────────────────────────────── */

  const samples = [];

  function drawSpark() {
    if (!spark || !sparkCtx) return;
    const w = spark.width, h = spark.height;
    sparkCtx.clearRect(0, 0, w, h);
    if (samples.length < 2) return;
    const max = Math.max(0.5, ...samples);
    sparkCtx.beginPath();
    samples.forEach((v, i) => {
      const x = (i / (samples.length - 1)) * (w - 2) + 1;
      const y = h - 1 - (v / max) * (h - 3);
      if (i) sparkCtx.lineTo(x, y); else sparkCtx.moveTo(x, y);
    });
    sparkCtx.strokeStyle = sparkColor;
    sparkCtx.lineWidth = 1.5;
    sparkCtx.stroke();
  }

  function pushRender(ms) {
    samples.push(ms);
    if (samples.length > 36) samples.shift();
    if (metric) metric.textContent = 'render ' + ms.toFixed(0) + 'ms';
    drawSpark();
  }

  /* ── title scramble ────────────────────────────────────────────────── */

  const GLYPHS = '01<>#$%&*+=/\\[]{}';
  const activeScrambles = new Map();

  function stopScrambles() {
    activeScrambles.forEach((entry, el) => {
      cancelAnimationFrame(entry.raf);
      el.textContent = entry.target;
    });
    activeScrambles.clear();
  }

  function scramble(el) {
    const prev = activeScrambles.get(el);
    const target = prev ? prev.target : el.textContent;
    if (prev) cancelAnimationFrame(prev.raf);
    if (reduce || !target) {
      if (prev) { el.textContent = target; activeScrambles.delete(el); }
      return;
    }
    const n = target.length;
    const dur = Math.min(420, 120 + n * 9);
    const start = performance.now();
    const entry = { raf: 0, target };
    activeScrambles.set(el, entry);
    const tick = (now) => {
      const p = Math.min(1, (now - start) / dur);
      const settled = Math.floor(p * n);
      let out = '';
      for (let i = 0; i < n; i++) {
        const ch = target[i];
        out += i < settled || ch === ' ' ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      el.textContent = out;
      if (p < 1) entry.raf = requestAnimationFrame(tick);
      else {
        el.textContent = target;
        activeScrambles.delete(el);
      }
    };
    entry.raf = requestAnimationFrame(tick);
  }

  /* ── terminal output: type the command, then reveal the output ─────── */

  let streamTimer = 0;
  let streamToken = 0;
  let lineCaret = null;

  function clearStream() {
    clearTimeout(streamTimer);
    streamTimer = 0;
    streamToken++;
    stopScrambles();
    if (lineCaret) { lineCaret.remove(); lineCaret = null; }
  }

  function attachCaret(line) {
    if (lineCaret) lineCaret.remove();
    lineCaret = null;
    if (reduce || !line.classList.contains('ln--txt')) return;
    lineCaret = document.createElement('span');
    lineCaret.className = 'caret caret--line';
    line.append(lineCaret);
  }

  function typeCommand(el, text, tokenId, done) {
    if (!el) { done(); return; }
    if (reduce || !text) { el.textContent = text; done(); return; }
    el.textContent = '';
    const caret = document.createElement('span');
    caret.className = 'caret';
    el.after(caret);
    const per = Math.max(8, Math.min(20, Math.round(300 / text.length)));
    let i = 0;
    const tick = () => {
      if (tokenId !== streamToken) { caret.remove(); return; }
      el.textContent = text.slice(0, ++i);
      if (i >= text.length) {
        caret.remove();
        streamTimer = setTimeout(done, 70);
        return;
      }
      streamTimer = setTimeout(tick, per);
    };
    streamTimer = setTimeout(tick, 60);
  }

  function reveal(view, cmdText, t0) {
    clearStream();
    const tokenId = streamToken;
    const lines = $$('.ln', view);
    lines.forEach((l) => l.classList.remove('is-on', 'is-new'));
    const prompt = $('.ln--cmd', view);
    if (prompt) prompt.classList.add('is-on');
    const cmdEl = $('.cmd', view);
    const out = lines.filter((l) => !l.classList.contains('ln--cmd'));
    const finish = () => { if (tokenId === streamToken) pushRender(performance.now() - t0); };

    if (reduce) {
      if (cmdEl) cmdEl.textContent = cmdText;
      out.forEach((l) => l.classList.add('is-on'));
      finish();
      return;
    }

    // blocks (figures, records, panels) get a beat, text lines are quick, and the
    // whole screen is capped at ~0.9s so the reveal never drags
    const base = out.map((l) => (
      l.classList.contains('ln--block') ? 84 : l.classList.contains('ln--gap') ? 10 : 24
    ));
    const total = base.reduce((a, b) => a + b, 0);
    const scale = total > 900 ? 900 / total : 1;
    let i = 0;
    const tick = () => {
      if (tokenId !== streamToken) return;
      if (i >= out.length) {
        if (lineCaret) { lineCaret.remove(); lineCaret = null; }
        finish();
        return;
      }
      const line = out[i];
      line.classList.add('is-on', 'is-new');
      const sc = $('[data-scramble]', line);
      if (sc) scramble(sc);
      attachCaret(line);
      streamTimer = setTimeout(tick, Math.round(base[i] * scale));
      i++;
    };
    typeCommand(cmdEl, cmdText, tokenId, tick);
  }

  /* ── routing ───────────────────────────────────────────────────────── */

  // Chromium scrolls to the URL fragment when the document finishes loading, so the
  // hash is only written once `load` has fired. Writing it earlier makes a fresh
  // visit on a narrow screen start scrolled past the status bar and the explorer.
  let hashReady = document.readyState === 'complete';

  function syncHash(id) {
    if (!hashReady || !id || location.hash === '#' + id) return;
    try { history.replaceState(null, '', '#' + id); } catch (e) { /* file:// */ }
  }

  if (!hashReady) {
    window.addEventListener('load', () => {
      hashReady = true;
      const v = currentKey ? viewByKey.get(currentKey) : null;
      if (v) syncHash(v.id);
    }, { once: true });
  }

  function syncChrome(key) {
    let hit = null;
    treeItems.forEach((a) => {
      const match = a.dataset.open === key;
      a.setAttribute('aria-current', String(match));
      if (match) hit = a;
    });
    if (hit) cursor = treeItems.indexOf(hit);
  }

  /* ── year + topic filters (publications list) ─────────────────────── */

  const filterBtns = $$('#filters button');
  const topicBtns = $$('#topic-filters button');
  const pubRows = $$('#pubs .pub-card');
  const pubCount = $('#pubs-count');
  let filterYear = 'all';
  let filterTopic = 'all';

  function setFilter(year, topic) {
    if (year !== undefined) filterYear = year;
    if (topic !== undefined) filterTopic = topic;
    filterBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.year === filterYear)));
    topicBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.topic === filterTopic)));
    let n = 0;
    pubRows.forEach((r) => {
      const okYear = filterYear === 'all' || r.dataset.year === filterYear;
      const topics = (r.dataset.topic || '').split(/\s+/).filter(Boolean);
      const okTopic = filterTopic === 'all' || topics.includes(filterTopic);
      const show = okYear && okTopic;
      r.hidden = !show;
      if (show) {
        n++;
        const idx = $('.idx', r);
        if (idx) idx.textContent = String(n).padStart(2, '0');
      }
    });
    if (pubCount) {
      if (isZh()) {
        pubCount.textContent = (n === pubRows.length)
          ? n + ' 篇论文'
          : n + ' / ' + pubRows.length + ' 篇论文';
      } else {
        pubCount.textContent = (n === pubRows.length)
          ? n + (n === 1 ? ' paper' : ' papers')
          : n + ' / ' + pubRows.length + ' papers';
      }
    }
  }

  function commandFor(key, view) {
    const base = view.dataset.prompt || key;
    if (key === 'pubs') {
      const args = [];
      if (filterYear !== 'all') args.push('--year ' + filterYear);
      if (filterTopic !== 'all') args.push('--topic ' + filterTopic);
      return args.length ? base + ' ' + args.join(' ') : base;
    }
    return base;
  }

  /* ── interactive diagrams: mount lazily per view & redraw visible ones ── */

  const viz = new WeakMap();

  function stopViz(view) {
    if (!view) return;
    $$('[data-viz]', view).forEach((panel) => {
      const existing = viz.get(panel);
      if (existing && existing.pause) existing.pause();
    });
  }

  function ensureViz(view) {
    $$('[data-viz]', view).forEach((panel) => {
      const existing = viz.get(panel);
      if (existing) {
        if (existing.redraw) existing.redraw();
        return;
      }
      const host = $('.viz-body', panel) || panel;
      const kind = panel.dataset.viz;
      let api = null;
      let opts = {};
      if (kind === 'loss') {
        api = window.LossViz;
      } else if (kind === 'panel' || kind === 'full') {
        api = window.ArchViz;
        opts = { full: kind === 'full' };
      } else {
        api = window.PaperViz;
        opts = { kind, panel };
      }
      if (!api) return;
      try {
        viz.set(panel, api.mount(host, opts));
      } catch (e) { /* the diagrams are progressive enhancement */ }
    });
  }

  /* ── opening a view ────────────────────────────────────────────────── */

  function syncTitle(view) {
    const site = isZh() ? '赖勋豪 · Xunhao Lai' : 'Xunhao Lai';
    const t = view && view.dataset.title;
    document.title = (!view || view.id === 'about' || !t) ? site : (t + ' | ' + site);
  }

  function open(key, opts = {}) {
    const view = viewByKey.get(key);
    if (!view) return false;
    const t0 = performance.now();
    const prev = currentKey ? viewByKey.get(currentKey) : null;
    if (prev && prev !== view) stopViz(prev);

    views.forEach((v) => v.classList.toggle('is-active', v === view));
    currentKey = key;
    syncChrome(key);
    syncTitle(view);

    if (key !== 'out') cwd = view.dataset.path || '~';
    if (sbCwd) sbCwd.textContent = cwd;
    if (cmdCwd) cmdCwd.textContent = cwd;
    const ps1 = $('.ps1 .d', view);
    if (ps1) ps1.textContent = cwd;

    reveal(view, opts.cmd || commandFor(key, view), t0);

    viewScroll.scrollTop = 0;
    window.scrollTo(0, 0);

    if (live) live.textContent = (isZh() ? '正在显示 ' : 'Showing ') + (view.dataset.title || key);
    if (key !== 'out') syncHash(view.id);
    if (drawerOpen) setDrawer(false);
    ensureViz(view);
    return true;
  }

  const keyFromHash = (hash) => {
    const id = hash.replace(/^#/, '');
    if (!id || id === 'out') return null;
    if (id.startsWith('paper-')) return viewByKey.has('paper:' + id.slice(6)) ? 'paper:' + id.slice(6) : null;
    if (id.startsWith('project-')) return viewByKey.has('project:' + id.slice(8)) ? 'project:' + id.slice(8) : null;
    return viewByKey.has(id) ? id : null;
  };

  function step(dir) {
    const cur = currentKey && currentKey.startsWith('paper:') ? currentKey.slice(6) : null;
    const i = cur ? slugs.indexOf(cur) : dir > 0 ? -1 : 0;
    open('paper:' + slugs[(i + dir + slugs.length) % slugs.length]);
  }

  function stepProject(dir) {
    const cur = currentKey && currentKey.startsWith('project:') ? currentKey.slice(8) : null;
    const i = cur ? projectSlugs.indexOf(cur) : dir > 0 ? -1 : 0;
    open('project:' + projectSlugs[(i + dir + projectSlugs.length) % projectSlugs.length]);
  }

  /* ── scratch output for commands that print text ───────────────────── */

  function printOut(cmdText, html, opts = {}) {
    if (!outView || !outBody) return false;
    outBody.textContent = '';
    const rows = (Array.isArray(html) ? html : [html]).map((h) => {
      const el = document.createElement('div');
      el.className = 'ln ' + (opts.block ? 'ln--block' : 'ln--txt');
      el.innerHTML = h;
      return el;
    });
    rows.forEach((r) => outBody.append(r));
    return open('out', { cmd: cmdText });
  }

  /* ── lightbox (native modal <dialog>, supports all figures & galleries) ── */

  const lb = $('#lb');
  const lbImg = $('#lb-img');
  const lbCap = $('#lb-cap');
  const lbTitle = $('#lb-title');
  const lbTriggers = $$('button.fig[data-lb]');
  let lbIdx = -1;

  function fillLightbox(idx) {
    const btn = lbTriggers[idx];
    if (!btn) return;
    const img = $('img', btn);
    if (!img) return;
    const view = btn.closest('.view');
    const card = btn.closest('.fig-card') || btn.parentElement;
    const capEl = card ? $('.cap', card) : null;
    const capText = capEl ? capEl.textContent.replace(/\s*—\s*(?:click to enlarge|点击放大)\s*$/i, '').trim() : img.alt;
    lbImg.src = img.currentSrc || img.src;
    lbImg.alt = img.alt;
    lbCap.textContent = capText;
    lbTitle.textContent = (view && view.dataset.title) || img.alt || '';
    lbIdx = idx;
  }

  function openLightbox(trigger) {
    if (!lb) return;
    const idx = typeof trigger === 'string'
      ? lbTriggers.findIndex((b) => b.dataset.lb === trigger)
      : lbTriggers.indexOf(trigger);
    if (idx < 0) return;
    fillLightbox(idx);
    if (!lb.open) lb.showModal();
  }

  function closeLightbox() {
    if (lb && lb.open) lb.close();
  }

  function stepLightbox(dir) {
    if (!lbTriggers.length) return;
    const nextIdx = (lbIdx + dir + lbTriggers.length) % lbTriggers.length;
    fillLightbox(nextIdx);
    const v = lbTriggers[nextIdx].closest('.view');
    if (v) {
      const k = keyOf(v);
      if (k && k !== currentKey) open(k);
    }
  }

  /* ── command line ──────────────────────────────────────────────────── */

  const cmdHistory = [];
  let hist = -1;
  const COMMANDS = ['about', 'pubs', 'projects', 'arch', 'contact', 'help', 'show', 'open', 'cat',
    'ls', 'cd', 'pwd', 'grep', 'bib', 'tree', 'history', 'echo', 'date', 'uname', 'man',
    'theme', 'lang', 'next', 'prev', 'filter', 'random', 'clear'];

  let msgTimer = 0;

  // "did you mean" for a mistyped command
  function editDistance(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }

  function nearestCommand(name) {
    const limit = name.length <= 3 ? 1 : 2;
    let best = null;
    let bestD = limit + 1;
    COMMANDS.forEach((c) => {
      const d = editDistance(name, c);
      if (d < bestD) { bestD = d; best = c; }
    });
    return best;
  }

  function flash(text, kind) {
    if (!cmdMsg) return;
    clearTimeout(msgTimer);
    cmdMsg.textContent = text || '';
    cmdMsg.className = 'cmd-msg' + (text ? ' on' : '') + (kind === 'note' ? ' is-note' : '');
    if (text) msgTimer = setTimeout(() => { cmdMsg.textContent = ''; cmdMsg.className = 'cmd-msg'; }, 3200);
  }

  function resolveSlug(text) {
    const t = text.replace(/^publications\//, '').replace(/\.md$/, '').trim();
    if (!t) return null;
    return slugs.find((s) => s === t) || slugs.find((s) => s.startsWith(t)) || null;
  }

  function resolveProject(text) {
    const t = text.replace(/^projects\//, '').replace(/\/+$/, '').replace(/\.md$/, '').trim();
    if (!t) return null;
    return projectSlugs.find((s) => s === t) || projectSlugs.find((s) => s.startsWith(t)) || null;
  }

  function dirKey(t) {
    const d = t.replace(/^~\/?/, '').replace(/^\.\/?/, '').replace(/\/+$/, '');
    if (!d || d === 'about' || d === 'about.md') return 'about';
    const proj = resolveProject(d);
    if (proj) return 'project:' + proj;
    if (d.startsWith('pub')) return 'pubs';
    if (d.startsWith('proj')) return 'projects';
    if (d === 'arch' || d === 'arch.viz' || d === 'model' || d.startsWith('arch/')) return 'arch';
    if (d.startsWith('contact')) return 'contact';
    return null;
  }

  function catTarget(t) {
    if (!t) return null;
    if (t.startsWith('about')) return 'about';
    if (t.startsWith('contact')) return 'contact';
    if (t === 'arch' || t === 'arch.viz' || t === 'model' || t === 'viz' || t.startsWith('arch/')) return 'arch';
    if (t.startsWith('proj')) {
      const proj = resolveProject(t.replace(/^projects\/?/, '').replace(/\/$/, ''));
      return proj ? 'project:' + proj : 'projects';
    }
    const slug = resolveSlug(t);
    return slug ? 'paper:' + slug : null;
  }

  /* ── grep over the page content ────────────────────────────────────── */

  function grepLines(term) {
    const q = term.toLowerCase();
    const hits = [];
    views.filter((v) => v.dataset.view === 'paper').forEach((v) => {
      if (!v.textContent.toLowerCase().includes(q)) return;
      const slug = v.dataset.slug;
      hits.push('<span class="k k--inline">publications/' + slug + '.md</span>'
        + '<a href="#paper-' + slug + '" data-open="paper:' + slug + '">' + esc(v.dataset.title) + '</a>');
    });
    views.filter((v) => v.dataset.view === 'project').forEach((v) => {
      if (!v.textContent.toLowerCase().includes(q)) return;
      const slug = v.dataset.slug;
      hits.push('<span class="k k--inline">projects/' + slug + '</span>'
        + '<a href="#project-' + slug + '" data-open="project:' + slug + '">' + esc(v.dataset.title) + '</a>');
    });
    const aboutView = viewByKey.get('about');
    if (aboutView && aboutView.textContent.toLowerCase().includes(q)) {
      hits.push('<span class="k k--inline">about.md</span><a href="#about" data-open="about">' + esc(aboutView.dataset.title || 'About') + '</a>');
    }
    if (!hits.length) return ['grep: no matches for "' + esc(term) + '"'];
    return hits;
  }

  /* ── bibtex ────────────────────────────────────────────────────────── */

  const BIB = {
    treemsa: { type: 'article', venue: 'arXiv preprint arXiv:2612.16864', year: '2026', url: 'https://arxiv.org/abs/2612.16864' },
    mgraph: { type: 'article', venue: 'arXiv preprint arXiv:2612.11421', year: '2026', url: 'https://arxiv.org/abs/2612.11421' },
    msa2: { type: 'article', venue: 'arXiv preprint arXiv:2612.07395', year: '2026', url: 'https://arxiv.org/abs/2612.07395' },
    mflashkv: { type: 'article', venue: 'MiniMax Technical Report', year: '2026', url: 'https://github.com/MiniMax-AI/MFlashKV' },
    m4: { type: 'article', venue: 'MiniMax Technical Report', year: '2026', url: 'https://github.com/MiniMax-AI/MiniMax-M4', authors: 'MiniMax Team and Xunhao Lai and others' },
    msa: { type: 'article', venue: 'arXiv preprint arXiv:2606.13392', year: '2026', url: 'https://arxiv.org/abs/2606.13392' },
    rla: { type: 'inproceedings', venue: 'Proceedings of the 2026 Conference on Empirical Methods in Natural Language Processing', year: '2026', url: 'https://aclanthology.org/2026.emnlp-main.2394/' },
    flexprefill: { type: 'inproceedings', venue: 'International Conference on Learning Representations', year: '2025', url: 'https://arxiv.org/abs/2502.20766' },
    m2: { type: 'article', venue: 'arXiv preprint arXiv:2605.26494', year: '2026', url: 'https://arxiv.org/abs/2605.26494', authors: 'MiniMax Team and Xunhao Lai and others' },
    pma: { type: 'inproceedings', venue: 'Advances in Neural Information Processing Systems', year: '2025', url: 'https://arxiv.org/abs/2505.12082' },
    fira: { type: 'inproceedings', venue: 'Advances in Neural Information Processing Systems', year: '2025', url: 'https://arxiv.org/abs/2410.01623' },
    seed15: { type: 'article', venue: 'arXiv preprint arXiv:2504.13914', year: '2025', url: 'https://arxiv.org/abs/2504.13914', authors: 'ByteDance Seed and Xunhao Lai and others' },
  };

  function bibAuthors(list) {
    return list.split(',').map((s) => s.trim()).filter((s) => s && s !== 'et al.' && !/^(\.\.\.|…)$/.test(s)).map((s) => {
      const p = s.split(/\s+/);
      return p.length < 2 ? s : p[p.length - 1] + ', ' + p.slice(0, -1).join(' ');
    }).join(' and ');
  }

  function bibFor(slug) {
    const v = viewByKey.get('paper:' + slug);
    const meta = BIB[slug];
    if (!v || !meta) return null;
    // a group author ("MiniMax Team") must not be turned into "Team, MiniMax", so
    // entries with an organisation pass their author string in directly
    const authors = meta.authors || bibAuthors($$('.post-au', v).map((el) => el.textContent).join(' '));
    // data-title is the short label for the tree and the live region; the entry needs
    // the full title, which the publications list carries (and never scrambles)
    const row = $('#pubs .pub-card[data-slug="' + slug + '"] .pub-title a');
    const title = (row && row.textContent.trim()) || v.dataset.title;
    const key = 'lai' + meta.year + slug;
    return [
      '@' + meta.type + '{' + key + ',',
      '  title     = {' + title + '},',
      '  author    = {' + authors + '},',
      (meta.type === 'inproceedings' ? '  booktitle = {' : '  journal   = {') + meta.venue + '},',
      '  year      = {' + meta.year + '},',
      '  url       = {' + meta.url + '}',
      '}',
    ].join('\n');
  }

  /* ── tree as text ──────────────────────────────────────────────────── */

  function treeLines() {
    const out = ['.'];
    const walk = (node, prefix) => {
      const kids = Array.from(node.children).filter((c) => c.tagName === 'A' || c.classList.contains('grp'));
      kids.forEach((c, i) => {
        const last = i === kids.length - 1;
        const branch = last ? '└── ' : '├── ';
        if (c.tagName === 'A') {
          const tag = $('.tag', c);
          out.push(prefix + branch + $('.nm', c).textContent + (tag ? '  ' + tag.textContent : ''));
        } else {
          out.push(prefix + branch + $(':scope > a .nm', c).textContent);
          walk($(':scope > .kids', c), prefix + (last ? '    ' : '│   '));
        }
      });
    };
    const tree = $('#tree');
    if (tree) walk(tree, '');
    return out;
  }

  /* ── matrix easter egg ─────────────────────────────────────────────── */

  let matrixRaf = 0;

  function stopMatrix() {
    if (matrixRaf) cancelAnimationFrame(matrixRaf);
    matrixRaf = 0;
    const host = viewPane ? $('.matrix', viewPane) : null;
    if (host) host.remove();
  }

  function matrix() {
    if (reduce || !viewPane) {
      printOut('matrix', ['matrix: skipped — prefers-reduced-motion is on']);
      return;
    }
    if ($('.matrix', viewPane)) { stopMatrix(); return; }
    const host = document.createElement('div');
    host.className = 'matrix';
    const cv = document.createElement('canvas');
    host.append(cv);
    viewPane.append(host);

    const ctx = cv.getContext('2d');
    const glyphs = '01<>#$%&*+=/\\[]{}';
    const size = 14;
    const green = token('--green', '#7ee787');
    const bg = token('--pane', '#12151c');
    const font = size + 'px ' + token('--mono', 'monospace');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = host.clientWidth, h = host.clientHeight;
    cv.width = Math.max(1, Math.round(w * dpr));
    cv.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = font;
    const cols = Math.max(1, Math.floor(w / size));
    const drops = Array.from({ length: cols }, () => Math.floor(Math.random() * -20));

    const t0 = performance.now();
    const tick = (now) => {
      ctx.fillStyle = bg;
      ctx.globalAlpha = 0.16;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      ctx.fillStyle = green;
      for (let c = 0; c < cols; c++) {
        const ch = glyphs[(Math.random() * glyphs.length) | 0];
        ctx.fillText(ch, c * size, drops[c] * size);
        if (drops[c] * size > h && Math.random() > 0.975) drops[c] = 0;
        drops[c]++;
      }
      if (now - t0 > 4200) { stopMatrix(); return; }
      matrixRaf = requestAnimationFrame(tick);
    };
    matrixRaf = requestAnimationFrame(tick);
  }

  /* ── run a command ─────────────────────────────────────────────────── */

  function run(raw) {
    const text = raw.trim();
    if (!text) return;
    cmdHistory.push(text);
    hist = cmdHistory.length;
    const parts = text.split(/\s+/);
    const name = parts[0].toLowerCase();
    const arg = parts.slice(1).join(' ');
    const lower = arg.toLowerCase();
    let key = null;
    const say = (lines, opts) => printOut(text, lines, opts);

    switch (name) {
      case 'help': case '?': key = 'help'; break;
      case 'about': case 'whoami': key = 'about'; break;
      case 'pubs': case 'publications': key = 'pubs'; break;
      case 'projects': case 'proj': key = 'projects'; break;
      case 'contact': key = 'contact'; break;
      case 'arch': case 'viz': case 'model': key = 'arch'; break;

      case 'ls': {
        if (!lower || lower === '~' || lower === '.' || lower === '..') {
          say([
            '<a href="#about" data-open="about">about.md</a>',
            '<a href="#pubs" data-open="pubs">publications/</a>',
            '<a href="#projects" data-open="projects">projects/</a>',
            '<a href="#contact" data-open="contact">contact.txt</a>',
          ]);
          return;
        }
        key = dirKey(lower);
        if (!key) { say(['ls: no such directory: ' + esc(arg)]); return; }
        break;
      }

      case 'cd': {
        if (!lower || lower === '~' || lower === '..' || lower === '.') { key = 'about'; break; }
        key = dirKey(lower);
        if (!key) { say(['cd: no such directory: ' + esc(arg)]); return; }
        break;
      }

      case 'pwd':
        say(['/home/xunhaolai' + (cwd === '~' ? '' : cwd.slice(1))]);
        return;

      case 'cat': case 'show': case 'open': {
        if (!lower) {
          if (name === 'cat') { say(['cat: missing file operand']); return; }
          key = 'pubs';
          break;
        }
        key = catTarget(lower);
        if (!key) {
          say([name + ': no such file "' + esc(arg) + '" — try ' + slugs.join(', ')]);
          return;
        }
        break;
      }

      case 'next': case 'prev': {
        const dir = name === 'next' ? 1 : -1;
        (currentKey && currentKey.startsWith('project:') ? stepProject : step)(dir);
        return;
      }

      case 'filter': {
        const years = filterBtns.map((b) => b.dataset.year);
        const topics = topicBtns.map((b) => b.dataset.topic);
        if (lower === 'all') {
          setFilter('all', 'all');
          open('pubs');
          return;
        }
        if (years.includes(lower)) {
          setFilter(lower, undefined);
          open('pubs');
          return;
        }
        if (topics.includes(lower)) {
          setFilter(undefined, lower);
          open('pubs');
          return;
        }
        say(['filter: unknown value "' + esc(arg) + '" — try ' + years.concat(topics.filter((t) => t !== 'all')).join(', ')]);
        return;
      }

      case 'random': key = 'paper:' + slugs[(Math.random() * slugs.length) | 0]; break;

      case 'clear':
        cmdInput.value = '';
        if (currentKey) open(currentKey);
        return;

      case 'grep':
        if (!arg) { say(['usage: grep <term> — searches papers, projects and about.md']); return; }
        say(grepLines(arg));
        return;

      case 'bib': case 'bibtex': {
        const slug = resolveSlug(lower);
        const bib = slug ? bibFor(slug) : null;
        if (!bib) { say([name + ': no such paper "' + esc(arg) + '" — try ' + slugs.join(', ')]); return; }
        say(['<pre class="bib">' + esc(bib) + '</pre>'
          + '<p class="lnk"><button class="cp" type="button" data-copy="' + esc(bib) + '">'
          + (isZh() ? '复制' : 'copy') + '</button></p>'], { block: true });
        return;
      }

      case 'tree': say(treeLines()); return;

      case 'history':
        say(cmdHistory.map((c, i) => String(i + 1).padStart(3, ' ') + '  ' + esc(c)));
        return;

      case 'echo': say([esc(arg)]); return;

      case 'date': say([esc(new Date().toString())]); return;

      case 'uname':
        say(['xunhaolai.github.io 1.0.0 #1 static aarch64 — plain static HTML, no tracking']);
        return;

      case 'man': {
        if (!lower) { say(['What manual page do you want? Try: man grep']); return; }
        const row = $$('#help .ln--txt').find((l) => {
          const kc = $('.kc', l);
          return kc && kc.textContent.toLowerCase().includes(lower);
        });
        say(row ? [row.innerHTML] : ['No manual entry for ' + esc(arg)]);
        return;
      }

      case 'theme': {
        const t = lower === 'toggle' || !lower ? (themeName() === 'light' ? 'dark' : 'light') : lower;
        if (!setTheme(t)) { say(['theme: expected dark, light or toggle']); return; }
        flash(isZh() ? ('主题: ' + (t === 'light' ? '浅色' : '深色')) : ('theme: ' + t), 'note');
        return;
      }

      case 'lang': {
        let l = lower;
        if (!l || l === 'toggle') l = isZh() ? 'en' : 'zh';
        else if (l === 'cn' || l === 'zh-cn' || l === 'chinese' || l === '中文') l = 'zh';
        else if (l === 'english' || l === 'en-us') l = 'en';
        if (!setLang(l)) { say(['lang: expected en, zh or toggle']); return; }
        flash(l === 'zh' ? '语言: 中文' : 'lang: EN', 'note');
        return;
      }

      case 'matrix': matrix(); return;

      case 'sudo':
        say([arg ? 'xunhaolai is not in the sudoers file. This incident will be reported.'
          : 'usage: sudo <command>']);
        return;
      case 'rm':
        say(['rm: refusing to remove the homepage — nothing was deleted']);
        return;
      case 'vim': case 'emacs': case 'nano':
        say([name + ': no editor here — the output is read-only']);
        return;
      case 'exit': case 'logout':
        say(['no session to close — you are already home']);
        return;
      case 'hello': case 'hi':
        say(['hi — press ? or type help to see what this terminal can do']);
        return;
      case '42':
        say(['the answer to life, the universe, and everything']);
        return;
      case 'coffee': case 'tea':
        say(['brewing… not enough memory for a cup']);
        return;
      case 'git':
        say(['this is a homepage, not a repository']);
        return;
      case 'top': case 'htop':
        say(['the only process running is you']);
        return;
      case 'ssh': case 'curl': case 'wget':
        say([name + ': no network access from this page']);
        return;
      case 'python': case 'node':
        say([name + ': no interpreter here']);
        return;
      default: {
        const near = nearestCommand(name);
        say(['zsh: command not found: ' + esc(parts[0])
          + (near ? ' — did you mean <b>' + esc(near) + '</b>?' : '')]);
        return;
      }
    }

    if (key && open(key)) return;
    say(['zsh: command not found: ' + esc(parts[0])]);
  }

  function complete() {
    const value = cmdInput.value;
    const tail = (value.match(/(\S*)$/) || ['', ''])[1].toLowerCase();
    if (!tail) return;
    const pool = COMMANDS.concat(slugs, slugs.map((s) => s + '.md'), projectSlugs);
    const hit = pool.find((c) => c.startsWith(tail) && c !== tail);
    if (hit) cmdInput.value = value.slice(0, value.length - tail.length) + hit;
  }

  /* ── explorer drawer (narrow screens) ──────────────────────────────── */

  let drawerOpen = false;

  function setDrawer(open) {
    drawerOpen = open;
    if (!treePane) return;
    treePane.classList.toggle('is-open', open);
    if (backdrop) backdrop.hidden = !open;
    if (drawerBtn) drawerBtn.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('is-locked', open);
    if (open) {
      const first = $('.tree a', treePane);
      if (first) first.focus();
    } else if (drawerBtn && document.activeElement && treePane.contains(document.activeElement)) {
      drawerBtn.focus();
    }
  }

  if (drawerBtn) drawerBtn.addEventListener('click', () => setDrawer(!drawerOpen));
  if (backdrop) backdrop.addEventListener('click', () => setDrawer(false));

  const narrow = window.matchMedia('(max-width: 860px)');
  narrow.addEventListener('change', (e) => { if (!e.matches && drawerOpen) setDrawer(false); });

  /* ── boot log ──────────────────────────────────────────────────────── */

  function boot() {
    const el = $('#boot');
    if (!el) return;
    let seen = false;
    try { seen = sessionStorage.getItem('xh-boot') === '1'; } catch (e) { /* storage unavailable */ }
    if (reduce || seen) { el.hidden = true; return; }
    try { sessionStorage.setItem('xh-boot', '1'); } catch (e) { /* ignore */ }

    const lines = [
      'xunhaolai.github.io — terminal home',
      'mounting /about /publications /projects /contact … <b>ok</b>',
      'loading ' + lbTriggers.length + ' figures … <b>ok</b>',
      'wiring arch.viz … <b>ok</b>',
      'ready — press <b>?</b> for commands',
    ];
    el.hidden = false;
    const t0 = performance.now();
    const timers = lines.map((html, i) => setTimeout(() => {
      const p = document.createElement('p');
      p.innerHTML = `<i>[ ${(performance.now() - t0).toFixed(6)}]</i> ${html}`;
      el.append(p);
    }, i * 110));

    const done = () => {
      timers.forEach(clearTimeout);
      clearTimeout(timer);
      el.hidden = true;
      window.removeEventListener('keydown', done);
      window.removeEventListener('pointerdown', done);
    };
    const timer = setTimeout(done, 760);
    window.addEventListener('keydown', done, { once: true });
    window.addEventListener('pointerdown', done, { once: true });
  }

  /* ── clock (aligned to minute boundary, paused while hidden) ───────── */

  const clock = $('#sb-clock');
  if (clock) {
    let clockTimer = 0;
    const tick = () => {
      clearTimeout(clockTimer);
      const d = new Date();
      clock.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      if (!document.hidden) {
        clockTimer = setTimeout(tick, (60 - d.getSeconds()) * 1000 - d.getMilliseconds() + 50);
      }
    };
    tick();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { clearTimeout(clockTimer); clockTimer = 0; }
      else tick();
    });
  }

  /* ── events ────────────────────────────────────────────────────────── */

  function copyText(text, btn) {
    const done = () => {
      btn.textContent = isZh() ? '已复制' : 'copied';
      setTimeout(() => { btn.textContent = isZh() ? '复制' : 'copy'; }, 1300);
    };
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-100px;opacity:0';
      document.body.append(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ }
      ta.remove();
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }

  document.addEventListener('click', (e) => {
    const ext = e.target.closest('a[href^="http"]');
    if (ext) return;
    const copyCode = e.target.closest('[data-copy-code]');
    if (copyCode) {
      const card = copyCode.closest('.code-card');
      const code = card ? $('pre code', card) : null;
      if (code) copyText(code.textContent, copyCode);
      return;
    }
    const vizJump = e.target.closest('[data-viz-jump]');
    if (vizJump) {
      const card = document.getElementById(vizJump.dataset.vizTarget || '');
      const btn = card ? card.querySelector('button[data-viz-mode="' + vizJump.dataset.vizJump + '"]') : null;
      if (btn) btn.click();
      if (card) card.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      return;
    }
    const copy = e.target.closest('[data-copy]');
    if (copy) { copyText(copy.dataset.copy, copy); return; }
    // only real buttons carry data-cmd; a view's own prompt text must never be clickable
    const cmdBtn = e.target.closest('button[data-cmd]');
    if (cmdBtn) { run(cmdBtn.dataset.cmd); return; }
    const lbTrigger = e.target.closest('[data-lb]');
    if (lbTrigger) { e.preventDefault(); openLightbox(lbTrigger); return; }
    const opener = e.target.closest('[data-open]');
    if (opener) { e.preventDefault(); open(opener.dataset.open); }
  });

  const filtersEl = $('#filters');
  if (filtersEl) {
    filtersEl.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-year]');
      if (!b) return;
      setFilter(b.dataset.year, undefined);
      const pubsView = viewByKey.get('pubs');
      const cmdEl = pubsView ? $('.cmd', pubsView) : null;
      if (cmdEl) cmdEl.textContent = commandFor('pubs', pubsView);
    });
  }

  const topicFiltersEl = $('#topic-filters');
  if (topicFiltersEl) {
    topicFiltersEl.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-topic]');
      if (!b) return;
      setFilter(undefined, b.dataset.topic);
      const pubsView = viewByKey.get('pubs');
      const cmdEl = pubsView ? $('.cmd', pubsView) : null;
      if (cmdEl) cmdEl.textContent = commandFor('pubs', pubsView);
    });
  }

  $$('[data-step]').forEach((b) => b.addEventListener('click', () => step(Number(b.dataset.step))));
  $$('[data-proj-step]').forEach((b) => b.addEventListener('click', () => stepProject(Number(b.dataset.projStep))));
  $$('[data-lb-step]').forEach((b) => b.addEventListener('click', () => stepLightbox(Number(b.dataset.lbStep))));

  if (lb) {
    $('#lb-close').addEventListener('click', closeLightbox);
    lb.addEventListener('click', (e) => { if (e.target.classList.contains('lb-bar')) closeLightbox(); });
    // Fallback light-dismiss for browsers without <dialog closedby="any"> (e.g. Safari)
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const r = lb.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      lb.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
      lb.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) closeLightbox(); });
    }
  }

  cmdInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { run(cmdInput.value); cmdInput.value = ''; }
    else if (e.key === 'ArrowUp') { if (hist > 0) { hist--; cmdInput.value = cmdHistory[hist]; e.preventDefault(); } }
    else if (e.key === 'ArrowDown') {
      if (hist < cmdHistory.length - 1) { hist++; cmdInput.value = cmdHistory[hist]; } else { hist = cmdHistory.length; cmdInput.value = ''; }
      e.preventDefault();
    } else if (e.key === 'Tab') { e.preventDefault(); complete(); }
    else if (e.key === 'Escape') {
      // Esc always means "stop what is on screen", even from the prompt
      if (matrixRaf) stopMatrix();
      if (drawerOpen) setDrawer(false);
      cmdInput.blur();
    }
  });

  const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  let konami = 0;

  document.addEventListener('keydown', (e) => {
    if (e.target === cmdInput || e.metaKey || e.ctrlKey || e.altKey) return;
    if (lb && lb.open) {
      if (e.key === 'ArrowRight') { stepLightbox(1); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { stepLightbox(-1); e.preventDefault(); }
      else if (e.key === 'Escape') { closeLightbox(); e.preventDefault(); }
      return;
    }
    const k = e.key;
    if (k === 'Escape') {
      if (matrixRaf) stopMatrix();
      else if (drawerOpen) setDrawer(false);
      return;
    }
    konami = k === KONAMI[konami] ? konami + 1 : (k === KONAMI[0] ? 1 : 0);
    if (konami === KONAMI.length) { konami = 0; matrix(); return; }

    if (k === 'j') {
      cursor = (cursor + 1) % treeItems.length;
      open(treeItems[cursor].dataset.open);
      e.preventDefault();
    } else if (k === 'k') {
      cursor = (cursor - 1 + treeItems.length) % treeItems.length;
      open(treeItems[cursor].dataset.open);
      e.preventDefault();
    } else if (k === 'n') { (currentKey && currentKey.startsWith('project:') ? stepProject : step)(1); e.preventDefault(); }
    else if (k === 'p') { (currentKey && currentKey.startsWith('project:') ? stepProject : step)(-1); e.preventDefault(); }
    else if (k === '/' || k === ':') { cmdInput.focus(); e.preventDefault(); }
    else if (k === '?') { open('help'); e.preventDefault(); }
    else if (k === 't') { setTheme(themeName() === 'light' ? 'dark' : 'light'); e.preventDefault(); }
    else if (k === 'l') {
      const next = isZh() ? 'en' : 'zh';
      setLang(next);
      flash(next === 'zh' ? '语言: 中文' : 'lang: EN', 'note');
      e.preventDefault();
    }
    else if (k >= '1' && k <= '4') {
      open(['about', 'pubs', 'projects', 'contact'][Number(k) - 1]);
      e.preventDefault();
    }
  });

  window.addEventListener('hashchange', () => {
    const k = keyFromHash(location.hash);
    if (k && k !== currentKey) open(k);
  });

  /* ── start ─────────────────────────────────────────────────────────── */

  function startApp() {
    setFilter('all');
    paintLangButton();
    paintThemeButton();
    boot();
    open(keyFromHash(location.hash) || 'about');
  }

  if (root.getAttribute('data-lang') === 'zh') {
    if (window.XHI18n) {
      window.XHI18n.applyLang('zh', { silent: true });
      startApp();
    } else {
      paintLangButton();
      paintThemeButton();
      loadI18n()
        .then((i18n) => {
          if (root.getAttribute('data-lang') === 'zh') i18n.applyLang('zh', { silent: true });
        })
        .catch(() => {
          root.setAttribute('data-lang', 'en');
          root.setAttribute('lang', 'en');
        })
        .finally(startApp);
    }
  } else {
    startApp();
  }
})();
