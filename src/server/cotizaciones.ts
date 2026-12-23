import { empresa, acceso, configEmpresa, normalizar } from './empresas.ts';
import type { DB } from './db.ts';
import { siguienteFolio, transaccion, guardarImagen, leerImagen } from './db.ts';
import { calcularTotales } from '../shared/calculo.ts';
import type { ClienteEntrada, Contenido, Estado, Origen } from '../shared/tipos.ts';
import { clienteSchema, pagoSchema, type PagoEntrada, type Envio } from '../shared/tipos.ts';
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
  rol: 'dueno' | 'equipo' | 'agente';
}

interface FilaCot {
  empresa_id: number;
  publico_general: number;
  id: number;
  folio: string;
  cliente_id: number;
  titulo: string;
  estado: Estado;
  envio: Envio;
  motivo: string;
  reemplaza_a: number | null;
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
  atiende: string;
  creado: string;
  actualizado: string;
}

function guardarVersion(db: DB, cotId: number, version: number, cliente: ClienteEntrada, contenido: Contenido, total: number, usuarioId: number | null) {
  db.prepare('INSERT INTO versiones (cotizacion_id, version, cliente_datos, contenido, total, usuario_id,atiende) VALUES (?,?,?,?,?,?,(SELECT atiende FROM cotizaciones WHERE id=?))').run(
    cotId, version, JSON.stringify(cliente), JSON.stringify(contenido), total, usuarioId, cotId,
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

const CAMPOS_CLIENTE = `empresa_id AS empresaId, id, nombre, empresa_evento AS empresaEvento, telefono, correo, guardado,
  requiere_factura AS requiereFactura, rfc, razon_social AS razonSocial, regimen_fiscal AS regimenFiscal,
  cp_fiscal AS cpFiscal, uso_cfdi AS usoCfdi, correo_facturacion AS correoFacturacion, notas, clave, condiciones, vendedor, revisar`;
export function leerCliente(db: DB, id: number) {
  const c = db.prepare(`SELECT ${CAMPOS_CLIENTE} FROM clientes WHERE id = ?`).get(id) as
    (ClienteEntrada & { id: number; empresaId: number; guardado: number; notas: string; revisar: number }) | undefined;
  if (!c) throw new ErrorNegocio('No encontramos ese cliente.', 404);
  return { ...c, requiereFactura: !!c.requiereFactura, revisar: !!c.revisar };
}
export function buscarTelefono(db: DB, tel: string, empresaId = 1) {
  const digitos = tel.replace(/\D/g, '');
  if (digitos.length < 10) return null;
  const filas = db.prepare('SELECT id, telefono FROM clientes WHERE guardado = 1 AND empresa_id=? ORDER BY id').all(empresaId) as { id: number; telefono: string }[];
  const encontrado = filas.find(c => c.telefono.replace(/\D/g, '').slice(-10) === digitos.slice(-10));
  return encontrado ? leerCliente(db, encontrado.id) : null;
}
export function guardarFicha(db: DB, entrada: ClienteEntrada, id?: number, guardado = true, empresaId = 1) {
  const c = clienteSchema.parse(entrada);
  const valores = [c.nombre, c.empresaEvento, c.telefono, c.correo, Number(c.requiereFactura), c.rfc, c.razonSocial, c.regimenFiscal, c.cpFiscal, c.usoCfdi, c.correoFacturacion];
  // Clave, condiciones y vendedor solo cambian cuando vienen en la solicitud (las cotizaciones no los mandan).
  const extra = [c.clave ?? null, c.condiciones ?? null, c.vendedor ?? null];
  if (id) {
    leerCliente(db, id);
    db.prepare(`UPDATE clientes SET nombre=?, empresa_evento=?, telefono=?, correo=?, requiere_factura=?, rfc=?,
      razon_social=?, regimen_fiscal=?, cp_fiscal=?, uso_cfdi=?, correo_facturacion=?,
      clave=COALESCE(?,clave), condiciones=COALESCE(?,condiciones), vendedor=COALESCE(?,vendedor) WHERE id=?`).run(...valores, ...extra, id);
    return id;
  }
  return Number(db.prepare(`INSERT INTO clientes (nombre,empresa_evento,telefono,correo,requiere_factura,rfc,
    razon_social,regimen_fiscal,cp_fiscal,uso_cfdi,correo_facturacion,clave,condiciones,vendedor,guardado,empresa_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,COALESCE(?,''),COALESCE(?,''),COALESCE(?,''),?,?)`).run(...valores, ...extra, Number(guardado),empresaId).lastInsertRowid);
}

export function crearCotizacion(
  db: DB,
  datos: {
    empresa?: string;
    cliente?: Partial<ClienteEntrada> & { nombre: string };
    clienteId?: number;
    guardarCliente?: boolean;
    publicoGeneral?: boolean;
    reemplazaA?: number;
    fiscal?: Partial<ClienteEntrada>;
    titulo: string;
    contenido: Contenido;
    origen?: Origen;
    referenciaExterna?: string;
    disenoUrl?: string;
    ficha?: unknown;
  },
  usuario: Usuario | null,
) {
  return transaccion(db, () => {
    usuario = datos.origen === 'whatsapp' || !usuario
      ? db.prepare("SELECT id,nombre,email,rol FROM usuarios WHERE rol='agente' AND activo=1").get() as unknown as Usuario
      : usuarioVigente(db, usuario);
    if (!usuario) throw new ErrorNegocio('El agente tiene el acceso desactivado.',403);
    const emp = empresa(db, datos.empresa);
    acceso(db, usuario.id, emp.id);
    if (datos.publicoGeneral && !datos.titulo?.trim()) throw new ErrorNegocio('Escribe el título de la cotización.');
    if (datos.referenciaExterna) {
      const ya = db.prepare('SELECT id, folio FROM cotizaciones WHERE referencia_agente = ? AND empresa_id=?').get(datos.referenciaExterna,emp.id) as
        | { id: number; folio: string }
        | undefined;
      if (ya) return { id: ya.id, folio: ya.folio, duplicada: true };
    }
    const reemplazada = datos.reemplazaA ? fila(db, datos.reemplazaA) : null;
    if (reemplazada && reemplazada.empresa_id !== emp.id) throw new ErrorNegocio('La cotización pertenece a otra empresa.',403);
    if (reemplazada && reemplazada.estado !== 'error') throw new ErrorNegocio('Solo se puede corregir una cotización marcada como Error.');
    if (datos.publicoGeneral && (datos.clienteId || datos.guardarCliente)) throw new ErrorNegocio('Público en general no se guarda en Clientes.');
    const coincidencia = !datos.publicoGeneral && datos.origen === 'whatsapp' && datos.cliente?.telefono ? buscarTelefono(db, datos.cliente.telefono,emp.id) : null;
    const elegido = datos.clienteId ? leerCliente(db, datos.clienteId) : coincidencia;
    if (elegido && elegido.empresaId !== emp.id) throw new ErrorNegocio('El cliente pertenece a otra empresa.',403);
    if (elegido && !elegido.guardado) throw new ErrorNegocio('Elige un cliente guardado.');
    const cliente = clienteSchema.parse(elegido ?? (datos.publicoGeneral ? { ...datos.cliente, nombre: datos.cliente?.nombre || 'Público en general' } : { ...datos.cliente, ...datos.fiscal }));
    const clienteId = elegido?.id ?? guardarFicha(db, cliente, undefined, datos.guardarCliente ?? false,emp.id);
    const folio = siguienteFolio(db,emp.id);
    const t = calcularTotales(datos.contenido);
    const r = db
      .prepare(
        `INSERT INTO cotizaciones (folio, cliente_id, cliente_datos, titulo, origen, referencia_agente, diseno_url, ficha, contenido, total, piezas, creado_por, asignado_a,empresa_id)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        folio,
        clienteId,
        JSON.stringify(cliente),
        datos.titulo || cliente.empresaEvento || '',
        datos.origen ?? 'manual',
        datos.referenciaExterna ?? null,
        datos.disenoUrl ?? null,
        datos.ficha === undefined ? null : JSON.stringify(datos.ficha),
        JSON.stringify(datos.contenido),
        t.total,
        t.piezas,
        usuario?.id ?? null,
        usuario.id,
        emp.id,
      );
    const id = Number(r.lastInsertRowid);
    db.prepare('UPDATE cotizaciones SET atiende=?, publico_general=? WHERE id=?').run(usuario.nombre, Number(datos.publicoGeneral ?? false), id);
    guardarVersion(db, id, 1, cliente, datos.contenido, t.total, usuario?.id ?? null);
    db.prepare("UPDATE cotizaciones SET estado='espera', reemplaza_a=? WHERE id=?").run(datos.reemplazaA ?? null, id);
    prepararVersion(db,id);
    if (reemplazada) {
      evento(db, id, 'correccion', `Reemplaza a ${reemplazada.folio}`, usuario?.id ?? null);
      evento(db, reemplazada.id, 'correccion', `Corregida en ${folio}`, usuario?.id ?? null);
    }
    const quien = datos.origen === 'whatsapp' ? 'El agente de WhatsApp' : usuario?.nombre ?? 'Alguien';
    evento(db, id, 'creada', `${quien} creó la cotización ${folio}.`, usuario?.id ?? null);
    return { id, folio, duplicada: false };
  });
}

export function actualizarCotizacion(
  db: DB,
  id: number,
  datos: { contenido: Contenido; version: number; titulo?:string },
  usuarioSesion: Usuario,
) {
  return transaccion(db, () => {
    const usuario = usuarioVigente(db, usuarioSesion);
    const c = fila(db, id);
    acceso(db, usuario.id, c.empresa_id);
    if ('cliente' in datos || 'clienteId' in datos || 'folio' in datos) throw new ErrorNegocio('No se pueden cambiar el folio ni los datos del cliente.');
    if (c.version !== datos.version) throw new ErrorNegocio('La cotización cambió. Recarga la versión nueva.', 409);
    if (c.estado !== 'espera') throw new ErrorNegocio('Solo se editan cotizaciones En espera.', 409);
    if (c.publico_general && datos.titulo !== undefined && !datos.titulo.trim()) throw new ErrorNegocio('Escribe el título de la cotización.');
    if (datos.titulo !== undefined) db.prepare('UPDATE cotizaciones SET titulo=? WHERE id=?').run(datos.titulo,id);
    const t = calcularTotales(datos.contenido);
    db.prepare(`UPDATE cotizaciones SET contenido=?, total=?, piezas=?, version=version+1,
      envio='revision', version_aprobada=NULL, actualizado=datetime('now') WHERE id=?`)
      .run(JSON.stringify(datos.contenido), t.total, t.piezas, id);
    guardarVersion(db, id, c.version+1, JSON.parse(c.cliente_datos!), datos.contenido, t.total, usuario.id);
    prepararVersion(db,id);
    evento(db, id, 'editada', `${usuario.nombre} editó la cotización (versión ${c.version+1}). ${requiereVistoBueno(db,c) ? 'Requiere nuevo visto bueno del dueño.' : 'Lista para enviar.'}`, usuario.id);
  });
}
export const ACCIONES = ['visto_bueno', 'enviar', 'aprobar', 'no_aprobada', 'reabrir', 'error'] as const;
export type Accion = (typeof ACCIONES)[number];

type FilaVersion = { cliente_datos: string; contenido: string; total: number; hoja: string | null; atiende: string };
const leerVersion = (db: DB, id: number, v: number) =>
  db.prepare('SELECT cliente_datos, contenido, total, hoja, atiende FROM versiones WHERE cotizacion_id = ? AND version = ?').get(id, v) as FilaVersion | undefined;

/** Hoja congelada al guardar (personas) o al dar visto bueno (agente). */
interface HojaCongelada {
  cfg: ConfigHoja;
  atiende?: string;
}

function requiereVistoBueno(db: DB, c: FilaCot) {
  return c.origen === 'whatsapp' || (db.prepare('SELECT rol FROM usuarios WHERE id=?').get(c.creado_por) as {rol:string} | undefined)?.rol === 'agente';
}
/** Copia de los datos de la empresa tal como están hoy; el logo se guarda aparte una sola vez. */
function congelar(db: DB, empresaId: number, atiende: string) {
  const cfg = configEmpresa(db, empresaId);
  return JSON.stringify({ cfg: { ...cfg, logo: guardarImagen(db, cfg.logo) }, atiende } satisfies HojaCongelada);
}
const conImagen = (db: DB, cfg: ConfigHoja): ConfigHoja => ({ ...cfg, logo: leerImagen(db, cfg.logo) });
function prepararVersion(db: DB, id: number) {
  const c = fila(db,id);
  if (requiereVistoBueno(db,c)) return;
  db.prepare('UPDATE versiones SET hoja=? WHERE cotizacion_id=? AND version=?')
    .run(congelar(db,c.empresa_id,c.atiende),id,c.version);
  db.prepare("UPDATE cotizaciones SET envio='lista',version_aprobada=version WHERE id=?").run(id);
}

/** Los pagos y sus eventos se guardan en la misma transacción que la aprobación. */
function insertarPago(db: DB, id: number, entrada: PagoEntrada, usuario: Usuario) {
  const p = pagoSchema.parse(entrada);
  const c = fila(db, id);
  const pagado = (db.prepare('SELECT COALESCE(SUM(monto),0) AS n FROM pagos WHERE cotizacion_id=?').get(id) as { n: number }).n;
  if (p.monto > c.total - pagado) throw new ErrorNegocio('El pago no puede superar el saldo pendiente.');
  db.prepare('INSERT INTO pagos (cotizacion_id,monto,tipo,metodo,fecha,nota,usuario_id) VALUES (?,?,?,?,?,?,?)')
    .run(id,p.monto,p.tipo,p.metodo,p.fecha,p.nota,usuario.id);
  evento(db,id,'pago',`${usuario.nombre} registró un pago de ${(p.monto/100).toFixed(2)} MXN por ${p.metodo} (${p.fecha}). ${p.nota}`,usuario.id);
}
export function registrarPago(db: DB, id: number, pago: PagoEntrada, usuarioSesion: Usuario) {
  transaccion(db, () => {
    const usuario = usuarioVigente(db, usuarioSesion);
    acceso(db, usuario.id, fila(db,id).empresa_id);
    if (fila(db,id).estado !== 'aprobada') throw new ErrorNegocio('Solo se registran pagos adicionales en cotizaciones Aprobadas.');
    insertarPago(db,id,pago,usuario);
  });
}
export function aplicarAccion(db: DB, id: number, accion: Accion, version: number, usuarioSesion: Usuario, extra: { pago?: PagoEntrada; motivo?: string } = {}) {
  return transaccion(db, () => {
    const usuario = usuarioVigente(db, usuarioSesion);
    const c = fila(db, id);
    acceso(db, usuario.id, c.empresa_id);
    if (accion === 'visto_bueno' && usuario.rol !== 'dueno') throw new ErrorNegocio('Solo el dueño puede dar visto bueno.',403);
    if (c.version !== version) throw new ErrorNegocio('La cotización cambió. Revisa la versión nueva.',409);
    const valido = accion === 'reabrir' ? c.estado === 'no_aprobada' : accion === 'error' ? ['espera','no_aprobada'].includes(c.estado) : c.estado === 'espera';
    if (!valido) throw new ErrorNegocio('Esta acción no está disponible en el estado actual.',409);
    if (accion === 'error' && !extra.motivo?.trim()) throw new ErrorNegocio('Escribe el motivo del error.');
    if (accion === 'visto_bueno' && c.envio !== 'revision') throw new ErrorNegocio('Esta versión ya tiene visto bueno.',409);
    if (accion === 'enviar' && (c.envio !== 'lista' || c.version_aprobada !== c.version || !leerVersion(db,id,c.version)?.hoja))
      throw new ErrorNegocio('Esta versión necesita el visto bueno del dueño.',409);
    const respuestaEnviada = accion === 'aprobar' && c.version_enviada !== null && c.version_enviada !== c.version;
    if (accion === 'aprobar') {
      const v = respuestaEnviada ? c.version_enviada! : c.version;
      if (!(respuestaEnviada || c.version_aprobada === c.version) || !leerVersion(db,id,v)?.hoja)
        throw new ErrorNegocio('Primero se necesita el visto bueno del dueño.',409);
      if (!extra.pago) throw new ErrorNegocio('Para aprobar debes registrar el pago.');
    }
    const estado = accion === 'aprobar' ? 'aprobada' : accion === 'no_aprobada' ? 'no_aprobada' : accion === 'error' ? 'error' : 'espera';
    const envio = accion === 'visto_bueno' ? 'lista' : accion === 'enviar' ? 'enviada' : accion === 'reabrir' ? (requiereVistoBueno(db,c) ? 'revision' : 'lista') : c.envio;
    if (accion === 'reabrir' || respuestaEnviada) {
      const origen = respuestaEnviada ? c.version_enviada! : c.version;
      const v = leerVersion(db,id,origen)!;
      const nueva = c.version+1;
      db.prepare('INSERT INTO versiones (cotizacion_id,version,cliente_datos,contenido,total,usuario_id,hoja,atiende) VALUES (?,?,?,?,?,?,?,?)')
        .run(id,nueva,v.cliente_datos,v.contenido,v.total,usuario.id,respuestaEnviada ? v.hoja : null,v.atiende);
      db.prepare(`UPDATE cotizaciones SET version=?,cliente_datos=?,contenido=?,total=?,piezas=?,version_aprobada=?,version_enviada=? WHERE id=?`)
        .run(nueva,v.cliente_datos,v.contenido,v.total,calcularTotales(JSON.parse(v.contenido)).piezas,respuestaEnviada ? nueva : null,respuestaEnviada ? nueva : null,id);
      if (respuestaEnviada) evento(db,id,'version_aceptada',`Aceptó la versión ${origen}. Se restauró lo que recibió el cliente.`,usuario.id);
    }
    if (accion === 'visto_bueno') {
      db.prepare('UPDATE versiones SET hoja=? WHERE cotizacion_id=? AND version=?').run(congelar(db,c.empresa_id,c.atiende),id,c.version);
      db.prepare('UPDATE cotizaciones SET version_aprobada=? WHERE id=?').run(c.version,id);
    }
    if (accion === 'enviar') db.prepare('UPDATE cotizaciones SET version_enviada=? WHERE id=?').run(c.version,id);
    db.prepare("UPDATE cotizaciones SET estado=?,envio=?,motivo=?,actualizado=datetime('now') WHERE id=?")
      .run(estado,envio,extra.motivo?.trim() ?? '',id);
    if (accion === 'reabrir') prepararVersion(db,id);
    if (accion === 'aprobar') insertarPago(db,id,extra.pago!,usuario);
    const textos = { visto_bueno:'dio visto bueno', enviar:'marcó como enviada', aprobar:'aprobó con pago', no_aprobada:'marcó como No aprobada', reabrir:'reabrió', error:'marcó como Error' };
    evento(db,id,accion,`${usuario.nombre} ${textos[accion]} la cotización (versión ${c.version}). ${extra.motivo ?? ''}`,usuario.id);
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
    (v === c.version_enviada || (v === c.version_aprobada && ['espera', 'aprobada'].includes(c.estado)));
  return {
    folio: c.folio,
    aprobada,
    datos: {
      folio: c.folio,
      fecha: c.creado,
      atiende: congelada ? congelada.atiende : fv.atiende,
      cliente: JSON.parse(fv.cliente_datos) as ClienteEntrada,
      contenido: JSON.parse(fv.contenido) as Contenido,
      borrador: !aprobada,
      publicoGeneral: !!c.publico_general,
      titulo: c.titulo,
    },
    cfg: congelada?.cfg ? conImagen(db, { ...config(), ...congelada.cfg }) : configEmpresa(db, c.empresa_id),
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
  acceso(db, usuario.id, fila(db,id).empresa_id);
  evento(db, id, 'nota', texto, usuario.id);
}

function fila(db: DB, id: number): FilaCot {
  const c = db.prepare('SELECT * FROM cotizaciones WHERE id = ?').get(id) as FilaCot | undefined;
  if (!c) throw new ErrorNegocio('No encontramos esa cotización.', 404);
  return c;
}

const SELECT_LISTA = `
  SELECT c.empresa_id AS empresaId, c.id, c.folio, c.titulo, c.estado, c.envio, c.origen, c.total, c.piezas, c.version, c.creado, c.actualizado,
         c.creado_por AS creadoPor, c.atiende AS creadoNombre, c.atiende,
         cl.id AS clienteId, json_extract(c.cliente_datos,'$.nombre') AS clienteNombre,
         json_extract(c.cliente_datos,'$.empresaEvento') AS clienteEmpresa, json_extract(c.cliente_datos,'$.telefono') AS clienteTelefono,
         json_extract(c.cliente_datos,'$.requiereFactura') AS requiereFactura,
         json_extract(c.cliente_datos,'$.rfc') AS clienteRfc,
         (SELECT COALESCE(SUM(monto),0) FROM pagos WHERE cotizacion_id=c.id) AS pagado,
         (SELECT group_concat(json_extract(value,'$.nombre'), ', ') FROM json_each(c.contenido,'$.productos')) AS productos,
         (SELECT MAX(creado) FROM eventos WHERE cotizacion_id=c.id AND tipo='enviar') AS enviadaEl
  FROM cotizaciones c JOIN clientes cl ON cl.id = c.cliente_id `;

export function listarCotizaciones(db: DB, f: { q?: string; estado?: string; envio?: string; clienteId?: number; empresaId?: number; sinLimite?: boolean }) {
  const where: string[] = ['c.empresa_id = ?'];
  const args: (string | number)[] = [f.empresaId ?? 1];
  if (f.estado) {
    where.push('c.estado = ?');
    args.push(f.estado);
  }
  if (f.envio) { where.push("c.estado='espera' AND c.envio=?"); args.push(f.envio); }
  if (f.clienteId) {
    where.push('c.cliente_id = ?');
    args.push(f.clienteId);
  }
  if (f.q) {
    where.push(`(coincide_folio(c.folio, ?) OR instr(normalizar(c.titulo), ?) > 0
      OR instr(normalizar(json_extract(c.cliente_datos,'$.nombre')), ?) > 0
      OR instr(normalizar(json_extract(c.cliente_datos,'$.empresaEvento')), ?) > 0
      OR instr(normalizar(json_extract(c.cliente_datos,'$.telefono')), ?) > 0
      OR instr(normalizar(json_extract(c.cliente_datos,'$.rfc')), ?) > 0)`);
    args.push(...Array(6).fill(normalizar(f.q)));
  }
  return db.prepare(`${SELECT_LISTA} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY c.actualizado DESC, c.id DESC ${f.sinLimite ? '' : 'LIMIT 500'}`).all(...args);
}

export function obtenerCotizacion(db: DB, id: number) {
  const c = fila(db, id);
  const base = leerCliente(db, c.cliente_id);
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
    empresa: (db.prepare('SELECT clave FROM empresas WHERE id=?').get(c.empresa_id) as {clave:string}).clave,
    empresaId: c.empresa_id,
    id: c.id,
    folio: c.folio,
    titulo: c.titulo,
    publicoGeneral: !!c.publico_general,
    estado: c.estado,
    envio: c.envio,
    motivo: c.motivo,
    reemplazaA: c.reemplaza_a,
    pagos: db.prepare("SELECT p.*, u.nombre AS usuario FROM pagos p LEFT JOIN usuarios u ON u.id=p.usuario_id WHERE cotizacion_id=? ORDER BY p.id").all(id),
    pagado: (db.prepare("SELECT COALESCE(SUM(monto),0) AS n FROM pagos WHERE cotizacion_id=?").get(id) as { n: number }).n,
    origen: c.origen,
    version: c.version,
    versionAprobada: c.version_aprobada,
    versionEnviada: c.version_enviada,
    clienteTieneOtraVersion: enviada,
    disenoUrl: c.diseno_url,
    creadoPor: c.creado_por,
    creadoNombre: c.atiende,
    atiende: c.atiende,
    creado: c.creado,
    actualizado: c.actualizado,
    cliente,
    contenido,
    totales: calcularTotales(contenido),
    eventos,
  };
}

export function resumen(db: DB, empresaId = 1) {
  const porEstado = db.prepare('SELECT estado, COUNT(*) AS n, COALESCE(SUM(total),0) AS monto FROM cotizaciones WHERE empresa_id=? GROUP BY estado').all(empresaId) as {
    estado: Estado;
    n: number;
    monto: number;
  }[];
  const mes = db
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS monto FROM cotizaciones WHERE empresa_id=? AND creado >= datetime('now','start of month')`,
    )
    .get(empresaId) as { n: number; monto: number };
  const cobradoMes = db
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(monto),0) AS monto FROM pagos WHERE cotizacion_id IN (SELECT id FROM cotizaciones WHERE empresa_id=?) AND fecha >= date('now','start of month') AND fecha < date('now','start of month','+1 month')`,
    )
    .get(empresaId) as { n: number; monto: number };
  // Lo más antiguo primero: es lo que lleva más tiempo esperando
  const atencion = db.prepare(`${SELECT_LISTA} WHERE c.empresa_id=? AND c.estado='espera' ORDER BY c.actualizado ASC`).all(empresaId);
  const actividad = db
    .prepare(
      `SELECT e.id, e.tipo, e.mensaje, e.creado, c.id AS cotizacionId, c.folio FROM eventos e JOIN cotizaciones c ON c.id = e.cotizacion_id
       WHERE c.empresa_id=? ORDER BY e.id DESC LIMIT 10`,
    )
    .all(empresaId);
  return { porEstado, mes, cobradoMes, atencion, actividad };
}

export function listarClientes(db: DB, q = '', factura?: string, empresaId = 1, revisar?: string) {
  const like = normalizar(q);
  // Teléfonos: "998 872 8615", "(998) 872-8615" o "+52 998…" encuentran al cliente guardado como +529988728615.
  const digitos = q.replace(/\D/g, '');
  const porTelefono = digitos.length >= 4 && digitos.length >= q.replace(/\s/g, '').length * 0.6 ? digitos : '\u0000';
  return db.prepare(`SELECT cl.id, cl.nombre, cl.empresa_evento AS empresaEvento, cl.telefono, cl.correo,
    cl.requiere_factura AS requiereFactura, cl.rfc, cl.clave, cl.revisar,
    SUM(CASE WHEN c.estado='aprobada' THEN 1 ELSE 0 END) AS pedidos,
    COALESCE(SUM(CASE WHEN c.estado='aprobada' THEN c.total ELSE 0 END),0) AS comprado,
    MAX(CASE WHEN c.estado='aprobada' THEN c.actualizado END) AS ultimoPedido
    FROM clientes cl LEFT JOIN cotizaciones c ON c.cliente_id=cl.id
    WHERE cl.empresa_id=? AND cl.guardado=1 AND (instr(normalizar(cl.nombre), ?) > 0 OR instr(normalizar(cl.empresa_evento), ?) > 0
      OR instr(normalizar(cl.telefono), ?) > 0 OR instr(normalizar(cl.rfc), ?) > 0 OR instr(normalizar(cl.clave), ?) > 0
      OR instr(normalizar(cl.correo), ?) > 0 OR instr(normalizar(cl.razon_social), ?) > 0
      OR instr(substr('5252' || replace(replace(replace(replace(replace(cl.telefono,'+',''),' ',''),'-',''),'(',''),')',''), -12), ?) > 0)
    ${factura === 'si' ? 'AND cl.requiere_factura=1' : factura === 'no' ? 'AND cl.requiere_factura=0' : ''}
    ${revisar === 'si' ? 'AND cl.revisar=1' : ''}
    GROUP BY cl.id ORDER BY cl.nombre`).all(empresaId,like,like,like,like,like,like,like,porTelefono);
}
export function obtenerCliente2(db: DB, id: number) {
  return { ...leerCliente(db,id), cotizaciones: listarCotizaciones(db,{ clienteId:id,empresaId:leerCliente(db,id).empresaId }) };
}
