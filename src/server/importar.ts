// Importación de clientes (con vista previa que no guarda nada) y respaldos de la base de datos.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { DB } from './db.ts';
import { transaccion } from './db.ts';
import { ErrorNegocio } from './cotizaciones.ts';
import {
  agruparDuplicados, ETIQUETA_DESTINO, juntarRegistros, limpiarFila, mapearColumnas, marcarCompartidos,
  nombreComparable, sugerirDecision, textoNotas, type ClienteImportado, type Decision, type Propios,
} from '../shared/importar.ts';

export const MAX_FILAS = 20_000;
export const entradaImportacionSchema = z.object({
  archivo: z.string().trim().min(1).max(200),
  encabezados: z.array(z.string().max(300)).min(1).max(200),
  filas: z.array(z.object({ fila: z.number().int().positive(), valores: z.array(z.string().max(5000)).max(200) })).min(1, 'El archivo no trae clientes').max(MAX_FILAS, `El archivo trae más de ${MAX_FILAS} filas`),
  /** Por grupo de duplicados: la fila que queda y las filas que se juntan con ella. */
  decisiones: z.record(z.string(), z.object({ principal: z.number().int(), juntar: z.array(z.number().int()) })).default({}),
  /** Solo con un "sí" explícito se llenan los campos vacíos de clientes que ya existen. */
  completarExistentes: z.boolean().default(false),
});
export type EntradaImportacion = z.infer<typeof entradaImportacionSchema>;

const CAMPOS = { telefono: 'telefono', correo: 'correo', rfc: 'rfc', razonSocial: 'razon_social', clave: 'clave', condiciones: 'condiciones', vendedor: 'vendedor', empresaEvento: 'empresa_evento', notas: 'notas' } as const;
type Campo = keyof typeof CAMPOS;
export const ETIQUETA_CAMPO: Record<Campo, string> = { telefono: 'WhatsApp', correo: 'Correo', rfc: 'RFC', razonSocial: 'Razón social', clave: 'Clave', condiciones: 'Condiciones', vendedor: 'Vendedor', empresaEvento: 'Empresa o evento', notas: 'Notas' };

interface Existente { id: number; nombre: string; clave: string; rfc: string; telefono: string; correo: string; razonSocial: string; condiciones: string; vendedor: string; empresaEvento: string; notas: string }

const diez = (t: string) => t.replace(/\D/g, '').slice(-10);
const fechaHoy = () => new Date().toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Cancun' });

/** Correos que son de la propia empresa (su dominio y su nombre de usuario en gmail, hotmail…). */
function propiosDe(db: DB, empresaId: number): Propios {
  const e = db.prepare('SELECT mail, web FROM empresas WHERE id=?').get(empresaId) as { mail: string; web: string } | undefined;
  const dominios = new Set<string>(), locales = new Set<string>();
  for (const v of [e?.mail ?? '', e?.web ?? '']) {
    const d = (v.includes('@') ? v.split('@')[1]! : v).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]!.trim();
    if (d.includes('.')) { dominios.add(d); locales.add(d.split('.')[0]!); }
  }
  return { dominios: [...dominios], locales: [...locales] };
}

export function vistaPrevia(db: DB, empresaId: number, entrada: EntradaImportacion) {
  const destinos = mapearColumnas(entrada.encabezados);
  const propios = propiosDe(db, empresaId);
  const limpios = entrada.filas
    .filter(f => f.valores.some(v => v.trim()))
    .map(f => limpiarFila(entrada.encabezados, destinos, f, propios));
  const errores = limpios.filter(c => c.error).map(c => ({ fila: c.filas[0]!, motivo: c.error }));

  // Duplicados dentro del archivo
  const grupos = agruparDuplicados(limpios).map(g => {
    const sugerida = sugerirDecision(limpios, g);
    const filaDe = (i: number) => limpios[i]!.filas[0]!;
    const pedida = entrada.decisiones[g.llave];
    const porFila = new Map(g.miembros.map(i => [filaDe(i), i]));
    const decision: Decision = pedida && porFila.has(pedida.principal)
      ? { principal: porFila.get(pedida.principal)!, juntar: pedida.juntar.filter(f => f !== pedida.principal && porFila.has(f)).map(f => porFila.get(f)!) }
      : sugerida;
    return { ...g, decision, sugerida };
  });
  const absorbidos = new Set<number>();
  const finales: ClienteImportado[] = [];
  const principalDe = new Map<number, { principal: number; juntar: number[] }>();
  for (const g of grupos) { principalDe.set(g.decision.principal, g.decision); for (const i of g.decision.juntar) absorbidos.add(i); }
  limpios.forEach((c, i) => {
    if (c.error || absorbidos.has(i)) return;
    const d = principalDe.get(i);
    finales.push(d && d.juntar.length ? juntarRegistros(c, d.juntar.map(j => limpios[j]!)) : { ...c, notas: [...c.notas], revisar: [...c.revisar] });
  });
  marcarCompartidos(finales);

  // ¿Ya existen en NEXUZ? (clave → RFC y nombre → nombre). Teléfono o correo iguales solo se avisan.
  const existentes = db.prepare(`SELECT id, nombre, clave, rfc, telefono, correo, razon_social AS razonSocial, condiciones, vendedor,
    empresa_evento AS empresaEvento, notas FROM clientes WHERE empresa_id=? AND guardado=1 ORDER BY id`).all(empresaId) as unknown as Existente[];
  const porClave = new Map<string, Existente>(), porRfcNombre = new Map<string, Existente>(), porNombre = new Map<string, Existente>(), porTel = new Map<string, Existente>(), porCorreo = new Map<string, Existente>();
  const poner = (m: Map<string, Existente>, k: string, e: Existente) => { if (k && !m.has(k)) m.set(k, e); };
  for (const e of existentes) {
    for (const k of e.clave.split(',')) poner(porClave, k.trim().toUpperCase(), e);
    if (e.rfc) poner(porRfcNombre, e.rfc + '|' + nombreComparable(e.nombre), e);
    poner(porNombre, nombreComparable(e.nombre), e);
    if (diez(e.telefono).length === 10) poner(porTel, diez(e.telefono), e);
    if (e.correo) poner(porCorreo, e.correo.toLowerCase(), e);
  }
  const fecha = fechaHoy();
  const clientes = finales.map(c => {
    const encontrado = c.clave.split(',').map(k => porClave.get(k.trim().toUpperCase())).find(Boolean)
      ?? (c.rfc ? porRfcNombre.get(c.rfc + '|' + nombreComparable(c.nombre)) : undefined)
      ?? porNombre.get(nombreComparable(c.nombre));
    const notas = textoNotas(c, entrada.archivo, fecha);
    if (encontrado) {
      const nuevo: Record<Campo, string> = { telefono: c.telefono, correo: c.correo, rfc: c.rfc, razonSocial: c.razonSocial, clave: c.clave, condiciones: c.condiciones, vendedor: c.vendedor, empresaEvento: c.empresaEvento, notas };
      const completar = (Object.keys(CAMPOS) as Campo[]).filter(k => !String(encontrado[k] ?? '').trim() && nuevo[k]).map(k => ({ campo: k, valor: nuevo[k] }));
      return { ...c, estado: 'existe' as const, existente: { id: encontrado.id, nombre: encontrado.nombre }, completar, notasTexto: notas };
    }
    const parecido = (diez(c.telefono).length === 10 && porTel.get(diez(c.telefono))) || (c.correo && porCorreo.get(c.correo));
    const revisar = parecido ? [...c.revisar, `Posible duplicado de "${parecido.nombre}", que ya estaba en NEXUZ (mismo ${porTel.get(diez(c.telefono)) === parecido ? 'teléfono' : 'correo'})`] : c.revisar;
    const conAviso = { ...c, revisar };
    return { ...conAviso, estado: 'nuevo' as const, existente: null, completar: [], notasTexto: textoNotas(conAviso, entrada.archivo, fecha) };
  });

  const juntados = grupos.reduce((s, g) => s + g.decision.juntar.length, 0);
  return {
    columnas: entrada.encabezados.map((h, i) => ({ encabezado: h, destino: destinos[i]!, etiqueta: ETIQUETA_DESTINO[destinos[i]!], llenos: entrada.filas.filter(f => (f.valores[i] ?? '').trim()).length })),
    conteos: {
      filas: limpios.length,
      vacias: entrada.filas.length - limpios.length,
      errores: errores.length,
      juntados,
      nuevos: clientes.filter(c => c.estado === 'nuevo').length,
      existentes: clientes.filter(c => c.estado === 'existe').length,
      completables: clientes.filter(c => c.completar.length).length,
      porRevisar: clientes.filter(c => c.estado === 'nuevo' && c.revisar.length).length,
    },
    grupos: grupos.map(g => ({
      llave: g.llave,
      principal: limpios[g.decision.principal]!.filas[0]!,
      juntar: g.decision.juntar.map(i => limpios[i]!.filas[0]!),
      sugerencia: { principal: limpios[g.sugerida.principal]!.filas[0]!, juntar: g.sugerida.juntar.map(i => limpios[i]!.filas[0]!) },
      miembros: g.miembros.map(i => { const c = limpios[i]!; return { fila: c.filas[0]!, nombre: c.nombre, clave: c.clave, telefono: c.telefono, correo: c.correo, rfc: c.rfc, condiciones: c.condiciones, vendedor: c.vendedor, inactivo: c.inactivo }; }),
    })),
    errores,
    clientes,
  };
}

// ---------- Respaldos ----------

const archivoDB = (db: DB) => ((db.prepare('PRAGMA database_list').all() as { name: string; file: string }[]).find(d => d.name === 'main')?.file ?? '');
export function carpetaRespaldos(db: DB) {
  const archivo = archivoDB(db);
  const carpeta = process.env.RESPALDOS_DIR || (archivo ? join(dirname(archivo), 'respaldos') : join(tmpdir(), 'nexuz-respaldos'));
  mkdirSync(carpeta, { recursive: true });
  return carpeta;
}
const sello = () => new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');

/** Copia completa y consistente de la base (aunque se esté usando). */
export function crearRespaldo(db: DB, motivo: string) {
  const ruta = join(carpetaRespaldos(db), `nexuz-${motivo}-${sello()}-${randomUUID().slice(0, 4)}.db`);
  db.prepare('VACUUM INTO ?').run(ruta);
  // Se guardan los 14 respaldos diarios más recientes y los 20 más recientes de los demás.
  const todos = listarRespaldos(db);
  const viejos = [...todos.filter(r => esDiario(r.nombre)).slice(DIARIOS), ...todos.filter(r => !esDiario(r.nombre)).slice(20)];
  for (const r of viejos) rmSync(join(carpetaRespaldos(db), r.nombre), { force: true });
  return ruta;
}
const DIARIOS = 14;
const esDiario = (nombre: string) => nombre.startsWith('nexuz-diario-');
/** Saca el respaldo del día si en las últimas 20 horas no se ha sacado uno. Regresa la ruta o null. */
export function respaldoDiario(db: DB, ahora = Date.now()) {
  const ultimo = listarRespaldos(db).find(r => esDiario(r.nombre));
  if (ultimo && ahora - Date.parse(ultimo.creado) < 20 * 3600_000) return null;
  return crearRespaldo(db, 'diario');
}
export function listarRespaldos(db: DB) {
  const carpeta = carpetaRespaldos(db);
  return readdirSync(carpeta).filter(n => /^nexuz-[a-z-]+-\d{8}-\d{4}-[0-9a-f]{4}\.db$/.test(n))
    .map(n => { const s = statSync(join(carpeta, n)); return { nombre: n, bytes: s.size, creado: s.mtime.toISOString() }; })
    .sort((a, b) => b.creado.localeCompare(a.creado));
}
export function rutaRespaldo(db: DB, nombre: string) {
  if (!listarRespaldos(db).some(r => r.nombre === nombre)) throw new ErrorNegocio('No encontramos ese respaldo.', 404);
  return join(carpetaRespaldos(db), basename(nombre));
}
/** Bytes de un respaldo recién hecho, para descargarlo. */
export function bytesRespaldo(db: DB) {
  const ruta = join(tmpdir(), `nexuz-descarga-${randomUUID()}.db`);
  try {
    db.prepare('VACUUM INTO ?').run(ruta);
    return readFileSync(ruta);
  } finally {
    rmSync(ruta, { force: true });
  }
}

/** Revisa que un archivo sea un respaldo de NEXUZ sano y con al menos un dueño activo. */
function validarRespaldo(ruta: string) {
  let r: DatabaseSync | undefined;
  try {
    r = new DatabaseSync(ruta, { readOnly: true });
    const ok = (r.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check;
    if (ok !== 'ok') throw new Error();
    const tablas = new Set((r.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map(t => t.name));
    if (!['usuarios', 'clientes', 'cotizaciones'].every(t => tablas.has(t))) throw new Error();
    if (!r.prepare("SELECT 1 FROM usuarios WHERE rol='dueno' AND activo=1").get()) throw new ErrorNegocio('Ese respaldo no tiene ninguna cuenta de dueño activa; no se puede restaurar.');
  } catch (e) {
    if (e instanceof ErrorNegocio) throw e;
    throw new ErrorNegocio('Ese archivo no es un respaldo válido de NEXUZ.');
  } finally {
    r?.close();
  }
}

/**
 * Regresa toda la información al estado del respaldo. Antes guarda un respaldo del estado actual,
 * para poder volver si hiciera falta. Las sesiones abiertas se conservan.
 */
export function restaurarRespaldo(db: DB, ruta: string) {
  validarRespaldo(ruta);
  const seguridad = crearRespaldo(db, 'antes-de-restaurar');
  const principales = (db.prepare("SELECT name FROM main.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map(t => t.name);
  db.prepare("ATTACH DATABASE ? AS respaldo").run(ruta);
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    transaccion(db, () => {
      const enRespaldo = new Set((db.prepare("SELECT name FROM respaldo.sqlite_master WHERE type='table'").all() as { name: string }[]).map(t => t.name));
      // Primero usuarios: su trigger crea accesos que luego se reemplazan con los del respaldo.
      const orden = ['usuarios', ...principales.filter(t => t !== 'usuarios' && t !== 'sesiones')];
      for (const t of orden) db.exec(`DELETE FROM main."${t}"`);
      for (const t of orden) {
        db.exec(`DELETE FROM main."${t}"`);
        if (!enRespaldo.has(t)) continue;
        const actuales = new Set((db.prepare(`PRAGMA main.table_info("${t}")`).all() as { name: string }[]).map(c => c.name));
        const columnas = (db.prepare(`PRAGMA respaldo.table_info("${t}")`).all() as { name: string }[]).map(c => c.name).filter(c => actuales.has(c));
        const lista = columnas.map(c => `"${c}"`).join(',');
        db.exec(`INSERT INTO main."${t}" (${lista}) SELECT ${lista} FROM respaldo."${t}"`);
      }
      db.exec('DELETE FROM sesiones WHERE usuario_id NOT IN (SELECT id FROM usuarios WHERE activo=1)');
      if ((db.prepare('PRAGMA main.foreign_key_check').all()).length) throw new ErrorNegocio('El respaldo tiene referencias rotas; no se restauró nada.');
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
    db.exec('DETACH DATABASE respaldo');
  }
  return { seguridad: basename(seguridad) };
}

/** Restaurar desde un archivo subido (en base64). */
export function restaurarDesdeBytes(db: DB, base64: string) {
  const datos = Buffer.from(base64, 'base64');
  if (datos.subarray(0, 15).toString('latin1') !== 'SQLite format 3') throw new ErrorNegocio('Ese archivo no es un respaldo válido de NEXUZ.');
  const ruta = join(tmpdir(), `nexuz-subido-${randomUUID()}.db`);
  writeFileSync(ruta, datos);
  try {
    return restaurarRespaldo(db, ruta);
  } finally {
    rmSync(ruta, { force: true });
  }
}

// ---------- Importar y deshacer ----------

export function importarClientes(db: DB, empresaId: number, usuarioId: number, entrada: EntradaImportacion) {
  const previa = vistaPrevia(db, empresaId, entrada);
  if (!previa.conteos.nuevos && !(entrada.completarExistentes && previa.conteos.completables))
    throw new ErrorNegocio('No hay nada que importar: todos los clientes ya están en NEXUZ.');
  // Respaldo automático antes de tocar la base.
  const respaldo = basename(crearRespaldo(db, 'antes-de-importar'));
  return transaccion(db, () => {
    const id = Number(db.prepare('INSERT INTO importaciones (empresa_id, usuario_id, archivo, respaldo) VALUES (?,?,?,?)')
      .run(empresaId, usuarioId, entrada.archivo, respaldo).lastInsertRowid);
    const cambio = db.prepare('INSERT INTO importacion_cambios (importacion_id, cliente_id, accion, antes, despues) VALUES (?,?,?,?,?)');
    const insertar = db.prepare(`INSERT INTO clientes (nombre, empresa_evento, telefono, correo, rfc, razon_social, clave, condiciones, vendedor,
      notas, revisar, guardado, empresa_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?)`);
    let nuevos = 0, completados = 0;
    for (const c of previa.clientes) {
      if (c.estado === 'nuevo') {
        const cid = Number(insertar.run(c.nombre, c.empresaEvento, c.telefono, c.correo, c.rfc, c.razonSocial, c.clave, c.condiciones, c.vendedor,
          c.notasTexto, c.revisar.length ? 1 : 0, empresaId).lastInsertRowid);
        cambio.run(id, cid, 'creado', '{}', '{}');
        nuevos++;
      } else if (entrada.completarExistentes && c.completar.length && c.existente) {
        const antes: Record<string, string> = {}, despues: Record<string, string> = {};
        for (const { campo, valor } of c.completar) {
          const col = CAMPOS[campo as Campo];
          // Solo si sigue vacío en este momento: nunca se sobreescribe.
          const r = db.prepare(`UPDATE clientes SET ${col}=? WHERE id=? AND trim(${col})=''`).run(valor, c.existente.id);
          if (r.changes) { antes[campo] = ''; despues[campo] = valor; }
        }
        if (Object.keys(despues).length) { cambio.run(id, c.existente.id, 'completado', JSON.stringify(antes), JSON.stringify(despues)); completados++; }
      }
    }
    db.prepare('UPDATE importaciones SET nuevos=?, completados=? WHERE id=?').run(nuevos, completados, id);
    return { id, nuevos, completados, juntados: previa.conteos.juntados, porRevisar: previa.conteos.porRevisar, errores: previa.conteos.errores, respaldo };
  });
}

export function listarImportaciones(db: DB, empresaId: number) {
  return db.prepare(`SELECT i.id, i.archivo, i.respaldo, i.nuevos, i.completados, i.creado, i.deshecha, u.nombre AS usuario
    FROM importaciones i LEFT JOIN usuarios u ON u.id=i.usuario_id WHERE i.empresa_id=? ORDER BY i.id DESC`).all(empresaId);
}

/** Quita los clientes que agregó la importación (si no tienen cotizaciones) y vacía lo que completó. */
export function deshacerImportacion(db: DB, empresaId: number, id: number) {
  const imp = db.prepare('SELECT id, deshecha FROM importaciones WHERE id=? AND empresa_id=?').get(id, empresaId) as { id: number; deshecha: string | null } | undefined;
  if (!imp) throw new ErrorNegocio('No encontramos esa importación.', 404);
  if (imp.deshecha) throw new ErrorNegocio('Esa importación ya se deshizo.');
  return transaccion(db, () => {
    const cambios = db.prepare('SELECT cliente_id AS clienteId, accion, antes, despues FROM importacion_cambios WHERE importacion_id=?').all(id) as { clienteId: number; accion: string; antes: string; despues: string }[];
    let borrados = 0, conservados = 0, revertidos = 0;
    for (const c of cambios) {
      if (c.accion === 'creado') {
        if (db.prepare('SELECT 1 FROM cotizaciones WHERE cliente_id=?').get(c.clienteId)) { conservados++; continue; }
        borrados += Number(db.prepare('DELETE FROM clientes WHERE id=?').run(c.clienteId).changes);
      } else {
        const despues = JSON.parse(c.despues) as Record<string, string>, antes = JSON.parse(c.antes) as Record<string, string>;
        for (const [campo, valor] of Object.entries(despues)) {
          const col = CAMPOS[campo as Campo];
          if (col) revertidos += Number(db.prepare(`UPDATE clientes SET ${col}=? WHERE id=? AND ${col}=?`).run(antes[campo] ?? '', c.clienteId, valor).changes);
        }
      }
    }
    db.prepare("UPDATE importaciones SET deshecha=datetime('now') WHERE id=?").run(id);
    return { borrados, conservados, revertidos };
  });
}
