import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { DB } from './db.ts';
import { ErrorNegocio } from './cotizaciones.ts';
import { config, type ConfigHoja } from './hoja.ts';

export { normalizar } from '../shared/busqueda.ts';

export interface Empresa {
  id: number;
  clave: string;
  nombre: string;
  prefijo_folio: string;
  siguiente_folio: number;
  activa: number;
  color: string;
  tel: string;
  mail: string;
  web: string;
  dir: string;
  fb: string;
  ig: string;
  tt: string;
  titular: string;
  banco: string;
  cuenta: string;
  clabe: string;
  tarjeta: string;
  metodos: string;
  razon_social: string;
  terminos: string;
  etiqueta_atiende: string;
  plantilla_hoja: 'silkka' | 'pre' | 'generica';
  entrega_defecto: string;
  vigencia_dias: number;
  logo: string;
}

export function empresa(db: DB, clave = 'silkka'): Empresa {
  const encontrada = db.prepare('SELECT * FROM empresas WHERE clave=? AND activa=1').get(clave) as unknown as Empresa | undefined;
  if (!encontrada) throw new ErrorNegocio('No encontramos esa empresa.', 404);
  return encontrada;
}

export function acceso(db: DB, usuario: number, empresaId: number) {
  const permitido = db.prepare(`
    SELECT 1 FROM usuario_empresas ue JOIN empresas e ON e.id=ue.empresa_id
    WHERE ue.usuario_id=? AND ue.empresa_id=? AND e.activa=1
  `).get(usuario, empresaId);
  if (!permitido) throw new ErrorNegocio('No tienes acceso a esta empresa.', 403);
}

export function empresasDe(db: DB, usuario: number): Empresa[] {
  return db.prepare(`
    SELECT e.* FROM empresas e JOIN usuario_empresas ue ON ue.empresa_id=e.id
    WHERE ue.usuario_id=? AND e.activa=1 ORDER BY e.id
  `).all(usuario) as unknown as Empresa[];
}

function carpetaDatos(db: DB) {
  const base = db.prepare('PRAGMA database_list').get() as { file: string };
  return dirname(base.file || process.env.DB_PATH || '/tmp/nexuz.db');
}

/** La imagen se incrusta para conservarla aun cuando después se cambie el logo. */
export function configEmpresa(db: DB, id: number): ConfigHoja {
  const e = db.prepare('SELECT * FROM empresas WHERE id=?').get(id) as unknown as Empresa;
  let logo = e.logo;
  if (logo && logo !== 'silkka') {
    const tipo = logo.endsWith('.png') ? 'png' : 'jpeg';
    const imagen = readFileSync(logo === 'assets/logo-pre.png' ? new URL('../../assets/logo-pre.png', import.meta.url) : join(carpetaDatos(db), logo)).toString('base64');
    logo = `data:image/${tipo};base64,${imagen}`;
  }
  return {
    ...config(),
    razon_social: e.razon_social,
    terminos: e.terminos,
    etiqueta_atiende: e.etiqueta_atiende,
    plantilla_hoja: e.plantilla_hoja,
    nombre: e.nombre,
    logo,
    acc: e.color,
    tel: e.tel,
    mail: e.mail,
    web: e.web,
    dir: e.dir,
    fb: e.fb,
    ig: e.ig,
    tt: e.tt,
    tit: e.titular,
    ban: e.banco,
    cta: e.cuenta,
    clabe: e.clabe,
    tar: e.tarjeta,
    met: e.metodos,
    vig: e.vigencia_dias,
  };
}

const texto = z.string().trim().max(2000);
const empresaSchema = z.object({
  razon_social: texto.optional(),
  terminos: z.string().max(12000).optional(),
  etiqueta_atiende: texto.optional(),
  plantilla_hoja: z.enum(['silkka', 'pre', 'generica']).optional(),
  entrega_defecto: texto.optional(),
  nombre: texto.min(1, 'Escribe el nombre de la empresa'),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, 'Escribe un color hexadecimal'),
  tel: texto,
  mail: texto,
  web: texto,
  dir: texto,
  fb: texto,
  ig: texto,
  tt: texto,
  titular: texto,
  banco: texto,
  cuenta: texto,
  clabe: texto,
  tarjeta: texto,
  metodos: texto,
  vigencia_dias: z.number().int().min(1).max(365),
  siguiente_folio: z.number().int().min(1).max(99_999_999).optional(),
  logo: z.string().max(1_400_000).optional(),
}).strict();

function guardarLogo(db: DB, clave: string, imagen: string) {
  const partes = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(imagen);
  if (!partes) throw new ErrorNegocio('Sube una imagen PNG o JPG.');
  const bytes = Buffer.from(partes[2]!, 'base64');
  const esPng = partes[1] === 'png';
  const firmaValida = esPng
    ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (bytes.length > 1024 * 1024 || !firmaValida) {
    throw new ErrorNegocio('La imagen no es válida o pesa más de 1 MB.');
  }
  const archivo = `logo-${clave}-${randomUUID()}.${esPng ? 'png' : 'jpg'}`;
  mkdirSync(carpetaDatos(db), { recursive: true });
  writeFileSync(join(carpetaDatos(db), archivo), bytes);
  return archivo;
}

export function editarEmpresa(db: DB, clave: string, entrada: unknown) {
  const datos = empresaSchema.parse(entrada);
  const actual = empresa(db, clave);
  let logo = actual.logo;
  if (datos.logo !== undefined && datos.logo !== actual.logo) {
    logo = datos.logo ? guardarLogo(db, clave, datos.logo) : '';
  }
  if (datos.siguiente_folio !== undefined && datos.siguiente_folio < actual.siguiente_folio)
    throw new ErrorNegocio(`El siguiente folio no puede ser menor a ${actual.siguiente_folio}; los folios nunca se repiten.`);
  const { logo: _, ...campos } = datos;
  const asignaciones = Object.keys(campos).map(campo => `${campo}=?`).join(',');
  db.prepare(`UPDATE empresas SET ${asignaciones},logo=? WHERE id=?`)
    .run(...Object.values(campos), logo, actual.id);
}
