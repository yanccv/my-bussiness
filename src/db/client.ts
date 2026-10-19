import * as SQLite from 'expo-sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { randomUUID } from 'expo-crypto';
import * as schema from './schema';
import { migrations } from './migrations';
import { LEGACY_DEVICE_ID, planDeviceId } from '@/sync/deviceId';

const DB_NAME = 'mybusiness.db';

export type AppDatabase = ReturnType<typeof drizzle<typeof schema>>;

let instance: AppDatabase | null = null;
let sqliteInstance: SQLite.SQLiteDatabase | null = null;
let ready = false;
let initError: string | null = null;
let bloqueoRestauracion = false;

/**
 * Mientras dure la restauracion nadie puede reabrir la base: si alguien la
 * reabre entre `closeDb()` y el reemplazo del archivo, esa conexion queda
 * apuntando al archivo viejo (ya reemplazado) y SQLite empieza a responder
 * "attempt to write a read-only database".
 */
export function bloquearBase(bloqueado: boolean): void {
  bloqueoRestauracion = bloqueado;
}

export function getSqlite(): SQLite.SQLiteDatabase {
  if (bloqueoRestauracion) {
    throw new Error('Base de datos no disponible durante la restauracion');
  }
  if (!sqliteInstance) {
    sqliteInstance = SQLite.openDatabaseSync(DB_NAME);
  }
  return sqliteInstance;
}

export function getDb(): AppDatabase {
  if (!instance) {
    instance = drizzle(getSqlite(), { schema });
  }
  if (!ready) {
    applyMigrations();
    ensureDevice();
    repairPhantomPayments();
    ready = true;
  }
  return instance;
}

function tableExists(sqlite: SQLite.SQLiteDatabase, name: string): boolean {
  const row = sqlite.getFirstSync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
    name,
  );
  return row !== null;
}

export function applyMigrations(): void {
  const sqlite = getSqlite();
  sqlite.execSync('PRAGMA journal_mode = WAL;');
  sqlite.execSync('PRAGMA foreign_keys = ON;');

  if (!tableExists(sqlite, '__drizzle_migrations')) {
    sqlite.execSync(
      'CREATE TABLE IF NOT EXISTS `__drizzle_migrations` (`id` integer PRIMARY KEY AUTOINCREMENT, `hash` text NOT NULL, `created_at` numeric)',
    );
  }

  const appliedRows = sqlite.getAllSync<{ hash: string }>('SELECT `hash` FROM `__drizzle_migrations`');
  const applied = new Set(appliedRows.map((r) => r.hash));

  for (const migration of migrations) {
    if (applied.has(migration.name)) continue;
    sqlite.withTransactionSync(() => {
      for (const statement of migration.statements) {
        sqlite.execSync(statement);
      }
      sqlite.runSync('INSERT INTO `__drizzle_migrations` (`hash`, `created_at`) VALUES (?, ?)', [
        migration.name,
        Date.now(),
      ]);
    });
  }
}

function ensureDevice(): void {
  const sqlite = getSqlite();
  const rows = sqlite.getAllSync<{ device_id: string }>('SELECT `device_id` FROM `device_meta`');
  const plan = planDeviceId(rows.map((r) => r.device_id), () => randomUUID());
  const now = new Date().toISOString();

  if (plan.action === 'insert') {
    sqlite.runSync(
      'INSERT INTO `device_meta` (`id`, `device_id`, `last_seq`, `created_at`, `updated_at`) VALUES (?, ?, 0, ?, ?)',
      [randomUUID(), plan.deviceId, now, now],
    );
    return;
  }

  if (plan.action === 'update') {
    sqlite.runSync('UPDATE `device_meta` SET `device_id` = ?, `updated_at` = ? WHERE `device_id` = ?', [
      plan.deviceId,
      now,
      LEGACY_DEVICE_ID,
    ]);
  }
}

/**
 * Reparacion de una sola vez: `db.transaction(async cb)` del driver expo-sqlite
 * hacia COMMIT antes de terminar el callback, asi que un abono fallido insertaba
 * la fila en `pagos` y luego no revertia (el UPDATE fallaba y no volvia atras).
 * Como la unica ruta que escribe `pagos` es `registrarPago` y nunca completo,
 * todas las filas existentes son fantasmas: se borran y se restaura el saldo de
 * las ventas a credito.
 */
function repairPhantomPayments(): void {
  const sqlite = getSqlite();
  const key = 'repair_pagos_huerfanos_v1';
  const done = sqlite.getFirstSync<{ key: string }>('SELECT `key` FROM `sync_meta` WHERE `key` = ?', key);
  if (done) return;

  sqlite.withTransactionSync(() => {
    sqlite.execSync('DELETE FROM `pagos`');
    sqlite.runSync('DELETE FROM `outbox` WHERE `entity_type` = ?', ['pagos']);
    sqlite.execSync(
      "UPDATE `ventas` SET `saldo` = CASE WHEN `estado` = 'anulada' THEN 0 WHEN `tipo` = 'credito' THEN `total` ELSE 0 END, " +
        "`estado` = CASE WHEN `estado` = 'anulada' THEN 'anulada' WHEN `tipo` = 'credito' THEN 'abierta' ELSE 'cerrada' END",
    );
    sqlite.runSync('INSERT INTO `sync_meta` (`id`, `key`, `value`, `updated_at`) VALUES (?, ?, ?, ?)', [
      randomUUID(),
      key,
      '1',
      new Date().toISOString(),
    ]);
  });
}

export function initDb(): AppDatabase {
  return getDb();
}

/**
 * Cierra la conexion y olvida el singleton. La siguiente llamada a `getDb()`
 * reabre el archivo y vuelve a correr migraciones, `ensureDevice` y el repair
 * de pagos. Hace falta antes de reemplazar `mybusiness.db` por encima, porque
 * SQLite no deja borrar el archivo con un handle abierto.
 */
export async function closeDb(): Promise<void> {
  const sqlite = sqliteInstance;
  instance = null;
  sqliteInstance = null;
  ready = false;
  initError = null;
  if (sqlite) {
    try {
      await sqlite.closeAsync();
    } catch {
      // Ya estaba cerrada: no hay nada que limpiar.
    }
  }
}

/** Ruta absoluta del archivo de la base (sin esquema `file://`). */
export function rutaBaseDeDatos(): string {
  return String(getSqlite().databasePath);
}

export function getDbStatus(): { ready: boolean; error: string | null } {
  return { ready, error: initError };
}

export function isDbReady(): boolean {
  return ready;
}