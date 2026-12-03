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

export function migrar(db: DB) {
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
    estado TEXT NOT NULL DEFAULT 'espera',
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
  if (!cols.includes('version_enviada')) db.exec(`ALTER TABLE cotizaciones ADD COLUMN version_enviada INTEGER`);
  const colsV = (db.prepare('PRAGMA table_info(versiones)').all() as { name: string }[]).map((c) => c.name);
  // Copia congelada de los datos del negocio (banco, términos, vigencia…) con la que se aprobó la versión
  if (!colsV.includes('hoja')) db.exec(`ALTER TABLE versiones ADD COLUMN hoja TEXT`);

  // Cotizaciones de antes de guardar la copia del cliente: se recupera de su versión guardada.
  db.exec(`
    UPDATE cotizaciones SET cliente_datos = (
      SELECT v.cliente_datos FROM versiones v WHERE v.cotizacion_id = cotizaciones.id AND v.version = cotizaciones.version
    ) WHERE cliente_datos IS NULL;`);
  // Si no hay copia fiable, se toma la ficha actual del cliente y se exige una nueva aprobación.
  db.exec(`
    UPDATE cotizaciones SET
      cliente_datos = (SELECT json_object('nombre', nombre, 'empresaEvento', empresa_evento, 'telefono', telefono, 'correo', correo)
                       FROM clientes WHERE clientes.id = cotizaciones.cliente_id),
      estado = CASE WHEN estado = 'aprobada' AND ${cols.includes('envio') ? 0 : 1} THEN 'borrador' ELSE estado END,
      version_aprobada = CASE WHEN estado = 'aprobada' THEN NULL ELSE version_aprobada END
    WHERE cliente_datos IS NULL;`);
  // La presencia de envio identifica la migración del pipeline; no reinterpretar
  // una aprobada nueva como el antiguo visto bueno al volver a abrir la base.
  transaccion(db, () => {
    const clientesCols = (db.prepare('PRAGMA table_info(clientes)').all() as { name: string }[]).map(c => c.name);
    if (!clientesCols.includes('guardado')) {
      db.exec(`ALTER TABLE clientes ADD COLUMN guardado INTEGER NOT NULL DEFAULT 0;
        UPDATE clientes SET guardado = 1 WHERE EXISTS (SELECT 1 FROM cotizaciones WHERE cliente_id = clientes.id);`);
    }
    if (!clientesCols.includes('requiere_factura')) {
      db.exec('ALTER TABLE clientes ADD COLUMN requiere_factura INTEGER NOT NULL DEFAULT 0');
      for (const campo of ['rfc', 'razon_social', 'regimen_fiscal', 'cp_fiscal', 'uso_cfdi', 'correo_facturacion'])
        db.exec(`ALTER TABLE clientes ADD COLUMN ${campo} TEXT NOT NULL DEFAULT ''`);
    }
    if (!cols.includes('envio')) {
      db.exec(`ALTER TABLE cotizaciones ADD COLUMN envio TEXT NOT NULL DEFAULT 'revision';
        ALTER TABLE cotizaciones ADD COLUMN motivo TEXT NOT NULL DEFAULT '';
        ALTER TABLE cotizaciones ADD COLUMN reemplaza_a INTEGER REFERENCES cotizaciones(id);
        UPDATE cotizaciones SET envio = CASE estado WHEN 'aprobada' THEN 'lista' WHEN 'enviada' THEN 'enviada' ELSE 'revision' END,
          estado = CASE estado WHEN 'borrador' THEN 'espera' WHEN 'aprobada' THEN 'espera' WHEN 'enviada' THEN 'espera'
            WHEN 'ganada' THEN 'aprobada' WHEN 'perdida' THEN 'no_aprobada' WHEN 'rechazada' THEN 'no_aprobada' ELSE estado END;`);
    }
    db.exec(`CREATE TABLE IF NOT EXISTS pagos (
      id INTEGER PRIMARY KEY, cotizacion_id INTEGER NOT NULL REFERENCES cotizaciones(id),
      monto INTEGER NOT NULL CHECK(monto > 0), tipo TEXT NOT NULL, metodo TEXT NOT NULL,
      fecha TEXT NOT NULL, nota TEXT NOT NULL DEFAULT '', usuario_id INTEGER REFERENCES usuarios(id),
      creado TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE INDEX IF NOT EXISTS pagos_cot ON pagos(cotizacion_id);
      UPDATE folios SET ultimo = MAX(ultimo, COALESCE((SELECT MAX(CAST(substr(folio,5) AS INTEGER)) FROM cotizaciones),0));`);
    for (const tabla of ['cotizaciones', 'versiones']) db.exec(`UPDATE ${tabla} SET cliente_datos = json_patch(
      '{"requiereFactura":false,"rfc":"","razonSocial":"","regimenFiscal":"","cpFiscal":"","usoCfdi":"","correoFacturacion":""}', cliente_datos)
      WHERE cliente_datos IS NOT NULL AND json_extract(cliente_datos, '$.requiereFactura') IS NULL`);
  });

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
