const assert = require('assert');
const { compileMatcher, computeView, joinWrapped } = require('./core');

const lines = Array.from({ length: 40 }, (_, i) => `line ${i}`);
lines[5] = 'ERROR boom'; lines[30] = 'error again';
let m = compileMatcher({ pattern: 'error', caseSensitive: false });
let v = computeView({ lines, matcher: m, before: 1, after: 2, expansions: [] });
assert.strictEqual(v.matchCount, 2);
assert.deepStrictEqual(v.items.filter(i => i.type === 'gap').map(g => [g.hidden, g.downAnchor, g.upAnchor]),
  [[4, -1, 4], [21, 7, 29], [7, 32, -1]]);
// expand down 10 from line 7, and up 3 from line 29
v = computeView({ lines, matcher: m, before: 1, after: 2,
  expansions: [{ dir: 'down', anchor: 7, count: 10 }, { dir: 'up', anchor: 29, count: 3 }] });
assert.deepStrictEqual(v.items.filter(i => i.type === 'gap').map(g => g.hidden), [4, 8, 7]);
// | and & , ! , escapes, whole word, regex
const M = (pattern, o = {}) => compileMatcher({ pattern, caseSensitive: false, wholeWord: false, regex: false, ...o });
assert(M('foo | bar').test('a bar b') && !M('foo | bar').test('baz'));
assert(M('foo & bar').test('bar foo') && !M('foo & bar').test('foo'));
assert(M('a & b | c').test('c') && M('a & b | c').test('a b') && !M('a & b | c').test('a'));
assert(M('error & !heartbeat').test('error x') && !M('error & !heartbeat').test('error heartbeat'));
assert(M('connection refused').test('Connection refused!') && !M('connection refused').test('connection  refused'));
assert(M('a\\|b').test('xa|bx') && !M('a\\|b').test('a') && M('a\\&b').test('a&b'));
assert(M('\\!x').test('!x'));
assert(M('cat', { wholeWord: true }).test('a cat.') && !M('cat', { wholeWord: true }).test('concatenate'));
assert(M('ERR(OR)?\\b', { regex: true, caseSensitive: true }).test('ERROR x') && !M('ERR(OR)?\\b', { regex: true, caseSensitive: true }).test('error'));
assert(M('a|b', { regex: true }).test('b'));
assert(M('cat', { regex: true, wholeWord: true }).test('cat') && !M('cat', { regex: true, wholeWord: true }).test('cats'));
assert.ok(M('(', { regex: true }).error);
assert.strictEqual(M(' | & ').empty, true);
const hl = M('foo & !bar | baz').highlight; assert.deepStrictEqual('foo baz bar'.match(hl), ['foo', 'baz']);
// whole-output scope (sameLine: false)
{
  const out = ['db up', 'timeout here', 'ok', 'db down'];
  const mm = M('db & timeout', { sameLine: false });
  const vw = computeView({ lines: out, matcher: mm, before: 0, after: 0, expansions: [] });
  assert.deepStrictEqual(vw.items.filter(i => i.type === 'line').map(i => i.idx), [0, 1, 3]);
  const none = computeView({ lines: ['db up', 'ok'], matcher: M('db & timeout', { sameLine: false }), before: 0, after: 0, expansions: [] });
  assert.strictEqual(none.matchCount, 0);
  const same = computeView({ lines: out, matcher: M('db & timeout'), before: 0, after: 0, expansions: [] });
  assert.strictEqual(same.matchCount, 0);
  const neg = computeView({ lines: ['a x', 'b'], matcher: M('a & !zzz', { sameLine: false }), before: 0, after: 0, expansions: [] });
  assert.strictEqual(neg.matchCount, 1);
}
assert.deepStrictEqual(joinWrapped([{ text: 'ab ', isWrapped: false }, { text: 'cd', isWrapped: true }, { text: 'x', isWrapped: false }]),
  [{ start: 0, text: 'ab cd' }, { start: 2, text: 'x' }]);
console.log('ok');
