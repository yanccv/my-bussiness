import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useFocusEffect } from 'expo-router';
import { ConfirmarVentaModal } from '@/components/ConfirmarVentaModal';
import { SlotsClienteModal } from '@/components/SlotsClienteModal';
import { VentaFila } from '@/components/VentaFila';
import { useAsyncData, useDatabase } from '@/hooks/data';
import { listClientes } from '@/repositories/clientes';
import { listAreas, listAreasPorCliente } from '@/repositories/areas';
import { listProductos } from '@/repositories/productos';
import { listPromociones } from '@/repositories/promociones';
import { getSlotsClientes, setSlotsCliente, type SlotsCliente } from '@/repositories/slots';
import { slotsVacios } from '@/services/slots';
import { agruparClientesPorArea, type GrupoClientes } from '@/services/agrupacion';
import { getTempCarrito, setTempCarrito, clearTempCarrito, getAreaAbierta, setAreaAbierta as persistirAreaAbierta } from '@/repositories/temp';
import { crearVenta, saldoCliente } from '@/repositories/ventas';
import { hoyIso } from '@/services/promociones';
import {
  carritoDeCliente,
  claveLinea,
  itemsDesdeCarrito,
  unidadesCarrito,
  type Carrito,
  type CarritoItem,
  type PromocionDisponible,
  type ResumenVenta,
  type TipoVenta,
} from '@/services/ventas';
import type { Cliente, Producto } from '@/db/schema';

interface PantallaData {
  clientes: Cliente[];
  productos: Producto[];
  slots: Map<string, SlotsCliente>;
  saldos: Record<string, number>;
  promociones: Record<string, PromocionDisponible>;
  grupos: GrupoClientes[];
}

const SLOT_VACIO: SlotsCliente = slotsVacios();
const CLAVE_SIN_AREA = '__sin_area__';

type ItemLista =
  | { kind: 'grupo'; clave: string; nombre: string; cantidad: number }
  | { kind: 'cliente'; cliente: Cliente };

export default function VentasScreen() {
  const { state } = useDatabase();
  const hoy = hoyIso();

  const loader = useCallback(async (): Promise<PantallaData> => {
    const clientes = await listClientes();
    const [productos, saldos, promociones, areas, pertenencias] = await Promise.all([
      listProductos(),
      Promise.all(clientes.map(async (c) => [c.id, await saldoCliente(c.id)] as const)),
      listPromociones(),
      listAreas(),
      listAreasPorCliente(),
    ]);

    const slots = await getSlotsClientes(clientes.map((c) => c.id));
    for (const cliente of clientes) {
      if (!slots.has(cliente.id)) slots.set(cliente.id, SLOT_VACIO);
    }

    const vigentes: Record<string, PromocionDisponible> = {};
    for (const promo of promociones) {
      if (!promo.activa || !promo.calculo) continue;
      if (promo.fecha_inicio > hoy || promo.fecha_fin < hoy) continue;
      vigentes[promo.id] = { promocionId: promo.id, nombre: promo.nombre, calculo: promo.calculo };
    }

    return {
      clientes,
      productos,
      slots,
      saldos: Object.fromEntries(saldos),
      promociones: vigentes,
      grupos: agruparClientesPorArea(clientes, areas, pertenencias),
    };
  }, [hoy]);

  const { data, loading, error, reload } = useAsyncData(loader);

  // El tab navigator mantiene esta pantalla montada, asi que sin esto un cliente
  // o producto creado en otra pestana no aparece al volver a Ventas.
  const [carrito, setCarrito] = useState<Carrito>({});
  const [areaAbierta, setAreaAbierta] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const guardado = await getTempCarrito();
        if (guardado && Object.keys(guardado).length > 0) {
          setCarrito(guardado);
        }
        setAreaAbierta(await getAreaAbierta());
        await reload();
      })();
    }, [reload]),
  );

  const items = useMemo<ItemLista[]>(() => {
    const lista: ItemLista[] = [];
    for (const grupo of data?.grupos ?? []) {
      const clave = grupo.areaId ?? CLAVE_SIN_AREA;
      lista.push({ kind: 'grupo', clave, nombre: grupo.nombre, cantidad: grupo.clientes.length });
      if (clave === areaAbierta) {
        for (const cliente of grupo.clientes) lista.push({ kind: 'cliente', cliente });
      }
    }
    return lista;
  }, [data, areaAbierta]);

  function alternarArea(clave: string) {
    const siguiente = areaAbierta === clave ? null : clave;
    setAreaAbierta(siguiente);
    void persistirAreaAbierta(siguiente);
  }
  const [clienteConfirmando, setClienteConfirmando] = useState<Cliente | null>(null);
  const [editandoSlots, setEditandoSlots] = useState<Cliente | null>(null);

  const catalogo = useMemo(
    () => new Map((data?.productos ?? []).map((p) => [p.id, { nombre: p.nombre, precio: p.precio }])),
    [data],
  );

  const stockProductos = useMemo(() => {
    const resultado: Record<string, number> = {};
    for (const p of data?.productos ?? []) resultado[p.id] = p.stock;
    return resultado;
  }, [data]);

  const itemsPorCliente = useMemo(() => {
    const resultado: Record<string, CarritoItem[]> = {};
    for (const cliente of data?.clientes ?? []) {
      resultado[cliente.id] = itemsDesdeCarrito(carritoDeCliente(carrito, cliente.id), catalogo);
    }
    return resultado;
  }, [data, carrito, catalogo]);

  const unidadesPorCliente = useMemo(() => {
    const resultado: Record<string, number> = {};
    for (const cliente of data?.clientes ?? []) {
      resultado[cliente.id] = unidadesCarrito(carritoDeCliente(carrito, cliente.id));
    }
    return resultado;
  }, [data, carrito]);

  const unidades = useMemo(
    () => Object.values(carrito).reduce((acc, n) => acc + (n > 0 ? n : 0), 0),
    [carrito],
  );

  function incrementar(clienteId: string, productoId: string) {
    setCarrito((prev) => {
      const clave = claveLinea(clienteId, productoId);
      const siguiente = { ...prev, [clave]: (prev[clave] ?? 0) + 1 };
      void setTempCarrito(siguiente);
      return siguiente;
    });
  }

  function decrementar(clienteId: string, productoId: string) {
    setCarrito((prev) => {
      const clave = claveLinea(clienteId, productoId);
      const actual = prev[clave] ?? 0;
      if (actual <= 0) return prev;
      const siguiente = { ...prev };
      if (actual === 1) delete siguiente[clave];
      else siguiente[clave] = actual - 1;
      void setTempCarrito(siguiente);
      return siguiente;
    });
  }

  function cantidadesDe(clienteId: string): Record<string, number> {
    const resultado: Record<string, number> = {};
    for (const item of itemsPorCliente[clienteId] ?? []) {
      resultado[item.productoId] = item.cantidad;
    }
    return resultado;
  }

  function unidadesDe(clienteId: string): number {
    return unidadesPorCliente[clienteId] ?? 0;
  }

  async function confirmar(tipo: TipoVenta, notas: string | null, resumen: ResumenVenta, abono: number) {
    if (!clienteConfirmando) return;
    await crearVenta({ clienteId: clienteConfirmando.id, tipo, lineas: resumen.lineas, abono, notas });
    setCarrito((prev) => {
      const siguiente = { ...prev };
      for (const linea of resumen.lineas) delete siguiente[claveLinea(clienteConfirmando.id, linea.productoId)];
      void setTempCarrito(siguiente);
      return siguiente;
    });
    setClienteConfirmando(null);
    await reload();
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: 'Ventas' }} />

      {state !== 'ready' ? <Text style={styles.message}>Preparando base de datos…</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {state === 'ready' && !loading && (data?.clientes.length ?? 0) === 0 ? (
        <Text style={styles.message}>Primero registra clientes en Maestros › Clientes.</Text>
      ) : null}
      {state === 'ready' && !loading && (data?.productos.length ?? 0) === 0 ? (
        <Text style={styles.message}>Primero registra productos en Maestros › Productos.</Text>
      ) : null}

      <FlatList
        data={items}
        keyExtractor={(item) => (item.kind === 'grupo' ? `g:${item.clave}` : `c:${item.cliente.id}`)}
        contentContainerStyle={(data?.clientes.length ?? 0) === 0 ? styles.emptyList : undefined}
        renderItem={({ item }) => {
          if (item.kind === 'grupo') {
            const abierto = item.clave === areaAbierta;
            return (
              <Pressable style={styles.grupoHeader} onPress={() => alternarArea(item.clave)}>
                <Text style={styles.grupoChevron}>{abierto ? '▾' : '▸'}</Text>
                <Text style={styles.grupoNombre}>{item.nombre}</Text>
                <Text style={styles.grupoConteo}>{item.cantidad}</Text>
              </Pressable>
            );
          }
          const cliente = item.cliente;
          return (
            <VentaFila
              cliente={cliente}
              slots={data?.slots.get(cliente.id) ?? SLOT_VACIO}
              cantidades={cantidadesDe(cliente.id)}
              saldo={data?.saldos[cliente.id] ?? 0}
              unidades={unidadesDe(cliente.id)}
              onIncrement={(productoId) => incrementar(cliente.id, productoId)}
              onDecrement={(productoId) => decrementar(cliente.id, productoId)}
              onEditarSlots={() => setEditandoSlots(cliente)}
              onConfirmar={() => setClienteConfirmando(cliente)}
            />
          );
        }}
        ListFooterComponent={
          <View style={styles.pieFila}>
            <Text style={styles.pieTexto}>
              {unidades} unidad(es) en el carrito · toca un producto para sumar, mantén pulsado para restar
            </Text>
            {unidades > 0 ? (
              <Pressable style={styles.botonLimpiar} onPress={async () => {
                setCarrito({});
                await clearTempCarrito();
              }}>
                <Text style={styles.botonLimpiarTexto}>Limpiar todo</Text>
              </Pressable>
            ) : null}
          </View>
        }
      />

      {clienteConfirmando ? (
        <ConfirmarVentaModal
          visible
          cliente={clienteConfirmando}
          items={itemsPorCliente[clienteConfirmando.id] ?? []}
          disponibles={data?.promociones ?? {}}
          stock={stockProductos}
          onConfirmar={confirmar}
          onClose={() => setClienteConfirmando(null)}
        />
      ) : null}

      {editandoSlots && data ? (
        <SlotsClienteModal
          visible
          clienteNombre={editandoSlots.nombre}
          slots={data.slots.get(editandoSlots.id) ?? SLOT_VACIO}
          productos={data.productos}
          onClose={() => setEditandoSlots(null)}
          onSave={async (slots) => {
            await setSlotsCliente(editandoSlots.id, slots);
            await reload();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  message: { padding: 24, textAlign: 'center', color: '#6b7280', fontSize: 14 },
  error: { padding: 16, color: '#b91c1c' },
  emptyList: { flexGrow: 1 },
  grupoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#f3f4f6',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#e5e7eb',
  },
  grupoChevron: { fontSize: 12, color: '#6b7280', width: 14 },
  grupoNombre: { flex: 1, fontSize: 15, fontWeight: '700', color: '#111827' },
  grupoConteo: { fontSize: 12, color: '#6b7280' },
  pieFila: { padding: 16, gap: 8 },
  pieTexto: { fontSize: 12, color: '#9ca3af' },
  botonLimpiar: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#f3f4f6' },
  botonLimpiarTexto: { fontSize: 11, color: '#374151', fontWeight: '600' },
});