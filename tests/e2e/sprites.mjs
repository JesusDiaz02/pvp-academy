// Sprites por forma (modo local, sin emuladores):
//   VITE_FIREBASE_API_KEY= VITE_FIREBASE_PROJECT_ID= npx vite build --outDir /tmp/pvp-local
//   npx vite preview --outDir /tmp/pvp-local --port 4176   y luego   APP_URL=http://localhost:4176 node tests/e2e/sprites.mjs
import { APP, chromium, results, step } from './lib.mjs';

const browser = await chromium.launch();
const errs = [];
const p = await (await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
p.on('pageerror', (e) => errs.push(e.message));
const spriteOf = async (name) => {
  const card = p.locator('.dexcard', { has: p.getByText(name, { exact: true }) }).first();
  await card.waitFor({ timeout: 10000 });
  return (await card.locator('img.sprite').getAttribute('src')).match(/pokemon\/(\d+)\.png/)[1];
};
const search = async (q) => {
  await p.goto(APP + '/pokedex');
  await p.locator('input').first().fill(q);
  await p.waitForTimeout(400);
};
await step('Ninetales de Kanto y de Alola tienen sprites distintos', async () => {
  await search('ninetales');
  const kanto = await spriteOf('Ninetales');
  const alola = await spriteOf('Ninetales (Alolan)');
  if (kanto !== '38') throw new Error('Kanto: ' + kanto);
  if (alola !== '10104') throw new Error('Alola: ' + alola);
}, p);
await step('Corsola de Johto y de Galar tienen sprites distintos', async () => {
  await search('corsola');
  const johto = await spriteOf('Corsola');
  const galar = await spriteOf('Corsola (Galarian)');
  if (johto !== '222') throw new Error('Johto: ' + johto);
  if (galar !== '10173') throw new Error('Galar: ' + galar);
  await p.screenshot({ path: 'tests/e2e/shots/sprites-corsola.png' });
}, p);
await step('la versión oscura usa el sprite de su forma', async () => {
  await p.locator('input').first().fill('ninetales');
  await p.getByLabel('Oscuros').check();
  await p.waitForTimeout(400);
  const alolaShadow = await spriteOf('Ninetales (Alolan) (Shadow)');
  if (alolaShadow !== '10104') throw new Error('Alola oscuro: ' + alolaShadow);
}, p);
await step('en Rankings también (Ninetales de Alola)', async () => {
  await p.goto(APP + '/rankings/all-1500');
  await p.getByPlaceholder('Filtrar por nombre…').fill('ninetales');
  await p.waitForTimeout(500);
  const rows = p.locator('.rankrow');
  const n = await rows.count();
  const srcs = [];
  for (let i = 0; i < n; i++) srcs.push([(await rows.nth(i).locator('strong, .rank-main').first().innerText()).split('\n')[0], (await rows.nth(i).locator('img.sprite').getAttribute('src')).match(/(\d+)\.png/)[1]]);
  for (const [name, id] of srcs) if (/Alolan/.test(name) && id !== '10104') throw new Error(`${name} -> ${id}`);
}, p);
await step('si el sprite de la forma no carga, cae al del número de Pokédex', async () => {
  await p.route('**/sprites/pokemon/10104.png', (r) => r.abort());
  await search('ninetales');
  await p.waitForTimeout(1500);
  const card = p.locator('.dexcard', { has: p.getByText('Ninetales (Alolan)', { exact: true }) }).first();
  const src = await card.locator('img.sprite').getAttribute('src');
  if (!src.endsWith('/38.png')) throw new Error('src: ' + src);
}, p);
console.log('errores de consola:', errs.length ? [...new Set(errs)].slice(0, 5) : 'ninguno');
await browser.close();
console.log(`RESULTADO: ${results.pass} OK, ${results.fail} FAIL`);
process.exit(results.fail ? 1 : 0);
