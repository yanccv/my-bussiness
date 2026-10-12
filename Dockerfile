# syntax=docker/dockerfile:1
#
# Imagen reproducible para compilar la APK de Android (Expo SDK 57 / RN 0.86).
#
# Las versiones NO son suposiciones: están tomadas de las fuentes del proyecto.
#   - Node >= 22.13.x  -> Expo SDK 57 (docs.expo.dev/versions/v57.0.0/)
#   - compileSdk/targetSdk 36, minSdk 24, buildTools 36.0.0, NDK 27.1.12297006
#     -> node_modules/react-native/gradle/libs.versions.toml
#   - Node 22.23.3      -> ultima v22; SDK 57 exige >= 22.13.x
#                         SHA256 verificado contra SHASUMS256.txt de nodejs.org
#   - compileSdk/targetSdk 36, minSdk 24, buildTools 36.0.0, NDK 27.1.12297006
#     -> node_modules/react-native/gradle/libs.versions.toml
#   - Gradle 9.3.1     -> android/gradle/wrapper/gradle-wrapper.properties
#   - cmdline-tools 20.0 -> build 14742923 (verificado: descarga y Pkg.Revision=20.0)
#   - JDK 21 (Temurin)  -> Debian bookworm solo ofrece JDK 17, insuficiente aquí
#
# Uso:
#   docker build -t mybusiness-apk .
#   docker run --rm -v "$PWD/artifacts:/out" mybusiness-apk
#
# o simplemente:  npm run apk

# ---------------------------------------------------------------------------
# Stage 1: toolchain (se cachea; solo se rehace si cambian los ARGs)
# ---------------------------------------------------------------------------
FROM eclipse-temurin:21-jdk-noble AS toolchain

# cmdline-tools;20.0 == commandlinetools-linux-14742923_latest.zip
ARG CMDLINE_TOOLS_BUILD=14742923
ARG ANDROID_PLATFORM=36
ARG ANDROID_BUILD_TOOLS=36.0.0
ARG ANDROID_NDK=27.1.12297006
ARG ANDROID_CMAKE=3.22.1
ARG NODE_VERSION=v22.23.3
ARG NODE_SHA256=df450af89261115ef9f9e3830c3eeb2cc9213b63c720b1af623cb5dcbe2e02de

ENV DEBIAN_FRONTEND=noninteractive \
    ANDROID_HOME=/opt/android-sdk \
    ANDROID_SDK_ROOT=/opt/android-sdk \
    GRADLE_USER_HOME=/opt/gradle-cache \
    PATH=/opt/node/bin:/opt/android-sdk/cmdline-tools/latest/bin:/opt/android-sdk/platform-tools:$PATH

RUN apt-get update && apt-get install -y --no-install-recommends \
      xz-utils unzip zip curl ca-certificates git python3 file \
    && rm -rf /var/lib/apt/lists/*

# Node desde el tarball oficial, con checksum: npm/bun no pueden correr sobre
# el JDK-only de Temurin y bookworm no tiene openjdk-21.
RUN curl -fsSL -o /tmp/node.tar.xz \
      "https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-x64.tar.xz" \
    && echo "${NODE_SHA256}  /tmp/node.tar.xz" | sha256sum -c - \
    && mkdir -p /opt/node \
    && tar -xJf /tmp/node.tar.xz -C /opt/node --strip-components=1 \
    && rm /tmp/node.tar.xz \
    && node --version && npm --version

# Command line tools. El zip trae cmdline-tools/, hay que renombrarlo a latest/
RUN curl -fsSL -o /tmp/cmdline-tools.zip \
      "https://dl.google.com/android/repository/commandlinetools-linux-${CMDLINE_TOOLS_BUILD}_latest.zip" \
    && unzip -q /tmp/cmdline-tools.zip -d /tmp/cmdline-tools-extract \
    && mkdir -p "${ANDROID_HOME}/cmdline-tools" \
    && mv /tmp/cmdline-tools-extract/cmdline-tools "${ANDROID_HOME}/cmdline-tools/latest" \
    && rm -rf /tmp/cmdline-tools.zip /tmp/cmdline-tools-extract \
    && test -x "${ANDROID_HOME}/cmdline-tools/latest/bin/sdkmanager"

# NDK/CMake son obligatorios: expo-modules-core compila C++ por ABI.
RUN mkdir -p "${ANDROID_HOME}/licenses" \
    && yes | sdkmanager --sdk_root="${ANDROID_HOME}" --licenses > /dev/null 2>&1 || true

RUN sdkmanager --sdk_root="${ANDROID_HOME}" \
      "platform-tools" \
      "platforms;android-${ANDROID_PLATFORM}" \
      "build-tools;${ANDROID_BUILD_TOOLS}" \
      "build-tools;35.0.0" \
      "ndk;${ANDROID_NDK}" \
      "cmake;${ANDROID_CMAKE}"

# Algunos modulos de libreria no fijan buildToolsVersion y AGP usa su default
# (35.0.0). Dejamos el SDK escribible para que sdkmanager pueda resolver
# cualquier version que Gradle pida en tiempo de build sin fallar por permisos.
RUN chmod -R a+rwX "${ANDROID_HOME}"

# ---------------------------------------------------------------------------
# Stage 2: build de la app
# ---------------------------------------------------------------------------
FROM toolchain AS build

# Solo arm64-v8a: el objetivo es un teléfono personal. Compilar las 4 ABIs
# multiplica el tiempo de build por ~4 sin ningún beneficio aquí.
ARG APP_ABI=arm64-v8a
ARG GRADLE_ARCHIVE_BASE_NAME=mybusiness

ENV CI=1 \
    EXPO_NO_TELEMETRY=1 \
    EXPO_NO_INTERACTIVE=1

WORKDIR /app

# Capa de dependencias cacheable
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

# android/ está en .gitignore (Continuous Native Generation): se genera aquí.
# Efecto secundario importante: prebuild escribe gradle.properties desde app.json,
# lo que elimina el `hermesEnabled=false` manual que provocaba el crash
# "couldn't find DSO to load: libhermestooling.so". app.json no define jsEngine,
# por lo que queda Hermes, que es el default soportado.
RUN npx expo prebuild --platform android --no-install

WORKDIR /app/android

# -PhermesEnabled=true: explícito aunque prebuild ya lo deje en el default.
# El APK release se firma con el debug keystore que ya declara
# android/app/build.gradle, así que es instalable sin generar secretos.
#
# El cache de Gradle vive en GRADLE_USER_HOME, que el ENV de la stage
# toolchain fija en /opt/gradle-cache. Eso es lo que evita re-descargar
# dependencias en cada build. Ojo: /opt/gradle-cache es una CAPA de la imagen,
# no un mount, asi que un cambio de codigo la invalida y el cache se pierde.
# Ver la nota de "tiempo de build" mas abajo.
RUN chmod +x gradlew \
    && ./gradlew assembleRelease \
        -PreactNativeArchitectures="${APP_ABI}" \
        -PhermesEnabled=true \
        --no-daemon \
        --stacktrace

RUN mkdir -p /out \
    && cp app/build/outputs/apk/release/*.apk "/out/${GRADLE_ARCHIVE_BASE_NAME}-release.apk"

# ---------------------------------------------------------------------------
# Stage 3: imagen final, solo el artefacto
# ---------------------------------------------------------------------------
FROM debian:bookworm-slim AS artifact

COPY --from=build /out/ /out/
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

WORKDIR /work
VOLUME ["/work"]
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
