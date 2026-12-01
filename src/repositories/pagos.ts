import { and, eq, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { pagos, ventas } from '@/db/schema';
import { calcSaldo } from '@/services/totals';
import { debeConvertirAContado } from '@/services/ventas';
import { newId, nowIsoUtc } from './base';
import { enqueueOutboxSync } from './outbox';

export interface RegistrarPagoInput {
  ventaId: string;
  clienteId: string;
  monto: number;
  metodo?: string | null;
  notas?: string | null;
}

/** Tolerancia en valor absoluto para absorber redondeos de punto flotante. */
const TOLERANCIA = 0.005;

/**
 * Registra un abono o pago total de una venta. El saldo real siempre se deriva
 * del libro de `pagos` (fuente de verdad), no del campo denormalizado
 * `ventas.saldo`, para que UI y validacion nunca se desincronicen.
 *
 * La transaccion usa la API sincrona del driver expo-sqlite: con un callback
 * `async` el COMMIT ocurre antes de terminar y un fallo no revierte.
 */
export async function registrarPago(input: RegistrarPagoInput): Promise<void> {
  if (!(input.monto > 0)) throw new Error('El monto debe ser mayor a 0');
  const db = getDb();
  const now = nowIsoUtc();

  db.transaction((tx) => {
    const venta = tx
      .select({ id: ventas.id, total: ventas.total, tipo: ventas.tipo, fecha_venta: ventas.fecha_venta })
      .from(ventas)
      .where(and(eq(ventas.id, input.ventaId), isNull(ventas.deleted_at)))
      .get();

    if (!venta) throw new Error('Venta no encontrada');

    const abonos = tx
      .select({ monto: pagos.monto })
      .from(pagos)
      .where(and(eq(pagos.venta_id, venta.id), isNull(pagos.deleted_at)))
      .all()
      .map((p) => p.monto);

    const saldoActual = calcSaldo(venta.total, abonos);
    if (input.monto > saldoActual + TOLERANCIA) {
      throw new Error('El monto excede la deuda pendiente');
    }

    const saldoNuevo = calcSaldo(venta.total, [...abonos, input.monto]);
    const convertirAContado = debeConvertirAContado(
      venta.tipo,
      venta.fecha_venta,
      now,
      saldoNuevo,
    );

    const pagoId = newId();

    tx.insert(pagos)
      .values({
        id: pagoId,
        venta_id: input.ventaId,
        cliente_id: input.clienteId,
        monto: input.monto,
        fecha_pago: now,
        metodo: input.metodo ?? null,
        notas: input.notas ?? null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        version: 1,
      })
      .run();

    tx.update(ventas)
      .set({
        saldo: Math.max(0, saldoNuevo),
        estado: saldoNuevo <= TOLERANCIA ? 'cerrada' : 'abierta',
        ...(convertirAContado ? { tipo: 'contado' as const } : {}),
        updated_at: now,
        version: sql`${ventas.version} + 1`,
      })
      .where(eq(ventas.id, venta.id))
      .run();

    if (convertirAContado) {
      enqueueOutboxSync(
        {
          entity_type: 'venta',
          entity_id: venta.id,
          action: 'update',
          payload: { tipo: 'contado' },
        },
        tx,
      );
    }

    enqueueOutboxSync(
      {
        entity_type: 'pago',
        entity_id: pagoId,
        action: 'create',
        payload: {
          id: pagoId,
          venta_id: input.ventaId,
          cliente_id: input.clienteId,
          monto: input.monto,
          fecha_pago: now,
          metodo: input.metodo ?? null,
          notas: input.notas ?? null,
        },
      },
      tx,
    );
  });
}
