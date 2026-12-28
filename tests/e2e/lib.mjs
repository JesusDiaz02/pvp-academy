// Utilidades para las pruebas contra los emuladores de Firebase (proyecto demo-pvp).
// Nada de esto toca el proyecto real.
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../package.json', import.meta.url));
export const { chromium } = require('playwright');
export const gm = require('./public/data/gamemaster.json');
export const rankings = (id) => require(`./public/data/rankings/${id}.json`);

export const APP = process.env.APP_URL ?? 'http://localhost:4175';
export const P = 'demo-pvp';
export const OWNER = 'qsp7cmINILQWefLZ6ZavUcBIQYB2';
const AU = 'http://localhost:9099/identitytoolkit.googleapis.com/v1';
const FS = `http://localhost:8080/v1/projects/${P}/databases/(default)/documents`;
const J = { 'content-type': 'application/json' };
const H = (t) => ({ ...J, Authorization: 'Bearer ' + t });
export const PASS = 'prueba123';

/** Borra todos los datos y usuarios del emulador. */
export async function resetEmulators() {
  await fetch(`http://localhost:8080/emulator/v1/projects/${P}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://localhost:9099/emulator/v1/projects/${P}/accounts`, { method: 'DELETE' });
}

/** Crea un usuario (con uid fijo) y devuelve su token. */
export async function mkUser(name, localId, { approved = true } = {}) {
  const email = `${name.toLowerCase()}@test.com`;
  await fetch(`${AU}/projects/${P}/accounts`, { method: 'POST', headers: H('owner'), body: JSON.stringify({ localId, email, password: PASS, displayName: name }) });
  const s = await (await fetch(`${AU}/accounts:signInWithPassword?key=x`, { method: 'POST', headers: J, body: JSON.stringify({ email, password: PASS, returnSecureToken: true }) })).json();
  // Las cuentas de prueba entran ya aprobadas (pre-registro), salvo que se pida lo contrario.
  if (approved) await put('owner', 'access/' + s.localId, { uid: s.localId, name, status: 'aprobado', requestedAt: 1 });
  return { name, email, uid: s.localId, tok: s.idToken };
}

// --- Firestore REST (u = usuario con token, o 'owner' para saltarse las reglas) ---
const toV = (v) =>
  v === null ? { nullValue: null }
  : Array.isArray(v) ? { arrayValue: { values: v.map(toV) } }
  : typeof v === 'object' ? { mapValue: { fields: F(v) } }
  : typeof v === 'number' ? { integerValue: String(v) }
  : typeof v === 'boolean' ? { booleanValue: v }
  : { stringValue: v };
const F = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, toV(v)]));
const tok = (u) => u.tok ?? u;

export const put = (u, path, o, mask) =>
  fetch(`${FS}/${path}` + (mask ? '?' + mask.map((k) => 'updateMask.fieldPaths=' + k).join('&') : ''), { method: 'PATCH', headers: H(tok(u)), body: JSON.stringify({ fields: F(o) }) }).then((r) => r.status);
export const get = (u, path) => fetch(`${FS}/${path}`, { headers: H(tok(u)) }).then((r) => r.status);
export const getJson = (u, path) => fetch(`${FS}/${path}`, { headers: H(tok(u)) }).then((r) => r.json());
export const del = (u, path) => fetch(`${FS}/${path}`, { method: 'DELETE', headers: H(tok(u)) }).then((r) => r.status);
export const queryTeams = (u, ownerId) =>
  fetch(`${FS}:runQuery`, {
    method: 'POST',
    headers: H(tok(u)),
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'teams' }], ...(ownerId ? { where: { fieldFilter: { field: { fieldPath: 'ownerId' }, op: 'EQUAL', value: { stringValue: ownerId } } } } : {}) } }),
  }).then((r) => r.status);

// --- Resultados ---
export const results = { pass: 0, fail: 0 };
export function expect(name, got, want) {
  const ok = got === want;
  results[ok ? 'pass' : 'fail']++;
  console.log(ok ? 'OK  ' : 'FAIL', name, `(${got}${ok ? '' : ' esperado ' + want})`);
}
export async function step(name, fn, page) {
  try {
    await fn();
    results.pass++;
    console.log('OK  ', name);
  } catch (e) {
    results.fail++;
    console.log('FAIL', name, '-', e.message.split('\n')[0]);
    await page?.screenshot({ path: `tests/e2e/shots/FAIL-${name.replace(/\W+/g, '_')}.png`, fullPage: true }).catch(() => {});
  }
}

// --- Navegador ---
export async function openAs(browser, u, errs = []) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(`${u?.name}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && errs.push(`${u?.name}: ${m.text()}`));
  p.on('dialog', (d) => d.accept());
  if (u) {
    await p.goto(APP + '/login');
    await p.getByPlaceholder('Correo').fill(u.email);
    await p.getByPlaceholder('Contraseña').fill(PASS);
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    await p.getByRole('button', { name: 'Salir' }).waitFor({ timeout: 15000 });
  }
  return p;
}

// --- Equipos de prueba ---
const rk = rankings('all-1500');
const dexOf = (id) => gm.pokemon.find((p) => p.speciesId === id).dex;
export const member = (r) => ({ speciesId: r.speciesId, fast: r.moveset[0], charged: [r.moveset[1], r.moveset[2]] });
/** N Pokémon legales de Liga Super (sin repetir Pokédex) a partir de cierto puesto del ranking. */
export function legalTeam(offset, n = 6) {
  const seen = new Set();
  const out = [];
  for (const r of rk.slice(offset)) {
    const d = dexOf(r.speciesId);
    if (seen.has(d) || /_mega|_primal/.test(r.speciesId)) continue;
    seen.add(d);
    out.push(member(r));
    if (out.length === n) break;
  }
  return out;
}
export const bySpecies = (id) => member(rk.find((r) => r.speciesId === id));
