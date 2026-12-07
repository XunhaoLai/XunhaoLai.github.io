# Xunhao Lai — Personal Homepage

Terminal-style personal homepage hosted on GitHub Pages at [xunhaolai.github.io](https://xunhaolai.github.io/).

Plain static HTML, CSS and vanilla JavaScript — no build step, no Jekyll, no external dependencies, self-hosted JetBrains Mono font, and no tracking.

## Local preview

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/`.

## Layout

- `index.html` — main terminal homepage (about, publications, projects, interactive canvas diagrams, contact, help)
- `404.html` — terminal-style 404 page
- `about.html`, `about/`, `publications/` — lightweight redirects from legacy URLs
- `assets/css/terminal.css` — theme tokens, shell layout, responsive drawer, print styles
- `assets/js/terminal.js` — view router, command prompt, keyboard shortcuts, lightbox, on-demand i18n loader
- `assets/js/i18n.js` — bilingual EN/中文 translation layer (loaded on demand when Chinese is selected)
- `assets/js/viz.js` — `arch.viz` (causal sparse attention + MoE decode), `loss.viz` (training loss curve), and interactive paper/project diagrams (`PaperViz`)
- `assets/fonts/` — self-hosted JetBrains Mono subset
- `images/` — paper figures, thumbnails, OG card and favicons
