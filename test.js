const assert = require('assert');
const { compileMatcher, computeView, joinWrapped } = require('./core');

const lines = Array.from({ length: 40 }, (_, i) => `line ${i}`);
lines[5] = 'ERROR boom'; lines[30] = 'error again';
let m = compileMatcher({ pattern: 'error', mode: 'any', caseSensitive: false });
let v = computeView({ lines, matcher: m, before: 1, after: 2, expansions: [] });
assert.strictEqual(v.matchCount, 2);
assert.deepStrictEqual(v.items.filter(i => i.type === 'gap').map(g => [g.hidden, g.downAnchor, g.upAnchor]),
  [[4, -1, 4], [21, 7, 29], [7, 32, -1]]);
// expand down 10 from line 7, and up 3 from line 29
v = computeView({ lines, matcher: m, before: 1, after: 2,
  expansions: [{ dir: 'down', anchor: 7, count: 10 }, { dir: 'up', anchor: 29, count: 3 }] });
assert.deepStrictEqual(v.items.filter(i => i.type === 'gap').map(g => g.hidden), [4, 8, 7]);
// AND / NOT / regex / highlight
m = compileMatcher({ pattern: 'line !"1" ', mode: 'all', caseSensitive: false });
assert(!m.test('line 1') && m.test('line 2'));
m = compileMatcher({ pattern: 'ERR(OR)?\\b', mode: 'regex', caseSensitive: true });
assert(m.test('ERROR x') && !m.test('error'));
assert.ok(compileMatcher({ pattern: '(', mode: 'regex' }).error);
assert.deepStrictEqual(joinWrapped([{ text: 'ab ', isWrapped: false }, { text: 'cd', isWrapped: true }, { text: 'x', isWrapped: false }]),
  [{ start: 0, text: 'ab cd' }, { start: 2, text: 'x' }]);
console.log('ok');
