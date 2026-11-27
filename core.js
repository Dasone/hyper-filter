'use strict';
// Pure filtering logic (no DOM / xterm) so it can be unit-tested with plain node.

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Plain-mode syntax:  a & b | c & !d   ->  (a AND b) OR (c AND NOT d)
//   '&' binds tighter than '|'; terms are trimmed and may contain spaces.
//   '!' at the start of a term excludes it. Escape with a backslash: \| \& \! \
// Returns groups: [[{t, neg}, ...], ...]  (OR of ANDs)
function parseExpression(pattern) {
  const groups = [[]];
  let cur = '';
  let neg = false;
  let started = false; // any non-space char seen in the current term
  const flush = () => {
    const t = cur.trim();
    if (t) groups[groups.length - 1].push({ t, neg });
    cur = ''; neg = false; started = false;
  };
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\' && i + 1 < pattern.length && '|&!\\'.includes(pattern[i + 1])) {
      cur += pattern[++i]; started = true;
    } else if (c === '|') { flush(); groups.push([]); }
    else if (c === '&') flush();
    else if (c === '!' && !started) { neg = true; started = true; }
    else { cur += c; if (c.trim()) started = true; }
  }
  flush();
  return groups.filter((g) => g.length);
}

function termSource(t, whole) {
  const src = escapeRe(t);
  return whole ? `(?<!\\w)(?:${src})(?!\\w)` : src;
}

/**
 * opts: { pattern, caseSensitive, wholeWord, regex, sameLine }
 * sameLine (default true): & needs its terms on one line; false: terms may be on different lines of the output.
 * regex=false: pattern uses | & ! (see parseExpression). regex=true: pattern is one regex.
 * Returns { empty, test(line), highlight: RegExp|null, error: string|null }
 */
function compileMatcher({ pattern, caseSensitive, wholeWord, regex, sameLine }) {
  const flags = caseSensitive ? '' : 'i';
  if (!pattern) return { empty: true, test: () => true, highlight: null, error: null };

  if (regex) {
    try {
      const src = wholeWord ? `(?<!\\w)(?:${pattern})(?!\\w)` : pattern;
      const re = new RegExp(src, flags);
      const hl = new RegExp(src, flags + 'g');
      return { empty: false, test: (l) => re.test(l), highlight: hl, error: null };
    } catch (e) {
      return { empty: false, test: () => false, highlight: null, error: e.message };
    }
  }

  const groups = parseExpression(pattern).map((g) =>
    g.map((x) => ({ neg: x.neg, re: new RegExp(termSource(x.t, wholeWord), flags), src: termSource(x.t, wholeWord) })));
  if (!groups.length) return { empty: true, test: () => true, highlight: null, error: null };

  const hlSrc = [...new Set(groups.flat().filter((x) => !x.neg).map((x) => x.src))].join('|');
  const highlight = hlSrc ? new RegExp(hlSrc, flags + 'g') : null;

  if (sameLine !== false) {
    // every term of an AND group must be on the SAME line
    const test = (l) => groups.some((g) => g.every((x) => x.re.test(l) !== x.neg));
    return { empty: false, test, highlight, error: null };
  }

  // Whole-output scope: an AND group counts when each of its terms occurs on SOME line of the
  // output (and each !term on none). Then every line containing one of the group's terms is shown.
  let active = groups;
  const prepare = (lines) => {
    active = groups.filter((g) => g.every((x) => lines.some((l) => x.re.test(l)) !== x.neg));
  };
  const test = (l) => active.some((g) => {
    const pos = g.filter((x) => !x.neg);
    return pos.length ? pos.some((x) => x.re.test(l)) : true;
  });
  return { empty: false, test, highlight, error: null, prepare };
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
  if (matcher.prepare) matcher.prepare(lines);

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

module.exports = { compileMatcher, computeView, joinWrapped, parseExpression, escapeRe };
