#!/bin/sh
# Extrae la APK compilada al volumen montado.
#
#   docker run --rm -v "$PWD/artifacts:/work" mybusiness-apk
#
# Con SKIP_COPY=1 solo lista el contenido sin escribir nada.
set -eu

APK=$(ls /out/*.apk 2>/dev/null | head -n 1 || true)

if [ -z "${APK}" ]; then
  echo "ERROR: no se encontro ninguna APK en /out" >&2
  exit 1
fi

echo "APK: ${APK}"
echo "Tamano: $(du -h "${APK}" | cut -f1)"

if [ "${SKIP_COPY:-0}" = "1" ]; then
  exit 0
fi

mkdir -p /work
cp "${APK}" "/work/$(basename "${APK}")"
echo "Copia en: /work/$(basename "${APK}")"

if command -v aapt >/dev/null 2>&1; then
  aapt dump badging "/work/$(basename "${APK}")" 2>/dev/null | head -n 3 || true
fi
