-- Esquema de producción anterior a NEXUZ, sin datos personales.
CREATE TABLE clientes (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    empresa_evento TEXT NOT NULL DEFAULT '',
    telefono TEXT NOT NULL DEFAULT '',
    correo TEXT NOT NULL DEFAULT '',
    notas TEXT NOT NULL DEFAULT '',
    creado TEXT NOT NULL DEFAULT (datetime('now'))
  , guardado INTEGER NOT NULL DEFAULT 0, requiere_factura INTEGER NOT NULL DEFAULT 0, rfc TEXT NOT NULL DEFAULT '', razon_social TEXT NOT NULL DEFAULT '', regimen_fiscal TEXT NOT NULL DEFAULT '', cp_fiscal TEXT NOT NULL DEFAULT '', uso_cfdi TEXT NOT NULL DEFAULT '', correo_facturacion TEXT NOT NULL DEFAULT '');

CREATE TABLE cotizaciones (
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
  , cliente_datos TEXT, version_enviada INTEGER, envio TEXT NOT NULL DEFAULT 'revision', motivo TEXT NOT NULL DEFAULT '', reemplaza_a INTEGER REFERENCES cotizaciones(id), atiende TEXT);

CREATE TABLE eventos (
    id INTEGER PRIMARY KEY,
    cotizacion_id INTEGER NOT NULL REFERENCES cotizaciones(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL,
    mensaje TEXT NOT NULL,
    usuario_id INTEGER REFERENCES usuarios(id),
    creado TEXT NOT NULL DEFAULT (datetime('now'))
  );

CREATE TABLE folios (id INTEGER PRIMARY KEY CHECK (id = 1), ultimo INTEGER NOT NULL);

CREATE TABLE pagos (
      id INTEGER PRIMARY KEY, cotizacion_id INTEGER NOT NULL REFERENCES cotizaciones(id),
      monto INTEGER NOT NULL CHECK(monto > 0), tipo TEXT NOT NULL, metodo TEXT NOT NULL,
      fecha TEXT NOT NULL, nota TEXT NOT NULL DEFAULT '', usuario_id INTEGER REFERENCES usuarios(id),
      creado TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE sesiones (
    token TEXT PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    expira TEXT NOT NULL
  );

CREATE TABLE usuarios (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    rol TEXT NOT NULL CHECK (rol IN ('dueno','equipo','agente')),
    hash TEXT,
    activo INTEGER NOT NULL DEFAULT 1,
    creado TEXT NOT NULL DEFAULT (datetime('now'))
  );

CREATE TABLE versiones (
    cotizacion_id INTEGER NOT NULL REFERENCES cotizaciones(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    cliente_datos TEXT NOT NULL,
    contenido TEXT NOT NULL,
    total INTEGER NOT NULL,
    usuario_id INTEGER REFERENCES usuarios(id),
    creado TEXT NOT NULL DEFAULT (datetime('now')), atiende TEXT, hoja TEXT,
    PRIMARY KEY (cotizacion_id, version)
  );

CREATE INDEX clientes_tel ON clientes(telefono);

CREATE INDEX cot_estado ON cotizaciones(estado);

CREATE INDEX ev_cot ON eventos(cotizacion_id);

CREATE INDEX pagos_cot ON pagos(cotizacion_id);