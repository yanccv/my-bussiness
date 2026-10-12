import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useFocusEffect } from 'expo-router';
import { BotonAgregar } from '@/components/BotonAgregar';
import { ReposicionFormModal } from '@/components/ReposicionFormModal';
import { useAsyncList, useDatabase } from '@/hooks/data';
import { listProductos } from '@/repositories/productos';
import { anularReposicion, listReposiciones, registrarReposicion, type ReposicionConLineas } from '@/repositories/reposiciones';
import { resumenReposicion } from '@/services/reposiciones';
import type { Producto } from '@/db/schema';

function fechaCorta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const fecha = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  return `${fecha} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function ReposicionScreen() {
  const { state } = useDatabase();
  const reposLoader = useCallback(() => listReposiciones(), []);
  const productosLoader = useCallback(async (): Promise<Producto[]> => (await listProductos()).filter((p) => p.fabricado), []);
  const { data: reposiciones, loading, reload } = useAsyncList<ReposicionConLineas>(reposLoader);
  const { data: fabricados, reload: reloadFabricados } = useAsyncList<Producto>(productosLoader);

  const [modalOpen, setModalOpen] = useState(false);

  async function recargar() {
    await Promise.all([reload(), reloadFabricados()]);
  }

  // El tab navigator mantiene esta pantalla montada: sin esto, un producto marcado
  // como fabricado en Maestros no aparece al volver, ni el stock refleja cambios.
  useFocusEffect(
    useCallback(() => {
      void reload();
      void reloadFabricados();
    }, [reload, reloadFabricados]),
  );

  function confirmarAnular(reposicion: ReposicionConLineas) {
    const { unidades } = resumenReposicion(
      reposicion.lineas.map((l) => ({ productoId: l.producto_id, cantidad: l.cantidad })),
    );
    Alert.alert(
      'Anular reposición',
      `Se revertirá la reposición y se restarán ${unidades} unidades del stock.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Anular',
          style: 'destructive',
          onPress: async () => {
            try {
              await anularReposicion(reposicion.id);
              await recargar();
            } catch (e) {
              Alert.alert('Error', e instanceof Error ? e.message : String(e));
            }
          },
        },
      ],
    );
  }

  if (state === 'error') {
    return (
      <View style={styles.centro}>
        <Text style={styles.error}>No se pudo abrir la base de datos.</Text>
      </View>
    );
  }

  return (
    <View style={styles.pantalla}>
      <Stack.Screen options={{ title: 'Reposición de inventario', headerRight: () => <BotonAgregar onPress={() => setModalOpen(true)} /> }} />

      {fabricados.length === 0 && !modalOpen ? (
        <View style={styles.avisoFabricados}>
          <Text style={styles.avisoTitulo}>No hay productos fabricados</Text>
          <Text style={styles.avisoTexto}>
            Marca tus productos como «fabricado» en Maestros → Productos para poder reponerlos aquí.
          </Text>
        </View>
      ) : null}

      <FlatList
        data={reposiciones}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.lista}
        ListEmptyComponent={
          loading ? null : (
            <Text style={styles.vacio}>
              {fabricados.length === 0
                ? 'Primero marca productos como fabricados.'
                : 'Sin reposiciones registradas. Toca el + para la primera.'}
            </Text>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.fila}
            onPress={() => confirmarAnular(item)}
            onLongPress={() => confirmarAnular(item)}
          >
            <View style={styles.filaMain}>
              <Text style={styles.filaProductos}>
                {item.lineas.length > 0
                  ? item.lineas.map((l) => `${l.productoNombre} ${l.cantidad}`).join(', ')
                  : 'Producto eliminado'}
              </Text>
              <Text style={styles.filaMeta}>
                {fechaCorta(item.fecha)}
                {item.notas ? ` · ${item.notas}` : ''}
              </Text>
            </View>
          </Pressable>
        )}
      />

      <ReposicionFormModal
        visible={modalOpen}
        productos={fabricados}
        onGuardar={async (datos) => {
          await registrarReposicion(datos);
          await recargar();
        }}
        onClose={() => setModalOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: '#ffffff' },
  lista: { padding: 12, gap: 8 },
  fila: {
    padding: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#e5e7eb',
    backgroundColor: '#ffffff',
  },
  filaMain: { flex: 1, gap: 2 },
  filaProductos: { fontSize: 15, fontWeight: '600', color: '#111827' },
  filaMeta: { fontSize: 12, color: '#6b7280' },
  avisoFabricados: { padding: 16, gap: 4 },
  avisoTitulo: { fontSize: 15, fontWeight: '700', color: '#111827' },
  avisoTexto: { fontSize: 13, color: '#6b7280' },
  vacio: { textAlign: 'center', color: '#6b7280', marginTop: 32, paddingHorizontal: 24 },
  centro: { textAlign: 'center', marginTop: 24, color: '#6b7280' },
  error: { color: '#b91c1c', textAlign: 'center', marginTop: 16 },
});