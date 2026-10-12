import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAsyncData } from '@/hooks/data';
import { gastosParaReporte, pagosParaReporte, ventasParaReporte } from '@/repositories/reportes';
import { rangoMesUtc, resumenGastos, resumenMensual, resumenPagos, type ResumenGastos, type ResumenMensual, type ResumenPagos } from '@/services/reportes';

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

const ROW_H = 40;
const NAME_W = 118;
const DAY_W = 46;
const TOTAL_W = 64;

function moverMes(anio: number, mes: number, delta: number): { anio: number; mes: number } {
  const d = new Date(anio, mes - 1 + delta, 1);
  return { anio: d.getFullYear(), mes: d.getMonth() + 1 };
}

export default function ReporteMensualScreen() {
  const ahora = new Date();
  const [periodo, setPeriodo] = useState({ anio: ahora.getFullYear(), mes: ahora.getMonth() + 1 });
  const esMesActual = periodo.anio === ahora.getFullYear() && periodo.mes === ahora.getMonth() + 1;

  const loader = useCallback(async (): Promise<ResumenMensual & { gastos: ResumenGastos; cobros: ResumenPagos }> => {
    const { desde, hasta } = rangoMesUtc(periodo.anio, periodo.mes);
    const [ventas, gastos, pagos] = await Promise.all([
      ventasParaReporte(desde, hasta),
      gastosParaReporte(desde, hasta),
      pagosParaReporte(desde, hasta),
    ]);
    return {
      ...resumenMensual(ventas, periodo.anio, periodo.mes),
      gastos: resumenGastos(gastos),
      cobros: resumenPagos(pagos),
    };
  }, [periodo.anio, periodo.mes]);

  const { data, loading, error, reload } = useAsyncData(loader);
  const dias = Array.from({ length: data?.diasEnMes ?? 0 }, (_, i) => i + 1);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  return (
    <View style={styles.container}>
      <View style={styles.navegador}>
        <Pressable style={styles.flecha} hitSlop={8} onPress={() => setPeriodo(moverMes(periodo.anio, periodo.mes, -1))}>
          <MaterialCommunityIcons name="chevron-left" size={28} color="#111827" />
        </Pressable>
        <Text style={styles.fecha}>
          {MESES[periodo.mes - 1]} {periodo.anio}
        </Text>
        <Pressable style={styles.flecha} hitSlop={8} onPress={() => setPeriodo(moverMes(periodo.anio, periodo.mes, 1))}>
          <MaterialCommunityIcons name="chevron-right" size={28} color="#111827" />
        </Pressable>
      </View>

      {!esMesActual && (
        <Pressable
          style={styles.hoy}
          onPress={() => setPeriodo({ anio: ahora.getFullYear(), mes: ahora.getMonth() + 1 })}
        >
          <Text style={styles.hoyTexto}>Este mes</Text>
        </Pressable>
      )}

      <View style={styles.tarjeta}>
        <View style={styles.totalFila}>
          <Text style={styles.totalLabel}>Total vendido</Text>
          <Text style={styles.totalMonto}>{(data?.total ?? 0).toFixed(2)}</Text>
        </View>
        <View style={styles.desglose}>
          <Text style={styles.desgloseTexto}>Contado: {(data?.totalContado ?? 0).toFixed(2)}</Text>
          <Text style={styles.desgloseTexto}>Crédito: {(data?.totalCredito ?? 0).toFixed(2)}</Text>
          <Text style={styles.desgloseTexto}>{data?.cantidadVentas ?? 0} ventas</Text>
        </View>

        <View style={styles.gastosBloque}>
          <View style={styles.gastosFila}>
            <Text style={styles.totalLabel}>Cobros del mes</Text>
            <Text style={styles.cobrosMonto}>{(data?.cobros.total ?? 0).toFixed(2)}</Text>
          </View>
          <View style={styles.desglose}>
            <Text style={styles.desgloseTexto}>Pagos recibidos de crédito</Text>
            <Text style={styles.desgloseTexto}>{data?.cobros.cantidad ?? 0} pago(s)</Text>
          </View>
        </View>

        <View style={styles.gastosBloque}>
          <View style={styles.gastosFila}>
            <Text style={styles.totalLabel}>Gastos del mes</Text>
            <Text style={styles.gastosMonto}>{(data?.gastos.total ?? 0).toFixed(2)}</Text>
          </View>
          <View style={styles.desglose}>
            <Text style={styles.desgloseTexto}>Productos: {(data?.gastos.totalProducto ?? 0).toFixed(2)}</Text>
            <Text style={styles.desgloseTexto}>Materia prima: {(data?.gastos.totalMateriaPrima ?? 0).toFixed(2)}</Text>
            <Text style={styles.desgloseTexto}>{data?.gastos.cantidad ?? 0} gastos</Text>
          </View>
        </View>
      </View>

      {loading ? (
        <Text style={styles.mensaje}>Cargando…</Text>
      ) : error ? (
        <Text style={styles.mensajeError}>{error}</Text>
      ) : (data?.productos.length ?? 0) === 0 ? (
        <Text style={styles.mensaje}>No se registraron ventas este mes</Text>
      ) : (
        <View style={styles.matrizMarco}>
          <ScrollView>
            <View style={styles.matrizFila}>
              <View>
                <View style={[styles.celdaHeader, styles.colNombre]}>
                  <Text style={styles.headerTxt}>Producto</Text>
                </View>
                {data?.productos.map((p) => (
                  <View key={p.productoId} style={[styles.celdaNombre, styles.colNombre]}>
                    <Text style={styles.nombreTxt} numberOfLines={1}>
                      {p.nombre}
                    </Text>
                  </View>
                ))}
                <View style={[styles.celdaHeader, styles.colNombre]}>
                  <Text style={styles.headerTxt}>Total mes</Text>
                </View>
              </View>

              <ScrollView horizontal>
                <View>
                  <View style={styles.filaDias}>
                    {dias.map((d) => (
                      <View key={d} style={[styles.celdaHeader, styles.colDia]}>
                        <Text style={styles.headerTxt}>{d}</Text>
                      </View>
                    ))}
                    <View style={[styles.celdaHeader, styles.colTotal]}>
                      <Text style={styles.headerTxt}>Total</Text>
                    </View>
                  </View>

                  {data?.productos.map((p) => (
                    <View key={p.productoId} style={styles.filaDias}>
                      {dias.map((d) => {
                        const celda = p.porDia[d];
                        return (
                          <View key={d} style={[styles.celda, styles.colDia]}>
                            {celda ? (
                              <>
                                <Text style={styles.celdaCantidad}>{celda.cantidad}</Text>
                                <Text style={styles.celdaMonto}>{celda.monto.toFixed(2)}</Text>
                              </>
                            ) : (
                              <Text style={styles.celdaVacia}>·</Text>
                            )}
                          </View>
                        );
                      })}
                      <View style={[styles.celdaTotal, styles.colTotal]}>
                        <Text style={styles.celdaCantidad}>{p.cantidad}</Text>
                        <Text style={styles.celdaMontoFuerte}>{p.monto.toFixed(2)}</Text>
                      </View>
                    </View>
                  ))}

                  <View style={styles.filaDias}>
                    {dias.map((d) => {
                      const total = data?.totalesPorDia[d];
                      return (
                        <View key={d} style={[styles.celdaTotales, styles.colDia]}>
                          {total && total.monto > 0 ? (
                            <>
                              <Text style={styles.celdaCantidadTotal}>{total.cantidad}</Text>
                              <Text style={styles.celdaMontoFuerte}>{total.monto.toFixed(2)}</Text>
                            </>
                          ) : (
                            <Text style={styles.celdaVacia}>·</Text>
                          )}
                        </View>
                      );
                    })}
                    <View style={[styles.celdaTotales, styles.colTotal]}>
                      <Text style={styles.celdaCantidadTotal}>{data?.total.toFixed(2)}</Text>
                    </View>
                  </View>
                </View>
              </ScrollView>
            </View>
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 12 },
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
  matrizMarco: { flex: 1, borderWidth: StyleSheet.hairlineWidth, borderColor: '#e5e7eb', borderRadius: 8, overflow: 'hidden' },
  matrizFila: { flexDirection: 'row' },
  filaDias: { flexDirection: 'row' },
  celdaHeader: { height: ROW_H, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f3f4f6', borderRightWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#e5e7eb' },
  headerTxt: { fontSize: 11, fontWeight: '700', color: '#374151' },
  celdaNombre: { height: ROW_H, justifyContent: 'center', paddingHorizontal: 8, borderRightWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#e5e7eb' },
  nombreTxt: { fontSize: 12, fontWeight: '600' },
  celda: { height: ROW_H, alignItems: 'center', justifyContent: 'center', borderRightWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#f3f4f6' },
  celdaTotal: { height: ROW_H, alignItems: 'center', justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#e5e7eb', backgroundColor: '#fafafa' },
  celdaTotales: { height: ROW_H, alignItems: 'center', justifyContent: 'center', borderRightWidth: StyleSheet.hairlineWidth, borderColor: '#e5e7eb', backgroundColor: '#f3f4f6' },
  celdaCantidad: { fontSize: 12, fontWeight: '700' },
  celdaCantidadTotal: { fontSize: 11, fontWeight: '700', color: '#111827' },
  celdaMonto: { fontSize: 10, color: '#6b7280' },
  celdaMontoFuerte: { fontSize: 10, fontWeight: '700', color: '#111827' },
  celdaVacia: { color: '#d1d5db' },
  colNombre: { width: NAME_W },
  colDia: { width: DAY_W },
  colTotal: { width: TOTAL_W },
  mensaje: { textAlign: 'center', padding: 24, color: '#6b7280' },
  mensajeError: { textAlign: 'center', padding: 24, color: '#b91c1c' },
});
