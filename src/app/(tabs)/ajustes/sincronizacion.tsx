import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { getDeviceId } from '@/sync/peers';
import { getDbStatus } from '@/db/client';
import { sincronizarAhora } from '@/sync/service';
import { useSyncStore } from '@/sync/state/syncStore';
import type { TransportId } from '@/sync/transport';
import { ConflictList } from '@/components/sync/ConflictList';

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

  const dbReady = getDbStatus().ready;
  const deviceId = dbReady ? getDeviceId() : '';

  const busy = status === 'connecting' || status === 'syncing';

  async function sincronizar() {
    if (!dbReady) {
      Alert.alert('Sin base de datos', 'La base de datos no está inicializada.');
      return;
    }
    if (transportId === 'lan') {
      if (role === 'client' && !host.trim()) {
        Alert.alert('Falta el destino', 'Ingresá la IP del dispositivo anfitrión.');
        return;
      }
    }
    try {
      await sincronizarAhora({
        transportId,
        transportOptions: transportId === 'lan' ? { host: role === 'host' ? '0.0.0.0' : host.trim(), port: Number(port) || undefined } : undefined,
        role,
      });
    } catch (e) {
      // El error ya quedó en el store (status 'error').
      Alert.alert('Sincronización fallida', e instanceof Error ? e.message : String(e));
    }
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

      {transportId === 'lan' && (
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

          {role === 'client' && (
            <View style={styles.campos}>
              <Text style={styles.label}>IP del anfitrión</Text>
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
  exito: { fontSize: 13, color: '#15803d' },
  error: { fontSize: 13, color: '#b91c1c' },
  pares: { gap: 6 },
  par: { flexDirection: 'row', justifyContent: 'space-between', padding: 10, borderRadius: 10, backgroundColor: '#ffffff', borderWidth: StyleSheet.hairlineWidth, borderColor: '#e5e7eb' },
  parId: { fontWeight: '600', fontSize: 13 },
  parDetalle: { fontSize: 12, color: '#6b7280' },
});