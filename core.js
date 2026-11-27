'use strict';
// Pure filtering logic (no DOM / xterm) so it can be unit-tested with plain node.

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 'foo "bar baz" !noise' -> [{t:'foo',neg:false},{t:'bar baz',neg:false},{t:'noise',neg:true}]
function tokenize(pattern) {
  const out = [];
  const re = /(!?)(?:"([^"]*)"|(\S+))/g;
  let m;
  while ((m = re.exec(pattern))) {
    const t = m[2] !== undefined ? m[2] : m[3];
    if (t) out.push({ t, neg: m[1] === '!' });
  }
  return out;
}

/**
 * mode: 'any' (OR of words) | 'all' (AND of words) | 'regex'
 * In word modes, a word prefixed with ! must NOT appear. "quoted phrases" allowed.
 * Returns { empty, test(line), highlight: RegExp|null, error: string|null }
 */
function compileMatcher({ pattern, mode, caseSensitive }) {
  const flags = caseSensitive ? '' : 'i';
  if (!pattern) return { empty: true, test: () => true, highlight: null, error: null };

  if (mode === 'regex') {
    try {
      const re = new RegExp(pattern, flags);
      const hl = new RegExp(pattern, flags + 'g');
      return { empty: false, test: (l) => re.test(l), highlight: hl, error: null };
    } catch (e) {
      return { empty: false, test: () => false, highlight: null, error: e.message };
    }
  }

  const toks = tokenize(pattern);
  const pos = toks.filter((x) => !x.neg).map((x) => new RegExp(escapeRe(x.t), flags));
  const neg = toks.filter((x) => x.neg).map((x) => new RegExp(escapeRe(x.t), flags));
  if (!pos.length && !neg.length) return { empty: true, test: () => true, highlight: null, error: null };

  const test = (l) => {
    for (const r of neg) if (r.test(l)) return false;
    if (!pos.length) return true;
    return mode === 'all' ? pos.every((r) => r.test(l)) : pos.some((r) => r.test(l));
  };
  const hlSrc = toks.filter((x) => !x.neg).map((x) => escapeRe(x.t)).join('|');
  return { empty: false, test, highlight: hlSrc ? new RegExp(hlSrc, flags + 'g') : null, error: null };
}

/**
 * lines:      string[] (logical lines)
 * expansions: [{dir:'down'|'up', anchor:number, count:number}]  (user clicked "...v"/"...^")
 * Returns { items, matchCount, shown }
 *   items: {type:'line', idx, match} | {type:'gap', hidden, downAnchor, upAnchor}
 *   downAnchor = last visible line above the gap (-1 if none)  -> "...v" extends it downwards
 *   upAnchor   = first visible line below the gap (-1 if none) -> "...^" extends it upwards
 */
function computeView({ lines, matcher, before, after, expansions }) {
  const n = lines.length;
  const vis = new Uint8Array(n);
  const isMatch = new Uint8Array(n);
  let matchCount = 0;

  for (let i = 0; i < n; i++) {
    if (!matcher.test(lines[i])) continue;
    isMatch[i] = 1;
    matchCount++;
    const a = Math.max(0, i - before);
    const b = Math.min(n - 1, i + after);
    for (let j = a; j <= b; j++) vis[j] = 1;
  }
  for (const e of expansions || []) {
    const a = e.dir === 'down' ? e.anchor + 1 : e.anchor - e.count;
    const b = e.dir === 'down' ? e.anchor + e.count : e.anchor - 1;
    for (let j = Math.max(0, a); j <= Math.min(n - 1, b); j++) vis[j] = 1;
  }

  const items = [];
  let last = -1;
  let shown = 0;
  for (let i = 0; i < n; i++) {
    if (!vis[i]) continue;
    const hidden = i - last - 1;
    if (hidden > 0) items.push({ type: 'gap', hidden, downAnchor: last, upAnchor: i });
    items.push({ type: 'line', idx: i, match: !!isMatch[i] });
    shown++;
    last = i;
  }
  if (last < n - 1) items.push({ type: 'gap', hidden: n - 1 - last, downAnchor: last, upAnchor: -1 });
  return { items, matchCount, shown };
}

// Join wrapped terminal rows into logical lines. rows: [{text, isWrapped}]
function joinWrapped(rows) {
  const out = [];
  let cur = null;
  rows.forEach((r, i) => {
    if (r.isWrapped && cur) cur.text += r.text;
    else {
      cur = { start: i, text: r.text };
      out.push(cur);
    }
  });
  for (const l of out) l.text = l.text.replace(/\s+$/, '');
  return out;
}

module.exports = { compileMatcher, computeView, joinWrapped, tokenize, escapeRe };
