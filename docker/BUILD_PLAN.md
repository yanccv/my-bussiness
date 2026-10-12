# Plan de compilación Docker: imagen toolchain + bind mount + prebuild cada build

## Arquitectura

- **Imagen toolchain**: `mybusiness-toolchain:latest`. Solo contiene el stage 1 del Dockerfile actual (JDK 21, Node 22.23.3, cmdline-tools 20.0, Android SDK/NDK/CMake/Gradle). Construida una única vez: `docker build --target toolchain -t mybusiness-toolchain .`
- **Volumen Gradle**: `mybusiness-gradle` → montado en `/opt/gradle-cache` (GRADLE_USER_HOME). Persisten dependencias de Gradle entre builds.
- **Bind mount**: `$PWD:/app`. Código, `node_modules/` y `android/` generado persisten en el host (ya en `.gitignore`). Al persistir `android/`, también se preservan `android/.gradle` y `android/app/.cxx` (intermediarios NDK), por lo que el C++ de las librerías nativas no se recompila si no cambia.
- **Imagen classic Docker**: no requiere buildx/BuildKit. Funciona con Docker normal.

## Flujo del nuevo `docker/build-apk.sh`

El script sustituirá al actual e incluirá estos pasos:

1. **Checks**:
   - Comprobar daemon Docker.
   - Comprobar `adb` solo si `--install`.

2. **Imagen toolchain**:
   - Si no existe `mybusiness-toolchain:latest`, construir: `docker build --target toolchain -t mybusiness-toolchain .`

3. **Volumen Gradle + permisos**:
   - `docker volume create mybusiness-gradle` (idempotente).
   - Arrancar contenedor init con `mybusiness-toolchain` que haga `chown -R $(id -u):$(id -g) /opt/gradle-cache` para que Gradle pueda escribir con el usuario host.

4. **Compilación (dentro de un único `docker run`)**:
   Contenedor: `--user $(id -u):$(id -g) -e HOME=/tmp -e GRADLE_OPTS="-Xmx4096m" -e CI=1 -e EXPO_NO_TELEMETRY=1 -e EXPO_NO_INTERACTIVE=1` montado con `-v "$PWD:/app" -v mybusiness-gradle:/opt/gradle-cache -w /app`.
   Comandos internos:
   - **npm ci**: ejecutar `npm ci --no-audit --no-fund` solo si `node_modules/` no existe o el hash de `package-lock.json` difiere del guardado en `.docker-build/lock.sha` (gitignored).
   - **prebuild**: ejecutar `npx expo prebuild --platform android --no-install` **cada build** (~1-2 min). Esto mantiene el android/ actualizado (config/nativos) sin borrar `.cxx` ni `build` intermediarios (el flag `--clean` sí los elimina; sin él, prebuild regenera fuentes/config pero no borra directorios de build ya generados).
   - **gradle**: `cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a -PhermesEnabled=true --no-daemon --stacktrace`.

5. **Extracción APK**:
   `cp android/app/build/outputs/apk/release/*.apk artifacts/mybusiness-release.apk`

6. **Instalación (opcional)**:
   `--install` → `adb install -r` o, si falla por conflicto de firma, `adb uninstall com.anonymous.mybusiness && adb install -r`.

## Flags del script

- `--install` → instala la APK en el dispositivo conectado por adb.
- `--clean` → limpia cachés: elimina volumen `mybusiness-gradle`, borra `android/` y `.docker-build/`. No toca `node_modules/`.
- `--clean-all` → igual que `--clean` + borra `node_modules/`.
- `--no-cache` → alias de `--clean` para compatibilidad con el script actual.
- `-h|--help` → muestra ayuda.

## Cambios en archivos

1. **`docker/build-apk.sh`** → reescrito por completo con este flujo.
2. **`.gitignore`** → añadir `.docker-build/` (marcador de hash de lock).
3. **`docker/README.md`** → actualizar: nueva arquitectura, tiempos (primer build ~20-25 min; builds con cambios de código ~2-5 min), cómo limpiar cachés, detalle de por qué no se borra `.cxx` sin `--clean`.
4. **`Dockerfile`** → sin cambios (opcionalmente se puede limpiar stages 2-3 más adelante).

## Verificación

- `npm run apk` (frío) → build ~20-25 min, APK en `artifacts/`.
- Tocar un archivo → `npm run apk` → ~2-5 min, APK nueva.
- `npm run apk -- --install` → instala correctamente.
- `npm run apk -- --clean` → vuelve a modo frío controlado.
- `npm run apk -- --clean-all` → incluye `node_modules/` (requerirá `npm ci`).
- Confirmar `npm run apk` sigue funcionando (apunta a `docker/build-apk.sh`).

## Notas

- `expo prebuild` cada build: +1-2 min de overhead, pero elimina riesgo de `android/` stale ante cambios en `package.json`/`app.json` o dependencias nativas. También preserva `.cxx` (.cxx es un directorio de build de NDK; prebuild sin `--clean` no lo borra).
- Permisos host: todo se ejecuta con `--user $(id -u):$(id -g)`. El volumen Gradle se chown inicial.
- `package.json` probablemente tiene `"apk": "bash docker/build-apk.sh"` → no requiere cambio.
- Para iteraciones puramente TS/JS (sin tocar dependencias nativas ni config), el ahorro será máximo (~3-4 min total).