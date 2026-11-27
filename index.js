'use strict';
const core = require('./core');

const DEFAULTS = {
  hotkey: 'ctrl+alt+f', // open/close the overlay; string or array, e.g. ['ctrl+shift+f', 'alt+f']
  expandStep: 10, // lines revealed per click on "...v" / "...^"
  contextBefore: 2, // default lines shown above each hit (adjustable in the UI)
  contextAfter: 2, // default lines shown below each hit (adjustable in the UI)
  caseSensitive: false, // initial state of the Aa button
  wholeWord: false, // initial state of the W button
  regex: false, // initial state of the .* button
  followOutput: true, // keep scrolled to the bottom while new output arrives
  refreshMs: 120, // live-update throttle
  highlightColor: '#ffd33d', // background of highlighted keywords
  highlightTextColor: '#000000',
  terminalRows: 5, // terminal rows kept visible/usable below the filter panel
};

let cfg = Object.assign({}, DEFAULTS);
let baseConfig = {};

exports.decorateConfig = (config) => {
  baseConfig = config;
  cfg = Object.assign({}, DEFAULTS, config.hyperFilter || {});
  return config;
};

// decorateConfig is not guaranteed to reach the renderer copy of this module, so also
// read the user's raw config (window.config) directly. Re-read on every terminal init.
function loadUserConfig() {
  try {
    const raw = typeof window !== 'undefined' && window.config && window.config.getConfig
      ? window.config.getConfig() : null;
    if (raw) {
      baseConfig = Object.assign({}, baseConfig, raw);
      cfg = Object.assign({}, DEFAULTS, raw.hyperFilter || {});
    }
  } catch (_) {}
}

// ---------- helpers ----------
function parseHotkey(s) {
  const parts = String(s).toLowerCase().split('+').map((x) => x.trim());
  return {
    ctrl: parts.includes('ctrl') || parts.includes('control'),
    shift: parts.includes('shift'),
    alt: parts.includes('alt'),
    meta: parts.includes('cmd') || parts.includes('meta') || parts.includes('super'),
    key: parts[parts.length - 1],
  };
}
function hotkeyMatches(e, hk) {
  return (
    e.key && e.key.toLowerCase() === hk.key &&
    !!e.ctrlKey === hk.ctrl && !!e.shiftKey === hk.shift &&
    !!e.altKey === hk.alt && !!e.metaKey === hk.meta
  );
}
function opaque(color, fallback) {
  if (!color) return fallback;
  const m = /^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(color);
  return m ? `rgb(${m[1]},${m[2]},${m[3]})` : color;
}
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const k in props || {}) {
    if (k === 'class') el.className = props[k];
    else if (k === 'text') el.textContent = props[k];
    else el.setAttribute(k, props[k]);
  }
  kids.forEach((c) => el.append(c));
  return el;
}
function appendHighlighted(el, text, hl) {
  if (!text) { el.textContent = ' '; return; }
  if (!hl) { el.textContent = text; return; }
  hl.lastIndex = 0;
  let last = 0, m;
  while ((m = hl.exec(text))) {
    if (m[0] === '') { hl.lastIndex++; continue; }
    if (m.index > last) el.append(text.slice(last, m.index));
    el.append(h('mark', { text: m[0] }));
    last = m.index + m[0].length;
  }
  if (last < text.length) el.append(text.slice(last));
}

let styleInjected = false;
function injectStyle() {
  if (styleInjected || typeof document === 'undefined') return;
  styleInjected = true;
  const s = document.createElement('style');
  s.textContent = `
.hf-root{position:absolute;top:0;left:0;right:0;bottom:0;z-index:50;border-bottom:2px solid var(--hf-accent);box-sizing:border-box;display:none;flex-direction:column;
  background:var(--hf-bg);color:var(--hf-fg);font-family:var(--hf-font);font-size:var(--hf-size)}
.hf-bar{display:flex;align-items:center;gap:6px;padding:6px 8px;border-bottom:1px solid rgba(127,127,127,.35);
  flex:none;font:12px system-ui,sans-serif}
.hf-input{flex:1;min-width:120px;background:rgba(127,127,127,.15);color:inherit;border:1px solid rgba(127,127,127,.45);
  border-radius:4px;padding:4px 8px;font:13px var(--hf-font);outline:none}
.hf-input:focus{border-color:var(--hf-accent)}
.hf-input.hf-bad{border-color:#e5484d}
.hf-btn{background:rgba(127,127,127,.18);color:inherit;border:1px solid rgba(127,127,127,.45);border-radius:4px;
  padding:3px 8px;cursor:pointer;font:12px system-ui,sans-serif}
.hf-btn:hover{border-color:var(--hf-accent)}
.hf-btn.hf-on{background:var(--hf-accent);color:#000;border-color:var(--hf-accent)}
.hf-num{width:42px;background:rgba(127,127,127,.15);color:inherit;border:1px solid rgba(127,127,127,.45);
  border-radius:4px;padding:3px 4px;font:12px system-ui,sans-serif}
.hf-status{opacity:.7;white-space:nowrap;min-width:90px;text-align:right}
.hf-body{flex:1;overflow:auto;padding:4px 8px}
.hf-line{white-space:pre-wrap;word-break:break-all;line-height:1.25;min-height:1.25em}
.hf-ctx{opacity:.6}
.hf-line mark{background:var(--hf-hl);color:var(--hf-hl-fg);border-radius:2px;padding:0 1px;font-weight:bold}
.hf-line.hf-match{border-left:2px solid var(--hf-hl);padding-left:6px;margin-left:-8px}
.hf-gap{display:flex;align-items:center;gap:8px;margin:3px 0;color:var(--hf-accent);
  font:11px system-ui,sans-serif;user-select:none}
.hf-gap:before,.hf-gap:after{content:"";flex:1;border-top:1px dashed rgba(127,127,127,.4)}
.hf-gap .hf-link{cursor:pointer;padding:1px 6px;border-radius:3px;border:1px solid transparent;
  font:bold 12px var(--hf-font);color:var(--hf-accent)}
.hf-gap .hf-link:hover{border-color:var(--hf-accent);background:rgba(127,127,127,.2)}
.hf-gap .hf-all{cursor:pointer;opacity:.7}
.hf-gap .hf-all:hover{opacity:1;text-decoration:underline}
.hf-empty{opacity:.6;padding:12px;font:13px system-ui,sans-serif}
`;
  document.head.appendChild(s);
}

// Button states + context line counts persist across filterings, panes and restarts.
const STORE_KEY = 'hyper-filter:state';
function loadState() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (_) { return {}; }
}
function saveState(st) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(st)); } catch (_) {}
}

// ---------- per-terminal overlay ----------
class FilterOverlay {
  constructor(termComp, getProps) {
    this.termComp = termComp;
    this.getProps = getProps;
    this.open = false;
    this.pattern = '';
    const saved = loadState();
    const pick = (k, d) => (saved[k] !== undefined ? saved[k] : d);
    this.cs = !!pick('cs', cfg.caseSensitive);
    this.word = !!pick('word', cfg.wholeWord);
    this.regex = !!pick('regex', cfg.regex);
    this.before = pick('before', cfg.contextBefore);
    this.after = pick('after', cfg.contextAfter);
    this.expansions = [];
    this.lastLines = [];
    this.stick = true;
    this.subs = [];
    this.timer = null;
    this.destroyed = false;
    this.tryInit(0);
  }

  tryInit(n) {
    if (this.destroyed) return;
    const x = this.termComp.term;
    if (x && x.element && x.buffer) return this.init(x);
    if (n < 200) setTimeout(() => this.tryInit(n + 1), 100);
  }

  init(xterm) {
    this.xterm = xterm;
    loadUserConfig();
    injectStyle();
    this.host = xterm.element.closest('.term_fit, .term_wrapper') || xterm.element.parentElement;
    if (getComputedStyle(this.host).position === 'static') this.host.style.position = 'relative';

    // hotkey may be a string ('ctrl+shift+f') or an array of strings (several bindings)
    this.hotkeys = [].concat(cfg.hotkey || DEFAULTS.hotkey).filter(Boolean).map(parseHotkey);
    // Listen on document (capture) so the hotkey works from the filter box AND from the
    // terminal strip below it. Esc closes only when focus is inside the filter panel
    // (so Esc still reaches vim/less etc. when you are typing in the terminal).
    this.onKey = (e) => {
      const a = document.activeElement;
      if (!this.host.contains(a)) return;
      if (this.hotkeys.some((hk) => hotkeyMatches(e, hk))) {
        e.preventDefault();
        e.stopPropagation();
        if (!this.open) this.show();
        else if (this.root.contains(a)) this.close(); // in the filter: hide it
        else { this.input.focus(); this.input.select(); } // in the terminal: jump up to the filter
      } else if (this.open && e.key === 'Escape' && this.root.contains(a)) {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      }
    };
    document.addEventListener('keydown', this.onKey, true);
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.layout()) : null;
    if (this.ro) this.ro.observe(this.host);

    const sched = () => this.schedule();
    if (xterm.onWriteParsed) this.subs.push(xterm.onWriteParsed(sched));
    else {
      if (xterm.onRender) this.subs.push(xterm.onRender(sched));
      if (xterm.onLineFeed) this.subs.push(xterm.onLineFeed(sched));
    }
  }

  buildUI() {
    if (this.root) return;
    const input = (this.input = h('input', { class: 'hf-input', type: 'text', spellcheck: 'false',
      placeholder: 'a | b = OR,  a & b = AND,  !a = exclude,  \\| \\& to escape   (Esc closes)' }));
    this.csBtn = h('button', { class: 'hf-btn', text: 'Aa', title: 'Match case' });
    this.wordBtn = h('button', { class: 'hf-btn', text: 'W', title: 'Whole words only' });
    this.reBtn = h('button', { class: 'hf-btn', text: '.*', title: 'Regular expression (disables | & ! syntax)' });
    this.beforeIn = h('input', { class: 'hf-num', type: 'number', min: '0', max: '1000', title: 'Lines to show ABOVE each hit' });
    this.afterIn = h('input', { class: 'hf-num', type: 'number', min: '0', max: '1000', title: 'Lines to show BELOW each hit' });
    this.status = h('span', { class: 'hf-status' });
    const closeBtn = h('button', { class: 'hf-btn', text: '✕', title: 'Close (Esc)' });
    const bar = h('div', { class: 'hf-bar' }, input, this.csBtn, this.wordBtn, this.reBtn,
      h('span', { text: '▲' }), this.beforeIn, h('span', { text: '▼' }), this.afterIn, this.status, closeBtn);
    this.body = h('div', { class: 'hf-body' });
    this.root = h('div', { class: 'hf-root' }, bar, this.body);
    this.host.appendChild(this.root);

    input.addEventListener('input', () => { this.pattern = input.value; this.expansions = []; this.schedule(true); });
    const toggle = (btn, key) => btn.addEventListener('click', () => {
      this[key] = !this[key]; this.expansions = []; this.persist(); this.syncControls(); this.schedule(true);
      this.input.focus();
    });
    toggle(this.csBtn, 'cs'); toggle(this.wordBtn, 'word'); toggle(this.reBtn, 'regex');
    const num = (el, key) => el.addEventListener('input', () => {
      this.expansions = []; this[key] = Math.max(0, parseInt(el.value, 10) || 0); this.persist(); this.schedule(true);
    });
    num(this.beforeIn, 'before'); num(this.afterIn, 'after');
    closeBtn.addEventListener('click', () => this.close());
    this.body.addEventListener('scroll', () => {
      const b = this.body;
      this.stick = b.scrollHeight - b.scrollTop - b.clientHeight < 8;
    });
    this.body.addEventListener('click', (e) => this.onBodyClick(e));
    this.body.addEventListener('dblclick', (e) => {
      const ln = e.target.closest && e.target.closest('[data-row]');
      if (!ln) return;
      const row = parseInt(ln.getAttribute('data-row'), 10);
      this.close();
      try { this.xterm.scrollToLine(row); } catch (_) {}
    });
    this.root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); this.close(); }
      e.stopPropagation(); // keep Hyper/xterm from seeing keys typed in the filter box
    });
    this.root.addEventListener('keypress', (e) => e.stopPropagation());
    // Don't let Hyper's mouse handlers refocus the terminal underneath; clicking empty
    // overlay space returns focus to the filter box (unless the user is selecting text).
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
    this.root.addEventListener('mouseup', (e) => {
      e.stopPropagation();
      const sel = window.getSelection();
      const t = e.target;
      if ((!sel || sel.isCollapsed) && !(t.closest && t.closest('input,button'))) this.input.focus();
    });
  }

  persist() {
    saveState({ cs: this.cs, word: this.word, regex: this.regex, before: this.before, after: this.after });
  }

  syncControls() {
    this.csBtn.classList.toggle('hf-on', this.cs);
    this.wordBtn.classList.toggle('hf-on', this.word);
    this.reBtn.classList.toggle('hf-on', this.regex);
    if (document.activeElement !== this.beforeIn) this.beforeIn.value = this.before;
    if (document.activeElement !== this.afterIn) this.afterIn.value = this.after;
  }

  applyTheme() {
    const p = this.getProps() || {};
    const fg = p.foregroundColor || baseConfig.foregroundColor || '#ddd';
    const bg = opaque(p.backgroundColor || baseConfig.backgroundColor, '#000');
    const accent = baseConfig.cursorColor || '#58a6ff';
    const st = this.root.style;
    st.setProperty('--hf-fg', fg);
    st.setProperty('--hf-bg', bg);
    st.setProperty('--hf-accent', accent);
    st.setProperty('--hf-hl', cfg.highlightColor);
    st.setProperty('--hf-hl-fg', cfg.highlightTextColor);
    st.setProperty('--hf-font', p.fontFamily || baseConfig.fontFamily || 'monospace');
    st.setProperty('--hf-size', (p.fontSize || baseConfig.fontSize || 12) + 'px');
  }

  show() {
    if (!this.xterm) return;
    this.buildUI();
    this.open = true;
    this.applyTheme();
    this.root.style.display = 'flex';
    try { this.xterm.scrollToBottom(); } catch (_) {}
    this.layout();
    const sel = (this.xterm.getSelection && this.xterm.getSelection()) || '';
    // the search text is cleared on every open (buttons / context counts persist);
    // a single-line terminal selection prefills it, escaped so it matches literally
    this.pattern = '';
    this.expansions = [];
    const t = sel.trim();
    if (t && !/\n/.test(t)) {
      this.pattern = this.regex ? core.escapeRe(t) : t.replace(/[\\|&]/g, '\\$&').replace(/^!/, '\\!');
    }
    this.input.value = this.pattern;
    this.syncControls();
    this.stick = true;
    this.refresh();
    this.input.focus();
    this.input.select();
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.root.style.display = 'none';
    try { this.xterm.focus(); } catch (_) {}
  }

  schedule(now) {
    if (!this.open) return;
    if (now) { clearTimeout(this.timer); this.timer = null; return this.refresh(); }
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.refresh(); }, cfg.refreshMs);
  }

  // Panel covers the top of the pane; the last `terminalRows` rows up to the cursor stay visible.
  layout() {
    if (!this.open || !this.xterm || !this.root) return;
    const x = this.xterm;
    const screen = x.element.querySelector('.xterm-screen') || x.element;
    const sr = screen.getBoundingClientRect();
    const hr = this.host.getBoundingClientRect();
    if (!x.rows || !sr.height) return;
    const rowH = sr.height / x.rows;
    const k = Math.max(1, cfg.terminalRows | 0);
    const cursorY = x.buffer.active.cursorY;
    const coverRows = Math.max(1, Math.min(x.rows - k, cursorY - k + 1));
    const bottom = Math.max(0, hr.bottom - (sr.top + coverRows * rowH));
    this.root.style.bottom = Math.round(bottom) + 'px';
  }

  readLines() {
    const buf = this.xterm.buffer.active;
    const rows = [];
    for (let r = 0; r < buf.length; r++) {
      const l = buf.getLine(r);
      rows.push(l ? { text: l.translateToString(false), isWrapped: l.isWrapped } : { text: '', isWrapped: false });
    }
    const logical = core.joinWrapped(rows);
    let n = logical.length;
    while (n > 0 && logical[n - 1].text === '') n--;
    return logical.slice(0, n);
  }

  resolveExpansions(lines) {
    const startToIdx = new Map(lines.map((l, i) => [l.start, i]));
    const out = [];
    this.expansions = this.expansions.filter((e) => {
      if (e.marker && e.marker.isDisposed) return false; // scrolled out of scrollback
      const row = e.marker ? e.marker.line : e.row;
      const idx = startToIdx.get(row);
      if (idx !== undefined) out.push({ dir: e.dir, anchor: idx, count: e.count });
      return true;
    });
    return out;
  }

  refresh() {
    if (!this.open || !this.xterm) return;
    this.layout();
    const lines = this.readLines();
    this.lastLines = lines;
    const matcher = core.compileMatcher({ pattern: this.pattern, caseSensitive: this.cs, wholeWord: this.word, regex: this.regex });
    this.input.classList.toggle('hf-bad', !!matcher.error);
    const view = core.computeView({
      lines: lines.map((l) => l.text), matcher,
      before: this.before, after: this.after, expansions: this.resolveExpansions(lines),
    });
    this.status.textContent = matcher.error ? 'bad regex'
      : matcher.empty ? `${lines.length} lines` : `${view.matchCount} hits · ${view.shown}/${lines.length}`;
    this.render(view, matcher);
  }

  render(view, matcher) {
    const step = cfg.expandStep;
    const frag = document.createDocumentFragment();
    const gapBtn = (dir, anchor, hidden) => {
      const n = Math.min(step, hidden);
      return h('span', { class: 'hf-link', 'data-act': dir, 'data-a': anchor, 'data-h': hidden,
        title: `Show ${n} more line(s) ${dir === 'down' ? 'below the hit above' : 'above the hit below'}`,
        text: dir === 'down' ? `...v +${n}` : `...^ +${n}` });
    };
    for (const it of view.items) {
      if (it.type === 'line') {
        const row = this.lastLines[it.idx];
        const el = h('div', { class: 'hf-line ' + (it.match && !matcher.empty ? 'hf-match' : 'hf-ctx'), 'data-row': row.start });
        if (matcher.empty) el.classList.remove('hf-ctx');
        appendHighlighted(el, row.text, matcher.highlight);
        frag.append(el);
      } else {
        const g = h('div', { class: 'hf-gap' });
        if (it.downAnchor >= 0) g.append(gapBtn('down', it.downAnchor, it.hidden));
        g.append(h('span', { class: 'hf-all', title: 'Show all hidden lines here',
          'data-act': 'all', 'data-a': it.downAnchor, 'data-u': it.upAnchor, 'data-h': it.hidden,
          text: `${it.hidden} hidden line${it.hidden === 1 ? '' : 's'}` }));
        if (it.upAnchor >= 0) g.append(gapBtn('up', it.upAnchor, it.hidden));
        frag.append(g);
      }
    }
    if (!view.items.length) frag.append(h('div', { class: 'hf-empty', text: 'No lines in terminal buffer.' }));
    else if (!matcher.empty && !view.matchCount && !matcher.error) frag.append(h('div', { class: 'hf-empty', text: 'No matches yet (live — new output is checked automatically).' }));

    const keep = this.body.scrollTop;
    this.body.replaceChildren(frag);
    if (cfg.followOutput && this.stick) this.body.scrollTop = this.body.scrollHeight;
    else this.body.scrollTop = keep;
  }

  addExpansion(dir, anchorIdx, count) {
    const line = this.lastLines[anchorIdx];
    if (!line) return;
    const buf = this.xterm.buffer.active;
    let marker = null;
    try { marker = this.xterm.registerMarker(line.start - (buf.baseY + buf.cursorY)) || null; } catch (_) {}
    this.expansions.push({ dir, row: line.start, marker, count });
  }

  onBodyClick(e) {
    const t = e.target.closest && e.target.closest('[data-act]');
    if (!t) return;
    const act = t.getAttribute('data-act');
    const a = parseInt(t.getAttribute('data-a'), 10);
    const hidden = parseInt(t.getAttribute('data-h'), 10);
    if (act === 'down') this.addExpansion('down', a, cfg.expandStep);
    else if (act === 'up') this.addExpansion('up', a, cfg.expandStep);
    else if (act === 'all') {
      const u = parseInt(t.getAttribute('data-u'), 10);
      if (a >= 0) this.addExpansion('down', a, hidden);
      else if (u >= 0) this.addExpansion('up', u, hidden);
    }
    this.refresh();
  }

  destroy() {
    this.destroyed = true;
    clearTimeout(this.timer);
    this.subs.forEach((d) => { try { d.dispose(); } catch (_) {} });
    this.expansions.forEach((e) => { try { e.marker && e.marker.dispose(); } catch (_) {} });
    if (this.onKey) document.removeEventListener('keydown', this.onKey, true);
    if (this.ro) this.ro.disconnect();
    if (this.root && this.root.parentNode) this.root.parentNode.removeChild(this.root);
  }
}

exports.decorateTerm = (Term, { React }) => {
  return class HyperFilterTerm extends React.Component {
    constructor(props, context) {
      super(props, context);
      this.filter = null;
      this.onDecorated = this.onDecorated.bind(this);
    }
    onDecorated(term) {
      if (this.props.onDecorated) this.props.onDecorated(term);
      if (term && !this.filter) this.filter = new FilterOverlay(term, () => this.props);
      else if (!term && this.filter) { this.filter.destroy(); this.filter = null; }
    }
    componentWillUnmount() {
      if (this.filter) { this.filter.destroy(); this.filter = null; }
    }
    render() {
      return React.createElement(Term, Object.assign({}, this.props, { onDecorated: this.onDecorated }));
    }
  };
};
