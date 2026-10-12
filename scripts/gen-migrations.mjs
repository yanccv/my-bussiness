import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATIONS_DIR = 'src/db/migrations';
const OUT_FILE = join(MIGRATIONS_DIR, 'index.ts');

const files = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort();

const migrations = files.map((file) => {
  const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
  const statements = sql
    .split('--> statement-breakpoint')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return { name: file.replace(/\.sql$/, ''), statements };
});

const body = migrations
  .map(
    (m) =>
      `  {\n    name: '${m.name}',\n    statements: [\n${m.statements
        .map((s) => `      \`${s.replace(/`/g, '\\`').replace(/\n/g, ' ')}\`,`)
        .join('\n')}\n    ],\n  },`,
  )
  .join('\n');

const out = `export interface Migration {
  name: string;
  statements: string[];
}

export const migrations: Migration[] = [
${body}
];
`;

mkdirSync(MIGRATIONS_DIR, { recursive: true });
writeFileSync(OUT_FILE, out);
console.log(`generated ${OUT_FILE} (${migrations.length} migrations)`);
