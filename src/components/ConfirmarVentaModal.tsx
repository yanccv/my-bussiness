import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import type { Cliente } from '@/db/schema';
import { formatearMonto } from '@/services/promociones';
import { SheetModal } from '@/components/SheetModal';
import {
  calcularVenta,
  promocionesAplicables,
  unidadesCarrito,
  stockTrasVender,
  type CarritoItem,
  type PromocionDisponible,
  type ResumenVenta,
  type TipoVenta,
} from '@/services/ventas';

interface Props {
  visible: boolean;
  cliente: Cliente | null;
  items: CarritoItem[];
  disponibles: Record<string, PromocionDisponible>;
  stock: Record<string, number>;
  onConfirmar: (tipo: TipoVenta, notas: string | null, resumen: ResumenVenta, abono: number) => Promise<void>;
  onClose: () => void;
}

export function ConfirmarVentaModal({ visible, cliente, items, disponibles, stock, onConfirmar, onClose }: Props) {
  const [tipo, setTipo] = useState<TipoVenta>('credito');
  const [notas, setNotas] = useState('');
  const [abono, setAbono] = useState('');
  const [usarPromocion, setUsarPromocion] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const aplicables = useMemo(() => promocionesAplicables(items, disponibles), [items, disponibles]);

  const resumen = useMemo(
    () => calcularVenta(items, { usarPromocion }, disponibles),
    [items, usarPromocion, disponibles],
  );

  const avisos = useMemo(() => {
    const resultante = stockTrasVender(stock, resumen.lineas);
    return resumen.lineas
      .filter((l) => (resultante[l.productoId] ?? 0) < 0)
      .map((l) => ({ productoId: l.productoId, nombre: l.productoNombre, quedaria: resultante[l.productoId] }));
  }, [stock, resumen.lineas]);

  const abonoNum = tipo === 'credito' ? Math.max(0, Number(abono.replace(',', '.')) || 0) : 0;
  const saldo = Math.max(0, Math.round((resumen.total - abonoNum) * 100) / 100);

  const unidades = unidadesCarrito(
    items.reduce<Record<string, number>>((acc, i) => ({ ...acc, [i.productoId]: i.cantidad }), {}),
  );

  async function confirmar() {
    if (!cliente) return;
    if (resumen.lineas.length === 0) {
      setError('Agrega al menos un producto');
      return;
    }
    if (abonoNum > resumen.total + 0.005) {
      setError('El abono no puede superar el total');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirmar(tipo, notas.trim() || null, resumen, abonoNum);
      setNotas('');
      setAbono('');
      setUsarPromocion({});
      setTipo('credito');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal visible={visible} onClose={onClose} maxHeight="92%">
            <View style={styles.header}>
              <View style={styles.headerMain}>
                <Text style={styles.titulo}>Confirmar venta</Text>
                <Text style={styles.subtitulo}>
                  {cliente?.nombre ?? ''} · {unidades} unidad{unidades === 1 ? '' : 'es'}
                </Text>
              </View>
              <Pressable onPress={onClose} hitSlop={12}>
                <Text style={styles.cerrar}>Cerrar</Text>
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
              <View style={styles.segmented}>
                {(['credito', 'contado'] as const).map((t) => (
                  <Pressable
                    key={t}
                    style={[styles.segment, tipo === t ? styles.segmentActivo : null]}
                    onPress={() => {
                      setTipo(t);
                      if (t === 'contado') setAbono('');
                    }}
                  >
                    <Text style={[styles.segmentText, tipo === t ? styles.segmentTextActivo : null]}>
                      {t === 'credito' ? 'Crédito' : 'Contado'}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.ayuda}>
                {tipo === 'credito'
                  ? 'El total se suma al saldo pendiente del cliente.'
                  : 'La venta queda pagada en el momento y no genera saldo.'}
              </Text>

              {tipo === 'credito' ? (
                <View style={styles.campo}>
                  <Text style={styles.label}>Abono inicial (opcional)</Text>
                  <TextInput
                    style={styles.input}
                    value={abono}
                    onChangeText={setAbono}
                    keyboardType="numeric"
                    placeholder="0.00"
                  />
                  <Text style={styles.ayuda}>
                    Si deja vacío, toda la venta queda a crédito. Quedará debiendo{' '}
                    {formatearMonto(saldo)}.
                  </Text>
                </View>
              ) : null}

              {aplicables.length > 0 ? (
                <>
                  <Text style={styles.seccion}>Promociones disponibles</Text>
                  {aplicables.map((promo) => (
                    <View key={promo.promocionId} style={styles.promo}>
                      <View style={styles.promoMain}>
                        <Text style={styles.promoNombre}>{promo.nombre}</Text>
                        <Text style={styles.promoDetalle}>
                          Paquete por {formatearMonto(promo.calculo.precioPromocional)} · lista{' '}
                          {formatearMonto(promo.calculo.precioLista)}
                        </Text>
                        {promo.calculo.unidadesGratis > 0 ? (
                          <Text style={styles.promoGratis}>{promo.calculo.unidadesGratis} unidad(es) gratis</Text>
                        ) : null}
                      </View>
                      <Switch
                        value={usarPromocion[promo.promocionId] === true}
                        onValueChange={(v) => setUsarPromocion((prev) => ({ ...prev, [promo.promocionId]: v }))}
                      />
                    </View>
                  ))}
                  <Text style={styles.ayuda}>
                    Las promociones son por paquete: se aplican a todos sus productos a la vez.
                  </Text>
                </>
              ) : null}

              <Text style={styles.seccion}>Detalle</Text>
              {resumen.lineas.map((linea) => (
                <View key={linea.productoId} style={styles.linea}>
                  <View style={styles.lineaMain}>
                    <Text style={styles.lineaNombre}>{linea.productoNombre}</Text>
                    <Text style={styles.lineaDetalle}>
                      {linea.cantidad} × {formatearMonto(linea.precioUnitario)}
                    </Text>
                    {linea.unidadesPromocion > 0 ? (
                      <Text style={styles.lineaPromo}>
                        {linea.unidadesPromocion} con promoción
                        {linea.unidadesLista > 0 ? ` · ${linea.unidadesLista} a lista` : ''}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.lineaTotal}>{formatearMonto(linea.subtotal)}</Text>
                </View>
              ))}

              {avisos.length > 0 ? (
                <View style={styles.aviso}>
                  <Text style={styles.avisoTitulo}>Aviso de stock</Text>
                  {avisos.map((a) => (
                    <Text key={a.productoId} style={styles.avisoTexto}>
                      {a.nombre}: quedaría en {a.quedaria}
                    </Text>
                  ))}
                  <Text style={styles.ayuda}>Puedes guardar igual; revisa si falta registrar una compra.</Text>
                </View>
              ) : null}

              <View style={styles.campo}>
                <Text style={styles.label}>Notas</Text>
                <TextInput
                  style={styles.input}
                  value={notas}
                  onChangeText={setNotas}
                  placeholder="Opcional"
                />
              </View>

              <View style={styles.totales}>
                <Fila label="Precio de lista" valor={formatearMonto(resumen.totalNormal)} />
                {resumen.ahorro > 0 ? <Fila label="Ahorro" valor={`-${formatearMonto(resumen.ahorro)}`} verde /> : null}
                <Fila label="Total" valor={formatearMonto(resumen.total)} fuerte />
                {tipo === 'credito' && abonoNum > 0 ? (
                  <Fila label="Abono inicial" valor={`-${formatearMonto(abonoNum)}`} verde />
                ) : null}
                {tipo === 'credito' ? (
                  <Text style={styles.saldo}>Quedará debiendo {formatearMonto(saldo)}</Text>
                ) : null}
              </View>

              {error ? <Text style={styles.error}>{error}</Text> : null}
            </ScrollView>

          <View style={styles.footer}>
              <Pressable style={[styles.boton, styles.botonFantasma]} onPress={onClose}>
                <Text style={styles.botonFantasmaText}>Cancelar</Text>
              </Pressable>
              <Pressable
                style={[styles.boton, styles.botonPrimario, busy ? styles.botonDeshabilitado : null]}
                onPress={confirmar}
                disabled={busy}
              >
                <Text style={styles.botonPrimarioText}>{busy ? 'Guardando…' : 'Guardar venta'}</Text>
              </Pressable>
              </View>
    </SheetModal>
  );
}

function Fila({ label, valor, verde, fuerte }: { label: string; valor: string; verde?: boolean; fuerte?: boolean }) {
  return (
    <View style={styles.fila}>
      <Text style={styles.filaLabel}>{label}</Text>
      <Text style={[styles.filaValor, verde ? styles.filaVerde : null, fuerte ? styles.filaFuerte : null]}>{valor}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  headerMain: { flex: 1 },
  titulo: { fontSize: 18, fontWeight: '700', color: '#111827' },
  subtitulo: { fontSize: 12, color: '#6b7280', marginTop: 2 },
  cerrar: { fontSize: 14, color: '#2563eb', fontWeight: '600' },
  body: { padding: 16, gap: 12 },
  seccion: { fontSize: 12, fontWeight: '700', color: '#111827', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 4 },
  ayuda: { fontSize: 12, color: '#6b7280' },
  segmented: { flexDirection: 'row', gap: 8 },
  segment: { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: '#d1d5db', alignItems: 'center', backgroundColor: '#f9fafb' },
  segmentActivo: { backgroundColor: '#111827', borderColor: '#111827' },
  segmentText: { fontSize: 14, fontWeight: '700', color: '#374151' },
  segmentTextActivo: { color: '#ffffff' },
  promo: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#f0fdf4', borderRadius: 10, padding: 12 },
  promoMain: { flex: 1, gap: 2 },
  promoNombre: { fontSize: 15, fontWeight: '700', color: '#14532d' },
  promoDetalle: { fontSize: 12, color: '#166534' },
  promoGratis: { fontSize: 11, color: '#15803d', fontWeight: '700' },
  linea: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  lineaMain: { flex: 1, gap: 2 },
  lineaNombre: { fontSize: 15, fontWeight: '600', color: '#111827' },
  lineaDetalle: { fontSize: 12, color: '#6b7280' },
  lineaPromo: { fontSize: 11, color: '#15803d', fontWeight: '600' },
  lineaTotal: { fontSize: 15, fontWeight: '700', color: '#111827' },
  campo: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: '#374151' },
  input: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: '#111827', backgroundColor: '#f9fafb' },
  totales: { backgroundColor: '#f9fafb', borderRadius: 10, padding: 12, gap: 6 },
  fila: { flexDirection: 'row', justifyContent: 'space-between' },
  filaLabel: { fontSize: 13, color: '#6b7280' },
  filaValor: { fontSize: 13, color: '#111827', fontWeight: '600' },
  filaVerde: { color: '#15803d' },
  filaFuerte: { fontSize: 17, fontWeight: '800' },
  saldo: { fontSize: 12, color: '#b45309', fontWeight: '600' },
  aviso: { backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a', borderRadius: 10, padding: 12, gap: 4 },
  avisoTitulo: { fontSize: 13, fontWeight: '700', color: '#92400e' },
  avisoTexto: { fontSize: 12, color: '#92400e' },
  error: { color: '#b91c1c', fontSize: 13 },
  footer: { flexDirection: 'row', gap: 12, padding: 16, borderTopWidth: StyleSheet.hairlineWidth },
  boton: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  botonPrimario: { backgroundColor: '#111827' },
  botonPrimarioText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  botonFantasma: { backgroundColor: '#f3f4f6' },
  botonFantasmaText: { color: '#111827', fontWeight: '600', fontSize: 15 },
  botonDeshabilitado: { opacity: 0.6 },
});