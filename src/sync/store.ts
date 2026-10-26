import { and, eq, isNull, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import { gastos, productos, reposicion_lineas, reposiciones, venta_lineas, ventas } from '@/db/schema';
import { newId, nowIsoUtc } from '@/repositories/base';
import type { AppliedOp } from '@/db/schema';
import type { OutboxOp, SyncMessage } from './protocol';

export type ConflictReason = 'pending-local-change' | 'timestamp-overlap' | 'apply-error';

export interface SyncConflict {
  entityType: string;
  entityId: string;
  reason: ConflictReason;
  localUpdatedAt: string | null;
  remoteUpdatedAt: string | null;
  localPayload: unknown;
  remotePayload: unknown;
  remoteOp: OutboxOp;
}

export type ApplyResult = {
  applied: AppliedOp[];
  conflicts: SyncConflict[];
};

export interface SyncStore {
  db: AppDatabase;
  hasPendingLocalOp(entityType: string, entityId: string): boolean;
  getProducto(id: string): { id: string; stock: number; updated_at: string; version: number } | null;
  updateProductoStock(id: string, delta: number, at: string): void;
  getVenta(id: string): { id: string; estado: string; updated_at: string; version: number } | null;
  createVentaFromRemote(payload: any, at: string): void;
  deleteVentaFromRemote(id: string, payload: any, at: string): void;
  getGasto(id: string): { id: string; tipo: string; producto_id: string | null; unidades: number; updated_at: string } | null;
  createGastoFromRemote(payload: any, at: string): void;
  deleteGastoFromRemote(id: string, payload: any, at: string): void;
  getReposicion(id: string): { id: string; updated_at: string; version: number } | null;
  createReposicionFromRemote(payload: any, at: string): void;
  deleteReposicionFromRemote(id: string, payload: any, at: string): void;
  getPerdida(id: string): { id: string; updated_at: string; version: number } | null;
  createPerdidaFromRemote(payload: any, at: string): void;
  deletePerdidaFromRemote(id: string, payload: any, at: string): void;
  upsertGeneric(entityType: string, entityId: string, action: string, payload: any, at: string): void;
  markApplied(op?: AppliedOp): void;
  isApplied(operationId: string): boolean;
  markSent(operationIds: string[]): void;
  recordConflict(conflict: SyncConflict): void;
  getAppliedThroughSeq(): number;
  setCursor(peerDeviceId: string, seq: number): number;
  getCursor(peerDeviceId: string): number;
}
