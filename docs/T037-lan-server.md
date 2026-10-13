# T037: Elegir servidor TCP/HTTP embebido en RN (Expo 57 / RN 0.86)

## Opción 1: react-native-tcp-socket (v6.4.3, author Rapsssito)
- Soporta cliente TCP + servidor TCP nativo (Android/iOS), con TLS. API Node-like (net.Socket, net.Server). Compatible con RN >= 0.60.
- Requiere configuración nativa (linking / config plugin si usar EAS/dev build con CNG). Expo Go no soporta módulos nativos arbitrarios.
- Documentación limitada sobre Expo explícito, pero funciona con dev builds. No hay plugin oficial @config-plugins muy visible para expo57 reciente; suele usarse con `npx expo prebuild`/config plugins custom.
- Ventaja: TCP puro (framing length-prefixed que ya tenemos) y estable, popular.
- Desventaja: requiere prebuild / dev client si queremos probar rápido.

## Opción 2: react-native-http-server (v0.1.2, Android-only)
- NanoHttpd-based. Muy simple para exponer endpoint HTTP ligero. Sirve archivos o responder a POST (opcional). 
- Android-only, documentación antigua (RN 0.27+). No especifica Expo. Probablemente necesita linking manual (android/settings.gradle, MainApplication). Mantenimiento limitado.
- Para sync P2P entre dos apps, HTTP puede funcionar (host escucha, cliente hace POST frames), pero overhead HTTP + body JSON ya tenemos frame binario.
- Desventaja: Android-only confirmado, poco activo, menos flexible para streaming binario.

## Opción 3: nodejs-mobile-react-native (NDK Node.js embebido)
- Muy pesado (bundle Node.js completo) e integración compleja con Expo. Probablemente no necesario para TCP simple. Overkill.

## Recomendación para este proyecto (Android-only, Expo 57)
Usar **react-native-tcp-socket** (Opción 1) porque:
- Soporta servidor TCP + cliente TCP (ideal para host/cliente LAN/hotspot).
- Binario length-prefixed encaja directamente (sin HTTP framing).
- Mejor soporte y activo.
- Compatible con RN 0.86 (peer >=0.60).
- Para dev build con CNG, añadir config plugin si necesario o configurar en android/ vía prebuild (no editamos ios/android a mano salvo config plugins).

## Acción propuesta
1. Añadir `react-native-tcp-socket` con `npx expo install react-native-tcp-socket`? (o `npm i`). Verificar SDK compatibility: Expo 57 usa RN 0.86 → debería ser compatible (peer >=0.60). Usar `npx expo install` si hay versión optimizada, si no `npm i react-native-tcp-socket@6.4.3`.
2. Crear `src/sync/transports/lan.ts` implementando `SyncTransport` sobre TCP (host escucha en puerto fijo, cliente conecta). Usar framing existente (`encodeMessage`/`FrameDecoder`).
3. Añadir permisos si necesario (ACCESS_WIFI_STATE, INTERNET, ACCESS_FINE_LOCATION en algunos casos para hotspot/Wi-Fi; para LAN local suele INTERNET no requerido pero Net perms). Documentar en app.json si aplica.
4. Test end-to-end con MemoryTransport ya hecho; LAN requiere 2 dispositivos reales.

Decisión: **elegir react-native-tcp-socket** para transport-lan.
