import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useFocusEffect } from 'expo-router';
import { BotonAgregar } from '@/components/BotonAgregar';
import { PerdidaFormModal } from '@/components/PerdidaFormModal';
import { useAsyncList, useDatabase } from '@/hooks/data';
import { listProductos } from '@/repositories/productos';
import { anularPerdida, listPerdidas, registrarPerdida, type PerdidaConLineas } from '@/repositories/perdidas';
import { etiquetaMotivo, resumenPerdida } from '@/services/perdidas';
import type { Producto } from '@/db/schema';

function fechaCorta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const fecha = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  return `${fecha} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function PerdidasScreen() {
  const { state } = useDatabase();
  const perdidasLoader = useCallback(() => listPerdidas(), []);
  const productosLoader = useCallback(() => listProductos(), []);
  const { data: perdidas, loading, reload } = useAsyncList<PerdidaConLineas>(perdidasLoader);
  const { data: productos, reload: reloadProductos } = useAsyncList<Producto>(productosLoader);

  const [modalOpen, setModalOpen] = useState(false);

  async function recargar() {
    await Promise.all([reload(), reloadProductos()]);
  }

  // El tab navigator mantiene esta pantalla montada: al volver hay que releer
  // productos (stock actual) y pérdidas registradas en otro lado.
  useFocusEffect(
    useCallback(() => {
      void reload();
      void reloadProductos();
    }, [reload, reloadProductos]),
  );

  function confirmarAnular(perdida: PerdidaConLineas) {
    const { unidades } = resumenPerdida(
      perdida.lineas.map((l) => ({ productoId: l.producto_id, cantidad: l.cantidad })),
    );
    Alert.alert(
      'Anular pérdida',
      `Se devolverán ${unidades} unidades al stock.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Anular',
          style: 'destructive',
          onPress: async () => {
            try {
              await anularPerdida(perdida.id);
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
      <Stack.Screen options={{ title: 'Pérdidas', headerRight: () => <BotonAgregar onPress={() => setModalOpen(true)} /> }} />

      {productos.length === 0 && !modalOpen ? (
        <View style={styles.aviso}>
          <Text style={styles.avisoTitulo}>No hay productos</Text>
          <Text style={styles.avisoTexto}>Primero registra productos en Maestros → Productos.</Text>
        </View>
      ) : null}

      <FlatList
        data={perdidas}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.lista}
        ListEmptyComponent={
          loading ? null : (
            <Text style={styles.vacio}>
              {productos.length === 0
                ? 'Primero registra productos.'
                : 'Sin pérdidas registradas. Toca el + para la primera.'}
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
              <Text style={styles.filaMotivo}>
                {etiquetaMotivo(item.motivo)}
                {item.propietario ? ` · ${item.propietario}` : ''}
              </Text>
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

      <PerdidaFormModal
        visible={modalOpen}
        productos={productos}
        onGuardar={async (datos) => {
          await registrarPerdida(datos);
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
  filaMotivo: { fontSize: 15, fontWeight: '700', color: '#b91c1c' },
  filaProductos: { fontSize: 14, fontWeight: '600', color: '#111827' },
  filaMeta: { fontSize: 12, color: '#6b7280' },
  aviso: { padding: 16, gap: 4 },
  avisoTitulo: { fontSize: 15, fontWeight: '700', color: '#111827' },
  avisoTexto: { fontSize: 13, color: '#6b7280' },
  vacio: { textAlign: 'center', color: '#6b7280', marginTop: 32, paddingHorizontal: 24 },
  centro: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  error: { color: '#b91c1c', textAlign: 'center' },
});
