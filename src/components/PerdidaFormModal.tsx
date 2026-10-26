import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Producto } from '@/db/schema';
import { ProductoPicker } from '@/components/ProductoPicker';
import { SheetModal } from '@/components/SheetModal';
import { MOTIVOS_PERDIDA, resumenPerdida, validarPerdida, type MotivoPerdida } from '@/services/perdidas';
import type { RegistrarPerdidaInput } from '@/repositories/perdidas';

interface Props {
  visible: boolean;
  productos: Producto[];
  onGuardar: (datos: RegistrarPerdidaInput) => Promise<void>;
  onClose: () => void;
}

interface LineaForm {
  key: string;
  producto: Producto;
  cantidad: string;
}

function aNumero(valor: string): number {
  return Number(valor.replace(',', '.'));
}

let secuenciaLinea = 0;

export function PerdidaFormModal({ visible, productos, onGuardar, onClose }: Props) {
  const [lineas, setLineas] = useState<LineaForm[]>([]);
  const [motivo, setMotivo] = useState<MotivoPerdida>('danado');
  const [propietario, setPropietario] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [notas, setNotas] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const datosLineas = useMemo(
    () => lineas.map((l) => ({ productoId: l.producto.id, cantidad: aNumero(l.cantidad) })),
    [lineas],
  );

  const vista = useMemo(() => resumenPerdida(datosLineas), [datosLineas]);

  const disponibles = useMemo(
    () => productos.filter((p) => !lineas.some((l) => l.producto.id === p.id)),
    [productos, lineas],
  );

  function limpiar() {
    setLineas([]);
    setMotivo('danado');
    setPropietario('');
    setNotas('');
    setError(null);
  }

  function cerrar() {
    limpiar();
    onClose();
  }

  function actualizarCantidad(key: string, valor: string) {
    setLineas((prev) => prev.map((l) => (l.key === key ? { ...l, cantidad: valor } : l)));
  }

  function quitarLinea(key: string) {
    setLineas((prev) => prev.filter((l) => l.key !== key));
  }

  async function guardar() {
    const nombre = motivo === 'consumo_propietario' ? propietario.trim() : null;
    const mensaje = validarPerdida(datosLineas, motivo, nombre);
    if (mensaje) {
      setError(mensaje);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await onGuardar({ motivo, propietario: nombre, notas: notas.trim() || null, lineas: datosLineas });
      cerrar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SheetModal visible={visible} onClose={cerrar} maxHeight="92%">
        <View style={styles.header}>
          <View style={styles.headerMain}>
            <Text style={styles.titulo}>Registrar pérdida</Text>
            <Text style={styles.subtitulo}>Descuenta mercancía del inventario</Text>
          </View>
          <Pressable onPress={cerrar} hitSlop={12}>
            <Text style={styles.cerrar}>Cerrar</Text>
          </Pressable>
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
          <Text style={styles.seccion}>Motivo</Text>
          <View style={styles.motivos}>
            {MOTIVOS_PERDIDA.map((opcion) => {
              const activo = opcion.valor === motivo;
              return (
                <Pressable
                  key={opcion.valor}
                  style={[styles.motivo, activo ? styles.motivoActivo : null]}
                  onPress={() => {
                    setMotivo(opcion.valor);
                    setError(null);
                  }}
                >
                  <Text style={[styles.motivoTexto, activo ? styles.motivoTextoActivo : null]}>
                    {opcion.etiqueta}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {motivo === 'consumo_propietario' ? (
            <View style={styles.campo}>
              <Text style={styles.label}>¿Quién lo consumió?</Text>
              <TextInput
                style={styles.input}
                value={propietario}
                onChangeText={setPropietario}
                placeholder="Nombre del propietario"
              />
            </View>
          ) : null}

          <Text style={styles.seccion}>Productos</Text>
          {lineas.map((linea) => (
            <View key={linea.key} style={styles.lineaCard}>
              <View style={styles.lineaHeader}>
                <View style={styles.lineaHeaderMain}>
                  <Text style={styles.lineaNombre} numberOfLines={1}>
                    {linea.producto.nombre}
                  </Text>
                  <Text style={styles.lineaStock}>{linea.producto.stock} en stock</Text>
                </View>
                <Pressable onPress={() => quitarLinea(linea.key)} hitSlop={8}>
                  <Text style={styles.quitar}>Quitar</Text>
                </Pressable>
              </View>
              <View style={styles.campo}>
                <Text style={styles.label}>Cantidad perdida</Text>
                <TextInput
                  style={styles.input}
                  value={linea.cantidad}
                  onChangeText={(v) => actualizarCantidad(linea.key, v)}
                  keyboardType="numeric"
                  placeholder="0"
                />
              </View>
            </View>
          ))}

          {lineas.length < productos.length ? (
            <Pressable
              style={styles.agregarLinea}
              onPress={() => {
                setError(null);
                setPickerOpen(true);
              }}
            >
              <Text style={styles.agregarLineaText}>+ Agregar producto</Text>
            </Pressable>
          ) : null}

          {lineas.length === 0 ? (
            <Text style={styles.ayuda}>Elige al menos un producto para descontar del stock.</Text>
          ) : null}

          <View style={styles.resumen}>
            <Fila label="Productos" valor={String(vista.items)} />
            <Fila label="Sale del stock" valor={`-${vista.unidades} unidad(es)`} fuerte />
          </View>

          <View style={styles.campo}>
            <Text style={styles.label}>Notas</Text>
            <TextInput
              style={styles.input}
              value={notas}
              onChangeText={setNotas}
              placeholder="Opcional"
            />
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}
        </ScrollView>

        <View style={styles.footer}>
          <Pressable style={[styles.boton, styles.botonFantasma]} onPress={cerrar}>
            <Text style={styles.botonFantasmaText}>Cancelar</Text>
          </Pressable>
          <Pressable
            style={[styles.boton, styles.botonPrimario, busy ? styles.botonDeshabilitado : null]}
            onPress={guardar}
            disabled={busy}
          >
            <Text style={styles.botonPrimarioText}>{busy ? 'Guardando…' : 'Guardar pérdida'}</Text>
          </Pressable>
        </View>
      </SheetModal>

      <ProductoPicker
        visible={pickerOpen}
        titulo="Elegir producto"
        productos={disponibles}
        productoIdActual={null}
        onSelect={(p) => setLineas((prev) => [...prev, { key: `p${secuenciaLinea++}`, producto: p, cantidad: '' }])}
        onClose={() => setPickerOpen(false)}
      />
    </>
  );
}

function Fila({ label, valor, fuerte }: { label: string; valor: string; fuerte?: boolean }) {
  return (
    <View style={styles.filaResumen}>
      <Text style={styles.filaLabel}>{label}</Text>
      <Text style={[styles.filaValor, fuerte ? styles.filaFuerte : null]}>{valor}</Text>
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
  motivos: { flexDirection: 'row', gap: 8 },
  motivo: { flex: 1, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: '#d1d5db', backgroundColor: '#f9fafb' },
  motivoActivo: { borderColor: '#111827', backgroundColor: '#111827' },
  motivoTexto: { fontSize: 13, fontWeight: '600', color: '#374151', textAlign: 'center' },
  motivoTextoActivo: { color: '#ffffff' },
  lineaCard: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 10, padding: 12, gap: 8, backgroundColor: '#ffffff' },
  lineaHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  lineaHeaderMain: { flex: 1, gap: 2 },
  lineaNombre: { fontSize: 15, fontWeight: '600', color: '#111827' },
  lineaStock: { fontSize: 12, color: '#6b7280' },
  quitar: { fontSize: 13, color: '#b91c1c', fontWeight: '600' },
  campo: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: '#374151' },
  input: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: '#111827', backgroundColor: '#f9fafb' },
  agregarLinea: { paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: '#9ca3af', alignItems: 'center' },
  agregarLineaText: { fontSize: 14, color: '#374151', fontWeight: '600' },
  ayuda: { fontSize: 12, color: '#6b7280' },
  resumen: { backgroundColor: '#f9fafb', borderRadius: 10, padding: 12, gap: 6 },
  filaResumen: { flexDirection: 'row', justifyContent: 'space-between' },
  filaLabel: { fontSize: 13, color: '#6b7280' },
  filaValor: { fontSize: 13, color: '#111827', fontWeight: '600' },
  filaFuerte: { fontSize: 17, fontWeight: '800' },
  error: { color: '#b91c1c', fontSize: 13 },
  footer: { flexDirection: 'row', gap: 12, padding: 16, borderTopWidth: StyleSheet.hairlineWidth },
  boton: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  botonPrimario: { backgroundColor: '#111827' },
  botonPrimarioText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  botonFantasma: { backgroundColor: '#f3f4f6' },
  botonFantasmaText: { color: '#111827', fontWeight: '600', fontSize: 15 },
  botonDeshabilitado: { opacity: 0.6 },
});
