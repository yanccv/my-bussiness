import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { AreaVenta } from '@/db/schema';
import { listAreas, listAreasDeCliente } from '@/repositories/areas';
import { assignClienteToArea, removeClienteFromArea } from '@/repositories/clientes';
import { SheetModal } from '@/components/SheetModal';

interface Props {
  visible: boolean;
  clienteId: string | null;
  clienteNombre: string;
  onClose: () => void;
  onChanged?: () => void;
}

export function AreasClienteModal({ visible, clienteId, clienteNombre, onClose, onChanged }: Props) {
  const [areas, setAreas] = useState<AreaVenta[]>([]);
  const [seleccionadas, setSeleccionadas] = useState<Set<string>>(new Set());
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    if (!clienteId) return;
    try {
      const [todas, delCliente] = await Promise.all([listAreas(), listAreasDeCliente(clienteId)]);
      setAreas(todas);
      setSeleccionadas(new Set(delCliente.map((a) => a.id)));
    } finally {
      setCargando(false);
    }
  }, [clienteId]);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void cargar();
    });
    return () => {
      active = false;
    };
  }, [visible, cargar]);

  async function toggle(area: AreaVenta) {
    if (!clienteId) return;
    const activo = seleccionadas.has(area.id);
    setSeleccionadas((prev) => {
      const next = new Set(prev);
      if (activo) next.delete(area.id);
      else next.add(area.id);
      return next;
    });
    if (activo) {
      await removeClienteFromArea(clienteId, area.id);
    } else {
      await assignClienteToArea(clienteId, area.id);
    }
    onChanged?.();
  }

  return (
    <SheetModal visible={visible} onClose={onClose} maxHeight="80%">
            <View style={styles.header}>
              <View style={styles.headerMain}>
                <Text style={styles.titulo}>Áreas de {clienteNombre}</Text>
                <Text style={styles.subtitulo}>Un cliente puede pertenecer a varias áreas</Text>
              </View>
              <Pressable onPress={onClose} hitSlop={12}>
                <Text style={styles.cerrar}>Cerrar</Text>
              </Pressable>
            </View>

            {cargando ? (
              <Text style={styles.vacio}>Cargando…</Text>
            ) : areas.length === 0 ? (
              <Text style={styles.vacio}>Primero crea un área en la pestaña Áreas.</Text>
            ) : (
              <ScrollView>
                {areas.map((area) => {
                  const marcado = seleccionadas.has(area.id);
                  return (
                    <Pressable key={area.id} style={styles.item} onPress={() => toggle(area)}>
                      <View style={[styles.check, marcado ? styles.checkActivo : null]}>
                        {marcado ? <Text style={styles.checkText}>✓</Text> : null}
                      </View>
                      <Text style={styles.itemNombre}>{area.nombre}</Text>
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
  item: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, gap: 12 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#d1d5db',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkActivo: { backgroundColor: '#111827', borderColor: '#111827' },
  checkText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  itemNombre: { fontSize: 15, color: '#111827' },
  vacio: { padding: 24, textAlign: 'center', color: '#6b7280', fontSize: 14 },
});