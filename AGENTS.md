This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Project intent (aún sin spec)

App Android **offline-first**: ~80 % del uso ocurre sin red (el dispositivo es la fuente de verdad y todo se guarda localmente) y ~20 % es sincronización. La spec formal se va a definir con `spec-driven-development` antes de implementar; hasta entonces no asumir decisiones de diseño.

Reglas que ya se pueden dar por ciertas:

- El almacenamiento local es la fuente de verdad; la red es un extra que puede faltar o fallar sin romper nada.
- Toda escritura local que deba viajar al servidor necesita un mecanismo de cola/outbox explícito y **idempotente** (reintentar no puede duplicar datos).
- Nada de lógica de negocio dentro de componentes: repositorios/servicios puros y testeables, la UI solo pinta.
- El esquema local tiene que poder migrarse sin perder datos (expand/contract; ver la skill `deprecation-and-migration`).

## Builds: cada cambio de código cuesta ~25 min

Compilar la APK es lento y no es culpa del Dockerfile:

| Situación | Tiempo medido |
| --- | --- |
| Sin cambios de código | **2 s** (todo en caché) |
| Un cambio de una línea | **~25 min** (1527 s) |

Antes de tocar código o una dependencia nativa, **mide en vez de suponer**: `adb shell uiautomator dump` para los bounds reales de cada elemento y `adb shell dumpsys window` para las barras del sistema. Con `targetSdk 35+` el `<Modal>` de React Native no se redimensiona con el teclado, y eso no lo detecta ni `tsc` ni un test de Node.

Detalles y cómo bajarlo (requiere `docker-buildx`, que hoy no está instalado): `docker/README.md`.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
