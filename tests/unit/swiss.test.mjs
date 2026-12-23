// Lógica del formato suizo (src/lib/swiss.ts). Correr con: npm run test:unit
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../src/lib/swiss.ts';

// Azar reproducible
const rngFrom = (seed) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const mk = (n) => Array.from({ length: n }, (_, i) => ({ uid: `p${String(i + 1).padStart(2, '0')}`, name: `Jugador ${i + 1}` }));
const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);

/** Simula un torneo suizo completo con resultados al azar. */
function simulate(n, rounds, rng) {
  const players = mk(n);
  const matches = [];
  const log = [];
  for (let r = 1; r <= rounds; r++) {
    const p = S.pairRound(players, matches, r, rng);
    log.push(p);
    for (const [a, b] of p.pairs) matches.push({ round: r, stage: 'suizo', a, b, winner: rng() < 0.5 ? a : b, score: rng() < 0.5 ? '2-0' : '2-1' });
    if (p.bye) matches.push({ round: r, stage: 'suizo', a: p.bye, b: '', bye: true, winner: p.bye });
  }
  return { players, matches, log };
}

test('rondas y fase final recomendadas (variante 4 del manual de Pokémon GO)', () => {
  const rounds = { 2: 1, 3: 2, 4: 3, 7: 3, 8: 3, 9: 4, 16: 4, 17: 5, 32: 5, 33: 6, 64: 6, 65: 7, 128: 7, 129: 8, 256: 8, 257: 9, 409: 9, 410: 10 };
  for (const [n, r] of Object.entries(rounds)) assert.equal(S.recommendedRounds(Number(n)), r, `rondas con ${n}`);
  const cut = { 4: 0, 7: 0, 8: 2, 9: 4, 10: 4, 16: 4, 17: 8, 32: 8, 64: 8, 226: 8, 227: 16 };
  for (const [n, c] of Object.entries(cut)) assert.equal(S.recommendedCut(Number(n)), c, `fase final con ${n}`);
});

test('primera ronda: todos juegan una vez; con impar, un solo pase', () => {
  for (let n = 2; n <= 41; n++) {
    const { pairs, bye, rematches } = S.pairRound(mk(n), [], 1, rngFrom(n));
    const seen = pairs.flat().concat(bye ? [bye] : []);
    assert.equal(new Set(seen).size, n, `n=${n}: alguien repetido o faltante`);
    assert.equal(seen.length, n);
    assert.equal(bye === undefined, n % 2 === 0, `n=${n}: pase`);
    assert.equal(rematches, 0);
  }
});

test('torneos completos al azar: nadie repite rival ni pase, todos juegan cada ronda', () => {
  let tournaments = 0;
  for (let n = 2; n <= 40; n++) {
    const rounds = S.recommendedRounds(n);
    for (let seed = 1; seed <= (n <= 20 ? 120 : 25); seed++) {
      const { players, matches, log } = simulate(n, rounds, rngFrom(n * 1000 + seed));
      tournaments++;
      const played = new Set();
      const byes = new Set();
      log.forEach((p, i) => {
        const seen = p.pairs.flat().concat(p.bye ? [p.bye] : []);
        assert.equal(new Set(seen).size, n, `n=${n} seed=${seed} ronda ${i + 1}: alguien no juega o juega dos veces`);
        assert.equal(p.rematches, 0, `n=${n} seed=${seed} ronda ${i + 1}: rival repetido`);
        for (const [a, b] of p.pairs) {
          assert.ok(!played.has(key(a, b)), `n=${n} seed=${seed}: ${a} y ${b} ya habían jugado`);
          played.add(key(a, b));
        }
        if (p.bye) {
          assert.ok(!byes.has(p.bye), `n=${n} seed=${seed}: ${p.bye} recibió dos pases`);
          byes.add(p.bye);
        }
      });
      assert.equal(players.length, n);
      assert.equal(matches.filter((m) => !m.bye).length, log.reduce((s, p) => s + p.pairs.length, 0));
    }
  }
  assert.ok(tournaments > 2000);
});

test('se empareja por puntos: con 8 y 16 jugadores nadie juega contra otro de distinto grupo', () => {
  for (const n of [8, 16]) {
    for (let seed = 1; seed <= 200; seed++) {
      const rng = rngFrom(n * 7 + seed);
      const players = mk(n);
      const matches = [];
      for (let r = 1; r <= S.recommendedRounds(n); r++) {
        const p = S.pairRound(players, matches, r, rng);
        const pts = new Map(players.map((x) => [x.uid, 0]));
        for (const m of matches) if (m.winner) pts.set(m.winner, pts.get(m.winner) + 3);
        for (const [a, b] of p.pairs) assert.ok(Math.abs(pts.get(a) - pts.get(b)) <= 3, `n=${n} ronda ${r}: ${pts.get(a)} vs ${pts.get(b)}`);
        for (const [a, b] of p.pairs) matches.push({ round: r, stage: 'suizo', a, b, winner: rng() < 0.5 ? a : b });
      }
    }
  }
});

test('el pase va a alguien de los de menos puntos que no haya tenido uno', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const rng = rngFrom(seed);
    const players = mk(9);
    const matches = [];
    for (let r = 1; r <= 4; r++) {
      const p = S.pairRound(players, matches, r, rng);
      if (r > 1) {
        const pts = new Map(players.map((x) => [x.uid, 0]));
        const had = new Set();
        for (const m of matches) {
          if (m.winner) pts.set(m.winner, pts.get(m.winner) + 3);
          if (m.bye) had.add(m.a);
        }
        const eligible = players.filter((x) => !had.has(x.uid));
        const min = Math.min(...eligible.map((x) => pts.get(x.uid)));
        assert.equal(pts.get(p.bye), min, `ronda ${r}: el pase fue para alguien con ${pts.get(p.bye)} pts (el mínimo elegible era ${min})`);
        assert.ok(!had.has(p.bye));
      }
      for (const [a, b] of p.pairs) matches.push({ round: r, stage: 'suizo', a, b, winner: rng() < 0.5 ? a : b });
      matches.push({ round: r, stage: 'suizo', a: p.bye, b: '', bye: true, winner: p.bye });
    }
  }
});

test('desempates: % de victorias de los rivales y de los rivales de los rivales (cálculo a mano)', () => {
  // A>B, C>D; A>C, B>D  → A 2-0, B 1-1, C 1-1, D 0-2; 2 rondas completas
  const players = [
    { uid: 'A', name: 'Ana' }, { uid: 'B', name: 'Beto' }, { uid: 'C', name: 'Cata' }, { uid: 'D', name: 'Dani' },
  ];
  const m = (round, a, b, winner) => ({ round, stage: 'suizo', a, b, winner, score: '2-0' });
  const rows = S.swissStandings(players, [m(1, 'A', 'B', 'A'), m(1, 'C', 'D', 'C'), m(2, 'A', 'C', 'A'), m(2, 'B', 'D', 'B')]);
  const by = Object.fromEntries(rows.map((r) => [r.uid, r]));
  // % de victorias: A 100 %, B 50 %, C 50 %, D 0 % → mínimo 25 %
  assert.equal(by.A.owp, 0.5); // B 50 % y C 50 %
  assert.equal(by.B.owp, 0.625); // A 100 % y D 25 %
  assert.equal(by.C.owp, 0.625); // D 25 % y A 100 %
  assert.equal(by.D.owp, 0.5); // C 50 % y B 50 %
  assert.equal(by.A.oowp, 0.625);
  assert.equal(by.B.oowp, 0.5);
  assert.equal(by.D.oowp, 0.625);
  assert.deepEqual(rows.map((r) => r.uid), ['A', 'B', 'C', 'D']); // B y C empatan en todo y no jugaron entre sí: por nombre
  assert.deepEqual(rows.map((r) => r.points), [6, 3, 3, 0]);
  assert.equal(by.A.gw, 4);
});

test('el pase cuenta como victoria pero no en los desempates', () => {
  const players = [{ uid: 'A', name: 'A' }, { uid: 'B', name: 'B' }, { uid: 'C', name: 'C' }];
  // Ronda 1: A>B, pase para C. Ronda 2: C>A, pase para B.
  const rows = S.swissStandings(players, [
    { round: 1, stage: 'suizo', a: 'A', b: 'B', winner: 'A' },
    { round: 1, stage: 'suizo', a: 'C', b: '', bye: true, winner: 'C' },
    { round: 2, stage: 'suizo', a: 'C', b: 'A', winner: 'C' },
    { round: 2, stage: 'suizo', a: 'B', b: '', bye: true, winner: 'B' },
  ]);
  const by = Object.fromEntries(rows.map((r) => [r.uid, r]));
  assert.equal(by.C.points, 6); // pase + victoria
  assert.equal(by.C.byes, 1);
  assert.equal(by.B.points, 3); // solo el pase
  // % de victorias para desempates: la ronda del pase no se incluye (ni como victoria ni como ronda jugada).
  // C: 1 victoria real de 1 combate = 100 %; B: 0 de 1 = 0 % → mínimo 25 %; A: 1 de 2 = 50 %.
  assert.equal(by.A.owp, (0.25 + 1) / 2); // sus rivales: B (25 %) y C (100 %)
  assert.equal(rows[0].uid, 'C');
});

test('frente a frente: con dos empatados que ya jugaron, gana quien venció al otro', () => {
  // Todas las combinaciones de resultados de 3 rondas todos contra todos entre 4 jugadores
  const players = [{ uid: 'A', name: 'Ana' }, { uid: 'B', name: 'Beto' }, { uid: 'C', name: 'Cata' }, { uid: 'D', name: 'Dani' }];
  const fixture = [[1, 'A', 'B'], [1, 'C', 'D'], [2, 'A', 'C'], [2, 'B', 'D'], [3, 'A', 'D'], [3, 'B', 'C']];
  let reordered = 0;
  for (let mask = 0; mask < 64; mask++) {
    const matches = fixture.map(([r, a, b], i) => ({ round: r, stage: 'suizo', a, b, winner: mask & (1 << i) ? a : b }));
    const rows = S.swissStandings(players, matches);
    const same = (x, y) => x.points === y.points && Math.abs(x.owp - y.owp) < 1e-9 && Math.abs(x.oowp - y.oowp) < 1e-9;
    for (let i = 0; i < rows.length - 1; i++) {
      const [x, y] = [rows[i], rows[i + 1]];
      const alone = same(x, y) && !(rows[i - 1] && same(rows[i - 1], x)) && !(rows[i + 2] && same(rows[i + 2], y));
      if (!alone) continue;
      const m = matches.find((q) => (q.a === x.uid && q.b === y.uid) || (q.a === y.uid && q.b === x.uid));
      assert.equal(m.winner, x.uid, `mask=${mask}: ${y.uid} (venció a ${x.uid}) quedó debajo`);
      if (x.name > y.name) reordered++; // el frente a frente cambió el orden alfabético
    }
  }
  assert.ok(reordered > 0, 'ningún caso ejercitó el frente a frente');
});

test('quien se retira conserva sus rivales y su % de victorias (máx. 75 %)', () => {
  const players = [{ uid: 'A', name: 'Ana' }, { uid: 'B', name: 'Beto' }]; // C se retiró
  const rows = S.swissStandings(
    players,
    [
      { round: 1, stage: 'suizo', a: 'A', b: 'C', winner: 'C' },
      { round: 1, stage: 'suizo', a: 'B', b: '', bye: true, winner: 'B' },
      { round: 2, stage: 'suizo', a: 'A', b: 'B', winner: 'A' },
    ],
    { C: 'Cata' },
  );
  const c = rows.find((r) => r.uid === 'C');
  assert.equal(c.dropped, true);
  assert.equal(c.name, 'Cata');
  assert.equal(rows.find((r) => r.uid === 'A').owp, (0.75 + 0.25) / 2); // C: 1 victoria de 1 → máx. 75 %; B: 0 victorias → 25 %
});

test('llaves de la fase final', () => {
  assert.deepEqual(S.seedOrder(2), [1, 2]);
  assert.deepEqual(S.seedOrder(4), [1, 4, 2, 3]);
  assert.deepEqual(S.seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.deepEqual(S.firstCutRound(['a', 'b', 'c', 'd']), [{ a: 'a', b: 'd', slot: 0 }, { a: 'b', b: 'c', slot: 1 }]);
  assert.deepEqual(S.firstCutRound(['a', 'b']), [{ a: 'a', b: 'b', slot: 0 }]);
  assert.deepEqual(S.nextCutRound([{ slot: 1, winner: 'b' }, { slot: 0, winner: 'a' }]), [{ a: 'a', b: 'b', slot: 0 }]);
  const top8 = ['1', '2', '3', '4', '5', '6', '7', '8'];
  const r1 = S.firstCutRound(top8);
  assert.deepEqual(r1.map((x) => `${x.a}v${x.b}`), ['1v8', '4v5', '2v7', '3v6']);
  // En semifinales no se cruzan el 1 y el 2 antes de la final: ganan los favoritos
  const r2 = S.nextCutRound(r1.map((x) => ({ slot: x.slot, winner: x.a })));
  assert.deepEqual(r2.map((x) => `${x.a}v${x.b}`), ['1v4', '2v3']);
  assert.deepEqual([2, 4, 8, 16].map(S.cutRoundLabel), ['Final', 'Semifinal', 'Cuartos de final', 'Octavos de final']);
  assert.deepEqual([2, 4, 8, 16].map(S.cutRounds), [1, 2, 3, 4]);
});

test('Reproduce el programa oficial de Play! Pokémon con un torneo real (7 jugadores, 3 rondas, 3 pases)', () => {
  // Torneo MARTES de Pokémon GO: los pases salieron para Jhonny (R1), Valeria (R2) y Sofia (R3).
  const names = { jorge: 'jorge', jhonny: 'Jhonny', valeria: 'Valeria', luis: 'luis', kevin: 'kevin', sofia: 'Sofia', miguel: 'Miguel' };
  const players = Object.entries(names).map(([uid, name]) => ({ uid, name }));
  const m = (round, a, b, winner) => ({ round, stage: 'suizo', a, b, winner, score: '2-0' });
  const bye = (round, a) => ({ round, stage: 'suizo', a, b: '', bye: true, winner: a });
  const matches = [
    m(1, 'miguel', 'kevin', 'kevin'), m(1, 'luis', 'sofia', 'luis'), bye(1, 'jhonny'), m(1, 'jorge', 'valeria', 'jorge'),
    m(2, 'luis', 'jhonny', 'jhonny'), m(2, 'miguel', 'sofia', 'miguel'), bye(2, 'valeria'), m(2, 'jorge', 'kevin', 'jorge'),
    m(3, 'jhonny', 'jorge', 'jorge'), m(3, 'luis', 'kevin', 'luis'), m(3, 'valeria', 'miguel', 'valeria'), bye(3, 'sofia'),
  ];
  const rows = S.swissStandings(players, matches);
  const pct = (x) => Math.round(x * 10000) / 100;
  // Lo que mostró el programa oficial: clasificación, puntos, % de victorias de los rivales y de los rivales de los rivales
  const oficial = [
    ['jorge', 9, 44.44, 72.22], ['jhonny', 6, 83.33, 40.28], ['valeria', 6, 66.67, 40.28], ['luis', 6, 36.11, 66.67],
    ['kevin', 3, 66.67, 38.89], ['sofia', 3, 50.0, 36.11], ['miguel', 3, 36.11, 61.11],
  ];
  assert.deepEqual(rows.map((r) => r.uid), oficial.map((o) => o[0]), 'mismo orden');
  for (const [uid, points, owp, oowp] of oficial) {
    const r = rows.find((x) => x.uid === uid);
    assert.equal(r.points, points, `${uid}: puntos`);
    assert.equal(pct(r.owp), owp, `${uid}: % de victorias de los rivales`);
    assert.equal(pct(r.oowp), oowp, `${uid}: % de victorias de los rivales de los rivales`);
  }
});
