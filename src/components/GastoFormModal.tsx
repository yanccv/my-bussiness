import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Producto } from '@/db/schema';
import { ProductoPicker } from '@/components/ProductoPicker';
import { SheetModal } from '@/components/SheetModal';
import { formatearMonto } from '@/services/promociones';
import {
  resumenCompra,
  resumenMateriaPrima,
  validarCompraProducto,
  validarMateriaPrima,
  type LineaMateriaPrima,
  type ModoCompra,
  type TipoGasto,
} from '@/services/gastos';
import type { CompraProductoInput, MateriaPrimaInput } from '@/repositories/gastos';

interface Props {
  visible: boolean;
  productos: Producto[];
  onGuardarProducto: (datos: CompraProductoInput) => Promise<void>;
  onGuardarMateriaPrima: (datos: MateriaPrimaInput) => Promise<void>;
  onClose: () => void;
}

interface LineaForm {
  key: string;
  nombre: string;
  cantidad: string;
  precio: string;
}

function aNumero(valor: string): number {
  return Number(valor.replace(',', '.'));
}

let secuenciaLinea = 0;

function nuevaLinea(): LineaForm {
  return { key: `l${secuenciaLinea++}`, nombre: '', cantidad: '', precio: '' };
}

export function GastoFormModal({ visible, productos, onGuardarProducto, onGuardarMateriaPrima, onClose }: Props) {
  const [tipo, setTipo] = useState<TipoGasto>('producto');
  const [producto, setProducto] = useState<Producto | null>(null);
  const [modo, setModo] = useState<ModoCompra>('unidad');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cantidadUnidades, setCantidadUnidades] = useState('');
  const [cantidadBultos, setCantidadBultos] = useState('');
  const [unidadesPorBulto, setUnidadesPorBulto] = useState('');
  const [costoUnitario, setCostoUnitario] = useState('');
  const [lineas, setLineas] = useState<LineaForm[]>([nuevaLinea()]);
  const [notas, setNotas] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const productosComprables = useMemo(() => productos.filter((p) => !p.fabricado), [productos]);

  const datosProducto = useMemo(
    () => ({
      productoId: producto?.id ?? '',
      modo,
      cantidadUnidades: aNumero(cantidadUnidades),
      cantidadBultos: aNumero(cantidadBultos),
      unidadesPorBulto: aNumero(unidadesPorBulto),
      costoUnitario: aNumero(costoUnitario),
    }),
    [producto, modo, cantidadUnidades, cantidadBultos, unidadesPorBulto, costoUnitario],
  );

  const vista = useMemo(() => resumenCompra(datosProducto), [datosProducto]);

  const lineasNumericas = useMemo<LineaMateriaPrima[]>(
    () => lineas.map((l) => ({ nombre: l.nombre, cantidad: aNumero(l.cantidad), precioUnitario: aNumero(l.precio) })),
    [lineas],
  );

  const vistaMateria = useMemo(() => resumenMateriaPrima(lineasNumericas), [lineasNumericas]);

  function limpiar() {
    setTipo('producto');
    setProducto(null);
    setModo('unidad');
    setCantidadUnidades('');
    setCantidadBultos('');
    setUnidadesPorBulto('');
    setCostoUnitario('');
    setLineas([nuevaLinea()]);
    setNotas('');
    setError(null);
  }

  function cerrar() {
    limpiar();
    onClose();
  }

  function actualizarLinea(key: string, campo: keyof Omit<LineaForm, 'key'>, valor: string) {
    setLineas((prev) => prev.map((l) => (l.key === key ? { ...l, [campo]: valor } : l)));
  }

  function quitarLinea(key: string) {
    setLineas((prev) => (prev.length === 1 ? prev : prev.filter((l) => l.key !== key)));
  }

  async function guardar() {
    const notasLimpio = notas.trim() || null;
    setError(null);

    if (tipo === 'producto') {
      const mensaje = validarCompraProducto(datosProducto);
      if (mensaje) {
        setError(mensaje);
        return;
      }
    } else {
      const mensaje = validarMateriaPrima(lineasNumericas);
      if (mensaje) {
        setError(mensaje);
        return;
      }
    }

    setBusy(true);
    try {
      if (tipo === 'producto') {
        await onGuardarProducto({ ...datosProducto, notas: notasLimpio });
      } else {
        await onGuardarMateriaPrima({ lineas: lineasNumericas, notas: notasLimpio });
      }
      cerrar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const stockResultante = producto && tipo === 'producto' ? producto.stock + vista.unidades : null;

  return (
    <>
      <SheetModal visible={visible} onClose={cerrar} maxHeight="92%">
        <View style={styles.header}>
          <View style={styles.headerMain}>
            <Text style={styles.titulo}>Registrar gasto</Text>
            <Text style={styles.subtitulo}>Compra de producto o materia prima</Text>
          </View>
          <Pressable onPress={cerrar} hitSlop={12}>
            <Text style={styles.cerrar}>Cerrar</Text>
          </Pressable>
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
          <View style={styles.segmented}>
            {(['producto', 'materia_prima'] as const).map((t) => (
              <Pressable
                key={t}
                style={[styles.segment, tipo === t ? styles.segmentActivo : null]}
                onPress={() => setTipo(t)}
              >
                <Text style={[styles.segmentText, tipo === t ? styles.segmentTextActivo : null]}>
                  {t === 'producto' ? 'Producto' : 'Materia prima'}
                </Text>
              </Pressable>
            ))}
          </View>

          {tipo === 'producto' ? (
            <>
              <View style={styles.campo}>
                <Text style={styles.label}>Producto</Text>
                <Pressable style={styles.selector} onPress={() => setPickerOpen(true)}>
                  <View style={styles.selectorMain}>
                    <Text style={producto ? styles.selectorValor : styles.selectorPlaceholder}>
                      {producto ? producto.nombre : 'Elegir producto'}
                    </Text>
                    {producto ? <Text style={styles.selectorMeta}>{producto.stock} en stock</Text> : null}
                  </View>
                  <Text style={styles.selectorAccion}>Elegir</Text>
                </Pressable>
              </View>

              <View style={styles.segmented}>
                {(['unidad', 'bulto'] as const).map((m) => (
                  <Pressable
                    key={m}
                    style={[styles.segment, modo === m ? styles.segmentActivo : null]}
                    onPress={() => setModo(m)}
                  >
                    <Text style={[styles.segmentText, modo === m ? styles.segmentTextActivo : null]}>
                      {m === 'unidad' ? 'Por unidad' : 'Por bulto'}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {modo === 'unidad' ? (
                <View style={styles.fila2}>
                  <Campo label="Cantidad" valor={cantidadUnidades} onChange={setCantidadUnidades} />
                  <Campo label="Costo por unidad" valor={costoUnitario} onChange={setCostoUnitario} />
                </View>
              ) : (
                <>
                  <View style={styles.fila2}>
                    <Campo label="Bultos" valor={cantidadBultos} onChange={setCantidadBultos} />
                    <Campo label="Unidades por bulto" valor={unidadesPorBulto} onChange={setUnidadesPorBulto} />
                  </View>
                  <Campo label="Costo por bulto" valor={costoUnitario} onChange={setCostoUnitario} />
                </>
              )}

              <View style={styles.resumen}>
                <Fila label="Monto" valor={formatearMonto(vista.monto)} fuerte />
                <Fila label="Suma a stock" valor={`+${vista.unidades} unidad(es)`} />
                {stockResultante !== null ? (
                  <Fila label="Stock resultante" valor={String(stockResultante)} />
                ) : null}
              </View>
            </>
          ) : (
            <>
              <Text style={styles.seccion}>Productos</Text>
              {lineas.map((linea, indice) => (
                <View key={linea.key} style={styles.lineaCard}>
                  <View style={styles.lineaHeader}>
                    <Text style={styles.lineaNumero}>Producto {indice + 1}</Text>
                    {lineas.length > 1 ? (
                      <Pressable onPress={() => quitarLinea(linea.key)} hitSlop={8}>
                        <Text style={styles.quitar}>Quitar</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <CampoTexto
                    label="Nombre"
                    valor={linea.nombre}
                    onChange={(v) => actualizarLinea(linea.key, 'nombre', v)}
                    placeholder="Ej. Harina, gas, flete"
                  />
                  <View style={styles.fila2}>
                    <Campo
                      label="Cantidad"
                      valor={linea.cantidad}
                      onChange={(v) => actualizarLinea(linea.key, 'cantidad', v)}
                    />
                    <Campo
                      label="Precio"
                      valor={linea.precio}
                      onChange={(v) => actualizarLinea(linea.key, 'precio', v)}
                    />
                  </View>
                </View>
              ))}

              <Pressable style={styles.agregarLinea} onPress={() => setLineas((prev) => [...prev, nuevaLinea()])}>
                <Text style={styles.agregarLineaText}>+ Agregar producto</Text>
              </Pressable>

              <View style={styles.resumen}>
                <Fila label="Monto" valor={formatearMonto(vistaMateria.monto)} fuerte />
                <Fila label="Productos" valor={String(vistaMateria.items)} />
              </View>
              <Text style={styles.ayuda}>La materia prima solo registra el gasto; no modifica el stock.</Text>
            </>
          )}

          <CampoTexto label="Notas" valor={notas} onChange={setNotas} placeholder="Opcional" />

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
            <Text style={styles.botonPrimarioText}>{busy ? 'Guardando…' : 'Guardar gasto'}</Text>
          </Pressable>
        </View>
      </SheetModal>

      <ProductoPicker
        visible={pickerOpen}
        titulo="Elegir producto"
        productos={productosComprables}
        productoIdActual={producto?.id ?? null}
        onSelect={setProducto}
        onClose={() => setPickerOpen(false)}
      />
    </>
  );
}

function Campo({
  label,
  valor,
  onChange,
  placeholder,
}: {
  label: string;
  valor: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <View style={styles.campo}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={valor}
        onChangeText={onChange}
        keyboardType="numeric"
        placeholder={placeholder ?? '0'}
      />
    </View>
  );
}

function CampoTexto({
  label,
  valor,
  onChange,
  placeholder,
}: {
  label: string;
  valor: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <View style={styles.campo}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} value={valor} onChangeText={onChange} placeholder={placeholder} />
    </View>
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
  segmented: { flexDirection: 'row', gap: 8 },
  segment: { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: '#d1d5db', alignItems: 'center', backgroundColor: '#f9fafb' },
  segmentActivo: { backgroundColor: '#111827', borderColor: '#111827' },
  segmentText: { fontSize: 14, fontWeight: '700', color: '#374151' },
  segmentTextActivo: { color: '#ffffff' },
  campo: { gap: 6, flex: 1 },
  label: { fontSize: 13, fontWeight: '600', color: '#374151' },
  input: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: '#111827', backgroundColor: '#f9fafb' },
  fila2: { flexDirection: 'row', gap: 12 },
  selector: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#f9fafb' },
  selectorMain: { flex: 1, gap: 2 },
  selectorValor: { fontSize: 15, fontWeight: '600', color: '#111827' },
  selectorPlaceholder: { fontSize: 15, color: '#9ca3af' },
  selectorMeta: { fontSize: 12, color: '#6b7280' },
  selectorAccion: { fontSize: 13, color: '#2563eb', fontWeight: '600' },
  lineaCard: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 10, padding: 12, gap: 8, backgroundColor: '#ffffff' },
  lineaHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  lineaNumero: { fontSize: 12, fontWeight: '700', color: '#6b7280', textTransform: 'uppercase', letterSpacing: 0.5 },
  quitar: { fontSize: 13, color: '#b91c1c', fontWeight: '600' },
  agregarLinea: { paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: '#9ca3af', alignItems: 'center' },
  agregarLineaText: { fontSize: 14, color: '#374151', fontWeight: '600' },
  resumen: { backgroundColor: '#f9fafb', borderRadius: 10, padding: 12, gap: 6 },
  filaResumen: { flexDirection: 'row', justifyContent: 'space-between' },
  filaLabel: { fontSize: 13, color: '#6b7280' },
  filaValor: { fontSize: 13, color: '#111827', fontWeight: '600' },
  filaFuerte: { fontSize: 17, fontWeight: '800' },
  ayuda: { fontSize: 12, color: '#6b7280' },
  error: { color: '#b91c1c', fontSize: 13 },
  footer: { flexDirection: 'row', gap: 12, padding: 16, borderTopWidth: StyleSheet.hairlineWidth },
  boton: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  botonPrimario: { backgroundColor: '#111827' },
  botonPrimarioText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  botonFantasma: { backgroundColor: '#f3f4f6' },
  botonFantasmaText: { color: '#111827', fontWeight: '600', fontSize: 15 },
  botonDeshabilitado: { opacity: 0.6 },
});