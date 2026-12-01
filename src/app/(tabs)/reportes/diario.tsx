import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAsyncData } from '@/hooks/data';
import { gastosParaReporte, pagosParaReporte, ventasParaReporte } from '@/repositories/reportes';
import { anularVenta, listVentasDelRango, type VentaConDetalle } from '@/repositories/ventas';
import { facturasPagadas, productosDeFacturasCobradas, rangoDiaUtc, resumenDiario, resumenGastos, resumenPagos, type FacturaPagada, type ProductoCobrado, type ResumenDiario, type ResumenGastos, type ResumenPagos } from '@/services/reportes';
import { fechaIsoLocal, hoyIso } from '@/services/promociones';
import { fechaHora12 } from '@/services/fechas';
import { pagadoDeVenta } from '@/services/ventas';

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const ETIQUETA_ESTADO: Record<string, string> = {
  abierta: 'Abierta',
  cerrada: 'Pagada',
  anulada: 'Anulada',
};

interface DatosDia {
  resumen: ResumenDiario;
  gastos: ResumenGastos;
  cobros: ResumenPagos;
  facturas: { delDia: FacturaPagada[]; anteriores: FacturaPagada[] };
  productosCobrados: ProductoCobrado[];
  ventas: VentaConDetalle[];
}

function etiquetaFecha(clave: string): string {
  const [y, m, d] = clave.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${DIAS[date.getDay()]} ${d} de ${MESES[m - 1]} ${y}`;
}

function hora(fechaIso: string): string {
  const d = new Date(fechaIso);
  if (Number.isNaN(d.getTime())) return '';
  const horas24 = d.getHours();
  const min = d.getMinutes().toString().padStart(2, '0');
  const periodo = horas24 >= 12 ? 'PM' : 'AM';
  const horas12 = horas24 % 12 || 12;
  return `${horas12.toString().padStart(2, '0')}:${min} ${periodo}`;
}

function moverDias(clave: string, dias: number): string {
  const [y, m, d] = clave.split('-').map(Number);
  return fechaIsoLocal(new Date(y, m - 1, d + dias));
}

export default function ReporteDiarioScreen() {
  const [fecha, setFecha] = useState(hoyIso);
  const esHoy = fecha === hoyIso();

  const loader = useCallback(async (): Promise<DatosDia> => {
    const { desde, hasta } = rangoDiaUtc(fecha);
    const [paraReporte, gastos, pagos, ventas] = await Promise.all([
      ventasParaReporte(desde, hasta),
      gastosParaReporte(desde, hasta),
      pagosParaReporte(desde, hasta),
      listVentasDelRango(desde, hasta),
    ]);
    return {
      resumen: resumenDiario(paraReporte, fecha),
      gastos: resumenGastos(gastos),
      cobros: resumenPagos(pagos, fecha),
      facturas: facturasPagadas(pagos, fecha),
      productosCobrados: productosDeFacturasCobradas(pagos, fecha),
      ventas,
    };
  }, [fecha]);

  const { data, loading, error, reload } = useAsyncData(loader);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const resumen = data?.resumen;
  const gastos = data?.gastos;
  const cobros = data?.cobros;
  const facturas = data?.facturas;
  const productosCobrados = data?.productosCobrados ?? [];
  const ventas = data?.ventas ?? [];

  const confirmarAnular = (venta: VentaConDetalle) => {
    Alert.alert(
      'Eliminar venta',
      `¿Eliminar la venta de ${venta.clienteNombre} por ${venta.total.toFixed(2)}?\n\nSe anulará: dejará de contar en reportes y morosos, y se devolverá el stock de los productos (el historial se conserva).`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            try {
              await anularVenta(venta.id);
              await reload();
            } catch (e) {
              Alert.alert('Error', e instanceof Error ? e.message : String(e));
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.navegador}>
        <Pressable style={styles.flecha} hitSlop={8} onPress={() => setFecha(moverDias(fecha, -1))}>
          <MaterialCommunityIcons name="chevron-left" size={28} color="#111827" />
        </Pressable>
        <Text style={styles.fecha}>{etiquetaFecha(fecha)}</Text>
        <Pressable style={styles.flecha} hitSlop={8} onPress={() => setFecha(moverDias(fecha, 1))}>
          <MaterialCommunityIcons name="chevron-right" size={28} color="#111827" />
        </Pressable>
      </View>

      {!esHoy && (
        <Pressable style={styles.hoy} onPress={() => setFecha(hoyIso())}>
          <Text style={styles.hoyTexto}>Ir a hoy</Text>
        </Pressable>
      )}

      {loading ? (
        <Text style={styles.mensaje}>Cargando…</Text>
      ) : error ? (
        <Text style={styles.mensajeError}>{error}</Text>
      ) : (
        <FlatList
          data={resumen?.productos ?? []}
          keyExtractor={(item) => item.productoId}
          ListHeaderComponent={
            <View>
              <View style={styles.tarjeta}>
                <View style={styles.totalFila}>
                  <Text style={styles.totalLabel}>Total vendido</Text>
                  <Text style={styles.totalMonto}>{(resumen?.total ?? 0).toFixed(2)}</Text>
                </View>
                <View style={styles.desglose}>
                  <Text style={styles.desgloseTexto}>
                    Contado: {(resumen?.totalContado ?? 0).toFixed(2)}
                  </Text>
                  <Text style={styles.desgloseTexto}>
                    Crédito: {(resumen?.totalCredito ?? 0).toFixed(2)}
                  </Text>
                  <Text style={styles.desgloseTexto}>{resumen?.cantidadVentas ?? 0} ventas</Text>
                </View>

                <View style={styles.gastosBloque}>
                  <View style={styles.gastosFila}>
                    <Text style={styles.totalLabel}>Cobros del día</Text>
                    <Text style={styles.cobrosMonto}>{(cobros?.total ?? 0).toFixed(2)}</Text>
                  </View>
                  <View style={styles.desglose}>
                    <Text style={styles.desgloseTexto}>
                      Ventas de hoy: {(cobros?.delDia ?? 0).toFixed(2)} ({cobros?.cantidadDelDia ?? 0})
                    </Text>
                    <Text style={styles.desgloseTexto}>
                      Ventas anteriores: {(cobros?.anteriores ?? 0).toFixed(2)} ({cobros?.cantidadAnteriores ?? 0})
                    </Text>
                  </View>
                </View>

                <View style={styles.gastosBloque}>
                  <View style={styles.gastosFila}>
                    <Text style={styles.totalLabel}>Gastos del día</Text>
                    <Text style={styles.gastosMonto}>{(gastos?.total ?? 0).toFixed(2)}</Text>
                  </View>
                  <View style={styles.desglose}>
                    <Text style={styles.desgloseTexto}>Productos: {(gastos?.totalProducto ?? 0).toFixed(2)}</Text>
                    <Text style={styles.desgloseTexto}>Materia prima: {(gastos?.totalMateriaPrima ?? 0).toFixed(2)}</Text>
                    <Text style={styles.desgloseTexto}>{gastos?.cantidad ?? 0} gastos</Text>
                  </View>
                </View>
              </View>
              {(resumen?.productos.length ?? 0) > 0 ? (
                <View style={styles.filaEncabezado}>
                  <Text style={[styles.nombre, styles.encabezadoTexto]}>Producto</Text>
                  <Text style={[styles.cantidad, styles.encabezadoTexto]}>Cant.</Text>
                  <View style={styles.montos}>
                    <Text style={[styles.montoContado, styles.encabezadoTexto]}>Contado</Text>
                    <Text style={[styles.montoCredito, styles.encabezadoTexto]}>Crédito</Text>
                  </View>
                </View>
              ) : null}
              {facturas && (facturas.delDia.length > 0 || facturas.anteriores.length > 0) ? (
                <View style={styles.facturasWrap}>
                  <Text style={styles.seccion}>Facturas cobradas hoy</Text>
                  {facturas.delDia.length > 0 ? (
                    <View style={styles.grupoFacturas}>
                      <Text style={styles.grupoTitulo}>Ventas de hoy ({facturas.delDia.length})</Text>
                      {facturas.delDia.map((f, i) => (
                        <FilaFactura key={`hoy-${f.ventaId}-${i}`} factura={f} />
                      ))}
                    </View>
                  ) : null}
                  {facturas.anteriores.length > 0 ? (
                    <View style={styles.grupoFacturas}>
                      <Text style={styles.grupoTitulo}>Ventas anteriores ({facturas.anteriores.length})</Text>
                      {facturas.anteriores.map((f, i) => (
                        <FilaFactura key={`antes-${f.ventaId}-${i}`} factura={f} />
                      ))}
                      {productosCobrados.length > 0 ? (
                        <View style={styles.productosCobrados}>
                          <Text style={styles.grupoTitulo}>Productos de ventas anteriores</Text>
                          {productosCobrados.map((p) => (
                            <View key={p.productoId} style={styles.facturaFila}>
                              <Text style={styles.productoNombre} numberOfLines={1}>
                                {p.nombre}
                              </Text>
                              <Text style={styles.facturaMonto}>
                                {p.cantidad} u. · {p.monto.toFixed(2)}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <Text style={styles.mensaje}>No se registraron ventas este día</Text>
          }
          renderItem={({ item }) => (
            <View style={styles.fila}>
              <Text style={styles.nombre} numberOfLines={1}>
                {item.nombre}
              </Text>
              <Text style={styles.cantidad}>{item.cantidad}</Text>
              <View style={styles.montos}>
                <Text style={styles.montoContado}>{item.contado.toFixed(2)}</Text>
                <Text style={styles.montoCredito}>{item.credito.toFixed(2)}</Text>
              </View>
            </View>
          )}
          ListFooterComponent={
            ventas.length === 0 ? null : (
              <View style={styles.ventasWrap}>
                <Text style={styles.seccion}>Detalle de ventas ({ventas.length})</Text>
                {ventas.map((venta) => (
                  <VentaDia key={venta.id} venta={venta} onAnular={() => confirmarAnular(venta)} />
                ))}
              </View>
            )
          }
        />
      )}
    </View>
  );
}

function FilaFactura({ factura }: { factura: FacturaPagada }) {
  return (
    <View style={styles.facturaFila}>
      <View style={styles.facturaMain}>
        <Text style={styles.facturaCliente} numberOfLines={1}>
          {factura.clienteNombre}
        </Text>
        <Text style={styles.facturaMeta}>
          {fechaHora12(factura.fechaVenta)} · Total {factura.totalVenta.toFixed(2)}
        </Text>
      </View>
      <Text style={styles.facturaMonto}>{factura.monto.toFixed(2)}</Text>
    </View>
  );
}

function VentaDia({ venta, onAnular }: { venta: VentaConDetalle; onAnular: () => void }) {
  const anulada = venta.estado === 'anulada';
  const pagado = pagadoDeVenta(venta);
  return (
    <View style={[styles.venta, anulada && styles.ventaAnulada]}>
      <View style={styles.ventaHeader}>
        <Text style={styles.ventaCliente} numberOfLines={1}>
          {venta.clienteNombre}
        </Text>
        <View style={styles.badges}>
          <Text style={styles.ventaHora}>{hora(venta.fecha_venta)}</Text>
          <Text style={[styles.badge, venta.tipo === 'contado' ? styles.badgeContado : styles.badgeCredito]}>
            {venta.tipo === 'contado' ? 'Contado' : 'Crédito'}
          </Text>
          <Text style={[styles.badge, anulada ? styles.badgeAnulada : styles.badgeEstado]}>
            {ETIQUETA_ESTADO[venta.estado] ?? venta.estado}
          </Text>
        </View>
      </View>

      <View style={styles.lineas}>
        {venta.lineas.map((linea, idx) => (
          <View key={`${venta.id}-${idx}`} style={styles.linea}>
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
          <Text style={styles.ventaTotal}>Total: {venta.total.toFixed(2)}</Text>
          {!anulada && pagado > 0 ? (
            <Text style={styles.ventaPagado}>Pagado: {pagado.toFixed(2)}</Text>
          ) : null}
          {!anulada && (venta.saldo ?? 0) > 0 ? (
            <Text style={styles.ventaDeuda}>Deuda: {venta.saldo.toFixed(2)}</Text>
          ) : null}
        </View>
        {!anulada && (
          <Pressable style={styles.eliminar} onPress={onAnular} hitSlop={6}>
            <MaterialCommunityIcons name="trash-can-outline" size={18} color="#b91c1c" />
            <Text style={styles.eliminarTexto}>Eliminar</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16 },
  navegador: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  flecha: { padding: 4 },
  fecha: { fontSize: 15, fontWeight: '700', textTransform: 'capitalize', flex: 1, textAlign: 'center' },
  hoy: { alignSelf: 'center', paddingVertical: 4, paddingHorizontal: 12, borderRadius: 999, backgroundColor: '#e5e7eb', marginBottom: 8 },
  hoyTexto: { fontSize: 12, fontWeight: '600', color: '#374151' },
  tarjeta: { backgroundColor: '#f9fafb', borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: '#e5e7eb' },
  totalFila: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  totalLabel: { fontSize: 14, color: '#6b7280' },
  totalMonto: { fontSize: 24, fontWeight: '800' },
  desglose: { flexDirection: 'row', gap: 14, marginTop: 8, flexWrap: 'wrap' },
  desgloseTexto: { fontSize: 12, color: '#374151' },
  gastosBloque: { marginTop: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#e5e7eb' },
  gastosFila: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  gastosMonto: { fontSize: 20, fontWeight: '800', color: '#b45309' },
  cobrosMonto: { fontSize: 20, fontWeight: '800', color: '#047857' },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e5e7eb' },
  filaEncabezado: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#d1d5db' },
  encabezadoTexto: { fontSize: 11, fontWeight: '700', color: '#6b7280', textTransform: 'uppercase' },
  nombre: { flex: 1, fontSize: 15, fontWeight: '600' },
  cantidad: { fontSize: 13, color: '#6b7280', minWidth: 32, textAlign: 'right' },
  montos: { flexDirection: 'row', gap: 8 },
  montoContado: { fontSize: 14, fontWeight: '700', minWidth: 60, textAlign: 'right', color: '#047857' },
  montoCredito: { fontSize: 14, fontWeight: '700', minWidth: 60, textAlign: 'right', color: '#b45309' },
  facturasWrap: { marginTop: 16 },
  grupoFacturas: { marginBottom: 10 },
  grupoTitulo: { fontSize: 12, fontWeight: '700', color: '#047857', marginBottom: 4 },
  facturaFila: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e5e7eb' },
  facturaMain: { flex: 1, gap: 2 },
  facturaCliente: { fontSize: 14, fontWeight: '600' },
  facturaMeta: { fontSize: 11, color: '#6b7280' },
  facturaMonto: { fontSize: 14, fontWeight: '700', color: '#047857' },
  productoNombre: { flex: 1, fontSize: 14 },
  productosCobrados: { marginTop: 8, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#e5e7eb' },
  ventasWrap: { marginTop: 16 },
  seccion: { fontSize: 13, fontWeight: '700', color: '#6b7280', textTransform: 'uppercase', marginBottom: 8 },
  venta: { borderWidth: StyleSheet.hairlineWidth, borderColor: '#e5e7eb', borderRadius: 10, padding: 12, marginBottom: 10 },
  ventaAnulada: { opacity: 0.55, backgroundColor: '#f3f4f6' },
  ventaHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 },
  ventaCliente: { flex: 1, fontSize: 14, fontWeight: '700' },
  ventaHora: { fontSize: 12, color: '#6b7280' },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 6 },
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
