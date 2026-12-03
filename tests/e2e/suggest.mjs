// Sugerencias de Pokémon en el editor de equipos. Corre en modo local (sin emuladores):
//   VITE_FIREBASE_API_KEY= VITE_FIREBASE_PROJECT_ID= npx vite build --outDir /tmp/pvp-local
//   npx vite preview --outDir /tmp/pvp-local --port 4176   y luego   APP_URL=http://localhost:4176 node tests/e2e/suggest.mjs
import { APP, chromium, results, step } from './lib.mjs';

const browser = await chromium.launch();
const errs = [];
const p = await (await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
const add = async (q) => {
  await p.getByPlaceholder(/Agregar Pokémon/).fill(q);
  await p.waitForTimeout(300);
  await p.locator('.suggestions button').first().click();
  await p.waitForTimeout(400);
};
const suggestions = () => p.locator('.sugg');
const names = async () => (await suggestions().locator('strong').allInnerTexts()).map((x) => x.trim());
const dump = async (label) => {
  console.log(`\n[${label}]`);
  const n = await suggestions().count();
  for (let i = 0; i < Math.min(n, 4); i++) console.log(' -', (await suggestions().nth(i).innerText()).replace(/\n+/g, ' | ').replace('+ Agregar | ', '').slice(0, 330));
};

await p.goto(APP + '/equipos/nuevo');
await p.getByText('Para empezar').waitFor({ timeout: 15000 });
await step('equipo vacío: "Para empezar" con los mejores de la liga', async () => {
  const n = await names();
  if (n.length !== 6) throw new Error('sugerencias: ' + n.length);
  if (!(await suggestions().first().innerText()).includes('#1 en la liga')) throw new Error('la primera no es #1');
}, p);
await dump('vacío (Liga Super)');
await add('azumarill');
await step('con 1 Pokémon: sugerencias a la medida (con motivos)', async () => {
  await p.getByText('Sugerencias para tu equipo').waitFor({ timeout: 5000 });
  const n = await names();
  if (n.includes('Azumarill')) throw new Error('sugiere el que ya está');
  const text = await p.locator('.reasons').first().innerText();
  if (!/Resiste|Cubre|Vence|Aporta/.test(text)) throw new Error('sin motivos: ' + text);
}, p);
await dump('Azumarill');
await add('medicham');
await dump('Azumarill + Medicham');
await step('agregar desde una sugerencia suma al equipo y la quita de la lista', async () => {
  const first = (await names())[0];
  await suggestions().first().getByRole('button', { name: '+ Agregar' }).click();
  await p.locator('.member').nth(2).waitFor({ timeout: 5000 });
  if ((await p.locator('.member strong').allInnerTexts()).at(-1) !== first) throw new Error('no agregó ' + first);
  if ((await names()).includes(first)) throw new Error('sigue en la lista');
}, p);
await step('"Ver más" amplía la lista', async () => {
  await p.getByRole('button', { name: 'Ver más sugerencias' }).click();
  await p.waitForTimeout(300);
  if ((await suggestions().count()) < 12) throw new Error('count ' + (await suggestions().count()));
}, p);
await p.screenshot({ path: 'tests/e2e/shots/suggest.png', fullPage: true });

await step('equipo de 6: ya no hay sugerencias', async () => {
  while ((await p.locator('.member').count()) < 6) await suggestions().first().getByRole('button', { name: '+ Agregar' }).click(), await p.waitForTimeout(400);
  if (await p.getByText('Sugerencias para tu equipo').count()) throw new Error('siguen apareciendo');
}, p);

await step('Liga Master: con "solo legales" no aparecen prohibidos; sin él, sí', async () => {
  await p.goto(APP + '/equipos/nuevo');
  await p.locator('select').first().selectOption('all-10000');
  await p.getByText('Para empezar').waitFor({ timeout: 10000 });
  await p.getByRole('button', { name: 'Ver más sugerencias' }).click();
  await p.getByRole('button', { name: 'Ver más sugerencias' }).click();
  const banned = /Mewtwo|Groudon|Kyogre|Dialga|Palkia|Zacian|Solgaleo|Lunala|Kyurem|Reshiram|Zekrom|Ditto|Xerneas|Yveltal/;
  // Las versiones oscuras de Reshiram, Zekrom, Palkia, Kyogre, etc. SÍ están permitidas por la lista oficial
  const isBanned = (n) => banned.test(n) && !/Shadow/.test(n);
  const legal = (await names()).filter(isBanned);
  if (legal.length) throw new Error('con legales aparecen: ' + legal.join(', '));
  await p.getByLabel('Solo legales para torneo').uncheck();
  await p.waitForTimeout(300);
  if (!(await names()).some(isBanned)) throw new Error('sin el filtro tampoco aparece ningún legendario prohibido');
}, p);

console.log('\nerrores de consola:', errs.length ? [...new Set(errs)].slice(0, 5) : 'ninguno');
await browser.close();
console.log(`RESULTADO: ${results.pass} OK, ${results.fail} FAIL`);
process.exit(results.fail ? 1 : 0);
