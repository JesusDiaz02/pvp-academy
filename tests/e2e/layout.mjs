// Diseño en celular: nada ensancha la página (si no, el celular hace zoom) y el menú inferior se ve completo.
import { APP, OWNER, chromium, mkUser, put, resetEmulators, results, step, PASS } from './lib.mjs';

await resetEmulators();
const C = await mkUser('jesusdiax', OWNER);
const A = await mkUser('Ana', 'ana-uid');
await put('owner', 'admins/' + OWNER, { name: 'Jesús (coach)' });
for (const [i, u] of [C, A].entries()) await put('owner', 'users/' + u.uid, { uid: u.uid, name: u.name, email: u.email, nickname: u.name, trainerCode: String(100000000000 + i) });
await put('owner', 'passportMembers/' + C.uid, { uid: C.uid, name: C.name, status: 'activo', requestedAt: 1, acceptedPrivacy: true, consentVersion: 'v1', updatedAt: 1, joinedAt: 1 });
await put('owner', 'passportMembers/' + A.uid, { uid: A.uid, name: A.name, status: 'activo', requestedAt: 1, acceptedPrivacy: true, consentVersion: 'v1', updatedAt: 1, joinedAt: 1 });
await put('owner', 'passportEvents/e1', { title: 'Día de la Comunidad Treecko', date: '2027-01-02', kind: 'gran', status: 'abierto', createdAt: 1, createdBy: C.uid });

const ROUTES = ['/', '/pvp', '/rankings', '/pokedex', '/ivs', '/equipos', '/torneos', '/liga', '/coach', '/pasaporte', '/pasaporte/sellos', '/pasaporte/boveda', '/pasaporte/aliados', '/pasaporte/perfil', '/pasaporte/admin', '/pasaporte/admin/pendientes', '/pasaporte/admin/inventario', '/pasaporte/admin/pvp'];
const browser = await chromium.launch();
for (const width of (process.env.WIDTHS ?? "390,360,320").split(",").map(Number)) {
  for (const u of [C, A]) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, serviceWorkers: 'block' });
    // FONT=130 simula el "tamaño de letra grande" de Android (el texto crece, la pantalla no).
    if (process.env.FONT) await ctx.addInitScript((f) => document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = `html{font-size:${f}% !important}`; document.head.append(st); }), process.env.FONT);
    const p = await ctx.newPage();
    await p.goto(APP + '/login');
    await p.getByPlaceholder('Correo').fill(u.email);
    await p.getByPlaceholder('Contraseña').fill(PASS);
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    await p.getByRole('button', { name: 'Salir' }).waitFor({ timeout: 15000 });
    for (const r of ROUTES) {
      await step(`${u.name} ${width}px ${r}`, async () => {
        await p.goto(APP + r);
        await p.waitForTimeout(700);
        const m = await p.evaluate(() => {
          const nav = [...document.querySelectorAll('.bottomnav a')].map((a) => a.getBoundingClientRect());
          return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, nav: nav.length, outside: nav.filter((b) => b.left < -0.5 || b.right > window.innerWidth + 0.5).length, bottomVisible: nav.every((b) => b.bottom <= window.innerHeight + 0.5),
            // contenido que se sale por la derecha y no está dentro de un contenedor con scroll propio (quedaría cortado)
            clipped: [...document.querySelectorAll('.app *')].filter((el) => {
              const r = el.getBoundingClientRect();
              if (!r.width || r.right <= window.innerWidth + 1) return false;
              for (let n = el.parentElement; n; n = n.parentElement) if (/(auto|scroll)/.test(getComputedStyle(n).overflowX) && n.clientWidth < n.scrollWidth) return false;
              return getComputedStyle(el).position !== 'fixed' && getComputedStyle(el).visibility !== 'hidden';
            }).slice(0, 3).map((el) => el.tagName + '.' + el.className) };
        });
        if (m.sw > m.iw) throw new Error(`la página mide ${m.sw}px en una pantalla de ${m.iw}px`);
        if (m.outside) throw new Error(`${m.outside} de ${m.nav} botones del menú quedan fuera de la pantalla`);
        if (m.clipped.length) throw new Error('contenido cortado a la derecha: ' + m.clipped.join(', '));
        if (!m.bottomVisible) throw new Error('el menú inferior se sale por abajo');
      }, p);
    }
    await ctx.close();
  }
}
await browser.close();
console.log(`\nRESULTADO: ${results.pass} OK, ${results.fail} FAIL`);
process.exit(results.fail ? 1 : 0);
