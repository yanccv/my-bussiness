# Docker: compilación de la APK

Todo lo necesario para compilar la APK de Android sin instalar nada en el host.
Requiere únicamente Docker.

## Las dos imágenes

Son productos distintos, no dos versiones de lo mismo:

| Imagen | Tamaño | Contiene | Para qué |
| --- | --- | --- | --- |
| `mybusiness-apk:latest` | 118 MB | La APK firmada de 42 MB en `/out` | Distribuir el binario ya compilado. No trae código fuente. |
| `mybusiness-toolchain:latest` | 3.33 GB | Node 22, JDK 21, Android SDK/NDK/CMake. Sin el proyecto. | Reconstruir la APK en un servidor o CI, sin volver a descargar el SDK. |

## Uso rápido

```bash
npm run apk                      # build + deja la APK en ./artifacts
./docker/build-apk.sh --install  # además la instala por adb
```

### Cuánto tarda (medido en este proyecto)

| Situación | Tiempo |
| --- | --- |
| Build sin cambios de código | **2 s** (33/33 capas en caché) |
| Build con un cambio de una línea | **~25 min** (1527 s medidos) |

El primer build es el caso caro: descarga SDK/NDK y compila todo. La etapa
`toolchain` sí queda cacheada como capa, pero **cualquier cambio de código
invalida desde `COPY . .` en adelante**, y ahí dentro están `npx expo prebuild` y
`./gradlew assembleRelease`. Solo se reejecuta esa parte; `npm ci` se reutiliza.

El coste está en que `assembleRelease` es un build de release firmado y recompila
C++ con NDK. Seis librerías del proyecto traen código nativo y cada una compila
por ABI: `expo-modules-core`, `react-native-reanimated`, `react-native-screens`,
`react-native-gesture-handler`, `react-native-keyboard-controller` y
`react-native-safe-area-context`.

`APP_ABI=arm64-v8a` (el default) ya limita a una sola ABI. Compilar las cuatro
multiplica el tiempo sin beneficio para un teléfono personal.

### Cómo bajarlo: falta `docker-buildx`

El cache de Gradle (`GRADLE_USER_HOME=/opt/gradle-cache`) está definido como una
capa de imagen, no como un mount. Al invalidarse la capa, se pierde: cada cambio de
código hace que Gradle re-descargue sus dependencias y recompile el NDK desde
cero. La solución es montarlo como caché persistente de BuildKit:

```dockerfile
RUN --mount=type=cache,target=/opt/gradle-cache,sharing=locked \
    --mount=type=cache,target=/app/android/.gradle,sharing=locked \
    ./gradlew assembleRelease
```

**Nuevo flujo (sin buildx)**: ahora se utiliza una imagen toolchain (`mybusiness-toolchain:latest`) junto con bind mount del repo y un volumen persistente `mybusiness-gradle`. Esto conserva el cache de Gradle y los intermediarios NDK (`android/app/.cxx`) entre builds, sin necesidad de `docker buildx` ni `--mount` durante el build de imagen.

Con este enfoque los tiempos bajan de ~25 min a ~2-5 min en builds posteriores con cambios de código. No se cachea `android/app/build` (se regenera correctamente) y `npm ci` solo se ejecuta cuando realmente cambia `package-lock.json`.

Para iterar todavía más rápido, la alternativa a `assembleRelease` es un build incremental con Metro, que solo reempaqueta el bundle JS.

## Opciones (flujo nuevo)

El script utiliza ahora un enfoque con **imagen toolchain + bind mount + volúmenes persistentes**:
- La imagen `mybusiness-toolchain:latest` contiene todo el toolchain (se construye una sola vez).
- El código vive en `$PWD:/app` (bind mount) y conserva `android/`, `node_modules/` entre builds.
- El volumen `mybusiness-gradle` conserva el cache de Gradle y el estado incremental. También se preservan `android/app/.cxx` (NDK) y `android/.gradle`.

```bash
./docker/build-apk.sh                  # build normal (~2-5 min tras primer build)
./docker/build-apk.sh --install        # instala en el dispositivo conectado por adb
./docker/build-apk.sh --clean          # limpia Gradle + android/ + .docker-build (mantiene node_modules)
./docker/build-apk.sh --clean-all      # limpia todo incluyendo node_modules
./docker/build-apk.sh --no-cache       # alias de --clean (compatibilidad con comandos previos)
APP_ABI=x86_64 ./docker/build-apk.sh   # otra arquitectura
IMAGE=mi-imagen ARTIFACTS_DIR=salida ./docker/build-apk.sh
```

Detalles:
- `npm ci` solo si falta `node_modules/` o cambió `package-lock.json`.
- `expo prebuild` se ejecuta **cada build** (~1-2 min) para mantener `android/` actualizado, sin borrar `.cxx`.
- Primer build: ~20-25 min. Siguientes: ~2-5 min.
- No requiere `docker-buildx`; funciona con Docker clásico.

Variables de entorno: `ARTIFACTS_DIR`, `APP_ABI`, `GRADLE_ARCHIVE_BASE_NAME` (la variable `IMAGE` ya no se usa en el nuevo flujo; la imagen toolchain se llama `mybusiness-toolchain:latest`).

### Build args (Dockerfile)

| Arg | Default | Por qué |
| --- | --- | --- |
| `NODE_VERSION` | `v22.23.3` | Última v22. SDK 57 exige Node >= 22.13.x |
| `ANDROID_PLATFORM` | `36` | `compileSdk`/`targetSdk` de SDK 57 |
| `ANDROID_BUILD_TOOLS` | `36.0.0` | Del catálogo de versiones de RN 0.86 |
| `ANDROID_NDK` | `27.1.12297006` | Obligatorio: `expo-modules-core` compila C++ por ABI |
| `ANDROID_CMAKE` | `3.22.1` | Requerido por el NDK |
| `CMDLINE_TOOLS_BUILD` | `14742923` | `cmdline-tools` 20.0 |
| `APP_ABI` | `arm64-v8a` | Teléfono personal. Las 4 ABIs multiplican el tiempo x4 |
| `GRADLE_ARCHIVE_BASE_NAME` | `mybusiness` | Nombre del `.apk` de salida |

## Cómo funciona

`Dockerfile` tiene tres etapas:

1. **toolchain** — JDK 21, Node 22 (con SHA256 verificado) y el Android SDK con
   sus licencias aceptadas. Etapa cacheada: solo se rehace si cambian los ARGs.
2. **build** — `npm ci`, `npx expo prebuild` y `./gradlew assembleRelease`.
3. **artifact** — imagen mínima con la APK en `/out`; su entrypoint la copia al
   volumen montado.

`android/` está en `.gitignore` (Continuous Native Generation), así que la etapa 2
lo genera con `expo prebuild`. Efecto secundario útil: prebuild escribe
`gradle.properties` desde `app.json`, lo que elimina el `hermesEnabled=false` que
había a mano y que provocaba el crash `couldn't find DSO to load:
libhermestooling.so`. `app.json` no define `jsEngine`, así que queda Hermes, que
es el default soportado.

La APK release se firma con el debug keystore que ya declara
`android/app/build.gradle`, por lo que es instalable sin generar ni.storear
secretos. Solo sirve para instalación personal: no para publicar en Play.

## Imágenes publicadas

Ya están en Docker Hub bajo el usuario `yanccv`:

| Repositorio | Tamaño comprimido | Digest |
| --- | --- | --- |
| `yanccv/mybusiness:latest` | 51 MB | `sha256:f9263a19b9f4f4aaba7265007b5dd45ad9cf20685128f5368412a34b920943fa` |
| `yanccv/mybusiness-toolchain:latest` | 1.22 GB | `sha256:749ba436f19bfcf3833112056fdba24f385cca2ab97ae9369676022ba6fe2949` |

Para sacar la APK desde el registry, sin construir nada:

```bash
docker run --rm -v "$PWD/artifacts:/work" yanccv/mybusiness:latest
```

Ambas son imágenes de una sola plataforma (`linux/amd64`) y multi-capa: la de
la APK tiene 4 capas y la del toolchain arrastra las de sus imágenes base.

## Construir el toolchain por separado

```bash
docker build --target toolchain -t mybusiness-toolchain:latest -f Dockerfile .
docker run --rm mybusiness-toolchain:latest sh -c 'node --version; java -version'
```

## Subir al registry

```bash
docker login                                   # usuario + Access Token, no la contraseña
docker tag mybusiness-apk:latest <usuario>/mybusiness:latest
docker push --platform linux/amd64 <usuario>/mybusiness:latest
```

Dos avisos:

- **El `--platform` es obligatorio en hosts ARM** (Apple Silicon, Graviton). Docker
  solo sube el manifiesto de la plataforma del daemon; sin ese flag el push falla
  con `no matching manifest`. En un host x86-64 el flag es inofensivo y conviene
  ponerlo igual.
- El repositorio en Docker Hub siempre es `<usuario>/<nombre>`. No existe un
  namespace vacío.

La imagen de la APK son 118 MB y no lleva el código fuente: sirve para
distribuir el binario. Si lo que quieres es poder *reconstruir* en un servidor,
sube `mybusiness-toolchain` (3.33 GB), que es otro producto. Docker Hub da gratis
un solo repositorio privado; los pulls agotan la cuota muy rápido con imágenes de este
tamaño.

## Problemas frecuentes

**El build falla con `no space left on device`** — suele ocurrir cuando un build
intermedio falla y deja imágenes *dangling* (sin tag). Esto ya pasó con el
builder clásico, que no limpia automáticamente los intermedios al abortar.
`docker/build-apk.sh` ahora borra `dangling images` si el `docker build` falla,
para evitar que esos 10 GB se queden ocupados. Aun así, si el disco está muy
lleno, puede seguir fallando: `docker rmi $(docker images -f dangling=true -q)`
o `docker builder prune -f` (en builder moderno) ayudan a recuperar espacio.
Nunca toca volúmenes o contenedores de otros proyectos a no ser que tú lo
confirme.

**`Cannot convert '' to File` en `app/build.gradle:12`** — `main` en `package.json`
apunta a un archivo inexistente. Con Expo Router debe ser `expo-router/entry`.
`main: "index.ts"` solo funciona si ese archivo existe.

**`npm ci` falla por conflicto de peer deps** — revisa el bloque `overrides` de
`package.json`. SDK 57 fija React 19.2.3, y un `react-dom` transitivo más nuevo
pide `react@^19.3.0`. El override alinea ambos.

**El teclado tapa los campos de un modal** — con `targetSdk 35+` Android es
edge-to-edge y el `Dialog` del `<Modal>` de React Native no se redimensiona con el
teclado: conserva su alto completo y el contenido que queda por debajo es
inalcanzable. Además el `ScrollView` interno no scrollea si su contenido cabe en
su viewport, así que el síntoma depende de cuánto contenido tenga el modal.

La solución está en `SheetModal`, no en cada modal: `KeyboardAvoidingView` con
`behavior="height"` envolviendo el sheet, y **sin** `justifyContent` en el
backdrop, para que el `KeyboardAvoidingView` ocupe el espacio disponible y el
sheet se aligne al fondo dentro de él. Con `flexShrink` en lugar de `flex` el
sheet se descentra y el header acaba bajo el teclado.

**Los botones de Cancelar/Guardar se superponen a los campos** — casi siempre es
`KeyboardStickyView`. Como el sheet ya se encoge con el teclado, el sticky se
posiciona encima del `ScrollView` en vez de ocupar su sitio al final. Solución: el
footer va como `View` normal en el flujo, y el `KeyboardAwareScrollView` lleva
`style={{ flex: 1 }}` para reservar el espacio del footer. Aplica a los cuatro
modales con teclado (`FormModal`, `PromocionFormModal`, `SlotsClienteModal`,
`ConfirmarVentaModal`).

No lo resuelvas con literales: la barra inferior cambia de alto según
fabricante, tamaño de fuente y tipo de navegación. Ver `src/services/insets.ts`.

**Faltan peers de Expo Router** — `npx expo-doctor` los detecta. Si reporta
`expo-constants`, `expo-linking` o `react-native-safe-area-context`, la app
funciona en Expo Go pero **se rompe fuera de él**, justo lo que pasa con una APK
propia. Instálalos con `npx expo install`.

**Conviene validar antes de compilar** (~10 s, comparado con ~25 min de build):

```bash
npm run typecheck && npm run lint && npm test && npx expo-doctor
```

**`BuildKit is enabled but the buildx component is missing or broken`** — pasa si
al `Dockerfile` se le añade un `RUN --mount=...` en un host sin `buildx`. El
`Dockerfile` de este repo no usa mounts a propósito (ver "Cómo bajarlo"); si
añades uno, instala antes `docker-buildx-plugin`.

**`adb: no devices/emulators found` a mitad de una prueba** — el móvil se
desconecta del USB (pantalla apagada, cable, ahorro de energía). El script de
automatización por `adb shell input` se queda colgado en un estado que parece un
bug de la app. Comprobación rápida: `adb devices` debe listar el serial con
estado `device`.

## Instalar en el teléfono

```bash
./docker/build-apk.sh --install
```

Requiere depuración USB activa y el diálogo "Permitir depuración USB" aceptado.
El script desinstala la versión previa antes de instalar, porque cambiar la clave
de firma provoca un conflicto que impide actualizar sin desinstalar.
