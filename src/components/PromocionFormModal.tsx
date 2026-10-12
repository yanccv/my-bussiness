import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { ProductoPicker } from '@/components/ProductoPicker';
import type { Producto } from '@/db/schema';
import { PLACEHOLDER_FECHA, parsearFecha, sumarDias } from '@/services/fechas';
import { SheetModal } from '@/components/SheetModal';
import {
  calcularPromocion,
  formatearFecha,
  hoyIso,
  TIPOS_DESCUENTO,
  type ItemPromocion,
  type ResultadoCalculo,
  type TipoDescuento,
} from '@/services/promociones';

export interface PromocionFormValues {
  nombre: string;
  descripcion: string;
  tipo: TipoDescuento;
  valor: string;
  fechaInicio: string;
  fechaFin: string;
  activa: boolean;
  slots: { productoId: string | null; cantidad: string }[];
}

export function valoresIniciales(): PromocionFormValues {
  return {
    nombre: '',
    descripcion: '',
    tipo: 'precio_fijo',
    valor: '',
    fechaInicio: hoyIso(),
    fechaFin: sumarDias(hoyIso(), 7),
    activa: true,
    slots: [
      { productoId: null, cantidad: '1' },
      { productoId: null, cantidad: '1' },
    ],
  };
}

interface Props {
  visible: boolean;
  title: string;
  submitLabel: string;
  busy?: boolean;
  error?: string | null;
  productos: Producto[];
  values: PromocionFormValues;
  onChange: (values: PromocionFormValues) => void;
  onSubmit: () => void;
  onClose: () => void;
}

export function PromocionFormModal({ visible, title, submitLabel, busy, error, productos, values, onChange, onSubmit, onClose }: Props) {
  const [pickerIndex, setPickerIndex] = useState<number | null>(null);

  const catalogo = useMemo(() => new Map(productos.map((p) => [p.id, p])), [productos]);

  const calculo: ResultadoCalculo | null = useMemo(() => {
    const items: ItemPromocion[] = [];
    for (const slot of values.slots) {
      if (!slot.productoId) continue;
      const producto = catalogo.get(slot.productoId);
      if (!producto) continue;
      items.push({
        productoId: producto.id,
        productoNombre: producto.nombre,
        precioUnitario: producto.precio,
        cantidad: Number(slot.cantidad.replace(',', '.')) || 0,
      });
    }
    const valor = Number(values.valor.replace(',', '.'));
    if (items.length === 0 || !Number.isFinite(valor)) return null;
    return calcularPromocion(values.tipo, valor, items);
  }, [catalogo, values.slots, values.tipo, values.valor]);

  const fechaInicioIso = parsearFecha(values.fechaInicio);
  const fechaFinIso = parsearFecha(values.fechaFin);
  const rangoOk = Boolean(fechaInicioIso && fechaFinIso && fechaFinIso >= fechaInicioIso);

  function set(patch: Partial<PromocionFormValues>) {
    onChange({ ...values, ...patch });
  }

  function setSlot(index: number, patch: Partial<PromocionFormValues['slots'][number]>) {
    const slots = values.slots.map((s, i) => (i === index ? { ...s, ...patch } : s));
    set({ slots });
  }

  const ayudaTipo = TIPOS_DESCUENTO.find((t) => t.value === values.tipo)?.ayuda ?? '';

  /** productoId -> indice (base 1) del slot que lo ocupa, excluyendo el slot abierto. */
  function ocupadosEnOtrosSlots(indice: number | null): Record<string, number> {
    const ocupados: Record<string, number> = {};
    values.slots.forEach((slot, i) => {
      if (!slot.productoId || i === indice) return;
      ocupados[slot.productoId] = i + 1;
    });
    return ocupados;
  }

  return (
    <>
    <SheetModal visible={visible} onClose={onClose} maxHeight="92%">
            <View style={styles.header}>
              <Text style={styles.titulo}>{title}</Text>
              <Pressable onPress={onClose} hitSlop={12}>
                <Text style={styles.cerrar}>Cerrar</Text>
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
              <View style={styles.campo}>
                <Text style={styles.label}>Nombre *</Text>
                <TextInput
                  style={styles.input}
                  value={values.nombre}
                  onChangeText={(v) => set({ nombre: v })}
                  placeholder="Promo arroz + aceite"
                />
              </View>

              <View style={styles.campo}>
                <Text style={styles.label}>Tipo de descuento *</Text>
                <View style={styles.segmented}>
                  {TIPOS_DESCUENTO.map((t) => (
                    <Pressable
                      key={t.value}
                      style={[styles.segment, values.tipo === t.value ? styles.segmentActivo : null]}
                      onPress={() => set({ tipo: t.value })}
                    >
                      <Text style={[styles.segmentText, values.tipo === t.value ? styles.segmentTextActivo : null]}>
                        {t.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.ayuda}>{ayudaTipo}</Text>
              </View>

              <View style={styles.campo}>
                <Text style={styles.label}>
                  {values.tipo === 'porcentaje'
                    ? 'Porcentaje a descontar *'
                    : values.tipo === 'n_gratis'
                      ? 'Unidades a cobrar por cada gratis *'
                      : 'Monto total del paquete *'}
                </Text>
                <TextInput
                  style={styles.input}
                  value={values.valor}
                  onChangeText={(v) => set({ valor: v })}
                  keyboardType="numeric"
                  placeholder={values.tipo === 'porcentaje' ? '20' : values.tipo === 'n_gratis' ? '1' : '50.00'}
                />
              </View>

              <Text style={styles.seccion}>Productos del paquete</Text>
              {values.slots.map((slot, index) => {
                const producto = slot.productoId ? catalogo.get(slot.productoId) : undefined;
                return (
                  <View key={index} style={styles.slot}>
                    <Pressable style={styles.slotSelector} onPress={() => setPickerIndex(index)}>
                      <View style={styles.slotMain}>
                        <Text style={styles.slotLabel}>Producto {index + 1}</Text>
                        <Text style={producto ? styles.slotNombre : styles.slotPlaceholder}>
                          {producto ? producto.nombre : 'Toca para elegir'}
                        </Text>
                      </View>
                      <Text style={styles.slotChevron}>›</Text>
                    </Pressable>
                    <View style={styles.cantidadRow}>
                      <Text style={styles.cantidadLabel}>Cantidad</Text>
                      <TextInput
                        style={styles.cantidadInput}
                        value={slot.cantidad}
                        onChangeText={(v) => setSlot(index, { cantidad: v })}
                        keyboardType="numeric"
                      />
                    </View>
                  </View>
                );
              })}

              <Text style={styles.seccion}>Vigencia</Text>
              <View style={styles.fechasRow}>
                <View style={styles.fechaCampo}>
                  <Text style={styles.label}>Desde *</Text>
                  <TextInput
                    style={[styles.input, !fechaInicioIso ? styles.inputError : null]}
                    value={values.fechaInicio}
                    onChangeText={(v) => set({ fechaInicio: v })}
                    placeholder={PLACEHOLDER_FECHA}
                    autoCapitalize="none"
                  />
                </View>
                <View style={styles.fechaCampo}>
                  <Text style={styles.label}>Hasta *</Text>
                  <TextInput
                    style={[styles.input, !fechaFinIso || !rangoOk ? styles.inputError : null]}
                    value={values.fechaFin}
                    onChangeText={(v) => set({ fechaFin: v })}
                    placeholder={PLACEHOLDER_FECHA}
                    autoCapitalize="none"
                  />
                </View>
              </View>

              <View style={styles.switchRow}>
                <View style={styles.switchMain}>
                  <Text style={styles.label}>Activa</Text>
                  <Text style={styles.ayuda}>
                    {fechaInicioIso && fechaFinIso && rangoOk
                      ? `${formatearFecha(fechaInicioIso)} → ${formatearFecha(fechaFinIso)}`
                      : 'Corrige las fechas para ver el estado'}
                  </Text>
                </View>
                <Switch value={values.activa} onValueChange={(v) => set({ activa: v })} />
              </View>

              {calculo ? (
                <View style={styles.resumen}>
                  <Text style={styles.resumenTitulo}>Resumen del paquete</Text>
                  <Fila label="Precio de lista" valor={calculo.precioLista.toFixed(2)} />
                  <Fila label="Ahorro" valor={`-${calculo.descuento.toFixed(2)}`} negativo />
                  <Fila label="Precio de promoción" valor={calculo.precioPromocional.toFixed(2)} fuerte />
                  {calculo.unidadesGratis > 0 ? (
                    <Text style={styles.resumenExtra}>{calculo.unidadesGratis} unidad(es) gratis</Text>
                  ) : null}
                </View>
              ) : null}

              {error ? <Text style={styles.error}>{error}</Text> : null}
            </ScrollView>

            <View style={styles.footer}>
              <Pressable style={[styles.boton, styles.botonFantasma]} onPress={onClose}>
                <Text style={styles.botonFantasmaText}>Cancelar</Text>
              </Pressable>
              <Pressable
                style={[styles.boton, styles.botonPrimario, busy ? styles.botonDeshabilitado : null]}
                onPress={onSubmit}
                disabled={busy}
              >
                <Text style={styles.botonPrimarioText}>{busy ? 'Guardando…' : submitLabel}</Text>
              </Pressable>
            </View>
          </SheetModal>

    <ProductoPicker
      visible={pickerIndex !== null}
      titulo={`Elegir producto ${(pickerIndex ?? 0) + 1}`}
      productos={productos}
      productoIdActual={pickerIndex !== null ? values.slots[pickerIndex]?.productoId ?? null : null}
      ocupados={ocupadosEnOtrosSlots(pickerIndex)}
      onSelect={(producto) => {
        if (pickerIndex !== null) setSlot(pickerIndex, { productoId: producto.id });
      }}
      onClose={() => setPickerIndex(null)}
    />
    </>
  );
}

function Fila({ label, valor, negativo, fuerte }: { label: string; valor: string; negativo?: boolean; fuerte?: boolean }) {
  return (
    <View style={styles.fila}>
      <Text style={styles.filaLabel}>{label}</Text>
      <Text
        style={[
          styles.filaValor,
          negativo ? styles.filaNegativo : null,
          fuerte ? styles.filaFuerte : null,
        ]}
      >
        {valor}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titulo: { fontSize: 18, fontWeight: '700', color: '#111827' },
  cerrar: { fontSize: 14, color: '#2563eb', fontWeight: '600' },
  bodyScroll: { flexGrow: 1 },
    bodyGrow: { flexGrow: 1 },
  body: { padding: 16, gap: 12 },
  campo: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: '#374151' },
  seccion: { fontSize: 13, fontWeight: '700', color: '#111827', marginTop: 4, textTransform: 'uppercase', letterSpacing: 0.5 },
  ayuda: { fontSize: 12, color: '#6b7280' },
  input: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#111827',
    backgroundColor: '#f9fafb',
  },
  inputError: { borderColor: '#dc2626', backgroundColor: '#fef2f2' },
  segmented: { flexDirection: 'row', gap: 8 },
  segment: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#d1d5db',
    alignItems: 'center',
    backgroundColor: '#f9fafb',
  },
  segmentActivo: { backgroundColor: '#111827', borderColor: '#111827' },
  segmentText: { fontSize: 13, fontWeight: '600', color: '#374151' },
  segmentTextActivo: { color: '#ffffff' },
  slot: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 10, padding: 12, gap: 10 },
  slotSelector: { flexDirection: 'row', alignItems: 'center' },
  slotMain: { flex: 1 },
  slotLabel: { fontSize: 12, color: '#6b7280' },
  slotNombre: { fontSize: 15, fontWeight: '600', color: '#111827' },
  slotPlaceholder: { fontSize: 15, color: '#9ca3af' },
  slotChevron: { fontSize: 24, color: '#9ca3af', marginLeft: 8 },
  cantidadRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cantidadLabel: { fontSize: 13, color: '#374151', fontWeight: '600' },
  cantidadInput: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    fontSize: 15,
    color: '#111827',
    minWidth: 70,
    textAlign: 'center',
    backgroundColor: '#f9fafb',
  },
  fechasRow: { flexDirection: 'row', gap: 12 },
  fechaCampo: { flex: 1, gap: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchMain: { flex: 1, gap: 2 },
  resumen: { backgroundColor: '#f9fafb', borderRadius: 10, padding: 12, gap: 6 },
  resumenTitulo: { fontSize: 13, fontWeight: '700', color: '#111827' },
  resumenExtra: { fontSize: 12, color: '#15803d', fontWeight: '600' },
  fila: { flexDirection: 'row', justifyContent: 'space-between' },
  filaLabel: { fontSize: 13, color: '#6b7280' },
  filaValor: { fontSize: 13, color: '#111827', fontWeight: '600' },
  filaNegativo: { color: '#15803d' },
  filaFuerte: { fontSize: 15, fontWeight: '700' },
  error: { color: '#b91c1c', fontSize: 13 },
  footer: { flexDirection: 'row', gap: 12, padding: 16, borderTopWidth: StyleSheet.hairlineWidth },
  boton: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  botonPrimario: { backgroundColor: '#111827' },
  botonPrimarioText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  botonFantasma: { backgroundColor: '#f3f4f6' },
  botonFantasmaText: { color: '#111827', fontWeight: '600', fontSize: 15 },
  botonDeshabilitado: { opacity: 0.6 },
});