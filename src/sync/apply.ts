import { and, eq, isNull } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import { nowIsoUtc } from '@/repositories/base';
import { redondear } from '@/services/promociones';
import { estadoDesdeSaldo, type TipoVenta } from '@/services/ventas';
import { marcarAplicada } from '@/repositories/syncApplied';
import type { NewAppliedOp } from '@/db/schema';
import { gastos, pagos, reposiciones, ventas } from '@/db/schema';
import type { OutboxOp } from './protocol';
import type { SyncStore } from './store';
import { deltaStockGasto, deltaStockGastoDelete, deltaStockPerdida, deltaStockPerdidaDelete, deltaStockReposicion, deltaStockReposicionDelete, deltaStockVenta, deltaStockVentaDelete } from './applyStock';

const CRITICAL = new Set(['venta', 'pago', 'gasto', 'reposicion', 'perdida']);

export function isCriticalEntity(t: string): boolean {
  return CRITICAL.has(t);
}

/**
 * Recalcula `saldo`/`estado` de una venta desde su libro de pagos local. El
 * saldo de una venta a credito nunca se confia al payload: los pagos pueden
 * haberse registrado en otro dispositivo o llegar en otra op, y una venta de
 * contado no tiene pagos pero igual nace cerrada.
 */
function recalcularVentaDePago(db: AppDatabase, ventaId: string, at: string): void {
  const venta = db
    .select({ tipo: ventas.tipo, total: ventas.total, estado: ventas.estado })
    .from(ventas)
    .where(eq(ventas.id, ventaId))
    .get();
  if (!venta || venta.estado === 'anulada') return;

  const abonos = db
    .select({ monto: pagos.monto })
    .from(pagos)
    .where(and(eq(pagos.venta_id, ventaId), isNull(pagos.deleted_at)))
    .all();
  const pagado = abonos.reduce((acc, p) => acc + (p.monto ?? 0), 0);
  const tipo = venta.tipo as TipoVenta;
  const saldo = tipo === 'credito' ? Math.max(0, redondear(venta.total - pagado)) : 0;

  db.update(ventas)
    .set({ saldo, estado: estadoDesdeSaldo(tipo, saldo), updated_at: at })
    .where(eq(ventas.id, ventaId))
    .run();
}

/** Aplica el payload de una op a la entidad, sin chequear conflictos. */
export function applyEntityOp(op: OutboxOp, store: SyncStore, at: string): void {
  switch (op.entityType) {
    case 'venta':
      if (op.action === 'create') {
        store.createVentaFromRemote(op.payload, at);
        const lineas = (op.payload as any)?.lineas ?? [];
        for (const [pid, d] of deltaStockVenta(lineas)) {
          if (Math.abs(d) < 1e-9) continue;
          store.updateProductoStock(pid, d, at);
        }
      } else if (op.action === 'delete') {
        store.deleteVentaFromRemote(op.entityId, op.payload, at);
        const lineas = (op.payload as any)?.lineas ?? [];
        for (const [pid, d] of deltaStockVentaDelete(lineas)) {
          if (Math.abs(d) < 1e-9) continue;
          store.updateProductoStock(pid, d, at);
        }
      } else if (op.action === 'update') {
        const payload = op.payload as any;
        if (typeof payload?.tipo === 'string') {
          store.db
            .update(ventas)
            .set({ tipo: payload.tipo, updated_at: at })
            .where(eq(ventas.id, op.entityId))
            .run();
          recalcularVentaDePago(store.db, op.entityId, at);
        }
      }
      break;
    case 'pago':
      if (op.action === 'create') {
        const p = op.payload as any;
        const db = store.db;
        db.insert(pagos)
          .values({
            id: p.id,
            venta_id: p.venta_id,
            cliente_id: p.cliente_id ?? null,
            monto: p.monto ?? 0,
            fecha_pago: p.fecha_pago ?? at,
            metodo: p.metodo ?? null,
            notas: p.notas ?? null,
            created_at: at,
            updated_at: at,
            deleted_at: null,
            version: 1,
          })
          .onConflictDoUpdate({ target: pagos.id, set: { updated_at: at } })
          .run();
        if (typeof p.venta_id === 'string') recalcularVentaDePago(db, p.venta_id, at);
      }
      break;
    case 'gasto':
      if (op.action === 'create') {
        store.createGastoFromRemote(op.payload, at);
        for (const [pid, d] of deltaStockGasto(op.payload)) {
          if (Math.abs(d) < 1e-9) continue;
          store.updateProductoStock(pid, d, at);
        }
      } else if (op.action === 'delete') {
        store.deleteGastoFromRemote(op.entityId, op.payload, at);
        for (const [pid, d] of deltaStockGastoDelete(op.payload)) {
          if (Math.abs(d) < 1e-9) continue;
          store.updateProductoStock(pid, d, at);
        }
      }
      break;
    case 'reposicion':
      if (op.action === 'create') {
        store.createReposicionFromRemote(op.payload, at);
        const lineas = (op.payload as any)?.lineas ?? [];
        for (const [pid, d] of deltaStockReposicion(lineas)) {
          if (Math.abs(d) < 1e-9) continue;
          store.updateProductoStock(pid, d, at);
        }
      } else if (op.action === 'delete') {
        store.deleteReposicionFromRemote(op.entityId, op.payload, at);
        const lineas = (op.payload as any)?.lineas ?? [];
        for (const [pid, d] of deltaStockReposicionDelete(lineas)) {
          if (Math.abs(d) < 1e-9) continue;
          store.updateProductoStock(pid, d, at);
        }
      }
      break;
    case 'perdida':
      if (op.action === 'create') {
        store.createPerdidaFromRemote(op.payload, at);
        const lineas = (op.payload as any)?.lineas ?? [];
        for (const [pid, d] of deltaStockPerdida(lineas)) {
          if (Math.abs(d) < 1e-9) continue;
          store.updateProductoStock(pid, d, at);
        }
      } else if (op.action === 'delete') {
        store.deletePerdidaFromRemote(op.entityId, op.payload, at);
        const lineas = (op.payload as any)?.lineas ?? [];
        for (const [pid, d] of deltaStockPerdidaDelete(lineas)) {
          if (Math.abs(d) < 1e-9) continue;
          store.updateProductoStock(pid, d, at);
        }
      }
      break;
    default:
      store.upsertGeneric(op.entityType, op.entityId, op.action, op.payload, at);
      break;
  }
}

/**
 * Una op ya aplicada no se vuelve a aplicar (evita duplicar lineas y movimientos
 * de stock), pero sus datos de negocio si se pueden corregir: las ops encoladas
 * por versiones viejas no llevaban la fecha del hecho ni el estado de cobro, y
 * el receptor habia estampado la hora del sync y dejado toda venta `abierta`.
 * Se corrige la fecha y se recalcula saldo/estado desde el libro de pagos local;
 * nunca se re-insertan lineas ni se mueve stock.
 */
function repararOpAplicada(op: OutboxOp, store: SyncStore): void {
  if (op.action !== 'create') return;
  const p = op.payload as any;
  if (!p || typeof p !== 'object') return;
  const db = store.db;
  const at = nowIsoUtc();

  switch (op.entityType) {
    case 'venta':
      if (typeof p.fecha_venta === 'string') {
        db.update(ventas).set({ fecha_venta: p.fecha_venta }).where(eq(ventas.id, op.entityId)).run();
      }
      recalcularVentaDePago(db, op.entityId, at);
      break;
    case 'pago':
      if (typeof p.fecha_pago === 'string') {
        db.update(pagos).set({ fecha_pago: p.fecha_pago }).where(eq(pagos.id, op.entityId)).run();
      }
      if (typeof p.venta_id === 'string') recalcularVentaDePago(db, p.venta_id, at);
      break;
    case 'gasto':
      if (typeof p.fecha_gasto === 'string') {
        db.update(gastos).set({ fecha_gasto: p.fecha_gasto }).where(eq(gastos.id, op.entityId)).run();
      }
      break;
    case 'reposicion':
      if (typeof p.fecha === 'string') {
        db.update(reposiciones).set({ fecha: p.fecha }).where(eq(reposiciones.id, op.entityId)).run();
      }
      break;
  }
}

export function applyOp(op: OutboxOp, store: SyncStore) {
  const at = nowIsoUtc();
  const applied: NewAppliedOp[] = [];
  const conflicts: any[] = [];

  if (store.isApplied(op.operationId)) {
    repararOpAplicada(op, store);
    return { applied, conflicts };
  }

  if (isCriticalEntity(op.entityType)) {
    if (store.hasPendingLocalOp(op.entityType, op.entityId)) {
      conflicts.push({
        entityType: op.entityType,
        entityId: op.entityId,
        reason: 'pending-local-change',
        localUpdatedAt: null,
        remoteUpdatedAt: null,
        localPayload: null,
        remotePayload: op.payload,
        remoteOp: op,
      });
      store.recordConflict(conflicts[0]);
      return { applied, conflicts };
    }
  }

  applyEntityOp(op, store, at);

  const ap: NewAppliedOp = {
    operation_id: op.operationId,
    origin_device_id: op.originDeviceId,
    entity_type: op.entityType,
    entity_id: op.entityId,
    applied_at: at,
  };
  applied.push(ap);
  marcarAplicada({
    operation_id: ap.operation_id,
    origin_device_id: ap.origin_device_id,
    entity_type: ap.entity_type,
    entity_id: ap.entity_id,
  });
  store.markApplied(ap as any);

  return { applied, conflicts };
}
