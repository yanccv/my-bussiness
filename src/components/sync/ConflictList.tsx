import React from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSyncStore } from '@/sync/state/syncStore';
import { resolverConflicto } from '@/sync/service';

export function ConflictList(): React.ReactElement | null {
  const conflicts = useSyncStore((s) => s.conflicts);
  if (conflicts.length === 0) return null;

  function resolver(id: string, eleccion: 'local' | 'remote') {
    Alert.alert(
      'Resolver conflicto',
      eleccion === 'local'
        ? 'Se conserva el cambio de este dispositivo y se descarta el cambio recibido.'
        : 'Se aplica el cambio recibido del otro dispositivo en esta base.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: eleccion === 'local' ? 'Conservar local' : 'Aplicar remoto',
          onPress: () => resolverConflicto(id, eleccion),
        },
      ],
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Conflictos pendientes</Text>
      <Text style={styles.subtitle}>Cambios simultáneos en el mismo registro. Elegí cuál conservar.</Text>
      {conflicts.map((c) => (
        <View key={c.id} style={styles.item}>
          <Text style={styles.itemTitulo}>{c.entityType}</Text>
          <Text style={styles.itemId}>{c.entityId}</Text>
          {c.reason && <Text style={styles.itemRazon}>{c.reason}</Text>}
          <View style={styles.acciones}>
            <Pressable style={[styles.boton, styles.botonLocal]} onPress={() => resolver(c.id, 'local')}>
              <Text style={styles.botonTexto}>Conservar local</Text>
            </Pressable>
            <Pressable style={[styles.boton, styles.botonRemoto]} onPress={() => resolver(c.id, 'remote')}>
              <Text style={styles.botonTexto}>Usar remoto</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: 16, gap: 8 },
  title: { fontWeight: '600', fontSize: 14 },
  subtitle: { fontSize: 12, color: '#6b7280' },
  item: { padding: 12, backgroundColor: '#fef3c7', borderRadius: 10, gap: 4 },
  itemTitulo: { fontSize: 14, fontWeight: '700' },
  itemId: { fontSize: 12, color: '#6b7280' },
  itemRazon: { fontSize: 11, color: '#92400e' },
  acciones: { flexDirection: 'row', gap: 8, marginTop: 6 },
  boton: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  botonLocal: { backgroundColor: '#111827' },
  botonRemoto: { backgroundColor: '#6366f1' },
  botonTexto: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
});