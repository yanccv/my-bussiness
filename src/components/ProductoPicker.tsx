import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Producto } from '@/db/schema';
import { SheetModal } from '@/components/SheetModal';

interface Props {
  visible: boolean;
  titulo: string;
  productos: Producto[];
  productoIdActual: string | null;
  /** productoId -> indice del slot (base 1) que ya lo ocupa, para no repetirlo sin querer. */
  ocupados?: Record<string, number>;
  onSelect: (producto: Producto) => void;
  onClose: () => void;
}

export function ProductoPicker({ visible, titulo, productos, productoIdActual, ocupados, onSelect, onClose }: Props) {
  return (
    <SheetModal visible={visible} onClose={onClose} maxHeight="80%">
      <View style={styles.header}>
        <Text style={styles.titulo}>{titulo}</Text>
        <Pressable onPress={onClose} hitSlop={12}>
          <Text style={styles.cerrar}>Cerrar</Text>
        </Pressable>
      </View>

      {productos.length === 0 ? (
        <Text style={styles.vacio}>Primero registra productos en la pestaña Productos.</Text>
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.bodyScroll}>
          {productos.map((p) => {
            const slot = ocupados?.[p.id];
            const esActual = p.id === productoIdActual;
            return (
              <Pressable
                key={p.id}
                style={[styles.item, esActual ? styles.itemActual : null]}
                onPress={() => {
                  onSelect(p);
                  onClose();
                }}
              >
                <View style={styles.itemMain}>
                  <Text style={styles.nombre}>{p.nombre}</Text>
                  <Text style={styles.meta}>{p.stock} en stock</Text>
                  {slot !== undefined ? (
                    <Text style={[styles.ocupado, esActual ? styles.ocupadoActual : null]}>
                      Ya elegido en Producto {slot}
                    </Text>
                  ) : null}
                </View>
                <Text style={styles.precio}>{p.precio.toFixed(2)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </SheetModal>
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
  titulo: { fontSize: 17, fontWeight: '700', color: '#111827' },
  cerrar: { fontSize: 14, color: '#2563eb', fontWeight: '600' },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  itemActual: { backgroundColor: '#eff6ff' },
  itemMain: { flex: 1, gap: 2 },
  ocupado: { fontSize: 11, color: '#b45309', fontWeight: '600' },
  ocupadoActual: { color: '#1d4ed8' },
  nombre: { fontSize: 15, fontWeight: '600', color: '#111827' },
  meta: { fontSize: 12, color: '#6b7280' },
  precio: { fontSize: 15, fontWeight: '700', color: '#111827' },
  vacio: { padding: 24, textAlign: 'center', color: '#6b7280', fontSize: 14 },
  bodyScroll: { flexGrow: 1 },
});