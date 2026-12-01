# PvP Academy

PWA para el grupo de clases de PvP de Pokémon GO: rankings por liga y copas temáticas, Pokédex con ataques recomendados, calculadora de IVs (rank 1 por liga) y equipos guardados y compartidos con el grupo.

Los datos (gamemaster y rankings) salen de [PvPoke](https://github.com/pvpoke/pvpoke).

## Stack

- React + TypeScript + Vite, con `vite-plugin-pwa`
- Firebase: Authentication (correo/contraseña y Google), Firestore y Hosting

## Desarrollo

```bash
npm install
cp .env.example .env   # y llena la config web de Firebase
npm run dev
```

Sin `.env`, la app corre en **modo local**: no hay login y los equipos se guardan en el navegador.

### Probar sin tocar el proyecto real (emulador)

Requiere Java 21+. En una terminal `npm run emulators`; en otra:

```bash
VITE_USE_EMULATORS=1 VITE_FIREBASE_API_KEY=fake VITE_FIREBASE_PROJECT_ID=demo-pvp npm run dev
```

Usa usuarios y datos de prueba que viven solo en tu máquina, con las mismas reglas de `firestore.rules`.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Compila a `dist/` |
| `npm run sync-data` | Descarga los datos actualizados de PvPoke a `public/data/` |
| `npm run emulators` | Emuladores locales de Auth y Firestore (proyecto `demo-pvp`) |
| `npm run deploy` | Compila y publica en Firebase (hosting, reglas y login) |

## Actualización automática de datos

`.github/workflows/sync-pvpoke.yml` corre todos los días a las 11:00 UTC (o a mano desde **Actions → Sincronizar PvPoke → Run workflow**):

1. `npm run sync-data` descarga los datos de PvPoke y los compara con los del repo. Si no cambió nada, no hace nada más.
2. Si cambió algo, agrega una entrada a `public/data/changelog.json` (se ve en la app en **Novedades** y como aviso en el inicio), hace commit y publica en Firebase Hosting.
3. Si el cambio es importante (copa nueva o terminada, ajuste de ataques, Pokémon nuevos, Game Master nuevo), abre y cierra un issue para que llegue un correo de aviso. Si solo se movieron los rankings, no avisa.

Las copas que PvPoke deja de publicar se guardan en `retired` (y sus rankings no se borran) para que los equipos guardados no se rompan.

Necesita en GitHub:
- el secreto `FIREBASE_SERVICE_ACCOUNT`: llave de la cuenta de servicio `github-deploy`, que solo puede publicar el hosting;
- las variables `VITE_FIREBASE_*`: la misma configuración web del `.env`.

## Firebase

- `firestore.rules`: cualquier usuario con sesión puede ver los equipos del grupo; el dueño crea, edita y borra los suyos.
- **Roles:**
  - **Coach principal:** fijo por UID en `firestore.rules` y `src/lib/roles.ts` (mantener ambos iguales). Es el único que nombra o quita coaches desde el Panel del coach (`/coach`), y su rol no se puede quitar.
  - **Coaches** (documento `admins/{uid}`): ven a todos los usuarios, comentan, editan y borran cualquier equipo.
  - **El comentario del coach** (`coachNotes`) solo lo escribe un coach; el dueño del equipo no puede tocarlo.
- Los métodos de login se declaran en `firebase.json` (`auth.providers`) y se aplican con `firebase deploy --only auth`.
