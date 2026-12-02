import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type DB = DatabaseSync;

export function abrirDB(ruta = process.env.DB_PATH || 'data/silkka.db'): DB {
  if (ruta !== ':memory:') mkdirSync(dirname(ruta), { recursive: true });
  const db = new DatabaseSync(ruta);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrar(db);
  return db;
}

function migrar(db: DB) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    rol TEXT NOT NULL CHECK (rol IN ('dueno','equipo')),
    hash TEXT NOT NULL,
    activo INTEGER NOT NULL DEFAULT 1,
    creado TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sesiones (
    token TEXT PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    expira TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS clientes (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    empresa_evento TEXT NOT NULL DEFAULT '',
    telefono TEXT NOT NULL DEFAULT '',
    correo TEXT NOT NULL DEFAULT '',
    notas TEXT NOT NULL DEFAULT '',
    creado TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS clientes_tel ON clientes(telefono);
  CREATE TABLE IF NOT EXISTS folios (id INTEGER PRIMARY KEY CHECK (id = 1), ultimo INTEGER NOT NULL);
  INSERT OR IGNORE INTO folios (id, ultimo) VALUES (1, 0);
  CREATE TABLE IF NOT EXISTS cotizaciones (
    id INTEGER PRIMARY KEY,
    folio TEXT NOT NULL UNIQUE,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id),
    titulo TEXT NOT NULL DEFAULT '',
    estado TEXT NOT NULL DEFAULT 'borrador',
    origen TEXT NOT NULL DEFAULT 'manual',
    referencia_externa TEXT UNIQUE,
    diseno_url TEXT,
    ficha TEXT,
    contenido TEXT NOT NULL,
    total INTEGER NOT NULL,
    piezas INTEGER NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    version_aprobada INTEGER,
    creado_por INTEGER REFERENCES usuarios(id),
    asignado_a INTEGER REFERENCES usuarios(id),
    creado TEXT NOT NULL DEFAULT (datetime('now')),
    actualizado TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS cot_estado ON cotizaciones(estado);
  CREATE TABLE IF NOT EXISTS eventos (
    id INTEGER PRIMARY KEY,
    cotizacion_id INTEGER NOT NULL REFERENCES cotizaciones(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL,
    mensaje TEXT NOT NULL,
    usuario_id INTEGER REFERENCES usuarios(id),
    creado TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS ev_cot ON eventos(cotizacion_id);
  CREATE TABLE IF NOT EXISTS versiones (
    cotizacion_id INTEGER NOT NULL REFERENCES cotizaciones(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    cliente_datos TEXT NOT NULL,
    contenido TEXT NOT NULL,
    total INTEGER NOT NULL,
    usuario_id INTEGER REFERENCES usuarios(id),
    creado TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (cotizacion_id, version)
  );
  `);
  const cols = (db.prepare('PRAGMA table_info(cotizaciones)').all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes('cliente_datos')) db.exec(`ALTER TABLE cotizaciones ADD COLUMN cliente_datos TEXT`);
}

/** Ejecuta fn dentro de una transacción. */
export function transaccion<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export function siguienteFolio(db: DB): string {
  const r = db.prepare('UPDATE folios SET ultimo = ultimo + 1 WHERE id = 1 RETURNING ultimo').get() as { ultimo: number };
  return 'SLK-' + String(r.ultimo).padStart(4, '0');
}
