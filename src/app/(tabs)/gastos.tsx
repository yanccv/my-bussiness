import { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useFocusEffect } from 'expo-router';
import { BotonAgregar } from '@/components/BotonAgregar';
import { GastoFormModal } from '@/components/GastoFormModal';
import { useAsyncList, useDatabase } from '@/hooks/data';
import { anularGasto, listGastos, registrarCompraProducto, registrarMateriaPrima, type GastoConProducto } from '@/repositories/gastos';
import { listProductos } from '@/repositories/productos';
import { formatearMonto } from '@/services/promociones';
import type { Producto } from '@/db/schema';

function fechaCorta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function descripcion(gasto: GastoConProducto): string {
  if (gasto.tipo === 'materia_prima') {
    if (gasto.lineas.length === 0) return gasto.concepto ?? 'Materia prima';
    return gasto.lineas.map((l) => l.nombre).join(', ');
  }
  const nombre = gasto.productoNombre ?? 'Producto eliminado';
  if (gasto.modo === 'bulto') {
    return `${nombre} · ${gasto.cantidad_bultos ?? 0}×${gasto.unidades_por_bulto ?? 0} = +${gasto.unidades} u.`;
  }
  return `${nombre} · +${gasto.unidades} u.`;
}

export default function GastosScreen() {
  const { state } = useDatabase();
  const gastosLoader = useCallback(() => listGastos(), []);
  const productosLoader = useCallback(() => listProductos(), []);
  const { data: gastos, loading, error, reload } = useAsyncList<GastoConProducto>(gastosLoader);
  const { data: productos, reload: reloadProductos } = useAsyncList<Producto>(productosLoader);

  useFocusEffect(
    useCallback(() => {
      void reload();
      void reloadProductos();
    }, [reload, reloadProductos]),
  );

  const [modalOpen, setModalOpen] = useState(false);

  const total = useMemo(() => gastos.reduce((acc, g) => acc + g.monto, 0), [gastos]);

  async function recargar() {
    await Promise.all([reload(), reloadProductos()]);
  }

  async function guardarProducto(datos: Parameters<typeof registrarCompraProducto>[0]) {
    await registrarCompraProducto(datos);
    await recargar();
  }

  async function guardarMateriaPrima(datos: Parameters<typeof registrarMateriaPrima>[0]) {
    await registrarMateriaPrima(datos);
    await recargar();
  }

  function confirmarAnular(gasto: GastoConProducto) {
    Alert.alert(
      'Anular gasto',
      gasto.tipo === 'producto'
        ? `Se revertirá el gasto y se restarán ${gasto.unidades} unidades del stock.`
        : 'Se anulará el gasto de materia prima.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Anular',
          style: 'destructive',
          onPress: async () => {
            try {
              await anularGasto(gasto.id);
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
      <Stack.Screen options={{ title: 'Gastos', headerRight: () => <BotonAgregar onPress={() => setModalOpen(true)} /> }} />

      <View style={styles.total}>
        <Text style={styles.totalLabel}>Total registrado</Text>
        <Text style={styles.totalMonto}>{formatearMonto(total)}</Text>
      </View>

      {loading ? <Text style={styles.centro}>Cargando…</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <FlatList
        data={gastos}
        keyExtractor={(g) => g.id}
        contentContainerStyle={styles.lista}
        ListEmptyComponent={loading ? null : <Text style={styles.vacio}>Sin gastos registrados.</Text>}
        renderItem={({ item }) => (
          <Pressable
            style={styles.fila}
            onPress={() => confirmarAnular(item)}
            onLongPress={() => confirmarAnular(item)}
          >
            <View style={styles.filaMain}>
              <Text style={styles.filaDescripcion}>{descripcion(item)}</Text>
              <Text style={styles.filaMeta}>
                {item.tipo === 'materia_prima'
                  ? `Materia prima · ${item.lineas.length} producto(s)`
                  : 'Producto'}{' '}
                · {fechaCorta(item.fecha_gasto)}
                {item.notas ? ` · ${item.notas}` : ''}
              </Text>
            </View>
            <Text style={styles.filaMonto}>{formatearMonto(item.monto)}</Text>
          </Pressable>
        )}
      />

      <GastoFormModal
        visible={modalOpen}
        productos={productos}
        onGuardarProducto={guardarProducto}
        onGuardarMateriaPrima={guardarMateriaPrima}
        onClose={() => setModalOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: '#ffffff' },
  total: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#f9fafb',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e7eb',
  },
  totalLabel: { fontSize: 13, fontWeight: '600', color: '#6b7280' },
  totalMonto: { fontSize: 20, fontWeight: '800', color: '#111827' },
  lista: { padding: 12, gap: 8 },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#e5e7eb',
    backgroundColor: '#ffffff',
  },
  filaMain: { flex: 1, gap: 2 },
  filaDescripcion: { fontSize: 15, fontWeight: '600', color: '#111827' },
  filaMeta: { fontSize: 12, color: '#6b7280' },
  filaMonto: { fontSize: 15, fontWeight: '700', color: '#b91c1c' },
  vacio: { textAlign: 'center', color: '#6b7280', marginTop: 32 },
  centro: { textAlign: 'center', marginTop: 24, color: '#6b7280' },
  error: { color: '#b91c1c', textAlign: 'center', marginTop: 16 },
});