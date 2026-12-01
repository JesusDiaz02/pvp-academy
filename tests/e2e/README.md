# Pruebas de punta a punta (emulador)

Prueban las reglas de Firestore y la interfaz contra los **emuladores** de Firebase
(proyecto `demo-pvp`): nunca tocan el proyecto real. Requieren Java 21+.

```bash
# 1. Emuladores (terminal 1)
npm run emulators

# 2. App compilada apuntando al emulador (terminal 2)
VITE_USE_EMULATORS=1 VITE_FIREBASE_API_KEY=fake VITE_FIREBASE_PROJECT_ID=demo-pvp \
  npx vite build --outDir /tmp/pvp-emu && npx vite preview --outDir /tmp/pvp-emu --port 4175

# 3. Pruebas (terminal 3, desde la raíz del proyecto)
npm run test:e2e
```

Cada archivo borra los datos del emulador al empezar. Las capturas quedan en `tests/e2e/shots/`.
