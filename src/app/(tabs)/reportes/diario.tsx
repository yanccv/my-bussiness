import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAsyncData } from '@/hooks/data';
import { ventasParaReporte } from '@/repositories/reportes';
import { rangoDiaUtc, resumenDiario, type ResumenDiario } from '@/services/reportes';
import { fechaIsoLocal, hoyIso } from '@/services/promociones';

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

function etiquetaFecha(clave: string): string {
  const [y, m, d] = clave.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${DIAS[date.getDay()]} ${d} de ${MESES[m - 1]} ${y}`;
}

function moverDias(clave: string, dias: number): string {
  const [y, m, d] = clave.split('-').map(Number);
  return fechaIsoLocal(new Date(y, m - 1, d + dias));
}

export default function ReporteDiarioScreen() {
  const [fecha, setFecha] = useState(hoyIso);
  const esHoy = fecha === hoyIso();

  const loader = useCallback(async (): Promise<ResumenDiario> => {
    const { desde, hasta } = rangoDiaUtc(fecha);
    const ventas = await ventasParaReporte(desde, hasta);
    return resumenDiario(ventas, fecha);
  }, [fecha]);

  const { data, loading, error } = useAsyncData(loader);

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
          data={data?.productos ?? []}
          keyExtractor={(item) => item.productoId}
          ListHeaderComponent={
            <View style={styles.tarjeta}>
              <View style={styles.totalFila}>
                <Text style={styles.totalLabel}>Total vendido</Text>
                <Text style={styles.totalMonto}>{(data?.total ?? 0).toFixed(2)}</Text>
              </View>
              <View style={styles.desglose}>
                <Text style={styles.desgloseTexto}>
                  Contado: {(data?.totalContado ?? 0).toFixed(2)}
                </Text>
                <Text style={styles.desgloseTexto}>
                  Crédito: {(data?.totalCredito ?? 0).toFixed(2)}
                </Text>
                <Text style={styles.desgloseTexto}>{data?.cantidadVentas ?? 0} ventas</Text>
              </View>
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
              <View style={styles.filaDerecha}>
                <Text style={styles.cantidad}>{item.cantidad}</Text>
                <Text style={styles.monto}>{item.monto.toFixed(2)}</Text>
              </View>
            </View>
          )}
        />
      )}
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
  fila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e5e7eb' },
  nombre: { flex: 1, fontSize: 15, fontWeight: '600' },
  filaDerecha: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  cantidad: { fontSize: 13, color: '#6b7280', minWidth: 32, textAlign: 'right' },
  monto: { fontSize: 15, fontWeight: '700', minWidth: 64, textAlign: 'right' },
  mensaje: { textAlign: 'center', padding: 24, color: '#6b7280' },
  mensajeError: { textAlign: 'center', padding: 24, color: '#b91c1c' },
});
