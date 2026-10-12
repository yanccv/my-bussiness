import { randomUUID } from 'expo-crypto';

export type OperationAction = 'create' | 'update' | 'delete';

export function newId(): string {
  return randomUUID();
}

export function nowIsoUtc(): string {
  return new Date().toISOString();
}