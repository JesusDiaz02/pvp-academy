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

`.github/workflows/sync-pvpoke.yml` corre cada 6 horas (o a mano desde **Actions → Sincronizar PvPoke → Run workflow**):

1. `npm run sync-data` descarga los datos de PvPoke y los compara con los del repo. Si no cambió nada, no hace nada más.
2. Si cambió algo, agrega una entrada a `public/data/changelog.json` (se ve en la app en **Novedades** y como aviso en el inicio), hace commit y publica en Firebase Hosting.
3. Si el cambio es importante (copa nueva o terminada, ajuste de ataques, Pokémon nuevos, Game Master nuevo), abre y cierra un issue para que llegue un correo de aviso. Si solo se movieron los rankings, no avisa.

Las copas que PvPoke deja de publicar se guardan en `retired` (y sus rankings no se borran) para que los equipos guardados no se rompan.

Necesita en GitHub:
- el secreto `FIREBASE_SERVICE_ACCOUNT`: llave de la cuenta de servicio `github-deploy`, que solo puede publicar el hosting;
- las variables `VITE_FIREBASE_*`: la misma configuración web del `.env`.

## Torneos en formato suizo

Al crear un torneo se elige el formato: **suizo + fase final** (por defecto) o **manual** (el coach arma los combates). La lógica está en `src/lib/swiss.ts` y sigue el Manual de reglas de los torneos de Play! Pokémon (rev. 1/9/2026, §5.3 y §5.5; variante 4 de Pokémon GO):

- **Rondas según el número de jugadores:** 4-8 jugadores, 3 rondas; 9-16, 4; 17-32, 5; 33-64, 6. El coach puede cambiarlas antes de generar la ronda 1.
- **Emparejamiento:** primera ronda al azar; después por puntos (victoria = 3), sin repetir rival. Con número impar hay un pase (victoria que no cuenta en los desempates), para el de menos puntos que aún no haya tenido uno.
- **Desempates:** % de victorias de los rivales, luego de los rivales de los rivales (cada rival entre 25 % y 100 %, 75 % máx. si se retiró) y, si solo dos siguen empatados, el frente a frente.
- **Fase final** (eliminación directa, el 1.º contra el último): 4-7 jugadores, ninguna; 8, la final; 9-16, Top 4; 17-226, Top 8.
- El coach pulsa "Generar ronda N" cuando la anterior está completa; los jugadores reportan sus resultados y ven su rival y su código en "Tu combate".

Las pruebas de la lógica (`npm run test:unit`) simulan miles de torneos y comprueban que nadie repite rival ni recibe dos pases.

## Exámenes y puntos

El coach crea exámenes (`/examenes`) con preguntas de opción múltiple, verdadero/falso, respuesta corta y desarrollo, cada una con sus puntos. Los alumnos los responden en la app (una sola entrega).

- **Calificación:** opción múltiple y verdadero/falso se califican solas; la respuesta corta también si el coach define respuestas aceptadas (sin importar mayúsculas ni tildes); el desarrollo lo califica el coach con puntos parciales y comentario.
- **Periodos:** cada examen pertenece a un periodo que el coach abre y cierra; cada periodo tiene su tabla de puntos (suma de los exámenes cerrados) y los cerrados quedan como historial.
- **Privacidad:** los alumnos no ven las respuestas correctas mientras el examen está abierto; al cerrarlo ven su nota (y las respuestas correctas si el examen lo permite). La tabla de puntos solo la ve el coach, salvo que la publique para un periodo.
- **Firestore:** las respuestas correctas viven en `exams/{id}/private/key`, separadas del examen, porque las reglas son por documento y así el alumno puede leer el examen sin ver las respuestas. Lo que responde cada alumno está en `attempts`, y su calificación en `grades` (que solo ve cuando el examen está cerrado).

## Firebase

- `firestore.rules`: cualquier usuario con sesión puede ver los equipos del grupo; el dueño crea, edita y borra los suyos.
- **Roles:**
  - **Coach principal:** fijo por UID en `firestore.rules` y `src/lib/roles.ts` (mantener ambos iguales). Es el único que nombra o quita coaches desde el Panel del coach (`/coach`), y su rol no se puede quitar.
  - **Coaches** (documento `admins/{uid}`): ven a todos los usuarios, comentan, editan y borran cualquier equipo.
  - **El comentario del coach** (`coachNotes`) solo lo escribe un coach; el dueño del equipo no puede tocarlo.
- Los métodos de login se declaran en `firebase.json` (`auth.providers`) y se aplican con `firebase deploy --only auth`.
