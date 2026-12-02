// Perfil de entrenador: nickname y código (reglas de Firestore + interfaz).
import { APP, OWNER, chromium, expect, mkUser, openAs, put, del, resetEmulators, results, step } from './lib.mjs';

await resetEmulators();
const C = await mkUser('JesusM', OWNER);
const G = await mkUser('GoogleUser', 'g-uid');
await put('owner', 'admins/' + OWNER, { name: 'Jesús' });

console.log('--- reglas de perfil');
const prof = (o) => ({ uid: 'g-uid', name: 'x', ...o });
expect('nickname y código válidos', await put(G, 'users/g-uid', prof({ nickname: 'Ash99', trainerCode: '123412341234' })), 200);
expect('nickname con espacio → rechazado', await put(G, 'users/g-uid', prof({ nickname: 'Ash 99' })), 403);
expect('nickname de 16 → rechazado', await put(G, 'users/g-uid', prof({ nickname: 'A'.repeat(16) })), 403);
expect('código de 11 dígitos → rechazado', await put(G, 'users/g-uid', prof({ trainerCode: '12341234123' })), 403);
expect('código con letras → rechazado', await put(G, 'users/g-uid', prof({ trainerCode: '12341234123a' })), 403);
expect('idioma de ataques válido', await put(G, 'users/g-uid', prof({ moveLang: 'es' })), 200);
expect('idioma de ataques inválido → rechazado', await put(G, 'users/g-uid', prof({ moveLang: 'fr' })), 403);
expect('perfil ajeno → rechazado', await put(G, 'users/' + OWNER, { uid: OWNER, name: 'x' }), 403);
await del('owner', 'users/g-uid');

console.log('--- interfaz');
const browser = await chromium.launch();
const errs = [];
const pn = await openAs(browser, null, errs);
await step('registro con correo pide nickname y código', async () => {
  await pn.goto(APP + '/login');
  await pn.getByRole('button', { name: /Regístrate/ }).click();
  const btn = pn.getByRole('button', { name: 'Registrarme' });
  await pn.getByPlaceholder('Ej. AshKetchum99').fill('Nuevo Alumno');
  if ((await pn.getByPlaceholder('Ej. AshKetchum99').inputValue()) !== 'NuevoAlumno') throw new Error('no quitó el espacio');
  await pn.getByPlaceholder('1234 5678 9012').fill('5555 6666 777');
  await pn.getByPlaceholder('Correo').fill('nuevo@test.com');
  await pn.getByPlaceholder('Contraseña').fill('prueba123');
  if (await btn.isEnabled()) throw new Error('permite código de 11 dígitos');
  await pn.getByPlaceholder('1234 5678 9012').fill('555566667777');
  if ((await pn.getByPlaceholder('1234 5678 9012').inputValue()) !== '5555 6666 7777') throw new Error('no formatea el código');
  await btn.click();
  await pn.getByRole('button', { name: 'Salir' }).waitFor({ timeout: 15000 });
  if (await pn.getByText('Completa tu perfil').count()) throw new Error('pidió perfil después de registrarse');
  // el nickname se ve de inmediato (no el inicio del correo)
  await pn.getByRole('link', { name: 'NuevoAlumno' }).waitFor({ timeout: 1000 });
}, pn);
const pg = await openAs(browser, G, errs);
await step('sin perfil (como al entrar con Google): pantalla obligatoria', async () => {
  await pg.getByText('Completa tu perfil').waitFor({ timeout: 15000 });
  await pg.goto(APP + '/rankings');
  await pg.getByText('Completa tu perfil').waitFor({ timeout: 8000 });
}, pg);
await step('completa el perfil y entra con su nickname', async () => {
  await pg.getByPlaceholder('Ej. AshKetchum99').fill('GoogleTrainer');
  await pg.getByPlaceholder('1234 5678 9012').fill('999988887777');
  await pg.getByRole('button', { name: 'Continuar' }).click();
  await pg.getByRole('heading', { name: 'Rankings' }).waitFor({ timeout: 10000 });
  await pg.getByRole('link', { name: 'GoogleTrainer' }).waitFor({ timeout: 5000 });
}, pg);
await step('Mi perfil: cambia el nickname', async () => {
  await pg.getByRole('link', { name: 'GoogleTrainer' }).click();
  await pg.getByText('Mi perfil').waitFor({ timeout: 5000 });
  await pg.getByPlaceholder('Ej. AshKetchum99').fill('GTrainer2');
  await pg.getByRole('button', { name: 'Guardar' }).click();
  await pg.getByRole('link', { name: 'GTrainer2' }).waitFor({ timeout: 8000 });
}, pg);
const pc = await openAs(browser, C, errs);
await step('coach también completa su perfil', async () => {
  await pc.getByText('Completa tu perfil').waitFor({ timeout: 15000 });
  await pc.getByPlaceholder('Ej. AshKetchum99').fill('JesusCoach');
  await pc.getByPlaceholder('1234 5678 9012').fill('121212121212');
  await pc.getByRole('button', { name: 'Continuar' }).click();
  await pc.getByRole('link', { name: 'JesusCoach' }).waitFor({ timeout: 10000 });
}, pc);
await step('panel del coach: nickname, cuenta y código', async () => {
  await pc.getByRole('link', { name: 'Coach', exact: true }).click();
  await pc.getByText('Panel del coach').waitFor({ timeout: 8000 });
  const row = pc.locator('.userrow', { hasText: 'GTrainer2' });
  await row.waitFor({ timeout: 8000 });
  const t = await row.innerText();
  if (!t.includes('9999 8888 7777') || !t.includes('GoogleUser')) throw new Error(t);
}, pc);
await step('idioma de ataques: sin sesión, por defecto latino y se puede cambiar', async () => {
  const p = await openAs(browser, null, errs);
  await p.goto(APP + '/pokemon/charizard');
  await p.getByText('Brasas').first().waitFor({ timeout: 15000 }); // Ember en latino
  await p.goto(APP + '/rankings');
  await p.getByRole('combobox', { name: 'Idioma de los ataques' }).selectOption('es');
  await p.goto(APP + '/pokemon/charizard');
  await p.getByText('Ascuas').first().waitFor({ timeout: 10000 }); // Ember en España
  await p.goto(APP + '/rankings');
  await p.getByRole('combobox', { name: 'Idioma de los ataques' }).selectOption('en');
  await p.goto(APP + '/pokemon/charizard');
  await p.getByText('Ember').first().waitFor({ timeout: 10000 });
  await p.context().close();
});
await step('idioma de ataques: se guarda en el perfil y sigue en otro dispositivo', async () => {
  await pg.goto(APP + '/perfil');
  await pg.getByRole('combobox', { name: 'Idioma de los ataques' }).selectOption('es');
  await pg.waitForTimeout(1500);
  const other = await openAs(browser, G, errs); // "otro dispositivo": contexto nuevo, sin localStorage
  await other.goto(APP + '/pokemon/charizard');
  await other.getByText('Ascuas').first().waitFor({ timeout: 15000 });
  const title = await other.getByText('Ascuas').first().getAttribute('title');
  if (title !== 'Ember') throw new Error('sin nombre en inglés al pasar el mouse: ' + title);
  await other.context().close();
}, pg);
console.log('errores de consola:', errs.length ? [...new Set(errs)].slice(0, 8) : 'ninguno');
await browser.close();
console.log(`\nRESULTADO: ${results.pass} OK, ${results.fail} FAIL`);
process.exit(results.fail ? 1 : 0);
