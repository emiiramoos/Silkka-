import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { TERMINOS_PRE, TERMINOS_PRE_ANTERIOR } from './pre.ts';
import { config } from './hoja.ts';
import { normalizar, coincideFolio } from '../shared/busqueda.ts';
import { dirname, join, resolve, sep } from 'node:path';

export type DB = DatabaseSync;

/**
 * Dónde vive la base. En Railway, si hay un volumen conectado, la base SIEMPRE va dentro de él:
 * así no se borra al publicar aunque alguien ponga un DB_PATH equivocado en las variables.
 */
export function rutaDB(env: NodeJS.ProcessEnv = process.env) {
  const pedida = env.DB_PATH || 'data/silkka.db';
  const volumen = env.RAILWAY_VOLUME_MOUNT_PATH;
  if (volumen && pedida !== ':memory:' && !resolve(pedida).startsWith(resolve(volumen) + sep)) {
    console.warn(`DB_PATH (${pedida}) está fuera del volumen ${volumen}; se usa ${join(volumen, 'silkka.db')} para no perder datos.`);
    return join(volumen, 'silkka.db');
  }
  return pedida;
}
/** En Railway sin volumen, todo se borra en cada publicación. */
export const sinDiscoPermanente = (env: NodeJS.ProcessEnv = process.env) => !!env.RAILWAY_ENVIRONMENT && !env.RAILWAY_VOLUME_MOUNT_PATH;

export function abrirDB(ruta = rutaDB()): DB {
  if (ruta !== ':memory:') mkdirSync(dirname(ruta), { recursive: true });
  const db = new DatabaseSync(ruta);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrar(db);
  return db;
}

export function migrar(db: DB) {
  db.function('normalizar', {deterministic:true}, normalizar);
  db.function('coincide_folio', {deterministic:true}, (folio, q) => Number(coincideFolio(String(folio), String(q))));
  db.exec(`
  CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    rol TEXT NOT NULL CHECK (rol IN ('dueno','equipo','agente')),
    hash TEXT,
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
  // Reconstrucción compatible con las claves foráneas de bases anteriores.
  const esquema = (db.prepare("SELECT sql FROM sqlite_master WHERE name='usuarios'").get() as {sql:string}).sql;
  if (!esquema.includes("'agente'")) {
    db.exec('PRAGMA foreign_keys = OFF');
    try {
      transaccion(db, () => {
        db.exec(`CREATE TABLE usuarios_nueva (
          id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          rol TEXT NOT NULL CHECK(rol IN ('dueno','equipo','agente')), hash TEXT,
          activo INTEGER NOT NULL DEFAULT 1, creado TEXT NOT NULL DEFAULT (datetime('now')));
          INSERT INTO usuarios_nueva SELECT * FROM usuarios;
          DROP TABLE usuarios;
          ALTER TABLE usuarios_nueva RENAME TO usuarios;`);
        if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Referencias de usuarios inválidas');
      });
    } finally { db.exec('PRAGMA foreign_keys = ON'); }
  }
  db.exec(`INSERT INTO usuarios(nombre,email,rol,hash)
    SELECT 'Asistente SILKKA','agente@silkka.invalid','agente',NULL
    WHERE NOT EXISTS (SELECT 1 FROM usuarios WHERE rol='agente');`);
  const cols = (db.prepare('PRAGMA table_info(cotizaciones)').all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes('cliente_datos')) db.exec(`ALTER TABLE cotizaciones ADD COLUMN cliente_datos TEXT`);
  if (!cols.includes('version_enviada')) db.exec(`ALTER TABLE cotizaciones ADD COLUMN version_enviada INTEGER`);
  const colsV = (db.prepare('PRAGMA table_info(versiones)').all() as { name: string }[]).map((c) => c.name);
  // Copia congelada de la hoja disponible para el cliente
  if (!colsV.includes('atiende')) db.exec('ALTER TABLE versiones ADD COLUMN atiende TEXT');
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
      UPDATE folios SET ultimo = MAX(ultimo, COALESCE((SELECT MAX(CAST(substr(folio,5) AS INTEGER)) FROM cotizaciones WHERE folio LIKE 'SLK-%'),0));`);
    for (const tabla of ['cotizaciones', 'versiones']) db.exec(`UPDATE ${tabla} SET cliente_datos = json_patch(
      '{"requiereFactura":false,"rfc":"","razonSocial":"","regimenFiscal":"","cpFiscal":"","usoCfdi":"","correoFacturacion":""}', cliente_datos)
      WHERE cliente_datos IS NOT NULL AND json_extract(cliente_datos, '$.requiereFactura') IS NULL`);
  });
  if (!cols.includes('atiende')) {
    transaccion(db, () => {
      db.exec(`ALTER TABLE cotizaciones ADD COLUMN atiende TEXT;
        UPDATE cotizaciones SET creado_por=(SELECT id FROM usuarios WHERE rol='agente' LIMIT 1) WHERE origen='whatsapp';
        UPDATE cotizaciones SET atiende=COALESCE(
          (SELECT json_extract(hoja,'$.atiende') FROM versiones WHERE cotizacion_id=cotizaciones.id AND version=cotizaciones.version),
          (SELECT nombre FROM usuarios WHERE id=cotizaciones.creado_por), 'Equipo SILKKA');`);
      const manuales = db.prepare("SELECT id,version FROM cotizaciones WHERE origen!='whatsapp' AND (creado_por IS NULL OR creado_por NOT IN (SELECT id FROM usuarios WHERE rol='agente'))").all() as {id:number;version:number}[];
      for (const c of manuales) {
        db.prepare("UPDATE versiones SET hoja=json_object('cfg',json(?),'atiende',(SELECT atiende FROM cotizaciones WHERE id=?)) WHERE cotizacion_id=? AND hoja IS NULL")
          .run(JSON.stringify(config()),c.id,c.id);
        db.prepare("UPDATE cotizaciones SET envio=CASE WHEN envio='revision' THEN 'lista' ELSE envio END,version_aprobada=version WHERE id=?").run(c.id);
      }
    });
  }

  // SQLite no permite agregar una referencia con DEFAULT no nulo a tablas con datos
  // mientras foreign_keys está activo. Se suspende fuera de la transacción y se
  // comprueban todas las referencias antes de confirmar la migración.
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    transaccion(db, () => {
      db.exec(`CREATE TABLE IF NOT EXISTS empresas (
        id INTEGER PRIMARY KEY, clave TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL,
        prefijo_folio TEXT NOT NULL UNIQUE, siguiente_folio INTEGER NOT NULL DEFAULT 1,
        activa INTEGER NOT NULL DEFAULT 1, color TEXT NOT NULL,
        tel TEXT NOT NULL DEFAULT '', mail TEXT NOT NULL DEFAULT '', web TEXT NOT NULL DEFAULT '',
        dir TEXT NOT NULL DEFAULT '', fb TEXT NOT NULL DEFAULT '', ig TEXT NOT NULL DEFAULT '', tt TEXT NOT NULL DEFAULT '',
        titular TEXT NOT NULL DEFAULT '', banco TEXT NOT NULL DEFAULT '', cuenta TEXT NOT NULL DEFAULT '',
        clabe TEXT NOT NULL DEFAULT '', tarjeta TEXT NOT NULL DEFAULT '', metodos TEXT NOT NULL DEFAULT '',
        vigencia_dias INTEGER NOT NULL DEFAULT 15, logo TEXT NOT NULL DEFAULT '');`);
      const cfg = config();
      db.prepare(`INSERT OR IGNORE INTO empresas(id,clave,nombre,prefijo_folio,color,tel,mail,web,dir,fb,ig,tt,titular,banco,cuenta,clabe,tarjeta,metodos,vigencia_dias,logo)
        VALUES(1,'silkka','SILKKA','SLK',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'silkka')`)
        .run(cfg.acc, cfg.tel, cfg.mail, cfg.web, cfg.dir, cfg.fb, cfg.ig, cfg.tt, cfg.tit, cfg.ban, cfg.cta, cfg.clabe, cfg.tar, cfg.met, cfg.vig);
      db.exec(`INSERT OR IGNORE INTO empresas(clave,nombre,prefijo_folio,color) VALUES('pre','Uniformes PRE','PRE','#0B1F6B');`);
      const columnasEmpresa = db.prepare('PRAGMA table_info(empresas)').all().map(c => c.name);
      // Inicialización única: los campos que el dueño vacíe después permanecen vacíos.
      if (!columnasEmpresa.includes('plantilla_hoja')) {
        for (const campo of ['razon_social', 'terminos', 'etiqueta_atiende', 'entrega_defecto'])
          db.exec(`ALTER TABLE empresas ADD COLUMN ${campo} TEXT NOT NULL DEFAULT ''`);
        db.exec("ALTER TABLE empresas ADD COLUMN plantilla_hoja TEXT NOT NULL DEFAULT 'generica' CHECK(plantilla_hoja IN ('silkka','pre','generica'))");
        db.prepare("UPDATE empresas SET plantilla_hoja='silkka', etiqueta_atiende='Atiende', terminos=? WHERE clave='silkka'").run(cfg.terminos);
        db.exec("UPDATE empresas SET plantilla_hoja='pre', etiqueta_atiende='Vendedor' WHERE clave='pre'");
        const iniciales = {
          tel: '998 937 0850', mail: 'comercializacion@uniformespre.com', web: 'uniformespre.com',
          dir: 'LOTE 19 CALLE ONIX SMZA 531', razon_social: 'Confecciones y Uniformes Pre S de RL de CV',
          banco: 'BANCA AFIRME SA DE CV', cuenta: '11581018004', clabe: '062691115810180041',
          metodos: 'Transferencia bancaria', logo: 'assets/logo-pre.png', color: '#0B1F6B',
          terminos: TERMINOS_PRE, entrega_defecto: '30 días hábiles',
        };
        for (const [campo, valor] of Object.entries(iniciales))
          db.prepare(`UPDATE empresas SET ${campo}=? WHERE clave='pre' AND trim(${campo})=''`).run(valor);
      }
      for (const tabla of ['clientes','cotizaciones']) {
        const columnas = db.prepare(`PRAGMA table_info(${tabla})`).all() as { name: string }[];
        if (!columnas.some(c => c.name === 'empresa_id'))
          db.exec(`ALTER TABLE ${tabla} ADD COLUMN empresa_id INTEGER NOT NULL DEFAULT 1 REFERENCES empresas(id)`);
      }
      if (!cols.includes('referencia_agente')) {
        db.exec(`ALTER TABLE cotizaciones ADD COLUMN referencia_agente TEXT;
          UPDATE cotizaciones SET referencia_agente=referencia_externa;
          CREATE UNIQUE INDEX cot_referencia_empresa ON cotizaciones(empresa_id,referencia_agente);`);
      }
      if (!cols.includes('publico_general')) db.exec('ALTER TABLE cotizaciones ADD COLUMN publico_general INTEGER NOT NULL DEFAULT 0');
      const existe = db.prepare("SELECT name FROM sqlite_master WHERE name='usuario_empresas'").get();
      db.exec(`CREATE TABLE IF NOT EXISTS usuario_empresas (
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        empresa_id INTEGER NOT NULL REFERENCES empresas(id), PRIMARY KEY(usuario_id,empresa_id));`);
      if (!existe) db.exec('INSERT INTO usuario_empresas SELECT u.id,e.id FROM usuarios u CROSS JOIN empresas e');
      db.exec(`CREATE TRIGGER IF NOT EXISTS usuario_accesos AFTER INSERT ON usuarios BEGIN
        INSERT INTO usuario_empresas SELECT NEW.id,id FROM empresas; END;
        UPDATE empresas SET siguiente_folio=MAX(siguiente_folio,
          (SELECT ultimo+1 FROM folios WHERE id=1),
          COALESCE((SELECT MAX(CAST(substr(folio,5) AS INTEGER))+1 FROM cotizaciones WHERE empresa_id=1 AND folio LIKE 'SLK-%'),1)) WHERE clave='silkka';
        CREATE INDEX IF NOT EXISTS cot_empresa ON cotizaciones(empresa_id);
        -- Uniformes PRE usa folios numéricos y continúa su consecutivo (su última cotización fue la 5994).
        UPDATE empresas SET prefijo_folio='', siguiente_folio=MAX(siguiente_folio,5995) WHERE clave='pre' AND prefijo_folio='PRE';
        UPDATE empresas SET dir='LOTE 19 CALLE ONIX SMZA 531' WHERE clave='pre' AND dir='Lote 19, Calle Onix, SM 531';
        CREATE INDEX IF NOT EXISTS cliente_empresa ON clientes(empresa_id);`);
      db.prepare("UPDATE empresas SET terminos=? WHERE clave='pre' AND terminos=?").run(TERMINOS_PRE, TERMINOS_PRE_ANTERIOR);
      if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Referencias inválidas al migrar empresas');
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }

  // Importación de clientes desde Excel/CSV (con historial para poder deshacerla).
  const columnasCliente = (db.prepare('PRAGMA table_info(clientes)').all() as { name: string }[]).map(c => c.name);
  if (!columnasCliente.includes('clave')) {
    transaccion(db, () => {
      for (const campo of ['clave', 'condiciones', 'vendedor'])
        db.exec(`ALTER TABLE clientes ADD COLUMN ${campo} TEXT NOT NULL DEFAULT ''`);
      db.exec('ALTER TABLE clientes ADD COLUMN revisar INTEGER NOT NULL DEFAULT 0');
    });
  }
  db.exec(`CREATE TABLE IF NOT EXISTS importaciones (
      id INTEGER PRIMARY KEY,
      empresa_id INTEGER NOT NULL REFERENCES empresas(id),
      usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      archivo TEXT NOT NULL,
      respaldo TEXT NOT NULL DEFAULT '',
      nuevos INTEGER NOT NULL DEFAULT 0,
      completados INTEGER NOT NULL DEFAULT 0,
      creado TEXT NOT NULL DEFAULT (datetime('now')),
      deshecha TEXT
    );
    CREATE TABLE IF NOT EXISTS importacion_cambios (
      importacion_id INTEGER NOT NULL REFERENCES importaciones(id) ON DELETE CASCADE,
      cliente_id INTEGER NOT NULL,
      accion TEXT NOT NULL CHECK (accion IN ('creado','completado')),
      antes TEXT NOT NULL DEFAULT '{}',
      despues TEXT NOT NULL DEFAULT '{}'
    );
    CREATE INDEX IF NOT EXISTS cliente_clave ON clientes(empresa_id, clave);`);

  db.exec(`UPDATE versiones SET atiende=COALESCE(json_extract(hoja,'$.atiende'),
    (SELECT atiende FROM cotizaciones WHERE id=versiones.cotizacion_id)) WHERE atiende IS NULL;`);

  // Imágenes (logos) de las hojas congeladas: cada una se guarda una sola vez y las versiones solo la señalan.
  db.exec(`CREATE TABLE IF NOT EXISTS imagenes (hash TEXT PRIMARY KEY, datos TEXT NOT NULL);`);
  const conLogo = db.prepare(`SELECT cotizacion_id, version, hoja FROM versiones WHERE json_extract(hoja,'$.cfg.logo') LIKE 'data:%'`).all() as { cotizacion_id: number; version: number; hoja: string }[];
  if (conLogo.length) transaccion(db, () => {
    const poner = db.prepare('UPDATE versiones SET hoja=? WHERE cotizacion_id=? AND version=?');
    for (const v of conLogo) {
      const h = JSON.parse(v.hoja) as { cfg: { logo: string } };
      h.cfg.logo = guardarImagen(db, h.cfg.logo);
      poner.run(JSON.stringify(h), v.cotizacion_id, v.version);
    }
  });
}

/** Guarda una imagen (data:…) una sola vez y regresa su referencia "img:<huella>". Lo demás se regresa igual. */
export function guardarImagen(db: DB, valor: string) {
  if (!valor.startsWith('data:')) return valor;
  const hash = createHash('sha256').update(valor).digest('hex');
  db.prepare('INSERT OR IGNORE INTO imagenes (hash, datos) VALUES (?, ?)').run(hash, valor);
  return `img:${hash}`;
}
/** Convierte una referencia "img:<huella>" de vuelta en la imagen. */
export function leerImagen(db: DB, valor: string) {
  if (!valor.startsWith('img:')) return valor;
  return (db.prepare('SELECT datos FROM imagenes WHERE hash=?').get(valor.slice(4)) as { datos: string } | undefined)?.datos ?? '';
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

export function siguienteFolio(db: DB, empresaId = 1): string {
  const r = db.prepare('UPDATE empresas SET siguiente_folio=siguiente_folio+1 WHERE id=? RETURNING prefijo_folio,siguiente_folio-1 AS numero').get(empresaId) as { prefijo_folio: string; numero: number };
  if (empresaId === 1) db.prepare('UPDATE folios SET ultimo=MAX(ultimo,?) WHERE id=1').run(r.numero);
  // Sin prefijo (Uniformes PRE) el folio es el número tal cual: 5995, 5996…
  return r.prefijo_folio ? r.prefijo_folio + '-' + String(r.numero).padStart(4, '0') : String(r.numero);
}
