import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, Alert } from 'react-native';
import { Stack } from 'expo-router';
import { BotonAgregar } from '@/components/BotonAgregar';
import { AreasClienteModal } from '@/components/AreasClienteModal';
import { FormModal, type FieldConfig } from '@/components/FormModal';
import { useAsyncList, useDatabase } from '@/hooks/data';
import { createCliente, listClientes, softDeleteCliente, updateCliente } from '@/repositories/clientes';
import type { Cliente } from '@/db/schema';

const FIELDS: FieldConfig[] = [
  { key: 'nombre', label: 'Nombre', required: true, placeholder: 'Juan Pérez' },
  { key: 'telefono', label: 'Teléfono', keyboardType: 'phone-pad', placeholder: 'Opcional' },
  { key: 'email', label: 'Email', keyboardType: 'email-address', placeholder: 'Opcional' },
  { key: 'direccion', label: 'Dirección', placeholder: 'Opcional' },
  { key: 'notas', label: 'Notas', placeholder: 'Opcional' },
];

const EMPTY: Record<string, string> = { nombre: '', telefono: '', email: '', direccion: '', notas: '' };

export default function ClientesScreen() {
  const { state } = useDatabase();
  const loader = useCallback(() => listClientes(), []);
  const { data, loading, error, reload } = useAsyncList<Cliente>(loader);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Cliente | null>(null);
  const [values, setValues] = useState<Record<string, string>>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [areasCliente, setAreasCliente] = useState<Cliente | null>(null);

  function openCreate() {
    setEditing(null);
    setValues(EMPTY);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(cliente: Cliente) {
    setEditing(cliente);
    setValues({
      nombre: cliente.nombre,
      telefono: cliente.telefono ?? '',
      email: cliente.email ?? '',
      direccion: cliente.direccion ?? '',
      notas: cliente.notas ?? '',
    });
    setFormError(null);
    setModalOpen(true);
  }

  function onChange(key: string, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function onSubmit() {
    const nombre = (values.nombre ?? '').trim();
    if (!nombre) {
      setFormError('El nombre es obligatorio');
      return;
    }

    setBusy(true);
    setFormError(null);
    try {
      const payload = {
        nombre,
        telefono: values.telefono ?? null,
        email: values.email ?? null,
        direccion: values.direccion ?? null,
        notas: values.notas ?? null,
      };
      if (editing) {
        await updateCliente(editing.id, payload);
      } else {
        await createCliente(payload);
      }
      setModalOpen(false);
      await reload();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete(cliente: Cliente) {
    Alert.alert('Eliminar cliente', `¿Eliminar «${cliente.nombre}»?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          await softDeleteCliente(cliente.id);
          await reload();
        },
      },
    ]);
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: 'Clientes', headerRight: () => <BotonAgregar onPress={openCreate} /> }} />

      {state === 'loading' ? <Text style={styles.message}>Preparando base de datos…</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {state === 'ready' && !loading && data.length === 0 ? (
        <Text style={styles.message}>Aún no hay clientes. Toca el + para crear el primero.</Text>
      ) : null}

      <FlatList
        data={data}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Pressable style={styles.rowMain} onPress={() => openEdit(item)} onLongPress={() => confirmDelete(item)}>
              <Text style={styles.name}>{item.nombre}</Text>
              <Text style={styles.meta}>
                {[item.telefono, item.email].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
              </Text>
            </Pressable>
            <Pressable
              style={styles.areasButton}
              onPress={() => setAreasCliente(item)}
              hitSlop={8}
              accessibilityLabel={`Áreas de ${item.nombre}`}
            >
              <Text style={styles.areasButtonText}>Áreas</Text>
            </Pressable>
          </View>
        )}
        ListFooterComponent={
          data.length > 0 ? (
            <View style={styles.footer}>
              <Text style={styles.footerText}>{data.length} clientes</Text>
              <Text style={styles.hint}>Mantén pulsado para eliminar · toca para editar</Text>
            </View>
          ) : null
        }
      />

      <FormModal
        visible={modalOpen}
        title={editing ? 'Editar cliente' : 'Nuevo cliente'}
        fields={FIELDS}
        values={values}
        submitLabel={editing ? 'Guardar cambios' : 'Agregar'}
        busy={busy}
        error={formError}
        onChange={onChange}
        onSubmit={onSubmit}
        onClose={() => setModalOpen(false)}
      />

      <AreasClienteModal
        visible={areasCliente !== null}
        clienteId={areasCliente?.id ?? null}
        clienteNombre={areasCliente?.nombre ?? ''}
        onClose={() => setAreasCliente(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  rowMain: { flex: 1, gap: 2 },
  areasButton: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  areasButtonText: { fontSize: 12, fontWeight: '700', color: '#374151' },
  name: { fontSize: 16, fontWeight: '600', color: '#111827' },
  meta: { fontSize: 13, color: '#6b7280' },
  message: { padding: 24, textAlign: 'center', color: '#6b7280', fontSize: 14 },
  error: { padding: 16, color: '#b91c1c' },
  footer: { padding: 16, gap: 4 },
  footerText: { fontSize: 13, fontWeight: '600', color: '#374151' },
  hint: { fontSize: 12, color: '#9ca3af' },
});