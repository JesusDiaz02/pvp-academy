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

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Compila a `dist/` |
| `npm run sync-data` | Descarga los datos actualizados de PvPoke a `public/data/` |
| `npm run deploy` | Compila y publica en Firebase (hosting, reglas y login) |

## Firebase

- `firestore.rules`: cualquier usuario con sesión puede ver los equipos del grupo; solo el dueño puede crear, editar o borrar los suyos.
- Los métodos de login se declaran en `firebase.json` (`auth.providers`) y se aplican con `firebase deploy --only auth`.
