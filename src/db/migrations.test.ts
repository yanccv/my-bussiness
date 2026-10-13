import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { migrations } from './migrations/index';

const DIR = join(process.cwd(), 'src', 'db', 'migrations');

describe('migraciones embebidas', () => {
  it('incluye todos los .sql de la carpeta', () => {
    const enDisco = readdirSync(DIR)
      .filter((f) => f.endsWith('.sql'))
      .map((f) => f.replace(/\.sql$/, ''))
      .sort();

    expect(migrations.map((m) => m.name).sort()).toEqual(enDisco);
  });

  it('ninguna migracion esta vacia', () => {
    for (const m of migrations) {
      expect(m.statements.length, m.name).toBeGreaterThan(0);
    }
  });
});

/**
 * Aplica las migraciones sobre una base real. Sirve para detectar de antemano
 * que una migracion este mal formada o que rompa las foreign keys.
 */
function aplicarMigraciones(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const m of migrations) {
    for (const statement of m.statements) db.exec(statement);
  }
  return db;
}

describe('esquema resultante', () => {
  it('todas las migraciones se aplican sin error', () => {
    const db = aplicarMigraciones();
    const tablas = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]
    ).map((r) => r.name);

    expect(tablas).toContain('ventas');
    expect(tablas).toContain('promociones');
    db.close();
  });

  it('no deja violaciones de foreign keys', () => {
    const db = aplicarMigraciones();
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    db.close();
  });

  it('ventas.area_venta_id admite NULL tras la 0003', () => {
    const db = aplicarMigraciones();
    const columna = db.prepare("PRAGMA table_info('ventas')").all() as { name: string; notnull: number }[];
    const area = columna.find((c) => c.name === 'area_venta_id');

    expect(area).toBeDefined();
    expect(area?.notnull).toBe(0);
    db.close();
  });

  it('un cliente sin area puede comprar (el bug que motivo la 0003)', () => {
    const db = aplicarMigraciones();
    db.exec("INSERT INTO clientes (id, nombre) VALUES ('c1', 'Juan');");
    db.exec(
      "INSERT INTO ventas (id, cliente_id, area_venta_id, tipo, estado, total, saldo) VALUES ('v1', 'c1', NULL, 'credito', 'abierta', 50, 50);",
    );

    const venta = db.prepare('SELECT area_venta_id, total, saldo FROM ventas WHERE id = ?').get('v1') as {
      area_venta_id: string | null;
      total: number;
      saldo: number;
    };

    expect(venta.area_venta_id).toBeNull();
    expect(venta.saldo).toBe(50);
    db.close();
  });

  it('un area que no existe sigue rechazada', () => {
    const db = aplicarMigraciones();
    db.exec("INSERT INTO clientes (id, nombre) VALUES ('c2', 'Ana');");

    expect(() =>
      db.exec(
        "INSERT INTO ventas (id, cliente_id, area_venta_id, tipo, estado, total, saldo) VALUES ('v2', 'c2', 'inventada', 'credito', 'abierta', 1, 1);",
      ),
    ).toThrow(/FOREIGN KEY/i);
    db.close();
  });

  it('outbox.origin_device_id se agrega NOT NULL con el centinela legacy (0008)', () => {
    const db = aplicarMigraciones();
    const columnas = db.prepare("PRAGMA table_info('outbox')").all() as {
      name: string;
      notnull: number;
      dflt_value: string | null;
    }[];
    const origin = columnas.find((c) => c.name === 'origin_device_id');

    expect(origin).toBeDefined();
    expect(origin?.notnull).toBe(1);
    expect(origin?.dflt_value).toContain('primary-device');
    db.close();
  });

  it('applied_ops rechaza el mismo operation_id dos veces (0009)', () => {
    const db = aplicarMigraciones();
    const insertar = db.prepare(
      'INSERT INTO applied_ops (operation_id, origin_device_id, entity_type, entity_id) VALUES (?, ?, ?, ?)',
    );

    insertar.run('op-1', 'dev-1', 'producto', 'p-1');
    expect(() => insertar.run('op-1', 'dev-1', 'producto', 'p-1')).toThrow(/UNIQUE|PRIMARY/i);
    db.close();
  });
});

describe('contenido de los .sql', () => {
  it('0003 limpia el centinela sin-definir antes de quitar el NOT NULL', () => {
    const sql = readFileSync(join(DIR, '0003_heavy_sleeper.sql'), 'utf8');
    expect(sql).toMatch(/UPDATE .__new_ventas. SET .area_venta_id. = NULL/);
    expect(sql.indexOf('UPDATE')).toBeLessThan(sql.indexOf('DROP TABLE `ventas`'));
  });
});
