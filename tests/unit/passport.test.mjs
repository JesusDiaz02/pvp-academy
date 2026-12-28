import test from 'node:test';
import assert from 'node:assert/strict';
import { albumByMonth, monthLabel, newCode, normalizeCode, streaks } from '../../src/lib/passport.ts';

const ev = (id, date) => ({ id, title: id, date });
const E = [ev('a', '2026-12-09'), ev('b', '2026-12-16'), ev('c', '2027-01-06'), ev('d', '2027-01-13')];

test('álbum agrupa por mes, más reciente primero', () => {
  const al = albumByMonth(E, new Set(['a', 'c']));
  assert.deepEqual(al.map((m) => [m.month, m.stamped, m.total]), [['2027-01', 1, 2], ['2026-12', 1, 2]]);
  assert.equal(monthLabel('2027-01'), 'enero 2027');
});
test('rachas: actual y mejor', () => {
  const s = streaks(E, new Set(['a', 'b', 'd']), '2027-01-20');
  assert.deepEqual(s, { current: 1, best: 2, total: 3, held: 4 });
});
test('los encuentros futuros no rompen la racha', () => {
  const s = streaks(E, new Set(['a', 'b']), '2026-12-20');
  assert.equal(s.current, 2);
  assert.equal(s.held, 2);
});
test('el encuentro de hoy sin sellar aún no rompe la racha', () => {
  assert.equal(streaks(E, new Set(['a', 'b', 'c']), '2027-01-13').current, 3);
  assert.equal(streaks(E, new Set(['a', 'b', 'c']), '2027-01-14').current, 0);
});
test('código: 6 caracteres legibles y normalización', () => {
  for (let i = 0; i < 50; i++) assert.match(newCode(), /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(normalizeCode(' ab-c 12 '), 'ABC12');
});
