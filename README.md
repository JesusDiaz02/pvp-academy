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

## Liga: GoBaqSquad Academy — Segunda Temporada

Módulo `/liga` (reglas en `src/lib/season.ts`, datos en `src/lib/seasonData.ts`). 9 de diciembre de 2026 al 28 de febrero de 2027, 12 sesiones, 100 puntos:

| Categoría | Máx. | Fórmula |
|---|---|---|
| Constancia | 40 | sesiones asistidas × 3, + 4 si asistió a las 12 |
| Formación | 20 | (suma de las notas de los 12 talleres / 60) × 20 |
| Competencia | 30 | 10 mejores de 12 torneos semanales: 1.º 3, 2.º 2, 3.º 1, resto 0 |
| Checkpoints | 10 | 3 League Challenge (1.º 2, 2.º 1; máx. 6) + League Cup (4, 3, 2, 1; máx. 4) |

Desempates: Competencia, Formación, Constancia y mejor resultado en la League Cup; si siguen iguales, comparten puesto.

**Decisiones acordadas:** los externos ocupan su posición real en el evento y no reciben puntos; las notas de taller van de 0 a 5 en pasos de 0,5; sin asistencia no hay nota (cuenta 0); las posiciones de los torneos semanales se cargan a mano.

- **Inscripción:** cada usuario pide participar desde *Liga* con su cuenta existente (sin pedir datos otra vez), acepta las reglas y queda en **solicitud pendiente** hasta que el administrador la apruebe (*Administrar → Inscripciones*). Estados: no inscrito, solicitud pendiente, inscrito, solicitud rechazada y retirado. El jugador se puede retirar por su cuenta; el administrador también puede rechazar, retirar, reinscribir, modificar o inscribir directamente. Se guarda en `seasons/{id}/enrollments/{uid}`, ligada a la temporada: en la próxima el mismo usuario se vuelve a inscribir sin cuenta nueva. Solo los **inscritos** suman puntos y salen en la clasificación; la inscripción no suma nada por sí sola. Quien se inscribe tarde conserva su fecha real: registrarle asistencia, notas o resultados de sesiones **anteriores** a su inscripción exige evidencia, que queda en el historial.
- **Roles:** administrador (el coach), docente (talleres, preguntas, notas; lo asigna el coach principal en el Panel del coach) y jugador. Las reglas de Firestore los hacen cumplir: el docente solo puede tocar el taller y las notas de una sesión; el historial y los ajustes solo se agregan.
- **Sesiones:** borrador → pendiente de validación → publicada. Solo lo publicado cuenta. Las correcciones a una sesión publicada exigen motivo y quedan en el historial (jugador, categoría, valor anterior y nuevo, responsable, fecha). Las del docente esperan la validación del administrador.
- **Clasificación publicada:** se guarda en `seasons/{id}/standings/current` y el desglose de cada jugador en `progress/{uid}`; los jugadores no leen las sesiones en bruto.
- **Ajustes manuales:** suman aparte de lo calculado, se muestran separados, exigen motivo y no pasan el máximo de la categoría; las excepciones quedan marcadas.
- **Jornadas anteriores:** *Administrar → Sesiones → Registrar la primera jornada (9 dic 2026)* (o "Registrar jornada anterior"). No se duplica una sesión con el mismo número o fecha; si ya existe, se abre para completarla.
- **Retos especiales:** prueba piloto en `/liga/retos`; no dan puntos.

Pruebas: `npm run test:unit` (fórmulas, desempates y validaciones) y `npm run test:e2e` (permisos por rol y recorrido completo con los emuladores).

## Torneos en formato suizo

Al crear un torneo se elige el formato: **suizo + fase final** (por defecto) o **manual** (el coach arma los combates). La lógica está en `src/lib/swiss.ts` y sigue el Manual de reglas de los torneos de Play! Pokémon (rev. 1/9/2026, §5.3 y §5.5; variante 4 de Pokémon GO):

- **Rondas según el número de jugadores:** 4-8 jugadores, 3 rondas; 9-16, 4; 17-32, 5; 33-64, 6. El coach puede cambiarlas antes de generar la ronda 1.
- **Emparejamiento:** primera ronda al azar; después por puntos (victoria = 3), sin repetir rival. Con número impar hay un pase (victoria que no cuenta en los desempates), para el de menos puntos que aún no haya tenido uno.
- **Desempates:** % de victorias de los rivales, luego de los rivales de los rivales (cada rival entre 25 % y 100 %, 75 % máx. si se retiró) y, si solo dos siguen empatados, el frente a frente.
- **Fase final** (eliminación directa, el 1.º contra el último): 4-7 jugadores, ninguna; 8, la final; 9-16, Top 4; 17-226, Top 8.
- El coach pulsa "Generar ronda N" cuando la anterior está completa; los jugadores reportan sus resultados y ven su rival y su código en "Tu combate".

**Torneos manuales:** usan la misma clasificación oficial (desempates por % de victorias de los rivales, no por diferencia de juegos) y permiten registrar un **pase automático** sin inventar un participante. Si un torneo ya se jugó con un participante de relleno, se marca con "Es el relleno del pase": sus combates cuentan como pases para el rival y él sale de la tabla. El cálculo se comprobó contra el programa oficial con un torneo real (el mismo orden, puntos y porcentajes); en los desempates la ronda del pase se excluye por completo, tanto de las victorias como de las rondas jugadas.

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

## Pasaporte Digital (`/pasaporte`)

Credencial de entrenador de la comunidad. Se entra **solo por solicitud** (con autorización de datos, y de un acudiente si es menor) y la aprueba un admin (coach). Identidad visual propia (azul marino, azul hielo y dorado; Space Grotesk e Inter) en `src/passport.css`.

- **Entrenador** (5 pestañas): Inicio (credencial, avisos, progreso al próximo hito, próxima quedada), Sellos (álbum mensual, racha, total del año), Bóveda (lo recibido, con sus códigos), Aliados ("Por acordar") y Perfil (QR personal permanente, N.º de pasaporte físico).
- **Admin** (4 pestañas): Escanear, Pendientes, Inventario y PvP.
  - *Escanear:* el admin lee el QR del entrenador con la cámara (o lo busca por nick) y marca «Sale en la foto» y «Registrado en Campfire». Solo cuenta si están las dos; si no, queda **incompleta**, no suma y se le avisa. Nunca se duplica (un registro por entrenador y evento). Avisa cuando alguien llega a un hito. Sin conexión, los registros esperan mientras la pantalla siga abierta y se envían solos.
  - *Pendientes:* solicitudes de ingreso y a quién se le debe algo (1 código cada N quedadas, pasaporte físico, premios de hitos), con botón de entregado y CSV.
  - *Inventario:* importación de códigos por pegado (CSV), siempre se ofrece primero el que vence antes, reserva para sorteos, alerta de vencimientos, reglas configurables y reportes en CSV.
- Los administradores son los coaches (`admins/{uid}`): no hay un rol aparte. Los datos privados solo los ven el entrenador y los admins; no hay tablas públicas.
- **Misión del mes y Ticket del Mes:** el admin publica los eventos válidos de cada mes (Inventario → Tickets); quien asiste a todos recibe el Ticket del Mes (queda en Pendientes → Tickets y hay lista para imprimir).
- **Premio del mes:** meta mensual configurable; el sorteo (Inventario → Premios) se hace entre quienes cumplen la meta: si alcanzan los premios ganan todos, si no se sortea con un boleto por cada sello del año. Queda guardado y los ganadores quedan por entregar.
- **Postales** (eventos con «reparte postal»), **tickets de torneo PvP** (pestaña PvP) y **«Pedir entrega»** del código desde la Bóveda.
- Pendiente: patrocinadores reales, estadísticas, auditoría separada y votación de fin de año.
- Pruebas: `tests/unit/passport.test.mjs`, `tests/e2e/passport.mjs` y `tests/e2e/passport2.mjs`.

## Pre-registro y secciones

- **Pre-registro:** una cuenta nueva queda "pendiente" (`access/{uid}`) y solo ve una pantalla de espera. El coach la aprueba o rechaza en `/coach`. Las reglas de Firestore bloquean todos los datos a quien no esté aprobado (el personal siempre entra). Para las cuentas que ya existían, el panel del coach tiene "Aprobar a los usuarios actuales".
- **Secciones:** `/` es el menú de entrada (PvP o Pasaporte). PvP vive en `/pvp` y sus páginas; el Pasaporte en `/pasaporte`, cada uno con su propio menú inferior.
