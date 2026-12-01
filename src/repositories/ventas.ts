import { and, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { cliente_area_venta, clientes, pagos, productos, venta_lineas, ventas } from '@/db/schema';
import type { Venta, VentaLinea } from '@/db/schema';
import { redondear } from '@/services/promociones';
import {
  debeConvertirAContado,
  estadoInicial,
  saldoInicial,
  type LineaResumen,
  type TipoVenta,
} from '@/services/ventas';
import { newId, nowIsoUtc } from './base';
import { enqueueOutboxSync } from './outbox';

export interface CrearVentaInput {
  clienteId: string;
  tipo: TipoVenta;
  lineas: LineaResumen[];
  /** Abono inicial (solo crédito). 0..total. */
  abono?: number;
  notas?: string | null;
}

export interface LineaVentaDetalle extends VentaLinea {
  productoNombre: string;
}

export interface VentaConDetalle extends Venta {
  lineas: LineaVentaDetalle[];
  clienteNombre: string;
  pagosSum: number;
}

async function areaPorDefecto(clienteId: string): Promise<string | null> {
  const db = getDb();
  const rows = await db
    .select({ areaVentaId: cliente_area_venta.area_venta_id })
    .from(cliente_area_venta)
    .where(and(eq(cliente_area_venta.cliente_id, clienteId), isNull(cliente_area_venta.deleted_at)))
    .limit(1);
  return rows[0]?.areaVentaId ?? null;
}

/** `ventas.area_venta_id` es opcional: si el cliente no tiene área, la venta se guarda sin ella. */

export async function crearVenta(input: CrearVentaInput): Promise<string> {
  const db = getDb();
  const id = newId();
  const now = nowIsoUtc();
  const total = redondear(input.lineas.reduce((acc, l) => acc + l.subtotal, 0));
  const areaId = await areaPorDefecto(input.clienteId);

  const abono = redondear(Math.max(0, input.abono ?? 0));
  if (input.tipo !== 'credito' && abono > 0) {
    throw new Error('El abono inicial solo aplica a ventas a crédito');
  }
  if (abono > total + 0.005) {
    throw new Error('El abono no puede superar el total de la venta');
  }
  const saldo = saldoInicial(input.tipo, total, abono);
  const tipoFinal = debeConvertirAContado(input.tipo, now, now, saldo) ? 'contado' : input.tipo;
  const estado = estadoInicial(tipoFinal, total, abono);
  const pagoId = abono > 0 ? newId() : null;

  db.transaction((tx) => {
    tx.insert(ventas)
      .values({
        id,
        cliente_id: input.clienteId,
        area_venta_id: areaId,
        numero: null,
        tipo: tipoFinal,
        estado,
        total,
        saldo,
        fecha_venta: now,
        notas: input.notas ?? null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        version: 1,
      })
      .run();

    for (const linea of input.lineas) {
      tx.insert(venta_lineas)
        .values({
          id: newId(),
          venta_id: id,
          producto_id: linea.productoId,
          cantidad: linea.cantidad,
          precio_unitario: linea.precioUnitario,
          subtotal: linea.subtotal,
          created_at: now,
          updated_at: now,
          deleted_at: null,
          version: 1,
        })
        .run();

      tx.update(productos)
        .set({ stock: sql`${productos.stock} - ${linea.cantidad}`, updated_at: now })
        .where(eq(productos.id, linea.productoId))
        .run();
    }

    // La venta se encola ANTES que su pago: el receptor aplica las ops en orden
    // de seq y `pagos.venta_id` tiene FK a `ventas`, asi que el pago debe llegar
    // despues de la venta o el lote entero falla.
    enqueueOutboxSync(
      {
        entity_type: 'venta',
        entity_id: id,
        action: 'create',
        payload: {
          id,
          cliente_id: input.clienteId,
          area_venta_id: areaId,
          tipo: tipoFinal,
          total,
          saldo,
          estado,
          fecha_venta: now,
          notas: input.notas ?? null,
          abono_inicial: abono,
          lineas: input.lineas.map((l) => ({
            producto_id: l.productoId,
            cantidad: l.cantidad,
            precio_unitario: l.precioUnitario,
            subtotal: l.subtotal,
          })),
        },
      },
      tx,
    );

    if (pagoId) {
      tx.insert(pagos)
        .values({
          id: pagoId,
          venta_id: id,
          cliente_id: input.clienteId,
          monto: abono,
          fecha_pago: now,
          metodo: null,
          notas: 'Abono inicial',
          created_at: now,
          updated_at: now,
          deleted_at: null,
          version: 1,
        })
        .run();

      enqueueOutboxSync(
        {
          entity_type: 'pago',
          entity_id: pagoId,
          action: 'create',
          payload: {
            id: pagoId,
            venta_id: id,
            cliente_id: input.clienteId,
            monto: abono,
            fecha_pago: now,
            metodo: null,
            notas: 'Abono inicial',
          },
        },
        tx,
      );
    }
  });

  return id;
}

export async function listVentasDeCliente(clienteId: string, limite = 20): Promise<VentaConDetalle[]> {
  const db = getDb();
  const rows = await db
    .select({ venta: ventas, clienteNombre: clientes.nombre })
    .from(ventas)
    .innerJoin(clientes, eq(clientes.id, ventas.cliente_id))
    .where(and(eq(ventas.cliente_id, clienteId), isNull(ventas.deleted_at)))
    .orderBy(desc(ventas.fecha_venta))
    .limit(limite);

  return hidratarVentas(rows);
}

/** Ventas (incluidas anuladas) dentro de [desdeIso, hastaIso), con detalle y nombre de cliente. */
export async function listVentasDelRango(desdeIso: string, hastaIso: string, limite = 500): Promise<VentaConDetalle[]> {
  const db = getDb();
  const rows = await db
    .select({ venta: ventas, clienteNombre: clientes.nombre })
    .from(ventas)
    .innerJoin(clientes, eq(clientes.id, ventas.cliente_id))
    .where(and(gte(ventas.fecha_venta, desdeIso), lt(ventas.fecha_venta, hastaIso), isNull(ventas.deleted_at)))
    .orderBy(desc(ventas.fecha_venta))
    .limit(limite);

  return hidratarVentas(rows);
}

async function hidratarVentas(
  rows: { venta: Venta; clienteNombre: string }[],
): Promise<VentaConDetalle[]> {
  if (rows.length === 0) return [];
  const db = getDb();
  const ids = rows.map((r) => r.venta.id);

  const lineas = await db
    .select({ linea: venta_lineas, productoNombre: productos.nombre })
    .from(venta_lineas)
    .leftJoin(productos, eq(productos.id, venta_lineas.producto_id))
    .where(and(sql`${venta_lineas.venta_id} IN ${ids}`, isNull(venta_lineas.deleted_at)));

  const porVenta = new Map<string, LineaVentaDetalle[]>();
  for (const { linea, productoNombre } of lineas) {
    const lista = porVenta.get(linea.venta_id) ?? [];
    lista.push({ ...linea, productoNombre: productoNombre ?? 'Producto eliminado' });
    porVenta.set(linea.venta_id, lista);
  }

  const pagosRows = await db
    .select({ venta_id: pagos.venta_id, monto: pagos.monto })
    .from(pagos)
    .where(and(inArray(pagos.venta_id, ids), isNull(pagos.deleted_at)));

  const pagosPorVenta = new Map<string, number>();
  for (const { venta_id, monto } of pagosRows) {
    if (venta_id) pagosPorVenta.set(venta_id, (pagosPorVenta.get(venta_id) ?? 0) + (monto ?? 0));
  }

  return rows.map((r) => {
    const pagosSum = pagosPorVenta.get(r.venta.id) ?? 0;
    const deuda = r.venta.estado === 'abierta' ? Math.max(0, redondear(r.venta.total - pagosSum)) : 0;
    return {
      ...r.venta,
      saldo: deuda,
      clienteNombre: r.clienteNombre,
      lineas: porVenta.get(r.venta.id) ?? [],
      pagosSum,
    };
  });
}

export async function saldoCliente(clienteId: string): Promise<number> {
  const db = getDb();
  const pagado = sql`COALESCE((SELECT SUM(${pagos.monto}) FROM ${pagos} WHERE ${pagos.venta_id} = ${ventas.id} AND ${pagos.deleted_at} IS NULL), 0)`;
  const rows = await db
    .select({ saldo: sql<number>`COALESCE(SUM(MAX(0, ${ventas.total} - ${pagado})), 0)` })
    .from(ventas)
    .where(and(eq(ventas.cliente_id, clienteId), eq(ventas.estado, 'abierta'), isNull(ventas.deleted_at)));
  return redondear(rows[0]?.saldo ?? 0);
}

/**
 * Anula una venta (soft delete lógico vía estado), devuelve el stock de cada
 * línea y encola el outbox dentro de la MISMA transacción síncrona.
 * Idempotente: si ya estaba anulada no vuelve a tocar stock ni outbox.
 */
export async function anularVenta(id: string): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();

  db.transaction((tx) => {
    const actual = tx
      .select({ estado: ventas.estado })
      .from(ventas)
      .where(and(eq(ventas.id, id), isNull(ventas.deleted_at)))
      .get();

    if (!actual || actual.estado === 'anulada') return;

    tx.update(ventas)
      .set({ estado: 'anulada', saldo: 0, updated_at: now, version: sql`${ventas.version} + 1` })
      .where(eq(ventas.id, id))
      .run();

    const aReponer = tx
      .select({ productoId: venta_lineas.producto_id, cantidad: venta_lineas.cantidad })
      .from(venta_lineas)
      .where(and(eq(venta_lineas.venta_id, id), isNull(venta_lineas.deleted_at)))
      .all();

    for (const linea of aReponer) {
      tx.update(productos)
        .set({ stock: sql`${productos.stock} + ${linea.cantidad}`, updated_at: now })
        .where(eq(productos.id, linea.productoId))
        .run();
    }

    enqueueOutboxSync(
      {
        entity_type: 'venta',
        entity_id: id,
        action: 'delete',
        payload: {
          id,
          lineas: aReponer.map((l) => ({
            producto_id: l.productoId,
            cantidad: l.cantidad,
          })),
        },
      },
      tx,
    );
  });
}
