#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
IMAGE_TOOLCHAIN="mybusiness-toolchain:latest"
VOLUME_GRADLE="mybusiness-gradle"
ARTIFACTS_DIR="${ARTIFACTS_DIR:-artifacts}"
APP_ABI="${APP_ABI:-arm64-v8a}"
GRADLE_ARCHIVE_BASE_NAME="${GRADLE_ARCHIVE_BASE_NAME:-mybusiness}"
INSTALL=0; DO_CLEAN=0; DO_CLEAN_ALL=0
for arg in "$@"; do
  case "$arg" in
    --install) INSTALL=1;;
    --clean) DO_CLEAN=1;;
    --clean-all) DO_CLEAN_ALL=1;;
    --no-cache) DO_CLEAN=1;;
    -h|--help) sed -n '2,10p' "$0"; exit 0;;
    *) echo "bad: $arg" >&2; exit 2;;
  esac
done
[ "$DO_CLEAN_ALL" = 1 ] && DO_CLEAN=1
docker info >/dev/null 2>&1 || { echo "no docker" >&2; exit 1; }
[ "$INSTALL" = 1 ] && { command -v adb >/dev/null 2>&1 || exit 1; }
mkdir -p "$ARTIFACTS_DIR" .docker-build
if [ "$DO_CLEAN" = 1 ]; then
  docker volume rm "$VOLUME_GRADLE" 2>/dev/null || true
  rm -rf android .docker-build
  [ "$DO_CLEAN_ALL" = 1 ] && rm -rf node_modules
  exit 0
fi
docker image inspect "$IMAGE_TOOLCHAIN" >/dev/null 2>&1 || docker build --target toolchain -t "$IMAGE_TOOLCHAIN" -f Dockerfile .
docker volume create "$VOLUME_GRADLE" >/dev/null 2>&1 || true
HOST_UID=$(id -u)
HOST_GID=$(id -g)
docker run --rm --user root -v "$VOLUME_GRADLE:/opt/gradle-cache" "$IMAGE_TOOLCHAIN" sh -c "
  chown -R $HOST_UID:$HOST_GID /opt/gradle-cache 2>/dev/null || true
  chown -R $HOST_UID:$HOST_GID /opt/android-sdk 2>/dev/null || true
  find /opt/gradle-cache -name '*.lock' -delete 2>/dev/null || true
"
NEEDS_NPM_CI=0
if [ ! -d node_modules ]; then NEEDS_NPM_CI=1; else
  LOCK_SHA=""; [ -f package-lock.json ] && LOCK_SHA=$(sha256sum package-lock.json | awk '{print $1}')
  if [ -f .docker-build/lock.sha ] && [ -n "$LOCK_SHA" ] && [ "$(cat .docker-build/lock.sha)" = "$LOCK_SHA" ]; then NEEDS_NPM_CI=0; else NEEDS_NPM_CI=1; fi
fi
docker run --rm --user "$HOST_UID:$HOST_GID" -e HOME=/tmp -e GRADLE_OPTS="-Xmx4096m" -e CI=1 -e EXPO_NO_TELEMETRY=1 -e EXPO_NO_INTERACTIVE=1 -v "$PWD:/app" -v "$VOLUME_GRADLE:/opt/gradle-cache" -w /app "$IMAGE_TOOLCHAIN" bash -c "
  set -e
  if [ '$NEEDS_NPM_CI' = 1 ]; then npm ci --no-audit --no-fund; if [ -f package-lock.json ]; then sha256sum package-lock.json | awk '{print \$1}' > .docker-build/lock.sha; fi; fi
  npx expo prebuild --platform android --no-install
  cd android && ./gradlew assembleRelease -PreactNativeArchitectures=$APP_ABI -PhermesEnabled=true --no-daemon --stacktrace
"
# El nombre que genera Gradle depende del modulo (app-release.apk), no del
# proyecto, asi que tomamos el primer APK release que exista.
APK_SOURCE=$(ls -1 android/app/build/outputs/apk/release/*.apk 2>/dev/null | head -n1)
[ -n "$APK_SOURCE" ] && [ -f "$APK_SOURCE" ] || { echo "no apk" >&2; exit 1; }
cp "$APK_SOURCE" "$ARTIFACTS_DIR/${GRADLE_ARCHIVE_BASE_NAME}-release.apk"
echo "OK: $ARTIFACTS_DIR/${GRADLE_ARCHIVE_BASE_NAME}-release.apk ($(du -h "$ARTIFACTS_DIR/${GRADLE_ARCHIVE_BASE_NAME}-release.apk" | cut -f1))"
[ "$INSTALL" = 1 ] && { adb uninstall com.anonymous.mybusiness >/dev/null 2>&1 || true; adb install -r "$ARTIFACTS_DIR/${GRADLE_ARCHIVE_BASE_NAME}-release.apk"; }
