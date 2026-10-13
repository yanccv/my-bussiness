import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { gasto_lineas, gastos, productos } from '@/db/schema';
import type { Gasto, GastoLinea } from '@/db/schema';
import {
  resumenCompra,
  resumenMateriaPrima,
  subtotalLinea,
  validarCompraProducto,
  validarMateriaPrima,
  type CompraProductoDatos,
  type LineaMateriaPrima,
} from '@/services/gastos';
import { newId, nowIsoUtc } from './base';
import { enqueueOutboxSync } from './outbox';

export interface CompraProductoInput extends CompraProductoDatos {
  notas?: string | null;
}

export interface MateriaPrimaInput {
  lineas: LineaMateriaPrima[];
  notas?: string | null;
}

export interface GastoConProducto extends Gasto {
  productoNombre: string | null;
  lineas: GastoLinea[];
}

function n(v: number | null | undefined): number {
  return Number.isFinite(v) ? (v as number) : 0;
}

/**
 * Registra la compra de un producto existente: crea el gasto y suma las unidades
 * a su stock en la MISMA transaccion sincrona. El item del outbox tambien entra
 * en la transaccion (si no, quedaria huerfano si algo falla despues).
 */
export async function registrarCompraProducto(input: CompraProductoInput): Promise<string> {
  const error = validarCompraProducto(input);
  if (error) throw new Error(error);

  const resumen = resumenCompra(input);
  const db = getDb();
  const id = newId();
  const now = nowIsoUtc();

  const cantidadUnidades = input.modo === 'unidad' ? n(input.cantidadUnidades) : null;
  const cantidadBultos = input.modo === 'bulto' ? n(input.cantidadBultos) : null;
  const unidadesPorBulto = input.modo === 'bulto' ? n(input.unidadesPorBulto) : null;

  db.transaction((tx) => {
    tx.insert(gastos)
      .values({
        id,
        tipo: 'producto',
        producto_id: input.productoId,
        modo: input.modo,
        cantidad_unidades: cantidadUnidades,
        cantidad_bultos: cantidadBultos,
        unidades_por_bulto: unidadesPorBulto,
        costo_unitario: input.costoUnitario,
        unidades: resumen.unidades,
        monto: resumen.monto,
        concepto: null,
        notas: input.notas ?? null,
        fecha_gasto: now,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        version: 1,
      })
      .run();

    tx.update(productos)
      .set({ stock: sql`${productos.stock} + ${resumen.unidades}`, updated_at: now })
      .where(eq(productos.id, input.productoId))
      .run();

    enqueueOutboxSync(
      {
        entity_type: 'gasto',
        entity_id: id,
        action: 'create',
        payload: {
          id,
          tipo: 'producto',
          producto_id: input.productoId,
          modo: input.modo,
          cantidad_unidades: cantidadUnidades,
          cantidad_bultos: cantidadBultos,
          unidades_por_bulto: unidadesPorBulto,
          costo_unitario: input.costoUnitario,
          unidades: resumen.unidades,
          monto: resumen.monto,
          notas: input.notas ?? null,
          fecha_gasto: now,
        },
      },
      tx,
    );
  });

  return id;
}

/** Registra un gasto de materia prima: solo el gasto (con sus líneas), no toca stock. */
export async function registrarMateriaPrima(input: MateriaPrimaInput): Promise<string> {
  const error = validarMateriaPrima(input.lineas);
  if (error) throw new Error(error);

  const db = getDb();
  const id = newId();
  const now = nowIsoUtc();
  const lineas = input.lineas.map((l) => ({
    id: newId(),
    nombre: l.nombre.trim(),
    cantidad: l.cantidad,
    precioUnitario: l.precioUnitario,
    subtotal: subtotalLinea(l),
  }));
  const { monto } = resumenMateriaPrima(input.lineas);

  db.transaction((tx) => {
    tx.insert(gastos)
      .values({
        id,
        tipo: 'materia_prima',
        producto_id: null,
        modo: null,
        cantidad_unidades: null,
        cantidad_bultos: null,
        unidades_por_bulto: null,
        costo_unitario: null,
        unidades: 0,
        monto,
        concepto: null,
        notas: input.notas ?? null,
        fecha_gasto: now,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        version: 1,
      })
      .run();

    for (const linea of lineas) {
      tx.insert(gasto_lineas)
        .values({
          id: linea.id,
          gasto_id: id,
          nombre: linea.nombre,
          cantidad: linea.cantidad,
          precio_unitario: linea.precioUnitario,
          subtotal: linea.subtotal,
          created_at: now,
          updated_at: now,
          deleted_at: null,
          version: 1,
        })
        .run();
    }

    enqueueOutboxSync(
      {
        entity_type: 'gasto',
        entity_id: id,
        action: 'create',
        payload: {
          id,
          tipo: 'materia_prima',
          monto,
          notas: input.notas ?? null,
          fecha_gasto: now,
          lineas: lineas.map((l) => ({
            id: l.id,
            nombre: l.nombre,
            cantidad: l.cantidad,
            precio_unitario: l.precioUnitario,
            subtotal: l.subtotal,
          })),
        },
      },
      tx,
    );
  });

  return id;
}

export async function listGastos(limite = 200): Promise<GastoConProducto[]> {
  const db = getDb();
  const rows = await db
    .select({ gasto: gastos, nombre: productos.nombre, nombreCorto: productos.nombre_corto })
    .from(gastos)
    .leftJoin(productos, eq(productos.id, gastos.producto_id))
    .where(isNull(gastos.deleted_at))
    .orderBy(desc(gastos.fecha_gasto))
    .limit(limite);

  const ids = rows.filter((r) => r.gasto.tipo === 'materia_prima').map((r) => r.gasto.id);
  const lineasPorGasto = new Map<string, GastoLinea[]>();
  if (ids.length > 0) {
    const lineas = await db
      .select()
      .from(gasto_lineas)
      .where(and(inArray(gasto_lineas.gasto_id, ids), isNull(gasto_lineas.deleted_at)));
    for (const linea of lineas) {
      const lista = lineasPorGasto.get(linea.gasto_id) ?? [];
      lista.push(linea);
      lineasPorGasto.set(linea.gasto_id, lista);
    }
  }

  return rows.map((r) => ({
    ...r.gasto,
    productoNombre: r.nombreCorto ?? r.nombre ?? null,
    lineas: lineasPorGasto.get(r.gasto.id) ?? [],
  }));
}

/**
 * Anula un gasto (soft delete). Si era compra de producto revierte el stock.
 * Idempotente: si ya estaba anulado no vuelve a tocar el stock ni el outbox.
 */
export async function anularGasto(id: string): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();

  db.transaction((tx) => {
    const actual = tx
      .select({ tipo: gastos.tipo, productoId: gastos.producto_id, unidades: gastos.unidades })
      .from(gastos)
      .where(and(eq(gastos.id, id), isNull(gastos.deleted_at)))
      .get();

    if (!actual) return;

    tx.update(gastos)
      .set({ deleted_at: now, updated_at: now, version: sql`${gastos.version} + 1` })
      .where(eq(gastos.id, id))
      .run();

    if (actual.tipo === 'producto' && actual.productoId && actual.unidades) {
      tx.update(productos)
        .set({ stock: sql`${productos.stock} - ${actual.unidades}`, updated_at: now })
        .where(eq(productos.id, actual.productoId))
        .run();
    }

    tx.update(gasto_lineas)
      .set({ deleted_at: now, updated_at: now, version: sql`${gasto_lineas.version} + 1` })
      .where(and(eq(gasto_lineas.gasto_id, id), isNull(gasto_lineas.deleted_at)))
      .run();

    enqueueOutboxSync(
      {
        entity_type: 'gasto',
        entity_id: id,
        action: 'delete',
        payload: {
          id,
          tipo: actual.tipo,
          producto_id: actual.productoId,
          unidades: actual.unidades,
        },
      },
      tx,
    );
  });
}