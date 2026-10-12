import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { BotonAgregar } from '@/components/BotonAgregar';
import { PromocionFormModal, valoresIniciales, type PromocionFormValues } from '@/components/PromocionFormModal';
import { useAsyncData, useDatabase } from '@/hooks/data';
import { listProductos } from '@/repositories/productos';
import {
  createPromocion,
  listPromociones,
  setPromocionActiva,
  softDeletePromocion,
  updatePromocion,
  type PromocionConDetalle,
} from '@/repositories/promociones';
import { parsearFecha } from '@/services/fechas';
import { etiquetaVigencia, evaluarVigencia, formatearFecha, hoyIso, validarValor } from '@/services/promociones';

export default function PromocionesScreen() {
  const { state } = useDatabase();
  const hoy = hoyIso();

  const loader = useCallback(async () => {
    const [promos, prods] = await Promise.all([listPromociones(), listProductos()]);
    return { promos, prods };
  }, []);
  const { data, loading, error, reload } = useAsyncData(loader);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PromocionConDetalle | null>(null);
  const [values, setValues] = useState<PromocionFormValues>(valoresIniciales);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function openCreate() {
    setEditing(null);
    setValues(valoresIniciales());
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(promo: PromocionConDetalle) {
    setEditing(promo);
    const slots: { productoId: string | null; cantidad: string }[] = promo.items.map((i) => ({
      productoId: i.producto_id,
      cantidad: String(i.cantidad),
    }));
    while (slots.length < 2) slots.push({ productoId: null, cantidad: '1' });
    setValues({
      nombre: promo.nombre,
      descripcion: promo.descripcion ?? '',
      tipo: promo.tipo_descuento as PromocionFormValues['tipo'],
      valor: String(promo.valor),
      fechaInicio: formatearFecha(promo.fecha_inicio),
      fechaFin: formatearFecha(promo.fecha_fin),
      activa: promo.activa,
      slots: slots.slice(0, 2),
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function onSubmit() {
    const nombre = values.nombre.trim();
    if (!nombre) {
      setFormError('El nombre es obligatorio');
      return;
    }

    const valor = Number(values.valor.replace(',', '.'));
    const errorValor = validarValor(values.tipo, valor);
    if (errorValor) {
      setFormError(errorValor);
      return;
    }

    const fechaInicio = parsearFecha(values.fechaInicio);
    if (!fechaInicio) {
      setFormError('Fecha de inicio inválida (usa DD/MM/AAAA)');
      return;
    }
    const fechaFin = parsearFecha(values.fechaFin);
    if (!fechaFin) {
      setFormError('Fecha de fin inválida (usa DD/MM/AAAA)');
      return;
    }
    if (fechaFin < fechaInicio) {
      setFormError('La fecha de fin no puede ser anterior a la de inicio');
      return;
    }

    const items = values.slots
      .map((slot) => ({ productoId: slot.productoId, cantidad: Number(slot.cantidad.replace(',', '.')) }))
      .filter((slot): slot is { productoId: string; cantidad: number } => slot.productoId !== null);

    if (items.length === 0) {
      setFormError('Elige al menos un producto');
      return;
    }
    if (items.some((i) => !Number.isFinite(i.cantidad) || i.cantidad <= 0)) {
      setFormError('Las cantidades deben ser mayores a 0');
      return;
    }
    if (new Set(items.map((i) => i.productoId)).size !== items.length) {
      setFormError('No repitas el mismo producto en el paquete');
      return;
    }

    setBusy(true);
    setFormError(null);
    try {
      const payload = {
        nombre,
        descripcion: values.descripcion,
        tipo_descuento: values.tipo,
        valor,
        fecha_inicio: fechaInicio,
        fecha_fin: fechaFin,
        activa: values.activa,
        items,
      };
      if (editing) {
        await updatePromocion(editing.id, payload);
      } else {
        await createPromocion(payload);
      }
      setModalOpen(false);
      await reload();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete(promo: PromocionConDetalle) {
    Alert.alert('Eliminar promoción', `¿Eliminar "${promo.nombre}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          await softDeletePromocion(promo.id);
          await reload();
        },
      },
    ]);
  }

  async function toggleActiva(promo: PromocionConDetalle) {
    await setPromocionActiva(promo.id, !promo.activa);
    await reload();
  }

  const promos = data?.promos ?? [];
  const productos = data?.prods ?? [];

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          title: 'Promociones',
          headerRight: () => <BotonAgregar onPress={openCreate} />,
        }}
      />

      {state !== 'ready' ? <Text style={styles.message}>Preparando base de datos…</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {state === 'ready' && !loading && promos.length === 0 ? (
        <Text style={styles.message}>
          Aún no hay promociones. Toca el + para crear una. Necesitas al menos un producto registrado.
        </Text>
      ) : null}

      <FlatList
        data={promos}
        keyExtractor={(item) => item.id}
        contentContainerStyle={promos.length === 0 ? styles.emptyList : undefined}
        renderItem={({ item }) => (
          <PromocionRow
            promo={item}
            hoy={hoy}
            onPress={() => openEdit(item)}
            onLongPress={() => confirmDelete(item)}
            onToggle={() => toggleActiva(item)}
          />
        )}
        ListFooterComponent={
          promos.length > 0 ? (
            <View style={styles.footer}>
              <Text style={styles.hint}>Toca para editar · mantén pulsado para eliminar</Text>
            </View>
          ) : null
        }
      />

      <PromocionFormModal
        visible={modalOpen}
        title={editing ? 'Editar promoción' : 'Nueva promoción'}
        submitLabel={editing ? 'Guardar cambios' : 'Agregar'}
        busy={busy}
        error={formError}
        productos={productos}
        values={values}
        onChange={setValues}
        onSubmit={onSubmit}
        onClose={() => setModalOpen(false)}
      />
    </View>
  );
}

function PromocionRow({
  promo,
  hoy,
  onPress,
  onLongPress,
  onToggle,
}: {
  promo: PromocionConDetalle;
  hoy: string;
  onPress: () => void;
  onLongPress: () => void;
  onToggle: () => void;
}) {
  const motivo = evaluarVigencia(promo, hoy);
  const activa = motivo === 'ok';
  const nombres = new Map(promo.productos.map((p) => [p.id, p.nombre]));

  return (
    <Pressable style={styles.row} onPress={onPress} onLongPress={onLongPress}>
      <View style={styles.rowHeader}>
        <Text style={styles.nombre}>{promo.nombre}</Text>
        <View style={[styles.badge, activa ? styles.badgeActiva : styles.badgeInactiva]}>
          <Text style={[styles.badgeText, activa ? styles.badgeTextActiva : styles.badgeTextInactiva]}>
            {etiquetaVigencia(motivo)}
          </Text>
        </View>
      </View>

      <Text style={styles.productosTexto}>
        {promo.items.length > 0
          ? promo.items.map((i) => `${i.cantidad}× ${nombres.get(i.producto_id) ?? 'Producto eliminado'}`).join(' + ')
          : 'Sin productos'}
      </Text>

      <View style={styles.rowFooter}>
        <Text style={styles.fechas}>
          {formatearFecha(promo.fecha_inicio)} → {formatearFecha(promo.fecha_fin)}
        </Text>
        <View style={styles.precios}>
          {promo.calculo && promo.calculo.descuento > 0 ? (
            <Text style={styles.precioTachado}>{promo.calculo.precioLista.toFixed(2)}</Text>
          ) : null}
          <Text style={styles.precio}>{promo.calculo?.precioPromocional.toFixed(2) ?? '—'}</Text>
        </View>
      </View>

      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>{promo.activa ? 'Activa' : 'Desactivada'}</Text>
        <Switch value={promo.activa} onValueChange={onToggle} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  row: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, gap: 6 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  nombre: { fontSize: 16, fontWeight: '700', color: '#111827', flex: 1 },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeActiva: { backgroundColor: '#dcfce7' },
  badgeInactiva: { backgroundColor: '#f3f4f6' },
  badgeText: { fontSize: 11, fontWeight: '700' },
  badgeTextActiva: { color: '#166534' },
  badgeTextInactiva: { color: '#6b7280' },
  productosTexto: { fontSize: 13, color: '#374151' },
  rowFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  fechas: { fontSize: 12, color: '#6b7280' },
  precios: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  precioTachado: { fontSize: 13, color: '#9ca3af', textDecorationLine: 'line-through' },
  precio: { fontSize: 17, fontWeight: '800', color: '#111827' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchLabel: { fontSize: 12, color: '#6b7280' },
  message: { padding: 24, textAlign: 'center', color: '#6b7280', fontSize: 14 },
  error: { padding: 16, color: '#b91c1c' },
  emptyList: { flexGrow: 1 },
  footer: { padding: 16 },
  hint: { fontSize: 12, color: '#9ca3af' },
});
