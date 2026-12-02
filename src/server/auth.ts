import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DB } from './db.ts';
import type { Usuario } from './cotizaciones.ts';
import { ErrorNegocio } from './cotizaciones.ts';

const DIAS_SESION = 30;

export function hashear(password: string) {
  const sal = randomBytes(16);
  return `${sal.toString('hex')}:${scryptSync(password, sal, 64).toString('hex')}`;
}

function verificar(password: string, guardado: string) {
  const [sal, hash] = guardado.split(':');
  const a = scryptSync(password, Buffer.from(sal, 'hex'), 64);
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export const hayUsuarios = (db: DB) => (db.prepare('SELECT COUNT(*) AS n FROM usuarios').get() as { n: number }).n > 0;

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

export function iniciarSesion(db: DB, email: string, password: string) {
  const u = db.prepare('SELECT id, hash, activo FROM usuarios WHERE email = ?').get(email.trim().toLowerCase()) as
    | { id: number; hash: string; activo: number }
    | undefined;
  if (!u || !u.activo || !verificar(password, u.hash)) throw new ErrorNegocio('Correo o contraseña incorrectos.', 401);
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
         WHERE s.token = ? AND s.expira > datetime('now') AND u.activo = 1`,
      )
      .get(token) as Usuario | undefined) ?? null
  );
}

export const cerrarSesion = (db: DB, token: string) => db.prepare('DELETE FROM sesiones WHERE token = ?').run(token);

export function cambiarPassword(db: DB, id: number, password: string) {
  if (password.length < 8) throw new ErrorNegocio('La contraseña debe tener al menos 8 caracteres.');
  db.prepare('UPDATE usuarios SET hash = ? WHERE id = ?').run(hashear(password), id);
  db.prepare('DELETE FROM sesiones WHERE usuario_id = ?').run(id);
}
