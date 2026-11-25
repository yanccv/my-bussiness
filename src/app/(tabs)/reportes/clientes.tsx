import { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAsyncData } from '@/hooks/data';
import type { Cliente } from '@/db/schema';
import { listClientes } from '@/repositories/clientes';
import { anularVenta, listVentasDeCliente, type VentaConDetalle } from '@/repositories/ventas';
import { pagadoDeVenta } from '@/services/ventas';

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function formatearFecha(fecha: string | null): string {
  if (!fecha) return '';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return fecha;
  const dia = d.getDate().toString().padStart(2, '0');
  const mes = (d.getMonth() + 1).toString().padStart(2, '0');
  const anio = d.getFullYear();
  const horas24 = d.getHours();
  const min = d.getMinutes().toString().padStart(2, '0');
  const periodo = horas24 >= 12 ? 'PM' : 'AM';
  const horas12 = horas24 % 12 || 12;
  return `${dia}/${mes}/${anio} ${horas12.toString().padStart(2, '0')}:${min} ${periodo}`;
}

const ETIQUETA_ESTADO: Record<string, string> = {
  abierta: 'Abierta',
  cerrada: 'Pagada',
  anulada: 'Anulada',
};

export default function VentasPorClienteScreen() {
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [verAnuladas, setVerAnuladas] = useState(false);

  const clientes = useAsyncData(useCallback(() => listClientes(), []));

  const ventas = useAsyncData(
    useCallback(
      async (): Promise<VentaConDetalle[]> => (cliente ? listVentasDeCliente(cliente.id, 500) : []),
      [cliente],
    ),
  );

  const clientesFiltrados = useMemo(() => {
    const lista = clientes.data ?? [];
    if (!busqueda.trim()) return lista;
    const q = normalizar(busqueda.trim());
    return lista.filter((c) => normalizar(c.nombre).includes(q));
  }, [clientes.data, busqueda]);

  const visibles = useMemo(
    () => (verAnuladas ? ventas.data ?? [] : (ventas.data ?? []).filter((v) => v.estado !== 'anulada')),
    [ventas.data, verAnuladas],
  );

  const totales = useMemo(() => {
    let vendido = 0;
    let pagado = 0;
    let deuda = 0;
    for (const venta of ventas.data ?? []) {
      if (venta.estado === 'anulada') continue;
      const pagadoVenta = pagadoDeVenta(venta);
      vendido += venta.total;
      pagado += pagadoVenta;
      deuda += Math.max(0, venta.total - pagadoVenta);
    }
    return { vendido, pagado, deuda };
  }, [ventas.data]);

  const confirmarAnular = (venta: VentaConDetalle) => {
    Alert.alert(
      'Eliminar venta',
      `¿Eliminar la venta del ${formatearFecha(venta.fecha_venta)} por ${venta.total.toFixed(2)}?\n\nSe anulará: dejará de contar en reportes y morosos, y se devolverá el stock de los productos (el historial se conserva).`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            try {
              await anularVenta(venta.id);
              await ventas.reload();
            } catch (e) {
              Alert.alert('Error', e instanceof Error ? e.message : String(e));
            }
          },
        },
      ],
    );
  };

  if (!cliente) {
    return (
      <View style={styles.container}>
        <TextInput
          style={styles.buscador}
          placeholder="Buscar cliente…"
          value={busqueda}
          onChangeText={setBusqueda}
          autoCorrect={false}
        />
        {clientes.loading ? (
          <Text style={styles.mensaje}>Cargando…</Text>
        ) : clientes.error ? (
          <Text style={styles.mensajeError}>{clientes.error}</Text>
        ) : (
          <FlatList
            data={clientesFiltrados}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={styles.mensaje}>No hay clientes que coincidan</Text>}
            renderItem={({ item }) => (
              <Pressable style={styles.clienteFila} onPress={() => setCliente(item)}>
                <Text style={styles.clienteNombre}>{item.nombre}</Text>
                {item.telefono ? <Text style={styles.clienteTelefono}>{item.telefono}</Text> : null}
                <MaterialCommunityIcons name="chevron-right" size={22} color="#9ca3af" />
              </Pressable>
            )}
          />
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.encabezado}>
        <View style={styles.encabezadoTexto}>
          <Text style={styles.encabezadoNombre}>{cliente.nombre}</Text>
          {cliente.telefono ? <Text style={styles.encabezadoTelefono}>{cliente.telefono}</Text> : null}
        </View>
        <Pressable style={styles.cambiar} onPress={() => setCliente(null)} hitSlop={8}>
          <Text style={styles.cambiarTexto}>Cambiar cliente</Text>
        </Pressable>
      </View>

      <View style={styles.tarjeta}>
        <View style={styles.tarjetaFila}>
          <Text style={styles.tarjetaLabel}>Vendido</Text>
          <Text style={styles.tarjetaValor}>{totales.vendido.toFixed(2)}</Text>
        </View>
        <View style={styles.tarjetaFila}>
          <Text style={styles.tarjetaLabel}>Pagado</Text>
          <Text style={styles.tarjetaValor}>{totales.pagado.toFixed(2)}</Text>
        </View>
        <View style={styles.tarjetaFila}>
          <Text style={styles.tarjetaLabel}>Deuda</Text>
          <Text style={[styles.tarjetaValor, styles.deudaValor]}>{totales.deuda.toFixed(2)}</Text>
        </View>
      </View>

      <View style={styles.anuladasFila}>
        <Text style={styles.anuladasTexto}>Ver anuladas</Text>
        <Switch value={verAnuladas} onValueChange={setVerAnuladas} />
      </View>

      {ventas.loading ? (
        <Text style={styles.mensaje}>Cargando ventas…</Text>
      ) : ventas.error ? (
        <Text style={styles.mensajeError}>{ventas.error}</Text>
      ) : visibles.length === 0 ? (
        <Text style={styles.mensaje}>No hay ventas para este cliente</Text>
      ) : (
        <FlatList
          data={visibles}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => {
            const anulada = item.estado === 'anulada';
            const pagado = pagadoDeVenta(item);
            return (
              <View style={[styles.venta, anulada && styles.ventaAnulada]}>
                <View style={styles.ventaHeader}>
                  <Text style={styles.ventaFecha}>{formatearFecha(item.fecha_venta)}</Text>
                  <View style={styles.badges}>
                    <Text style={[styles.badge, item.tipo === 'contado' ? styles.badgeContado : styles.badgeCredito]}>
                      {item.tipo === 'contado' ? 'Contado' : 'Crédito'}
                    </Text>
                    <Text style={[styles.badge, anulada ? styles.badgeAnulada : styles.badgeEstado]}>
                      {ETIQUETA_ESTADO[item.estado] ?? item.estado}
                    </Text>
                  </View>
                </View>

                <View style={styles.lineas}>
                  {item.lineas.map((linea, idx) => (
                    <View key={`${item.id}-${idx}`} style={styles.linea}>
                      <Text style={styles.lineaCantidad}>{linea.cantidad}</Text>
                      <Text style={styles.lineaNombre} numberOfLines={1}>
                        {linea.productoNombre}
                      </Text>
                      <Text style={styles.lineaSubtotal}>{linea.subtotal.toFixed(2)}</Text>
                    </View>
                  ))}
                </View>

                <View style={styles.ventaFooter}>
                  <View style={styles.ventaMontos}>
                    <Text style={styles.ventaTotal}>Total: {item.total.toFixed(2)}</Text>
                    {!anulada && pagado > 0 ? (
                      <Text style={styles.ventaPagado}>Pagado: {pagado.toFixed(2)}</Text>
                    ) : null}
                    {!anulada && (item.saldo ?? 0) > 0 ? (
                      <Text style={styles.ventaDeuda}>Deuda: {item.saldo.toFixed(2)}</Text>
                    ) : null}
                  </View>
                  {!anulada && (
                    <Pressable style={styles.eliminar} onPress={() => confirmarAnular(item)} hitSlop={6}>
                      <MaterialCommunityIcons name="trash-can-outline" size={18} color="#b91c1c" />
                      <Text style={styles.eliminarTexto}>Eliminar</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16 },
  buscador: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, marginVertical: 8 },
  clienteFila: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e5e7eb' },
  clienteNombre: { flex: 1, fontSize: 16, fontWeight: '600' },
  clienteTelefono: { fontSize: 12, color: '#6b7280', marginRight: 8 },
  encabezado: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, paddingBottom: 8 },
  encabezadoTexto: { flex: 1 },
  encabezadoNombre: { fontSize: 18, fontWeight: '700' },
  encabezadoTelefono: { fontSize: 12, color: '#6b7280' },
  cambiar: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 999, backgroundColor: '#e5e7eb' },
  cambiarTexto: { fontSize: 12, fontWeight: '600', color: '#374151' },
  tarjeta: { backgroundColor: '#f9fafb', borderRadius: 12, padding: 14, marginBottom: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: '#e5e7eb', gap: 6 },
  tarjetaFila: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  tarjetaLabel: { fontSize: 13, color: '#6b7280' },
  tarjetaValor: { fontSize: 16, fontWeight: '700' },
  deudaValor: { color: '#b45309' },
  anuladasFila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4, marginBottom: 4 },
  anuladasTexto: { fontSize: 13, color: '#374151' },
  venta: { borderWidth: StyleSheet.hairlineWidth, borderColor: '#e5e7eb', borderRadius: 10, padding: 12, marginBottom: 10 },
  ventaAnulada: { opacity: 0.55, backgroundColor: '#f3f4f6' },
  ventaHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  ventaFecha: { fontSize: 12, color: '#6b7280' },
  badges: { flexDirection: 'row', gap: 6 },
  badge: { fontSize: 10, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  badgeCredito: { backgroundColor: '#fef3c7', color: '#92400e' },
  badgeContado: { backgroundColor: '#dcfce7', color: '#166534' },
  badgeEstado: { backgroundColor: '#e0e7ff', color: '#3730a3' },
  badgeAnulada: { backgroundColor: '#e5e7eb', color: '#6b7280' },
  lineas: { gap: 4 },
  linea: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lineaCantidad: { fontWeight: '700', minWidth: 28, textAlign: 'right' },
  lineaNombre: { flex: 1 },
  lineaSubtotal: { fontWeight: '600', minWidth: 64, textAlign: 'right' },
  ventaFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 8 },
  ventaMontos: { gap: 2 },
  ventaTotal: { fontSize: 13, fontWeight: '700' },
  ventaPagado: { fontSize: 12, color: '#166534' },
  ventaDeuda: { fontSize: 12, color: '#b45309', fontWeight: '600' },
  eliminar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, paddingHorizontal: 8 },
  eliminarTexto: { fontSize: 13, color: '#b91c1c', fontWeight: '600' },
  mensaje: { textAlign: 'center', padding: 24, color: '#6b7280' },
  mensajeError: { textAlign: 'center', padding: 24, color: '#b91c1c' },
});
