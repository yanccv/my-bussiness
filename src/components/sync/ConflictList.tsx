import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSyncStore } from '@/sync/state/syncStore';

export function ConflictList(): React.ReactElement | null {
  const conflicts = useSyncStore((s) => s.conflicts);
  if (conflicts.length === 0) return null;
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Conflictos pendientes</Text>
      {conflicts.map((c) => (
        <View key={c.id} style={styles.item}>
          <Text>{c.entityType}:{c.entityId}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: 16, gap: 8 },
  title: { fontWeight: '600' },
  item: { padding: 8, backgroundColor: '#fef3c7', borderRadius: 6 },
});
