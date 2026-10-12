import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Cliente, Producto } from '@/db/schema';
import type { SlotsCliente } from '@/repositories/slots';

const SLOT_W = 68;

interface Props {
  cliente: Cliente;
  slots: SlotsCliente;
  cantidades: Record<string, number>;
  saldo: number;
  unidades: number;
  onIncrement: (productoId: string) => void;
  onDecrement: (productoId: string) => void;
  onEditarSlots: () => void;
  onConfirmar: () => void;
}

export function VentaFila({ cliente, slots, cantidades, saldo, unidades, onIncrement, onDecrement, onEditarSlots, onConfirmar }: Props) {
  return (
    <View style={styles.row}>
      <View style={styles.clienteCol}>
        <Text style={styles.clienteNombre} numberOfLines={2}>
          {cliente.nombre}
        </Text>
        {saldo > 0 ? <Text style={styles.saldo}>debe {saldo.toFixed(2)}</Text> : null}
        <Pressable onPress={onEditarSlots} hitSlop={6}>
          <Text style={styles.editarSlots}>editar productos</Text>
        </Pressable>
        {unidades > 0 ? (
          <Pressable style={styles.botonConfirmar} onPress={onConfirmar}>
            <Text style={styles.botonConfirmarTexto}>Cobrar {unidades}</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.productosCol}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          nestedScrollEnabled
          contentContainerStyle={styles.productosScroll}
        >
          {slots.map((producto, indice) =>
            producto ? (
              <SlotProducto
                key={`${cliente.id}-${indice}-${producto.id}`}
                producto={producto}
                cantidad={cantidades[producto.id] ?? 0}
                onIncrement={() => onIncrement(producto.id)}
                onDecrement={() => onDecrement(producto.id)}
              />
            ) : (
              <View key={`${cliente.id}-vacio-${indice}`} style={styles.slotVacio}>
                <Text style={styles.slotVacioText}>+</Text>
              </View>
            ),
          )}
        </ScrollView>
      </View>
    </View>
  );
}

function SlotProducto({
  producto,
  cantidad,
  onIncrement,
  onDecrement,
}: {
  producto: Producto;
  cantidad: number;
  onIncrement: () => void;
  onDecrement: () => void;
}) {
  const activo = cantidad > 0;
  return (
    <Pressable
      onPress={onIncrement}
      onLongPress={onDecrement}
      delayLongPress={350}
      style={[styles.slot, activo ? styles.slotActivo : null]}
    >
      <View style={styles.slotImagenWrap}>
        {producto.imagen_uri ? (
          <Image
            source={{ uri: producto.imagen_uri }}
            style={styles.imagen}
            resizeMode="contain"
            accessibilityLabel={`Imagen de ${producto.nombre}`}
          />
        ) : (
          <Text style={styles.icono}>{producto.icono ?? '•'}</Text>
        )}
      </View>
      <Text style={styles.nombreProducto} numberOfLines={1}>
        {producto.nombre_corto ?? producto.nombre}
      </Text>
      <Text style={[styles.precio, activo ? styles.precioActivo : null]}>{producto.precio.toFixed(2)}</Text>
      <View style={[styles.badge, activo ? styles.badgeActivo : styles.badgeCero]}>
        <Text style={[styles.badgeTexto, activo ? styles.badgeTextoActivo : null]}>{cantidad}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  clienteCol: { width: 96, justifyContent: 'center', gap: 2 },
  clienteNombre: { fontSize: 14, fontWeight: '700', color: '#111827' },
  saldo: { fontSize: 11, color: '#b45309' },
  editarSlots: { fontSize: 10, color: '#2563eb' },
  botonConfirmar: { backgroundColor: '#111827', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, marginTop: 4 },
  botonConfirmarTexto: { color: '#ffffff', fontSize: 11, fontWeight: '700' },
  productosCol: { flex: 1 },
  productosScroll: { flexDirection: 'row', gap: 6, paddingRight: 4, alignItems: 'stretch' },
  slot: {
    width: SLOT_W,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 8,
    padding: 4,
    gap: 2,
    minHeight: 92,
  },
  slotActivo: { borderColor: '#111827', backgroundColor: '#f9fafb' },
  slotImagenWrap: {
    width: '100%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#f3f4f6',
  },
  imagen: { width: '100%', height: '100%', resizeMode: 'contain' },
  slotVacio: {
    width: SLOT_W,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#d1d5db',
    borderRadius: 8,
    minHeight: 92,
  },
  slotVacioText: { fontSize: 18, color: '#d1d5db' },
  icono: { fontSize: 20 },
  nombreProducto: { fontSize: 11, fontWeight: '600', color: '#374151', textAlign: 'center' },
  precio: { fontSize: 11, fontWeight: '700', color: '#374151' },
  precioActivo: { color: '#111827' },
  badge: { minWidth: 20, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, backgroundColor: '#f3f4f6' },
  badgeActivo: { backgroundColor: '#111827' },
  badgeCero: { backgroundColor: '#f3f4f6' },
  badgeTexto: { fontSize: 11, fontWeight: '700', color: '#9ca3af', textAlign: 'center' },
  badgeTextoActivo: { color: '#ffffff' },
});