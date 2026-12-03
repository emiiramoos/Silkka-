import { randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { DB } from './db.ts';
import type { Usuario } from './cotizaciones.ts';
import { ErrorNegocio } from './cotizaciones.ts';

const DIAS_SESION = 30;

export function hashear(password: string) {
  const sal = randomBytes(16);
  return `${sal.toString('hex')}:${scryptSync(password, sal, 64).toString('hex')}`;
}

const scryptAsync = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
// Hash de relleno: así un correo inexistente tarda lo mismo que uno real
const RELLENO = hashear(randomBytes(12).toString('hex'));

/** Verificación asíncrona: no bloquea al servidor mientras calcula. */
async function verificar(password: string, guardado: string) {
  const [sal, hash] = guardado.split(':');
  const a = await scryptAsync(password, Buffer.from(sal!, 'hex'), 64);
  const b = Buffer.from(hash!, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- Límite de intentos de entrada ----------
const VENTANA_MS = 15 * 60 * 1000;
const MAX_POR_CORREO = 8;
const MAX_POR_ORIGEN = 30;
const fallos = new Map<string, number[]>();

function recientes(clave: string) {
  const ahora = Date.now();
  const l = (fallos.get(clave) ?? []).filter((t) => ahora - t < VENTANA_MS);
  if (l.length) fallos.set(clave, l);
  else fallos.delete(clave);
  return l;
}
function anotarFallo(clave: string) {
  fallos.set(clave, [...recientes(clave), Date.now()]);
}
/** Para pruebas */
export const reiniciarLimites = () => fallos.clear();

export const hayUsuarios = (db: DB) => (db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE rol != 'agente'").get() as { n: number }).n > 0;

export function crearUsuario(db: DB, d: { nombre: string; email: string; password: string; rol: 'dueno' | 'equipo' }) {
  if (d.password.length < 8) throw new ErrorNegocio('La contraseña debe tener al menos 8 caracteres.');
  try {
    const r = db
      .prepare('INSERT INTO usuarios (nombre, email, rol, hash) VALUES (?,?,?,?)')
      .run(d.nombre.trim(), d.email.trim().toLowerCase(), d.rol, hashear(d.password));
    return Number(r.lastInsertRowid);
  } catch {
    throw new ErrorNegocio('Ya existe un usuario con ese correo.');
  }
}

export async function iniciarSesion(db: DB, emailEntrada: string, password: string, origen = 'local') {
  const email = emailEntrada.trim().toLowerCase();
  const cCorreo = 'c:' + email;
  const cOrigen = 'o:' + origen;
  if (recientes(cCorreo).length >= MAX_POR_CORREO || recientes(cOrigen).length >= MAX_POR_ORIGEN)
    throw new ErrorNegocio('Demasiados intentos fallidos. Espera 15 minutos e inténtalo de nuevo.', 429);
  const u = db.prepare('SELECT id, hash, activo, rol FROM usuarios WHERE email = ?').get(email) as
    | { id: number; hash: string | null; activo: number; rol: string }
    | undefined;
  const ok = await verificar(password, u?.hash ?? RELLENO);
  if (!u || !u.activo || u.rol === 'agente' || !ok) {
    anotarFallo(cCorreo);
    anotarFallo(cOrigen);
    throw new ErrorNegocio('Correo o contraseña incorrectos.', 401);
  }
  fallos.delete(cCorreo);
  const token = randomBytes(32).toString('hex');
  db.prepare(`INSERT INTO sesiones (token, usuario_id, expira) VALUES (?, ?, datetime('now', '+${DIAS_SESION} days'))`).run(token, u.id);
  return { token, maxAge: DIAS_SESION * 86400 };
}

export function usuarioDeSesion(db: DB, token: string | undefined): Usuario | null {
  if (!token) return null;
  return (
    (db
      .prepare(
        `SELECT u.id, u.nombre, u.email, u.rol FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
         WHERE s.token = ? AND s.expira > datetime('now') AND u.activo = 1 AND u.rol != 'agente'`,
      )
      .get(token) as Usuario | undefined) ?? null
  );
}

export const cerrarSesion = (db: DB, token: string) => db.prepare('DELETE FROM sesiones WHERE token = ?').run(token);

export function cambiarPassword(db: DB, id: number, password: string) {
  const u = db.prepare('SELECT rol FROM usuarios WHERE id=?').get(id) as {rol:string} | undefined;
  if (!u) throw new ErrorNegocio('No encontramos a esa persona.',404);
  if (u.rol === 'agente') throw new ErrorNegocio('El agente no puede tener contraseña.',400);
  if (password.length < 8) throw new ErrorNegocio('La contraseña debe tener al menos 8 caracteres.');
  db.prepare('UPDATE usuarios SET hash = ? WHERE id = ?').run(hashear(password), id);
  db.prepare('DELETE FROM sesiones WHERE usuario_id = ?').run(id);
}
