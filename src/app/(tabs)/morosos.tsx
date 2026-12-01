import { type ReactNode, useCallback, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Linking from 'expo-linking';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAsyncData } from '@/hooks/data';
import { listClientes } from '@/repositories/clientes';
import { saldoCliente, listVentasDeCliente, type VentaConDetalle } from '@/repositories/ventas';
import { registrarPago } from '@/repositories/pagos';
import { productosEnDeuda, textoDeudaCliente, urlCompartirDeuda } from '@/services/morosos';
import {
  paddingInferiorRequerido,
  paddingSuperiorRequerido,
  type SystemBarInsets,
} from '@/services/insets';

interface ClienteConSaldo {
  id: string;
  nombre: string;
  telefono: string | null;
  saldo: number;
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

export default function MorososScreen() {
  const [clienteSeleccionado, setClienteSeleccionado] = useState<ClienteConSaldo | null>(null);
  const [detalle, setDetalle] = useState<VentaConDetalle[]>([]);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [montoPago, setMontoPago] = useState<Record<string, string>>({});
  const [pagando, setPagando] = useState<Record<string, boolean>>({});

  const loader = useCallback(async (): Promise<ClienteConSaldo[]> => {
    const clientes = await listClientes();
    const saldos = await Promise.all(
      clientes.map(async (c) => ({
        id: c.id,
        nombre: c.nombre,
        telefono: c.telefono,
        saldo: await saldoCliente(c.id),
      })),
    );
    return saldos.filter((s) => s.saldo > 1e-9).sort((a, b) => b.saldo - a.saldo);
  }, []);

  const { data, loading, error, reload } = useAsyncData(loader);

  // Refresca saldos al volver a la pestana: una venta a credito creada en Ventas
  // o un cliente nuevo no se reflejan si la pantalla quedo montada.
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const abrirDetalle = async (cliente: ClienteConSaldo) => {
    setClienteSeleccionado(cliente);
    setCargandoDetalle(true);
    setModalAbierto(true);
    try {
      const ventas = await listVentasDeCliente(cliente.id, 100);
      setDetalle(ventas.filter((v) => (v.saldo ?? 0) > 1e-9));
    } finally {
      setCargandoDetalle(false);
    }
  };

  const cerrarDetalle = () => {
    setModalAbierto(false);
    setClienteSeleccionado(null);
    setDetalle([]);
  };

  const registrarPagoDeVenta = async (venta: VentaConDetalle, monto: number) => {
    setPagando((p) => ({ ...p, [venta.id]: true }));
    try {
      await registrarPago({
        ventaId: venta.id,
        clienteId: venta.cliente_id,
        monto,
      });
      setMontoPago((p) => ({ ...p, [venta.id]: '' }));
      if (clienteSeleccionado) {
        const ventas = await listVentasDeCliente(clienteSeleccionado.id, 100);
        setDetalle(ventas.filter((v) => (v.saldo ?? 0) > 1e-9));
      }
      await reload();
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : String(e));
    } finally {
      setPagando((p) => ({ ...p, [venta.id]: false }));
    }
  };

  const handlePagar = async (venta: VentaConDetalle) => {
    const valor = montoPago[venta.id];
    const monto = Number(valor);
    if (!valor || isNaN(monto) || monto <= 0) {
      Alert.alert('Error', 'Ingresa un monto válido mayor a 0');
      return;
    }
    await registrarPagoDeVenta(venta, monto);
  };

  // Un solo toque: abona el saldo exacto de la venta y la deja cerrada.
  const handlePagoCompleto = async (venta: VentaConDetalle) => {
    if (!(venta.saldo > 1e-9)) return;
    await registrarPagoDeVenta(venta, venta.saldo);
  };

  const compartirDeuda = async (medio: 'sms' | 'whatsapp') => {
    if (!clienteSeleccionado) return;
    const texto = textoDeudaCliente(clienteSeleccionado.nombre, detalle);
    if (!texto) {
      Alert.alert('Sin deuda', 'Este cliente no tiene compras pendientes de pago.');
      return;
    }
    try {
      await Linking.openURL(urlCompartirDeuda(medio, texto));
    } catch (e) {
      Alert.alert(
        'No se pudo compartir',
        medio === 'whatsapp'
          ? 'No se pudo abrir WhatsApp.'
          : e instanceof Error
            ? e.message
            : String(e),
      );
    }
  };

  const totalMorosos = (data ?? []).reduce((acc, c) => acc + c.saldo, 0);
  const deudaDetalle = detalle.reduce((acc, v) => acc + (v.saldo ?? 0), 0);
  const productosDeuda = productosEnDeuda(detalle);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.titulo}>Morosos</Text>
        {totalMorosos > 0 && (
          <Text style={styles.total}>Deuda total: {totalMorosos.toFixed(2)}</Text>
        )}
      </View>

      {loading ? (
        <Text style={styles.mensaje}>Cargando...</Text>
      ) : error ? (
        <Text style={styles.mensajeError}>{String(error)}</Text>
      ) : (data ?? []).length === 0 ? (
        <Text style={styles.mensaje}>No hay clientes con deuda pendiente</Text>
      ) : (
        <FlatList
          data={data}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <Pressable style={styles.fila} onPress={() => abrirDetalle(item)}>
              <View style={styles.filaIzquierda}>
                <Text style={styles.nombre}>{item.nombre}</Text>
                {item.telefono && <Text style={styles.telefono}>{item.telefono}</Text>}
              </View>
              <View style={styles.filaDerecha}>
                <Text style={styles.saldo}>{item.saldo.toFixed(2)}</Text>
                <Text style={styles.verDetalle}>Ver detalle</Text>
              </View>
            </Pressable>
          )}
        />
      )}

      <Modal
        visible={modalAbierto}
        animationType="slide"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={cerrarDetalle}
      >
        <SafeAreaProvider>
          <ModalFrame>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderTexto}>
                <Text style={styles.modalTitulo}>{clienteSeleccionado?.nombre}</Text>
                {clienteSeleccionado && (
                  <Text style={styles.modalSaldo}>
                    Deuda total: {(cargandoDetalle ? clienteSeleccionado.saldo : deudaDetalle).toFixed(2)}
                  </Text>
                )}
              </View>
              <Pressable onPress={cerrarDetalle} hitSlop={12}>
                <Text style={styles.cerrar}>Cerrar</Text>
              </Pressable>
            </View>

            {cargandoDetalle ? (
              <Text style={styles.mensaje}>Cargando detalle...</Text>
            ) : detalle.length === 0 ? (
              <Text style={styles.mensaje}>No hay ventas pendientes de pago</Text>
            ) : (
              <FlatList
                data={detalle}
                keyExtractor={(item) => item.id}
                ListHeaderComponent={
                  <View>
                    <View style={styles.compartirFila}>
                      <Pressable
                        style={[styles.compartirBoton, styles.compartirSms]}
                        onPress={() => compartirDeuda('sms')}
                      >
                        <MaterialCommunityIcons name="message-text-outline" size={16} color="#1d4ed8" />
                        <Text style={[styles.compartirTexto, styles.compartirTextoSms]}>SMS</Text>
                      </Pressable>
                      <Pressable
                        style={[styles.compartirBoton, styles.compartirWhatsapp]}
                        onPress={() => compartirDeuda('whatsapp')}
                      >
                        <MaterialCommunityIcons name="whatsapp" size={16} color="#047857" />
                        <Text style={[styles.compartirTexto, styles.compartirTextoWhatsapp]}>WhatsApp</Text>
                      </Pressable>
                    </View>
                    {productosDeuda.length > 0 ? (
                      <View style={styles.productosResumen}>
                        <Text style={styles.productosTitulo}>Productos en deuda</Text>
                        {productosDeuda.map((p) => (
                          <View key={p.productoId} style={styles.productoFila}>
                            <Text style={styles.productoNombre} numberOfLines={1}>
                              {p.nombre}
                            </Text>
                            <Text style={styles.productoCantidad}>
                              {p.cantidad} u. · {p.monto.toFixed(2)}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                }
                renderItem={({ item }) => (
                  <View style={styles.ventaContainer}>
                    <View style={styles.ventaHeader}>
                      <Text style={styles.ventaFecha}>
                        {formatearFecha(item.fecha_venta || item.created_at)}
                      </Text>
                      <View style={styles.ventaMontos}>
                        <Text style={styles.ventaTotal}>Total: {item.total.toFixed(2)}</Text>
                        {item.saldo > 0 && (
                          <Text style={styles.ventaSaldo}>Deuda: {item.saldo.toFixed(2)}</Text>
                        )}
                      </View>
                    </View>
                    <View style={styles.lineasContainer}>
                      {item.lineas.map((linea, idx) => (
                        <View key={`${item.id}-${idx}`} style={styles.linea}>
                          <View style={styles.lineaIzquierda}>
                            <Text style={styles.lineaCantidad}>{linea.cantidad}</Text>
                            <Text style={styles.lineaNombre}>{linea.productoNombre}</Text>
                          </View>
                          <View style={styles.lineaDerecha}>
                            <Text style={styles.lineaPrecioUnit}>
                              {linea.precio_unitario.toFixed(2)}
                            </Text>
                            <Text style={styles.lineaSubtotal}>{linea.subtotal.toFixed(2)}</Text>
                          </View>
                        </View>
                      ))}
                    </View>
                    {item.saldo > 1e-9 && (
                      <View style={styles.pagoContainer}>
                        <TextInput
                          style={styles.pagoInput}
                          placeholder="Monto a abonar/pagar"
                          keyboardType="numeric"
                          value={montoPago[item.id] || ''}
                          onChangeText={(t) =>
                            setMontoPago((p) => ({ ...p, [item.id]: t }))
                          }
                        />
                        <Pressable
                          style={[styles.pagoBoton, (pagando[item.id]) && styles.pagoBotonDeshabilitado]}
                          disabled={pagando[item.id]}
                          onPress={() => handlePagar(item)}
                        >
                          <Text style={styles.pagoBotonTexto}>{pagando[item.id] ? 'Guardando…' : 'Abonar/Pagar'}</Text>
                        </Pressable>
                      </View>
                    )}
                    {item.saldo > 1e-9 && (
                      <Pressable
                        style={[styles.pagoCompletoBoton, pagando[item.id] && styles.pagoBotonDeshabilitado]}
                        disabled={pagando[item.id]}
                        onPress={() => handlePagoCompleto(item)}
                      >
                        <Text style={styles.pagoCompletoTexto}>
                          {pagando[item.id] ? 'Guardando…' : `Pago completo · ${item.saldo.toFixed(2)}`}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                )}
              />
            )}
          </ModalFrame>
        </SafeAreaProvider>
      </Modal>
    </View>
  );
}

function ModalFrame({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();

  const barras: SystemBarInsets = {
    top: insets.top,
    bottom: insets.bottom,
    left: insets.left,
    right: insets.right,
  };

  return (
    <View
      style={[
        styles.modalContainer,
        {
          paddingTop: paddingSuperiorRequerido(barras) + 16,
          paddingBottom: paddingInferiorRequerido(barras) + 16,
        },
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, gap: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  titulo: { fontSize: 20, fontWeight: '700' },
  total: { fontSize: 14, fontWeight: '600', color: '#b45309' },
  mensaje: { textAlign: 'center', padding: 24, color: '#6b7280' },
  mensajeError: { textAlign: 'center', padding: 24, color: '#b91c1c' },
  fila: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  filaIzquierda: { flex: 1 },
  nombre: { fontSize: 16, fontWeight: '600' },
  telefono: { fontSize: 12, color: '#6b7280' },
  filaDerecha: { alignItems: 'flex-end' },
  saldo: { fontSize: 16, fontWeight: '700', color: '#b45309' },
  verDetalle: { fontSize: 12, color: '#2563eb' },
  modalContainer: { flex: 1, paddingHorizontal: 16 },
  compartirFila: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  compartirBoton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 8, borderWidth: 1 },
  compartirSms: { borderColor: '#bfdbfe', backgroundColor: '#eff6ff' },
  compartirWhatsapp: { borderColor: '#a7f3d0', backgroundColor: '#ecfdf5' },
  compartirTexto: { fontSize: 13, fontWeight: '700' },
  compartirTextoSms: { color: '#1d4ed8' },
  compartirTextoWhatsapp: { color: '#047857' },
  productosResumen: { marginBottom: 12, padding: 10, borderRadius: 8, backgroundColor: '#f9fafb', borderWidth: StyleSheet.hairlineWidth, borderColor: '#e5e7eb' },
  productosTitulo: { fontSize: 12, fontWeight: '700', color: '#374151', textTransform: 'uppercase', marginBottom: 6 },
  productoFila: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingVertical: 4 },
  productoNombre: { flex: 1, fontSize: 14, color: '#111827' },
  productoCantidad: { fontSize: 13, fontWeight: '700', color: '#111827' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
  modalHeaderTexto: { flex: 1 },
  modalTitulo: { fontSize: 18, fontWeight: '700' },
  modalDeuda: { fontSize: 14, color: '#b45309', fontWeight: '600', marginTop: 4 },
  cerrar: { fontSize: 14, color: '#2563eb', fontWeight: '600' },
  ventaContainer: { marginBottom: 16, padding: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8 },
  ventaHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  ventaFecha: { fontSize: 12, color: '#6b7280' },
  ventaMontos: { alignItems: 'flex-end' },
  ventaTotal: { fontSize: 12 },
  ventaDeuda: { fontSize: 12, color: '#b45309', fontWeight: '600' },
  lineasContainer: { gap: 4 },
  linea: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  lineaIzquierda: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  lineaCantidad: { fontWeight: '600' },
  lineaNombre: { flex: 1 },
  lineaDerecha: { flexDirection: 'row', gap: 8 },
  lineaPrecioUnit: { color: '#6b7280' },
  lineaSubtotal: { fontWeight: '600' },
  modalSaldo: { fontSize: 12, color: '#b45309', fontWeight: '600' },
  ventaSaldo: { fontSize: 12, color: '#b45309', fontWeight: '600' },
  pagoContainer: { flexDirection: 'row', gap: 8, marginTop: 8 },
  pagoInput: { flex: 1, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14 },
  pagoBoton: { backgroundColor: '#111827', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  pagoCompletoBoton: { marginTop: 8, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: '#047857', backgroundColor: '#ecfdf5', alignItems: 'center' },
  pagoCompletoTexto: { color: '#047857', fontWeight: '700', fontSize: 13 },
  pagoBotonDeshabilitado: { opacity: 0.6 },
  pagoBotonTexto: { color: '#ffffff', fontWeight: '600', fontSize: 13 },
});
