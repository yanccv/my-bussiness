import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { BotonAgregar } from '@/components/BotonAgregar';
import { FormModal, type FieldConfig } from '@/components/FormModal';
import { useAsyncList, useDatabase } from '@/hooks/data';
import { createArea, listAreas, softDeleteArea, updateArea, type AreaConConteo } from '@/repositories/areas';

const FIELDS: FieldConfig[] = [{ key: 'nombre', label: 'Nombre del área', required: true, placeholder: 'Ej. Ruta Norte' }];

export default function AreasScreen() {
  const { state } = useDatabase();
  const loader = useCallback(() => listAreas(), []);
  const { data, loading, error, reload } = useAsyncList<AreaConConteo>(loader);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AreaConConteo | null>(null);
  const [nombre, setNombre] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function openCreate() {
    setEditing(null);
    setNombre('');
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(area: AreaConConteo) {
    setEditing(area);
    setNombre(area.nombre);
    setFormError(null);
    setModalOpen(true);
  }

  async function onSubmit() {
    const limpio = nombre.trim();
    if (!limpio) {
      setFormError('El nombre es obligatorio');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      if (editing) {
        await updateArea(editing.id, { nombre: limpio });
      } else {
        await createArea({ nombre: limpio });
      }
      setModalOpen(false);
      await reload();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete(area: AreaConConteo) {
    Alert.alert(
      'Eliminar área',
      `¿Eliminar "${area.nombre}"?${area.cantidadClientes > 0 ? `\n\n${area.cantidadClientes} cliente(s) quedarán sin esta área.` : ''}`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            await softDeleteArea(area.id);
            await reload();
          },
        },
      ],
    );
  }

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          title: 'Áreas',
          headerRight: () => <BotonAgregar onPress={openCreate} />,
        }}
      />

      {state !== 'ready' ? <Text style={styles.message}>Preparando base de datos…</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {state === 'ready' && !loading && data.length === 0 ? (
        <Text style={styles.message}>Aún no hay áreas. Toca el + para crear la primera.</Text>
      ) : null}

      <FlatList
        data={data}
        keyExtractor={(item) => item.id}
        contentContainerStyle={data.length === 0 ? styles.emptyList : undefined}
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => openEdit(item)} onLongPress={() => confirmDelete(item)}>
            <View style={styles.rowMain}>
              <Text style={styles.nombre}>{item.nombre}</Text>
              <Text style={styles.meta}>
                {item.cantidadClientes} cliente{item.cantidadClientes === 1 ? '' : 's'}
              </Text>
            </View>
          </Pressable>
        )}
        ListFooterComponent={
          data.length > 0 ? (
            <View style={styles.footer}>
              <Text style={styles.hint}>Asigna clientes a un área desde la pestaña Clientes.</Text>
            </View>
          ) : null
        }
      />

      <FormModal
        visible={modalOpen}
        title={editing ? 'Editar área' : 'Nueva área'}
        fields={FIELDS}
        values={{ nombre }}
        submitLabel={editing ? 'Guardar cambios' : 'Agregar'}
        busy={busy}
        error={formError}
        onChange={(key, value) => setNombre(value)}
        onSubmit={onSubmit}
        onClose={() => setModalOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  row: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  rowMain: { gap: 2 },
  nombre: { fontSize: 16, fontWeight: '600', color: '#111827' },
  meta: { fontSize: 13, color: '#6b7280' },
  message: { padding: 24, textAlign: 'center', color: '#6b7280', fontSize: 14 },
  error: { padding: 16, color: '#b91c1c' },
  emptyList: { flexGrow: 1 },
  footer: { padding: 16 },
  hint: { fontSize: 12, color: '#9ca3af' },
});