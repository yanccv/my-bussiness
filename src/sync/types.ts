export type EntityType = 'cliente' | 'producto' | 'area_venta' | 'cliente_area_venta' | 'venta' | 'venta_linea' | 'pago' | 'gasto' | 'reposicion' | 'perdida' | 'cliente_slot_productos' | 'promocion' | 'promocion_item';
export type Action = 'create' | 'update' | 'delete';
export type ConflictResolution = 'local' | 'remote' | 'merge';

export interface ChangeEvent {
  entityType: EntityType;
  entityId: string;
  action: Action;
  updatedAt: string; // ISO8601 UTC
}

export interface Conflict {
  entityType: EntityType;
  entityId: string;
  localUpdatedAt: string;
  remoteUpdatedAt: string;
  localPayload: unknown;
  remotePayload: unknown;
}

export interface ResolutionChoice {
  resolution: ConflictResolution;
  mergedPayload?: unknown;
}
