import test from 'node:test';
import assert from 'node:assert/strict';
import { albumByMonth, DEFAULT_CONFIG, daysLeft, isComplete, milestonesCrossed, monthLabel, parseCodes, parseQr, pendingDeliveries, pickCode, qrPayload, reserveCount, streaks, toCsv } from '../../src/lib/passport.ts';

const ev = (id, date) => ({ id, title: id, date });
const E = [ev('a', '2026-12-09'), ev('b', '2026-12-16'), ev('c', '2027-01-06'), ev('d', '2027-01-13')];

test('álbum agrupa por mes, más reciente primero', () => {
  const al = albumByMonth(E, new Set(['a', 'c']));
  assert.deepEqual(al.map((m) => [m.month, m.stamped, m.total]), [['2027-01', 1, 2], ['2026-12', 1, 2]]);
  assert.equal(monthLabel('2027-01'), 'enero 2027');
});
test('rachas: actual y mejor', () => {
  assert.deepEqual(streaks(E, new Set(['a', 'b', 'd']), '2027-01-20'), { current: 1, best: 2, total: 3, held: 4 });
});
test('los encuentros futuros no rompen la racha, ni el de hoy sin sellar', () => {
  assert.equal(streaks(E, new Set(['a', 'b']), '2026-12-20').current, 2);
  assert.equal(streaks(E, new Set(['a', 'b', 'c']), '2027-01-13').current, 3);
  assert.equal(streaks(E, new Set(['a', 'b', 'c']), '2027-01-14').current, 0);
});
test('asistencia incompleta no cuenta; los sellos antiguos sí', () => {
  assert.equal(isComplete({ photo: true, campfire: false, complete: false }), false);
  assert.equal(isComplete({ complete: true }), true);
  assert.equal(isComplete({}), true);
});
test('QR personal ida y vuelta', () => {
  assert.equal(parseQr(qrPayload('abc123')), 'abc123');
  assert.equal(parseQr('https://otra-cosa.com'), null);
  assert.equal(parseQr('GBS1:'), null);
});
test('hitos cruzados', () => {
  assert.deepEqual(milestonesCrossed(9, 10, [10, 20]), [10]);
  assert.deepEqual(milestonesCrossed(10, 11, [10, 20]), []);
  assert.deepEqual(milestonesCrossed(8, 21, [10, 20]), [10, 20]);
});
test('pegado de códigos: formatos, fechas y errores', () => {
  const { rows, errors } = parseCodes('código,origen,vence,tipo\nABCD1234, Wild Area, 2027-02-01, unico\nxy99-77aa;Navidad;15/03/2027;24h\nAB\nQQQQ1111,Otro,31-13-zz\nABCD1234,Dup,,');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => [r.id, r.expires, r.kind]), [['ABCD1234', '2027-02-01', 'unico'], ['XY9977AA', '2027-03-15', 'diario']]);
  assert.equal(errors.length, 3);
});
const code = (id, expires, status = 'disponible') => ({ id, code: id, origin: '', expires, kind: 'unico', status });
test('se ofrece primero el código que vence antes; vencidos fuera; sin fecha al final', () => {
  const cs = [code('C', '2027-03-01'), code('A', '2027-01-20'), code('N', null), code('V', '2026-12-01'), code('B', '2027-02-01')];
  assert.equal(pickCode(cs, { ...DEFAULT_CONFIG, reservePct: 0 }, '2027-01-09').id, 'A');
  assert.equal(pickCode([code('N', null), code('C', '2027-03-01')], { ...DEFAULT_CONFIG, reservePct: 0 }, '2027-01-09').id, 'C');
});
test('la reserva protege códigos para sorteos', () => {
  const cs = Array.from({ length: 10 }, (_, i) => code('K' + i, '2027-02-0' + (i % 9 + 1)));
  const cfg = { ...DEFAULT_CONFIG, reservePct: 20 };
  assert.equal(reserveCount(cs, cfg, '2027-01-09'), 2);
  assert.ok(pickCode(cs, cfg, '2027-01-09'));
  const low = cs.map((c, i) => (i < 8 ? { ...c, status: 'entregado' } : c));
  assert.equal(pickCode(low, cfg, '2027-01-09'), null); // quedan solo 2 = la reserva
  assert.ok(pickCode(low, cfg, '2027-01-09', true));
  assert.equal(daysLeft('2027-01-20', '2027-01-09'), 11);
  assert.equal(daysLeft(null, '2027-01-09'), null);
});
test('pendientes: 1 código cada 5, pasaporte a las 10, hitos posteriores', () => {
  const ms = [{ uid: 'u1', name: 'Ana' }, { uid: 'u2', name: 'Beto' }, { uid: 'u3', name: 'Caro' }];
  const att = new Map([['u1', 11], ['u2', 4], ['u3', 20]]);
  const deliv = [{ uid: 'u1', kind: 'codigo' }, { uid: 'u1', kind: 'pasaporte' }, { uid: 'u3', kind: 'pasaporte' }];
  const p = pendingDeliveries(ms, att, deliv, DEFAULT_CONFIG);
  assert.deepEqual(p.map((x) => [x.name, x.codesOwed, x.passportOwed, x.milestoneOwed]), [['Caro', 4, false, [20]], ['Ana', 1, false, []]]);
});
test('CSV escapa comillas', () => assert.equal(toCsv([['a"b', 1]]), '"a""b","1"'));

import { drawWinners, missionProgress, monthCount, postalsOwed, ticketsOfYear, ticketsOwed, tournamentTicketsOwed } from '../../src/lib/passport.ts';
test('misión del mes: completa solo con todos los eventos válidos', () => {
  const m = { month: '2027-01', eventIds: ['a', 'b', 'c', 'd'], goal: 3 };
  assert.deepEqual(missionProgress(m, new Set(['a', 'b'])), { got: 2, total: 4, complete: false });
  assert.equal(missionProgress(m, new Set(['a', 'b', 'c', 'd', 'x'])).complete, true);
  assert.equal(missionProgress(undefined, new Set()).complete, false);
  assert.equal(missionProgress({ month: 'x', eventIds: [], goal: 3 }, new Set()).complete, false);
});
test('Ticket del Mes: se debe una vez por misión completada', () => {
  const ms = [{ month: '2027-01', eventIds: ['a', 'b'], goal: 1 }];
  const mem = [{ uid: 'u1', name: 'Ana' }, { uid: 'u2', name: 'Beto' }];
  const st = [{ uid: 'u1', eventId: 'a' }, { uid: 'u1', eventId: 'b' }, { uid: 'u2', eventId: 'a' }, { uid: 'u2', eventId: 'b', complete: false }];
  assert.deepEqual(ticketsOwed(ms, mem, st, []).map((x) => x.uid), ['u1']);
  assert.deepEqual(ticketsOwed(ms, mem, st, [{ uid: 'u1', kind: 'ticket', month: '2027-01' }]), []);
});
test('postal y ticket de torneo: una vez por evento y solo con asistencia completa', () => {
  const evs = [{ id: 'g', title: 'GO Fest', date: '2027-06-01', kind: 'gran', postal: true }, { id: 't', title: 'Torneo', date: '2027-01-12', kind: 'torneo' }];
  const mem = [{ uid: 'u1', name: 'Ana' }, { uid: 'u2', name: 'Beto' }];
  const st = [{ uid: 'u1', eventId: 'g' }, { uid: 'u2', eventId: 'g', complete: false }, { uid: 'u1', eventId: 't' }];
  assert.deepEqual(postalsOwed(evs, mem, st, []).map((x) => x.uid), ['u1']);
  assert.equal(postalsOwed(evs, mem, st, [{ uid: 'u1', kind: 'postal', eventId: 'g' }]).length, 0);
  assert.deepEqual(tournamentTicketsOwed(evs, mem, st, []).map((x) => x.eventId), ['t']);
});
test('meta mensual y boletos del año', () => {
  const evs = [ev('a', '2027-01-09'), ev('b', '2027-01-16'), ev('c', '2027-02-06'), ev('d', '2026-12-26')];
  assert.equal(monthCount(evs, new Set(['a', 'b', 'c']), '2027-01'), 2);
  assert.equal(ticketsOfYear(evs, new Set(['a', 'b', 'c', 'd']), '2027'), 3);
});
test('sorteo: ganan todos si alcanzan los premios; si no, sin repetir y con peso por boletos', () => {
  const q = [{ uid: 'a', tickets: 1 }, { uid: 'b', tickets: 1 }, { uid: 'c', tickets: 50 }];
  assert.equal(drawWinners(q, 3).length, 3);
  assert.equal(drawWinners(q, 5).length, 3);
  let c = 0;
  for (let i = 0; i < 400; i++) { const w = drawWinners(q, 1); if (w[0].uid === 'c') c++; }
  assert.ok(c > 300, 'el de más boletos gana mucho más seguido: ' + c);
  const two = drawWinners(q, 2);
  assert.equal(new Set(two.map((x) => x.uid)).size, 2);
  assert.deepEqual(drawWinners(q, 1, () => 0).map((x) => x.uid), ['a']);
});
