import type { DB } from './db.ts';
import { siguienteFolio, transaccion } from './db.ts';
import { calcularTotales } from '../shared/calculo.ts';
import type { ClienteEntrada, Contenido, Estado, Origen } from '../shared/tipos.ts';
import { ESTADO_INFO } from '../shared/tipos.ts';
import { config, type ConfigHoja } from './hoja.ts';

export class ErrorNegocio extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export interface Usuario {
  id: number;
  nombre: string;
  email: string;
  rol: 'dueno' | 'equipo';
}

interface FilaCot {
  id: number;
  folio: string;
  cliente_id: number;
  titulo: string;
  estado: Estado;
  origen: Origen;
  referencia_externa: string | null;
  diseno_url: string | null;
  ficha: string | null;
  contenido: string;
  total: number;
  piezas: number;
  version: number;
  version_aprobada: number | null;
  version_enviada: number | null;
  cliente_datos: string | null;
  creado_por: number | null;
  asignado_a: number | null;
  creado: string;
  actualizado: string;
}

function guardarVersion(db: DB, cotId: number, version: number, cliente: ClienteEntrada, contenido: Contenido, total: number, usuarioId: number | null) {
  db.prepare('INSERT INTO versiones (cotizacion_id, version, cliente_datos, contenido, total, usuario_id) VALUES (?,?,?,?,?,?)').run(
    cotId, version, JSON.stringify(cliente), JSON.stringify(contenido), total, usuarioId,
  );
}

/** Vuelve a leer al usuario dentro de la transacción: si le quitaron el acceso o el rol, ya no puede actuar. */
function usuarioVigente(db: DB, u: Usuario): Usuario {
  const v = db.prepare('SELECT id, nombre, email, rol FROM usuarios WHERE id = ? AND activo = 1').get(u.id) as Usuario | undefined;
  if (!v) throw new ErrorNegocio('Tu acceso fue retirado.', 403);
  return v;
}

function evento(db: DB, cotId: number, tipo: string, mensaje: string, usuarioId: number | null) {
  db.prepare('INSERT INTO eventos (cotizacion_id, tipo, mensaje, usuario_id) VALUES (?,?,?,?)').run(cotId, tipo, mensaje, usuarioId);
}

/** Busca al cliente por teléfono (si hay) o lo crea. Actualiza datos vacíos. */
function obtenerCliente(db: DB, c: ClienteEntrada): number {
  const tel = c.telefono.replace(/\D/g, '');
  if (tel) {
    const filas = db.prepare('SELECT id, telefono FROM clientes').all() as { id: number; telefono: string }[];
    const ex = filas.find((f) => f.telefono.replace(/\D/g, '').slice(-10) === tel.slice(-10));
    if (ex) {
      db.prepare(
        `UPDATE clientes SET nombre = ?, empresa_evento = CASE WHEN ? <> '' THEN ? ELSE empresa_evento END,
         correo = CASE WHEN ? <> '' THEN ? ELSE correo END WHERE id = ?`,
      ).run(c.nombre, c.empresaEvento, c.empresaEvento, c.correo, c.correo, ex.id);
      return ex.id;
    }
  }
  const r = db
    .prepare('INSERT INTO clientes (nombre, empresa_evento, telefono, correo) VALUES (?,?,?,?)')
    .run(c.nombre, c.empresaEvento, c.telefono, c.correo);
  return Number(r.lastInsertRowid);
}

export function crearCotizacion(
  db: DB,
  datos: {
    cliente: ClienteEntrada;
    titulo: string;
    contenido: Contenido;
    asignadoA?: number | null;
    origen?: Origen;
    referenciaExterna?: string;
    disenoUrl?: string;
    ficha?: unknown;
  },
  usuario: Usuario | null,
) {
  return transaccion(db, () => {
    if (datos.referenciaExterna) {
      const ya = db.prepare('SELECT id, folio FROM cotizaciones WHERE referencia_externa = ?').get(datos.referenciaExterna) as
        | { id: number; folio: string }
        | undefined;
      if (ya) return { id: ya.id, folio: ya.folio, duplicada: true };
    }
    const clienteId = obtenerCliente(db, datos.cliente);
    const folio = siguienteFolio(db);
    const t = calcularTotales(datos.contenido);
    const r = db
      .prepare(
        `INSERT INTO cotizaciones (folio, cliente_id, cliente_datos, titulo, origen, referencia_externa, diseno_url, ficha, contenido, total, piezas, creado_por, asignado_a)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        folio,
        clienteId,
        JSON.stringify(datos.cliente),
        datos.titulo || datos.cliente.empresaEvento || '',
        datos.origen ?? 'manual',
        datos.referenciaExterna ?? null,
        datos.disenoUrl ?? null,
        datos.ficha === undefined ? null : JSON.stringify(datos.ficha),
        JSON.stringify(datos.contenido),
        t.total,
        t.piezas,
        usuario?.id ?? null,
        datos.asignadoA ?? null,
      );
    const id = Number(r.lastInsertRowid);
    guardarVersion(db, id, 1, datos.cliente, datos.contenido, t.total, usuario?.id ?? null);
    const quien = datos.origen === 'whatsapp' ? 'El agente de WhatsApp' : usuario?.nombre ?? 'Alguien';
    evento(db, id, 'creada', `${quien} creó la cotización ${folio}.`, usuario?.id ?? null);
    return { id, folio, duplicada: false };
  });
}

export function actualizarCotizacion(
  db: DB,
  id: number,
  datos: { cliente: ClienteEntrada; titulo: string; contenido: Contenido; asignadoA?: number | null; version: number },
  usuarioSesion: Usuario,
) {
  return transaccion(db, () => {
    const usuario = usuarioVigente(db, usuarioSesion);
    const c = fila(db, id);
    if (c.version !== datos.version)
      throw new ErrorNegocio('Alguien más cambió esta cotización mientras la editabas. Recarga para ver la versión nueva.', 409);
    if (['ganada', 'perdida', 'rechazada'].includes(c.estado))
      throw new ErrorNegocio('Esta cotización ya está cerrada. Reábrela para editarla.');
    const t = calcularTotales(datos.contenido);
    db.prepare(
      `UPDATE clientes SET nombre = ?, empresa_evento = ?, telefono = ?, correo = ? WHERE id = ?`,
    ).run(datos.cliente.nombre, datos.cliente.empresaEvento, datos.cliente.telefono, datos.cliente.correo, c.cliente_id);
    const vuelveARevision = c.estado !== 'borrador';
    const clienteTiene = c.version_enviada && c.version_enviada !== c.version + 1 ? c.version_enviada : null;
    db.prepare(
      `UPDATE cotizaciones SET titulo = ?, cliente_datos = ?, contenido = ?, total = ?, piezas = ?, version = version + 1,
       estado = 'borrador', version_aprobada = NULL, asignado_a = ?, actualizado = datetime('now') WHERE id = ?`,
    ).run(
      datos.titulo,
      JSON.stringify(datos.cliente),
      JSON.stringify(datos.contenido),
      t.total,
      t.piezas,
      datos.asignadoA === undefined ? c.asignado_a : datos.asignadoA,
      id,
    );
    guardarVersion(db, id, c.version + 1, datos.cliente, datos.contenido, t.total, usuario.id);
    evento(
      db,
      id,
      'editada',
      `${usuario.nombre} editó la cotización (versión ${c.version + 1}).` +
        (vuelveARevision ? ' Regresó a "Por revisar" y hay que aprobarla de nuevo.' : '') +
        (clienteTiene && c.estado === 'enviada' ? ` El cliente todavía tiene la versión ${clienteTiene}.` : ''),
      usuario.id,
    );
  });
}

export const ACCIONES = ['aprobar', 'rechazar', 'enviar', 'ganada', 'perdida', 'reabrir'] as const;
export type Accion = (typeof ACCIONES)[number];

const TRANSICIONES: Record<Accion, { desde: Estado[]; hacia: Estado; soloDueno: boolean; texto: string }> = {
  aprobar: { desde: ['borrador'], hacia: 'aprobada', soloDueno: true, texto: 'aprobó' },
  rechazar: { desde: ['borrador', 'aprobada'], hacia: 'rechazada', soloDueno: true, texto: 'rechazó' },
  enviar: { desde: ['aprobada'], hacia: 'enviada', soloDueno: false, texto: 'marcó como enviada al cliente' },
  ganada: { desde: ['enviada'], hacia: 'ganada', soloDueno: false, texto: 'marcó como ganada' },
  perdida: { desde: ['enviada'], hacia: 'perdida', soloDueno: false, texto: 'cerró sin venta' },
  reabrir: { desde: ['rechazada', 'perdida'], hacia: 'borrador', soloDueno: false, texto: 'reabrió' },
};

type FilaVersion = { cliente_datos: string; contenido: string; total: number; hoja: string | null };
const leerVersion = (db: DB, id: number, v: number) =>
  db.prepare('SELECT cliente_datos, contenido, total, hoja FROM versiones WHERE cotizacion_id = ? AND version = ?').get(id, v) as FilaVersion | undefined;

/** Lo que se congela al aprobar: datos del negocio y quién atiende. */
interface HojaCongelada {
  cfg: ConfigHoja;
  atiende?: string;
}

const nombreUsuario = (db: DB, id: number | null) =>
  id ? (db.prepare('SELECT nombre FROM usuarios WHERE id = ?').get(id) as { nombre: string } | undefined)?.nombre : undefined;

/**
 * Cambia el estado. Regla fija: solo el dueño aprueba, y se aprueba una versión exacta.
 * Una cotización solo puede enviarse si la versión aprobada es la versión actual.
 * Si el cliente responde sobre la versión que se le envió mientras el equipo preparaba otra,
 * la respuesta se registra sobre la versión enviada (y se descartan los cambios sin enviar).
 */
export function aplicarAccion(db: DB, id: number, accion: Accion, version: number, usuarioSesion: Usuario) {
  return transaccion(db, () => {
    const usuario = usuarioVigente(db, usuarioSesion);
    const c = fila(db, id);
    const tr = TRANSICIONES[accion];
    if (tr.soloDueno && usuario.rol !== 'dueno') throw new ErrorNegocio('Solo el dueño puede aprobar o rechazar cotizaciones.', 403);
    if (c.version !== version)
      throw new ErrorNegocio('La cotización cambió mientras la veías. Revisa la versión nueva e inténtalo otra vez.', 409);
    const respuestaSobreEnviada =
      (accion === 'ganada' || accion === 'perdida') && ['borrador', 'aprobada'].includes(c.estado) && c.version_enviada !== null;
    if (!tr.desde.includes(c.estado) && !respuestaSobreEnviada)
      throw new ErrorNegocio(`No se puede hacer eso: la cotización está en "${ESTADO_INFO[c.estado].nombre}".`, 409);
    if (accion === 'enviar' && c.version_aprobada !== c.version)
      throw new ErrorNegocio('Esta versión no está aprobada por el dueño.', 409);

    let detalle = accion === 'aprobar' || accion === 'enviar' ? ` (versión ${c.version})` : '';
    if (accion === 'reabrir' || respuestaSobreEnviada) {
      // Nueva versión. Al reabrir, una aprobación pendiente de una pestaña vieja ya no aplica.
      // Al responder sobre la versión enviada, se restaura exactamente lo que recibió el cliente.
      const origen = respuestaSobreEnviada ? c.version_enviada! : c.version;
      const v = leerVersion(db, id, origen);
      if (!v) throw new ErrorNegocio('No encontramos la versión guardada.', 500);
      const nueva = c.version + 1;
      const contenido = JSON.parse(v.contenido) as Contenido;
      db.prepare(
        'INSERT INTO versiones (cotizacion_id, version, cliente_datos, contenido, total, usuario_id, hoja) VALUES (?,?,?,?,?,?,?)',
      ).run(id, nueva, v.cliente_datos, v.contenido, v.total, usuario.id, respuestaSobreEnviada ? v.hoja : null);
      db.prepare(
        `UPDATE cotizaciones SET estado = ?, version = ?, cliente_datos = ?, contenido = ?, total = ?, piezas = ?,
         version_aprobada = ?, version_enviada = ?, actualizado = datetime('now') WHERE id = ?`,
      ).run(
        tr.hacia,
        nueva,
        v.cliente_datos,
        v.contenido,
        v.total,
        calcularTotales(contenido).piezas,
        respuestaSobreEnviada ? nueva : null,
        respuestaSobreEnviada ? nueva : c.version_enviada,
        id,
      );
      if (respuestaSobreEnviada)
        detalle = ` sobre la versión ${origen} que tenía el cliente. Los cambios que no se habían enviado se guardaron en el historial de versiones`;
    } else {
      if (accion === 'aprobar') {
        const congelada: HojaCongelada = { cfg: config(), atiende: nombreUsuario(db, c.asignado_a) };
        db.prepare('UPDATE versiones SET hoja = ? WHERE cotizacion_id = ? AND version = ?').run(JSON.stringify(congelada), id, c.version);
      }
      db.prepare(`UPDATE cotizaciones SET estado = ?, version_aprobada = ?, version_enviada = ?, actualizado = datetime('now') WHERE id = ?`).run(
        tr.hacia,
        accion === 'aprobar' ? c.version : c.version_aprobada,
        accion === 'enviar' ? c.version : c.version_enviada,
        id,
      );
    }
    evento(db, id, accion, `${usuario.nombre} ${tr.texto} la cotización${detalle}.`, usuario.id);
  });
}

/**
 * Datos para dibujar la hoja de una versión. Solo se puede pedir la versión actual o la que tiene el cliente.
 * `aprobada` indica si esa versión puede salir como PDF para el cliente.
 */
export function hojaDeVersion(db: DB, id: number, v: number) {
  const c = fila(db, id);
  if (v !== c.version && v !== c.version_enviada)
    throw new ErrorNegocio('Esa versión ya cambió. Recarga la página para ver la actual.', 409);
  const fv = leerVersion(db, id, v);
  if (!fv) throw new ErrorNegocio('No encontramos esa versión.', 404);
  const congelada = fv.hoja ? (JSON.parse(fv.hoja) as HojaCongelada) : null;
  const aprobada =
    !!congelada &&
    (v === c.version_enviada || (v === c.version_aprobada && ['aprobada', 'enviada', 'ganada'].includes(c.estado)));
  return {
    folio: c.folio,
    aprobada,
    datos: {
      folio: c.folio,
      fecha: c.creado,
      atiende: congelada ? congelada.atiende : nombreUsuario(db, c.asignado_a),
      cliente: JSON.parse(fv.cliente_datos) as ClienteEntrada,
      contenido: JSON.parse(fv.contenido) as Contenido,
      borrador: !aprobada,
    },
    cfg: congelada?.cfg ? { ...config(), ...congelada.cfg } : config(),
  };
}

/**
 * Activa o desactiva a una persona. Todo dentro de la transacción: quien lo pide debe seguir siendo dueño activo,
 * nunca puede quedar el sistema sin un dueño activo, y las sesiones del desactivado se cierran ahí mismo.
 */
export function cambiarActivo(db: DB, actorSesion: Usuario, id: number, activo: boolean) {
  transaccion(db, () => {
    const actor = usuarioVigente(db, actorSesion);
    if (actor.rol !== 'dueno') throw new ErrorNegocio('Solo el dueño puede hacer esto.', 403);
    if (id === actor.id) throw new ErrorNegocio('No puedes desactivarte a ti mismo.');
    const obj = db.prepare('SELECT rol FROM usuarios WHERE id = ?').get(id) as { rol: string } | undefined;
    if (!obj) throw new ErrorNegocio('No encontramos a esa persona.', 404);
    if (!activo && obj.rol === 'dueno') {
      const otros = db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE rol = 'dueno' AND activo = 1 AND id <> ?").get(id) as { n: number };
      if (otros.n < 1) throw new ErrorNegocio('Debe quedar al menos un dueño activo.');
    }
    db.prepare('UPDATE usuarios SET activo = ? WHERE id = ?').run(activo ? 1 : 0, id);
    if (!activo) db.prepare('DELETE FROM sesiones WHERE usuario_id = ?').run(id);
  });
}

export function agregarNota(db: DB, id: number, texto: string, usuarioSesion: Usuario) {
  const usuario = usuarioVigente(db, usuarioSesion);
  fila(db, id);
  evento(db, id, 'nota', texto, usuario.id);
}

function fila(db: DB, id: number): FilaCot {
  const c = db.prepare('SELECT * FROM cotizaciones WHERE id = ?').get(id) as FilaCot | undefined;
  if (!c) throw new ErrorNegocio('No encontramos esa cotización.', 404);
  return c;
}

const SELECT_LISTA = `
  SELECT c.id, c.folio, c.titulo, c.estado, c.origen, c.total, c.piezas, c.version, c.creado, c.actualizado,
         c.asignado_a AS asignadoA, u.nombre AS asignadoNombre,
         cl.id AS clienteId, cl.nombre AS clienteNombre, cl.empresa_evento AS clienteEmpresa, cl.telefono AS clienteTelefono
  FROM cotizaciones c JOIN clientes cl ON cl.id = c.cliente_id LEFT JOIN usuarios u ON u.id = c.asignado_a`;

export function listarCotizaciones(db: DB, f: { q?: string; estado?: string; clienteId?: number }) {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (f.estado) {
    where.push('c.estado = ?');
    args.push(f.estado);
  }
  if (f.clienteId) {
    where.push('c.cliente_id = ?');
    args.push(f.clienteId);
  }
  if (f.q) {
    where.push('(c.folio LIKE ? OR c.titulo LIKE ? OR cl.nombre LIKE ? OR cl.empresa_evento LIKE ? OR cl.telefono LIKE ?)');
    const like = `%${f.q}%`;
    args.push(like, like, like, like, like);
  }
  return db.prepare(`${SELECT_LISTA} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY c.actualizado DESC, c.id DESC LIMIT 500`).all(...args);
}

export function obtenerCotizacion(db: DB, id: number) {
  const c = fila(db, id);
  const base = db.prepare('SELECT id, nombre, empresa_evento AS empresaEvento, telefono, correo FROM clientes WHERE id = ?').get(c.cliente_id) as {
    id: number; nombre: string; empresaEvento: string; telefono: string; correo: string;
  };
  // Los datos del cliente que salen en la cotización son los guardados con esta versión
  const cliente = { ...base, ...(JSON.parse(c.cliente_datos ?? '{}') as ClienteEntrada), id: base.id };
  // Si el cliente tiene una versión distinta de la que se está preparando, se informa su total
  const enviada =
    c.version_enviada && c.version_enviada !== c.version
      ? { version: c.version_enviada, total: leerVersion(db, id, c.version_enviada)?.total ?? 0 }
      : null;
  const eventos = db
    .prepare(
      `SELECT e.id, e.tipo, e.mensaje, e.creado, u.nombre AS usuario FROM eventos e LEFT JOIN usuarios u ON u.id = e.usuario_id
       WHERE e.cotizacion_id = ? ORDER BY e.id DESC`,
    )
    .all(id);
  const contenido = JSON.parse(c.contenido) as Contenido;
  return {
    id: c.id,
    folio: c.folio,
    titulo: c.titulo,
    estado: c.estado,
    origen: c.origen,
    version: c.version,
    versionAprobada: c.version_aprobada,
    versionEnviada: c.version_enviada,
    clienteTieneOtraVersion: enviada,
    disenoUrl: c.diseno_url,
    asignadoA: c.asignado_a,
    creado: c.creado,
    actualizado: c.actualizado,
    cliente,
    contenido,
    totales: calcularTotales(contenido),
    eventos,
  };
}

export function resumen(db: DB) {
  const porEstado = db.prepare('SELECT estado, COUNT(*) AS n, COALESCE(SUM(total),0) AS monto FROM cotizaciones GROUP BY estado').all() as {
    estado: Estado;
    n: number;
    monto: number;
  }[];
  const mes = db
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS monto FROM cotizaciones WHERE creado >= datetime('now','start of month')`,
    )
    .get() as { n: number; monto: number };
  const ganadasMes = db
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS monto FROM cotizaciones WHERE estado='ganada' AND actualizado >= datetime('now','start of month')`,
    )
    .get() as { n: number; monto: number };
  // Lo más antiguo primero: es lo que lleva más tiempo esperando
  const pendientes = (estado: Estado) => db.prepare(`${SELECT_LISTA} WHERE c.estado = ? ORDER BY c.actualizado ASC LIMIT 5`).all(estado);
  const atencion = [...pendientes('borrador'), ...pendientes('aprobada')];
  const actividad = db
    .prepare(
      `SELECT e.id, e.tipo, e.mensaje, e.creado, c.id AS cotizacionId, c.folio FROM eventos e JOIN cotizaciones c ON c.id = e.cotizacion_id
       ORDER BY e.id DESC LIMIT 10`,
    )
    .all();
  return { porEstado, mes, ganadasMes, atencion, actividad };
}

export function listarClientes(db: DB, q?: string) {
  const like = `%${q ?? ''}%`;
  return db
    .prepare(
      `SELECT cl.id, cl.nombre, cl.empresa_evento AS empresaEvento, cl.telefono, cl.correo,
              COUNT(c.id) AS cotizaciones, COALESCE(SUM(CASE WHEN c.estado='ganada' THEN c.total END),0) AS ganado,
              MAX(c.actualizado) AS ultima
       FROM clientes cl LEFT JOIN cotizaciones c ON c.cliente_id = cl.id
       WHERE cl.nombre LIKE ? OR cl.empresa_evento LIKE ? OR cl.telefono LIKE ?
       GROUP BY cl.id ORDER BY ultima DESC NULLS LAST, cl.id DESC`,
    )
    .all(like, like, like);
}

export function obtenerCliente2(db: DB, id: number) {
  const cl = db.prepare('SELECT id, nombre, empresa_evento AS empresaEvento, telefono, correo, notas, creado FROM clientes WHERE id = ?').get(id);
  if (!cl) throw new ErrorNegocio('No encontramos ese cliente.', 404);
  return { ...cl, cotizaciones: listarCotizaciones(db, { clienteId: id }) };
}
