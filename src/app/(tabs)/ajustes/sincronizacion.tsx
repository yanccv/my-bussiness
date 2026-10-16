import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Network from 'expo-network';
import { getDeviceId } from '@/sync/peers';
import { getDbStatus } from '@/db/client';
import { forzarResincronizacion, sincronizarAhora } from '@/sync/service';
import { useSyncStore } from '@/sync/state/syncStore';
import type { TransportId } from '@/sync/transport';
import { ConflictList } from '@/components/sync/ConflictList';
import { QrEsperaModal } from '@/components/sync/QrEsperaModal';
import { EscanearQrModal } from '@/components/sync/EscanearQrModal';
import { crearPayloadQr, parsearPayloadQr } from '@/lib/syncQr';
import {
  iniciarBusquedaCercanos,
  listarEmparejados,
  obtenerInfoBluetooth,
  volverseVisible,
  type BusquedaCercanos,
  type DispositivoCercano,
  type DispositivoEmparejado,
  type InfoBluetooth,
} from '@/sync/transports/bluetoothClassic';

const TRANSPORTES: { id: TransportId; titulo: string; descripcion: string }[] = [
  { id: 'lan', titulo: 'LAN', descripcion: 'Misma red Wi-Fi (TCP)' },
  { id: 'bluetooth-classic', titulo: 'Bluetooth', descripcion: 'Clásico / RFCOMM' },
];

const DEFAULT_PORT = '8779';

export default function SincronizacionScreen() {
  const status = useSyncStore((s) => s.status);
  const lastSyncAt = useSyncStore((s) => s.lastSyncAt);
  const lastError = useSyncStore((s) => s.lastError);
  const peers = useSyncStore((s) => s.peers);

  const [transportId, setTransportId] = useState<TransportId>('lan');
  const [role, setRole] = useState<'host' | 'client'>('host');
  const [host, setHost] = useState('');
  const [port, setPort] = useState(DEFAULT_PORT);
  const [myIp, setMyIp] = useState<string>('');
  const [ipCargando, setIpCargando] = useState(true);
  const [modalQr, setModalQr] = useState(false);
  const [modalEscanear, setModalEscanear] = useState(false);
  const [btDispositivos, setBtDispositivos] = useState<DispositivoEmparejado[]>([]);
  const [btAddress, setBtAddress] = useState('');
  const [btConsultado, setBtConsultado] = useState(false);
  const [btError, setBtError] = useState('');
  const [btCercanos, setBtCercanos] = useState<DispositivoCercano[]>([]);
  const [btBuscando, setBtBuscando] = useState(false);
  const [btInfo, setBtInfo] = useState<InfoBluetooth | null>(null);
  const btBusquedaRef = useRef<BusquedaCercanos | null>(null);
  const networkState = Network.useNetworkState();

  const pedirIp = useCallback(async (): Promise<string> => {
    try {
      const ip = await Network.getIpAddressAsync();
      return ip && ip !== '0.0.0.0' ? ip : '';
    } catch {
      return '';
    }
  }, []);

  useEffect(() => {
    let vivo = true;
    void pedirIp().then((ip) => {
      if (!vivo) return;
      setMyIp(ip);
      setIpCargando(false);
    });
    return () => {
      vivo = false;
    };
  }, [pedirIp]);

  useEffect(() => {
    if (!networkState.isConnected) return;
    let vivo = true;
    void pedirIp().then((ip) => {
      if (vivo) setMyIp(ip);
    });
    return () => {
      vivo = false;
    };
  }, [networkState.isConnected, networkState.type, pedirIp]);

  const cargarBt = useCallback(() => {
    listarEmparejados()
      .then((dispositivos) => {
        setBtDispositivos(dispositivos);
        setBtError('');
        setBtConsultado(true);
      })
      .catch((e) => {
        setBtDispositivos([]);
        setBtError(e instanceof Error ? e.message : String(e));
        setBtConsultado(true);
      });
  }, []);

  useEffect(() => {
    if (transportId !== 'bluetooth-classic' || role !== 'client') return;
    cargarBt();
  }, [transportId, role, cargarBt]);

  const cargarBtInfo = useCallback(() => {
    obtenerInfoBluetooth()
      .then((info) => setBtInfo(info))
      .catch(() => setBtInfo(null));
  }, []);

  useEffect(() => {
    if (transportId !== 'bluetooth-classic' || role !== 'host') return;
    cargarBtInfo();
  }, [transportId, role, cargarBtInfo]);

  async function buscarCercanos() {
    if (btBusquedaRef.current) return;
    setBtCercanos([]);
    setBtError('');
    setBtBuscando(true);
    try {
      const control = await iniciarBusquedaCercanos((d) => {
        setBtCercanos((prev) => (prev.some((x) => x.address === d.address) ? prev : [...prev, d]));
      });
      btBusquedaRef.current = control;
      await control.fin;
    } catch (e) {
      setBtError(e instanceof Error ? e.message : String(e));
    } finally {
      btBusquedaRef.current = null;
      setBtBuscando(false);
    }
  }

  useEffect(() => {
    return () => {
      void btBusquedaRef.current?.detener();
      btBusquedaRef.current = null;
    };
  }, []);

  const dbReady = getDbStatus().ready;
  const deviceId = dbReady ? getDeviceId() : '';

  const busy = status === 'connecting' || status === 'syncing';

  async function sincronizar(destino?: { host: string; port: number }) {
    if (!dbReady) {
      Alert.alert('Sin base de datos', 'La base de datos no está inicializada.');
      return;
    }
    const esHost = role === 'host';
    const esBt = transportId === 'bluetooth-classic';
    const hostFinal = destino?.host ?? host.trim();
    const portFinal = destino?.port ?? (Number(port) || undefined);
    if (transportId === 'lan' && !esHost && !hostFinal) {
      Alert.alert('Falta el destino', 'Ingresá la IP del dispositivo anfitrión o escaneá su código QR.');
      return;
    }
    if (esBt && !esHost && !btAddress) {
      Alert.alert('Falta el destino', 'Elegí un dispositivo de la lista de emparejados o cercanos.');
      return;
    }
    if (transportId === 'lan' && esHost) {
      if (!myIp) {
        Alert.alert('Sin Wi-Fi', 'Conectate a la red Wi-Fi y volvé a intentar.');
        return;
      }
      setModalQr(true);
    }
    if (esBt && esHost) {
      try {
        const segundos = await volverseVisible();
        cargarBtInfo();
        if (segundos <= 0) {
          Alert.alert(
            'Visibilidad no concedida',
            'El teléfono no quedó visible para otros dispositivos. El invitado puede seguir conectándose si ya lo tiene emparejado.',
          );
        }
      } catch (e) {
        Alert.alert(
          'No se pudo activar la visibilidad',
          e instanceof Error ? e.message : String(e),
        );
      }
    }
    try {
      await sincronizarAhora({
        transportId,
        transportOptions: esBt
          ? { address: btAddress }
          : transportId === 'lan'
            ? { host: esHost ? '0.0.0.0' : hostFinal, port: portFinal }
            : undefined,
        role,
      });
    } catch (e) {
      // El error ya quedó en el store (status 'error').
      Alert.alert('Sincronización fallida', e instanceof Error ? e.message : String(e));
    } finally {
      setModalQr(false);
    }
  }

  function alEscanear(texto: string) {
    const payload = parsearPayloadQr(texto);
    if (!payload) {
      Alert.alert('Código no válido', 'No pudimos leer el código del anfitrión. Probá de nuevo o ingresá la IP manualmente.');
      return;
    }
    setModalEscanear(false);
    setHost(payload.h);
    setPort(String(payload.p));
    void sincronizar({ host: payload.h, port: payload.p });
  }

  function resincronizarCompleta() {
    Alert.alert(
      'Forzar resincronización',
      'Se borra el progreso con cada dispositivo y la próxima sincronización reenvía todo (lo ya aplicado no se duplica). ¿Continuar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Continuar',
          style: 'destructive',
          onPress: () => {
            const borrados = forzarResincronizacion();
            Alert.alert('Listo', `Se reiniciaron ${borrados} cursores. Volvé a sincronizar.`);
          },
        },
      ],
    );
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      <Text style={styles.titulo}>Sincronización</Text>
      <Text style={styles.subtitulo}>Dispositivo actual: {deviceId || '—'}</Text>

      <Text style={styles.encabezado}>Transporte</Text>
      <View style={styles.segmentos}>
        {TRANSPORTES.map((t) => {
          const seleccion = transportId === t.id;
          return (
            <Pressable
              key={t.id}
              style={[styles.segmento, seleccion && styles.segmentoActivo]}
              onPress={() => setTransportId(t.id)}
              disabled={busy}
            >
              <Text style={[styles.segmentoTitulo, seleccion && styles.segmentoTituloActivo]}>{t.titulo}</Text>
              <Text style={styles.segmentoDesc}>{t.descripcion}</Text>
            </Pressable>
          );
        })}
      </View>

      {(transportId === 'lan' || transportId === 'bluetooth-classic') && (
        <>
          <Text style={styles.encabezado}>Rol</Text>
          <View style={styles.segmentos}>
            <Pressable style={[styles.segmento, role === 'host' && styles.segmentoActivo]} onPress={() => setRole('host')} disabled={busy}>
              <Text style={[styles.segmentoTitulo, role === 'host' && styles.segmentoTituloActivo]}>Anfitrión</Text>
              <Text style={styles.segmentoDesc}>Esperar conexión entrante</Text>
            </Pressable>
            <Pressable style={[styles.segmento, role === 'client' && styles.segmentoActivo]} onPress={() => setRole('client')} disabled={busy}>
              <Text style={[styles.segmentoTitulo, role === 'client' && styles.segmentoTituloActivo]}>Invitado</Text>
              <Text style={styles.segmentoDesc}>Conectarse a un anfitrión</Text>
            </Pressable>
          </View>
        </>
      )}

      {transportId === 'bluetooth-classic' && (
        <View style={styles.campos}>
          {role === 'client' ? (
            <>
              <Text style={styles.label}>Dispositivo emparejado</Text>
              {btDispositivos.length > 0 ? (
                btDispositivos.map((d) => (
                  <Pressable
                    key={d.address}
                    style={[styles.dispositivo, btAddress === d.address && styles.dispositivoActivo]}
                    onPress={() => setBtAddress(d.address)}
                    disabled={busy}
                  >
                    <Text style={styles.dispositivoNombre}>{d.name}</Text>
                    <Text style={styles.dispositivoDireccion}>{d.address}</Text>
                  </Pressable>
                ))
              ) : (
                <Text style={styles.nota}>
                  {btConsultado
                    ? 'No hay dispositivos emparejados. Emparejá los teléfonos desde Ajustes de Bluetooth.'
                    : 'Buscando dispositivos emparejados…'}
                </Text>
              )}
              <Pressable onPress={cargarBt} disabled={busy}>
                <Text style={styles.enlace}>Actualizar lista</Text>
              </Pressable>

              <Text style={styles.label}>Dispositivos cercanos</Text>
              <Pressable style={styles.botonSecundarioCompacto} onPress={() => void buscarCercanos()} disabled={busy || btBuscando}>
                {btBuscando ? (
                  <View style={styles.botonContenido}>
                    <ActivityIndicator size="small" color="#4338ca" />
                    <Text style={styles.botonSecundarioTexto}>Buscando…</Text>
                  </View>
                ) : (
                  <Text style={styles.botonSecundarioTexto}>Buscar dispositivos cercanos</Text>
                )}
              </Pressable>
              {btBuscando && (
                <Text style={styles.nota}>
                  Poné el otro teléfono en “Sincronizar” (anfitrión) para que se vuelva visible…
                </Text>
              )}
              {btCercanos.length > 0 && (
                <View style={styles.listaCercanos}>
                  {btCercanos.map((d) => (
                    <Pressable
                      key={d.address}
                      style={[styles.dispositivo, btAddress === d.address && styles.dispositivoActivo]}
                      onPress={() => setBtAddress(d.address)}
                      disabled={busy}
                    >
                      <Text style={styles.dispositivoNombre}>{d.name}</Text>
                      <Text style={styles.dispositivoDireccion}>
                        {d.address}
                        {d.bonded ? '' : ' · sin emparejar'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {!btBuscando && btConsultado === false && btCercanos.length === 0 && (
                <Text style={styles.nota}>Tocá “Buscar dispositivos cercanos” para encontrar al anfitrión.</Text>
              )}
              {btError !== '' && <Text style={styles.error}>{btError}</Text>}

              <View style={styles.estadoFila}>
                <View
                  style={[
                    styles.estadoPunto,
                    status === 'error' ? styles.estadoPuntoError : status === 'ok' && !lastError ? styles.estadoPuntoOk : styles.estadoPuntoEspera,
                  ]}
                />
                <Text style={styles.estadoTexto}>
                  {status === 'connecting'
                    ? 'Conectando…'
                    : status === 'error'
                      ? 'Error'
                      : status === 'ok' && !lastError
                        ? 'En línea'
                        : 'Sin conectar'}
                </Text>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.nota}>
                Al tocar “Sincronizar” este teléfono se vuelve visible durante unos minutos para que el invitado lo encuentre. También podés emparejarlos desde Ajustes de Bluetooth.
              </Text>
              <View style={styles.campos}>
                <Text style={styles.label}>Tu Bluetooth</Text>
                {btInfo ? (
                  <View style={styles.infoCaja}>
                    <Text style={styles.dispositivoNombre}>{btInfo.name}</Text>
                    <Text style={styles.dispositivoDireccion}>
                      {btInfo.address || 'MAC oculta por Android'}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.nota}>Obteniendo nombre de Bluetooth…</Text>
                )}
                <Text style={styles.nota}>El invitado verá este nombre al buscarte.</Text>
              </View>
            </>
          )}
        </View>
      )}

      {transportId === 'lan' && (
        <>
          {role === 'client' && (
            <>
              <Pressable style={styles.botonEscanear} onPress={() => setModalEscanear(true)} disabled={busy}>
                <Text style={styles.botonEscanearTexto}>Escanear QR del anfitrión</Text>
              </Pressable>
              <View style={styles.campos}>
                <Text style={styles.label}>IP del anfitrión (alternativa manual)</Text>
                <TextInput
                  style={styles.input}
                  value={host}
                  onChangeText={setHost}
                  placeholder="192.168.1.10"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="numbers-and-punctuation"
                  placeholderTextColor="#9ca3af"
                />
              </View>
            </>
          )}
          {role === 'host' && (
            <View style={styles.campos}>
              <Text style={styles.label}>Tu IP</Text>
              {ipCargando ? (
                <Text style={styles.nota}>Obteniendo IP…</Text>
              ) : myIp ? (
                <>
                  <View style={styles.ipCaja}>
                    <Text style={styles.ipTexto}>{myIp}</Text>
                    <Pressable
                      style={styles.ipBoton}
                      onPress={() => {
                        setIpCargando(true);
                        void pedirIp().then((ip) => {
                          setMyIp(ip);
                          setIpCargando(false);
                        });
                      }}
                      hitSlop={8}
                    >
                      <Text style={styles.ipBotonTexto}>Actualizar</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.nota}>Al tocar “Sincronizar” se muestra un QR para que el invitado lo escanee.</Text>
                </>
              ) : (
                <Text style={styles.nota}>No se pudo obtener la IP. Conectate al Wi-Fi y tocá “Actualizar”.</Text>
              )}
              {networkState.isConnected && networkState.type !== Network.NetworkStateType.WIFI && (
                <Text style={styles.aviso}>No estás conectado por Wi-Fi. La sincronización LAN necesita la misma red Wi-Fi.</Text>
              )}
            </View>
          )}
          <View style={styles.campos}>
            <Text style={styles.label}>Puerto</Text>
            <TextInput
              style={styles.input}
              value={port}
              onChangeText={setPort}
              keyboardType="number-pad"
              placeholder={DEFAULT_PORT}
              placeholderTextColor="#9ca3af"
            />
          </View>
        </>
      )}

      <Pressable style={[styles.boton, (busy || status === 'ok' && !lastError) && styles.botonPrimario]} onPress={() => void sincronizar()} disabled={busy}>
        {busy ? (
          <View style={styles.botonContenido}>
            <ActivityIndicator size="small" color="#ffffff" />
            <Text style={styles.botonTexto}>Sincronizando…</Text>
          </View>
        ) : (
          <Text style={[styles.botonTexto, styles.botonTextoPrimario]}>Sincronizar</Text>
        )}
      </Pressable>

      {status === 'ok' && !lastError && lastSyncAt && (
        <Text style={styles.exito}>Última sincronización: {new Date(lastSyncAt).toLocaleString()}</Text>
      )}
      {lastError && <Text style={styles.error}>{lastError}</Text>}

      <Pressable style={styles.botonSecundario} onPress={resincronizarCompleta} disabled={busy}>
        <Text style={styles.botonSecundarioTexto}>Forzar resincronización completa</Text>
      </Pressable>

      {Object.entries(peers).length > 0 && (
        <View style={styles.pares}>
          <Text style={styles.encabezado}>Pares</Text>
          {Object.entries(peers).map(([id, p]) => (
            <View key={id} style={styles.par}>
              <Text style={styles.parId}>{id || 'desconocido'}</Text>
              <Text style={styles.parDetalle}>hasta seq {p.appliedThrough}</Text>
            </View>
          ))}
        </View>
      )}

      <ConflictList />

      <QrEsperaModal visible={modalQr} valor={crearPayloadQr(myIp, Number(port) || 8779, deviceId)} onClose={() => setModalQr(false)} />
      <EscanearQrModal visible={modalEscanear} onClose={() => setModalEscanear(false)} onLeido={alEscanear} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#f9fafb' },
  container: { padding: 16, gap: 12 },
  titulo: { fontSize: 20, fontWeight: '700' },
  subtitulo: { fontSize: 13, color: '#6b7280' },
  encabezado: { fontSize: 13, fontWeight: '600', color: '#374151', marginTop: 4 },
  segmentos: { flexDirection: 'row', gap: 8 },
  segmento: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d1d5db',
    backgroundColor: '#ffffff',
  },
  segmentoActivo: { backgroundColor: '#eef2ff', borderColor: '#6366f1' },
  segmentoTitulo: { fontSize: 15, fontWeight: '700', color: '#374151' },
  segmentoTituloActivo: { color: '#4338ca' },
  segmentoDesc: { fontSize: 11, color: '#9ca3af', marginTop: 2 },
  campos: { gap: 4, marginTop: 4 },
  label: { fontSize: 13, fontWeight: '600', color: '#374151' },
  nota: { fontSize: 13, color: '#6b7280' },
  ipCaja: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#ffffff',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  ipTexto: { fontSize: 18, fontWeight: '700', color: '#111827' },
  ipBoton: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#eef2ff' },
  ipBotonTexto: { fontSize: 12, fontWeight: '600', color: '#4338ca' },
  aviso: { fontSize: 12, color: '#b45309', marginTop: 2 },
  botonEscanear: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
    backgroundColor: '#4338ca',
  },
  botonEscanearTexto: { fontSize: 15, fontWeight: '700', color: '#ffffff' },
  dispositivo: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#ffffff',
  },
  dispositivoActivo: { backgroundColor: '#eef2ff', borderColor: '#6366f1' },
  dispositivoNombre: { fontSize: 15, fontWeight: '600', color: '#374151' },
  dispositivoDireccion: { fontSize: 12, color: '#9ca3af', marginTop: 2 },
  listaCercanos: { gap: 8, marginTop: 2 },
  infoCaja: {
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d1d5db',
    backgroundColor: '#ffffff',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  botonSecundarioCompacto: {
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#6366f1',
    backgroundColor: '#eef2ff',
  },
  estadoFila: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  estadoPunto: { width: 10, height: 10, borderRadius: 5 },
  estadoPuntoEspera: { backgroundColor: '#9ca3af' },
  estadoPuntoOk: { backgroundColor: '#16a34a' },
  estadoPuntoError: { backgroundColor: '#dc2626' },
  estadoTexto: { fontSize: 13, fontWeight: '600', color: '#374151' },
  enlace: { fontSize: 13, fontWeight: '600', color: '#4338ca', marginTop: 4 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    backgroundColor: '#ffffff',
  },
  boton: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
    backgroundColor: '#111827',
  },
  botonPrimario: { backgroundColor: '#111827' },
  botonContenido: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  botonTexto: { fontSize: 16, fontWeight: '700' },
  botonTextoPrimario: { color: '#ffffff' },
  botonSecundario: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#d1d5db',
    backgroundColor: '#ffffff',
  },
  botonSecundarioTexto: { fontSize: 14, fontWeight: '600', color: '#374151' },
  exito: { fontSize: 13, color: '#15803d' },
  error: { fontSize: 13, color: '#b91c1c' },
  pares: { gap: 6 },
  par: { flexDirection: 'row', justifyContent: 'space-between', padding: 10, borderRadius: 10, backgroundColor: '#ffffff', borderWidth: StyleSheet.hairlineWidth, borderColor: '#e5e7eb' },
  parId: { fontWeight: '600', fontSize: 13 },
  parDetalle: { fontSize: 12, color: '#6b7280' },
});