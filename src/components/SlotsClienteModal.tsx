import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ProductoPicker } from '@/components/ProductoPicker';
import type { Producto } from '@/db/schema';
import { MAX_SLOTS, type SlotsCliente } from '@/repositories/slots';
import { SheetModal } from '@/components/SheetModal';

interface Props {
  visible: boolean;
  clienteNombre: string;
  slots: SlotsCliente;
  productos: Producto[];
  onSave: (slots: SlotsCliente) => void;
  onClose: () => void;
}

export function SlotsClienteModal({ visible, clienteNombre, slots, productos, onSave, onClose }: Props) {
  const [local, setLocal] = useState<SlotsCliente>(slots);
  const [editando, setEditando] = useState(false);
  const [pickerIndex, setPickerIndex] = useState<number | null>(null);

  function abrir() {
    setLocal(slots);
    setEditando(true);
  }

  function cerrar() {
    setEditando(false);
    setPickerIndex(null);
  }

  /** productoId -> indice (base 1) del slot que lo ocupa, excluyendo el slot abierto. */
  function ocupadosEnOtrosSlots(indice: number | null): Record<string, number> {
    const ocupados: Record<string, number> = {};
    local.forEach((producto, i) => {
      if (!producto || i === indice) return;
      ocupados[producto.id] = i + 1;
    });
    return ocupados;
  }

  return (
    <>
    <SheetModal visible={visible} onClose={onClose} maxHeight="88%">
            <View style={styles.header}>
              <View style={styles.headerMain}>
                <Text style={styles.titulo}>Productos de {clienteNombre}</Text>
                <Text style={styles.subtitulo}>Elige hasta {MAX_SLOTS} productos para la fila</Text>
              </View>
              <Pressable onPress={onClose} hitSlop={12}>
                <Text style={styles.cerrar}>Cerrar</Text>
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
              {Array.from({ length: MAX_SLOTS }, (_, indice) => {
                const producto = local[indice] ?? null;
                const fila = (
                  <View style={styles.slot}>
                    <View style={styles.slotMain}>
                      <Text style={styles.slotLabel}>Producto {indice + 1}</Text>
                      <Text style={producto ? styles.slotNombre : styles.slotVacio}>
                        {producto ? producto.nombre : 'Sin asignar'}
                      </Text>
                      {producto ? <Text style={styles.slotPrecio}>{producto.precio.toFixed(2)}</Text> : null}
                    </View>
                    {editando ? (
                      <View style={styles.acciones}>
                        <Pressable style={styles.botonMini} onPress={() => setPickerIndex(indice)}>
                          <Text style={styles.botonMiniText}>Elegir</Text>
                        </Pressable>
                        {producto ? (
                          <Pressable
                            style={styles.botonMini}
                            onPress={() => setLocal(local.map((p, i) => (i === indice ? null : p)))}
                          >
                            <Text style={[styles.botonMiniText, styles.botonQuitarText]}>Quitar</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
                return (
                  <Pressable key={indice} onPress={editando ? undefined : abrir}>
                    {fila}
                  </Pressable>
                );
              })}
            </ScrollView>

          <View style={styles.footer}>
              {!editando ? (
                <Pressable style={[styles.boton, styles.botonFantasma]} onPress={abrir}>
                  <Text style={styles.botonFantasmaText}>Editar productos</Text>
                </Pressable>
              ) : (
                <>
                  <Pressable style={[styles.boton, styles.botonFantasma]} onPress={cerrar}>
                    <Text style={styles.botonFantasmaText}>Cancelar</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.boton, styles.botonPrimario]}
                    onPress={() => {
                      onSave(local);
                      setEditando(false);
                      onClose();
                    }}
                  >
                    <Text style={styles.botonPrimarioText}>Guardar</Text>
                  </Pressable>
                </>
              )}
            </View>

    </SheetModal>

    <ProductoPicker
      visible={pickerIndex !== null}
      titulo={`Producto ${(pickerIndex ?? 0) + 1}`}
      productos={productos}
      productoIdActual={pickerIndex !== null ? local[pickerIndex]?.id ?? null : null}
      ocupados={ocupadosEnOtrosSlots(pickerIndex)}
      onSelect={(producto) => {
        if (pickerIndex === null) return;
        setLocal(local.map((p, i) => (i === pickerIndex ? producto : p)));
      }}
      onClose={() => setPickerIndex(null)}
    />
    </>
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
  titulo: { fontSize: 17, fontWeight: '700', color: '#111827' },
  subtitulo: { fontSize: 12, color: '#6b7280', marginTop: 2 },
  cerrar: { fontSize: 14, color: '#2563eb', fontWeight: '600' },
  body: { padding: 16, gap: 10 },
  slot: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 10, padding: 12, gap: 12 },
  slotMain: { flex: 1, gap: 2 },
  slotLabel: { fontSize: 11, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: 0.5 },
  slotNombre: { fontSize: 15, fontWeight: '600', color: '#111827' },
  slotVacio: { fontSize: 15, color: '#9ca3af' },
  slotPrecio: { fontSize: 13, color: '#6b7280' },
  acciones: { gap: 6 },
  botonMini: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  botonMiniText: { fontSize: 12, fontWeight: '700', color: '#374151' },
  botonQuitarText: { color: '#b91c1c' },
  footer: { flexDirection: 'row', gap: 12, padding: 16, borderTopWidth: StyleSheet.hairlineWidth },
  boton: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  botonPrimario: { backgroundColor: '#111827' },
  botonPrimarioText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  botonFantasma: { backgroundColor: '#f3f4f6' },
  botonFantasmaText: { color: '#111827', fontWeight: '600', fontSize: 15 },
});
