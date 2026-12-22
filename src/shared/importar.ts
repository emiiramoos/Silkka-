// Limpieza de una base de clientes que viene de Excel/CSV.
// Regla de oro: no se tira nada. Lo que no tiene un campo propio en NEXUZ, y cada
// problema que se encuentre, queda escrito en las notas internas del cliente.
import { normalizar } from './busqueda.ts';

export type Destino =
  | 'clave' | 'nombre' | 'razonSocial' | 'empresaEvento' | 'contacto' | 'contacto2'
  | 'telefono' | 'telefono2' | 'correo' | 'rfc' | 'condiciones' | 'vendedor'
  | 'estatus' | 'limiteCredito' | 'moneda' | 'notas' | 'nota';

export const ETIQUETA_DESTINO: Record<Destino, string> = {
  clave: 'Clave', nombre: 'Nombre', razonSocial: 'Razón social', empresaEvento: 'Empresa o evento',
  contacto: 'Notas: contacto', contacto2: 'Notas: otro contacto', telefono: 'WhatsApp',
  telefono2: 'Notas: otro teléfono', correo: 'Correo', rfc: 'RFC', condiciones: 'Condiciones de pago',
  vendedor: 'Vendedor', estatus: 'Notas: estatus', limiteCredito: 'Notas: límite de crédito',
  moneda: 'Notas: moneda', notas: 'Notas internas', nota: 'Notas internas',
};

const SINONIMOS: [Exclude<Destino, 'nota'>, string[]][] = [
  ['clave', ['clave', 'codigo', 'clave cliente', 'clave del cliente', 'codigo cliente', 'id cliente', 'numero de cliente', 'no cliente']],
  ['nombre', ['nombre', 'cliente', 'nombre cliente', 'nombre del cliente', 'nombre completo']],
  ['razonSocial', ['razon social']],
  ['empresaEvento', ['empresa', 'empresa evento', 'empresa o evento', 'evento', 'compania', 'negocio']],
  ['contacto', ['contacto', 'contacto 1', 'persona de contacto', 'atencion']],
  ['contacto2', ['contacto 2', 'otro contacto']],
  ['telefono', ['telefono', 'telefono 1', 'tel', 'tel 1', 'celular', 'whatsapp', 'movil', 'telefono celular']],
  ['telefono2', ['telefono 2', 'tel 2', 'otro telefono', 'telefono fijo']],
  ['correo', ['correo', 'e mail', 'email', 'mail', 'correo electronico']],
  ['rfc', ['rfc']],
  ['condiciones', ['condiciones', 'condiciones de pago', 'forma de pago', 'credito']],
  ['vendedor', ['vendedor', 'asesor', 'agente', 'ejecutivo', 'ejecutivo de ventas']],
  ['estatus', ['estatus', 'status', 'estado']],
  ['limiteCredito', ['limite de credito', 'limite credito']],
  ['moneda', ['moneda']],
  ['notas', ['notas', 'nota', 'comentarios', 'observaciones']],
];

const llaveEncabezado = (t: string) => normalizar(t).replace(/[^a-z0-9ñ]+/g, ' ').trim();

/** A qué campo va cada columna. Cada campo se usa una vez; las columnas que sobran van a notas. */
export function mapearColumnas(encabezados: string[]): Destino[] {
  const usados = new Set<Destino>();
  return encabezados.map(h => {
    const k = llaveEncabezado(h);
    const d = SINONIMOS.find(([, s]) => s.includes(k))?.[0];
    if (!d || usados.has(d)) return 'nota';
    usados.add(d);
    return d;
  });
}

export const RFC_GENERICOS = new Set(['XAXX010101000', 'XEXX010101000']);
const RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
const CORREO = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;
const ERRORES_DOMINIO: Record<string, string> = { 'gamil.com': 'gmail.com', 'gmial.com': 'gmail.com', 'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com' };

const espacios = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();

const MENORES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'el', 'en', 'a', 'para', 'por', 'con']);
const ROMANOS = new Set(['ii', 'iii', 'iv', 'vi', 'vii', 'viii', 'ix', 'xi', 'xx']);
const SUFIJO = /\s+(S\.?\s*A\.?(\s*P\.?\s*I\.?)?(\s*DE)?\s*C\.?\s*V\.?|S\.?\s*DE\s*R\.?\s*L\.?(\s*DE\s*C\.?\s*V\.?)?|A\.?\s*C\.?|S\.?\s*C\.?|S\.?\s*A\.?|S\.?\s*C\.?\s*P\.?)$/i;

/** "TULUM OPERADORA DE HOTELES SA DE CV" → "Tulum Operadora de Hoteles SA de CV". Respeta siglas. */
export function mayusculaInicial(texto: string) {
  let t = espacios(texto);
  if (!t) return '';
  let sufijo = '';
  const m = SUFIJO.exec(t);
  if (m && m.index > 0) {
    sufijo = ' ' + m[1]!.toUpperCase().trim().replace(/\bDE\b/g, 'de');
    t = t.slice(0, m.index);
  }
  return t.split(' ').map((p, i) => {
    const base = p.toLowerCase();
    const nucleo = base.replace(/[^a-záéíóúüñ]/g, '');
    if (i > 0 && MENORES.has(base)) return base;
    if (ROMANOS.has(nucleo)) return p.toUpperCase();
    if (p.includes('.') && (nucleo.length <= 4 || /^([a-zñ]\.)+[a-zñ]?\.?,?$/.test(base))) return p.toUpperCase();
    if (nucleo && !/[aeiouáéíóúüy]/.test(nucleo) && nucleo.length <= 4) return p.toUpperCase();
    return base.replace(/(^|[-(])([a-záéíóúüñ])/g, (_, a: string, b: string) => a + b.toUpperCase());
  }).join(' ') + sufijo;
}

/** Nombre comparable: sin acentos, sin signos y sin "SA de CV" y parecidos. */
export const nombreComparable = (t: string) => normalizar(espacios(t).replace(SUFIJO, '')).replace(/[^a-z0-9ñ]/g, '');

/** +529848772800 → "+52 984 877 2800" (solo para mostrar). */
export function telefonoBonito(t: string) {
  const d = (t ?? '').replace(/\D/g, '');
  const diez = d.length === 12 && d.startsWith('52') ? d.slice(2) : d.length === 10 ? d : '';
  return diez ? `+52 ${diez.slice(0, 3)} ${diez.slice(3, 6)} ${diez.slice(6)}` : t;
}

export interface Telefono { numero: string; extension: string; problema: string; esTexto: boolean }
/** Deja el teléfono como WhatsApp México: +52 y 10 dígitos. */
export function limpiarTelefono(texto: string): Telefono {
  const t = espacios(texto);
  const r: Telefono = { numero: '', extension: '', problema: '', esTexto: false };
  if (!t) return r;
  let base = t;
  const ext = /ext\.?\s*(\d*)/i.exec(t);
  if (ext) { r.extension = ext[1] || '(sin número)'; base = t.slice(0, ext.index); }
  let d = base.replace(/\D/g, '');
  if (!d) return { ...r, esTexto: true, problema: `En el teléfono venía texto, no un número: "${t}"` };
  if (d.length === 13 && d.startsWith('521')) d = d.slice(3);
  else if (d.length === 12 && d.startsWith('52')) d = d.slice(2);
  else if (d.length === 13 && (d.startsWith('044') || d.startsWith('045'))) d = d.slice(3);
  else if (d.length === 12 && d.startsWith('01')) d = d.slice(2);
  if (d.length === 10) return { ...r, numero: '+52' + d };
  if (d.length === 7 || d.length === 8) return { ...r, problema: `Teléfono incompleto, sin lada (${d.length} dígitos): "${t}"` };
  return { ...r, problema: `Teléfono con ${d.length} dígitos (debe tener 10), revisar si sobra o falta uno: "${t}"` };
}

export interface Correos { validos: string[]; problemas: string[] }
export function limpiarCorreos(texto: string): Correos {
  const e = espacios(texto);
  const r: Correos = { validos: [], problemas: [] };
  if (!e) return r;
  if (!e.includes('@') && /https?|www/i.test(e)) return { validos: [], problemas: [`En el campo de correo venía una página web, no un correo: "${e}"`] };
  for (const p of e.split(/[;,/\s]+/).filter(Boolean)) {
    const q = p.toLowerCase().replace(/^\.+|\.+$/g, '');
    if (CORREO.test(q)) {
      const [local, dominio] = q.split('@') as [string, string];
      if (ERRORES_DOMINIO[dominio]) r.problemas.push(`Correo con posible error de dedo: "${p}" (¿${local}@${ERRORES_DOMINIO[dominio]}?)`);
      if (q !== p.toLowerCase()) r.problemas.push(`Correo corregido: venía "${p}"`);
      if (!r.validos.includes(q)) r.validos.push(q);
    } else {
      const cortado = p.includes('@') && !p.split('@')[1]!.includes('.');
      r.problemas.push(`Correo incompleto o mal escrito, no se pudo usar: "${p}"` + (cortado ? ' (parece cortado en el archivo)' : ''));
    }
  }
  return r;
}

export interface FilaArchivo { fila: number; valores: string[] }
export interface ClienteImportado {
  filas: number[];
  clave: string;
  nombre: string;
  empresaEvento: string;
  telefono: string;
  correo: string;
  rfc: string;
  razonSocial: string;
  condiciones: string;
  vendedor: string;
  notas: string[];
  revisar: string[];
  /** Solo para elegir quién queda al juntar duplicados. */
  inactivo: boolean;
  error: string;
}
/** Correos de la propia empresa (p. ej. uniformespre@gmail.com) que no son del cliente. */
export interface Propios { dominios: string[]; locales: string[] }

export function limpiarFila(encabezados: string[], destinos: Destino[], f: FilaArchivo, propios: Propios = { dominios: [], locales: [] }): ClienteImportado {
  const v = (d: Destino) => { const i = destinos.indexOf(d); return i < 0 ? '' : espacios(f.valores[i]); };
  const c: ClienteImportado = {
    filas: [f.fila], clave: v('clave'), nombre: '', empresaEvento: mayusculaInicial(v('empresaEvento')), telefono: '', correo: '', rfc: '', razonSocial: '',
    condiciones: v('condiciones'), vendedor: mayusculaInicial(v('vendedor')), notas: [], revisar: [], inactivo: false, error: '',
  };
  const N = c.notas, R = c.revisar;
  const nombreOriginal = v('nombre') || v('razonSocial') || v('empresaEvento') || v('contacto');
  c.nombre = mayusculaInicial(nombreOriginal);
  if (!c.nombre) c.error = 'La fila no trae nombre del cliente';
  const contacto = (k: Destino, etiqueta: string) => { const x = v(k); if (x) N.push(`${etiqueta}: ${x.includes('@') ? x.toLowerCase() : mayusculaInicial(x)}`); };
  if (v('nombre')) contacto('contacto', 'Contacto');
  contacto('contacto2', 'Otro contacto');

  const t1 = limpiarTelefono(v('telefono')), t2 = limpiarTelefono(v('telefono2'));
  if (t1.esTexto) N.push(`Contacto (venía en el teléfono): ${mayusculaInicial(v('telefono'))}`);
  else if (t1.problema) R.push(t1.problema);
  if (t2.esTexto) N.push(`Contacto (venía en el teléfono 2): ${mayusculaInicial(v('telefono2'))}`);
  else if (t2.problema) R.push(t2.problema);
  if (t1.numero) c.telefono = t1.numero;
  else if (t2.numero) { c.telefono = t2.numero; N.push('El WhatsApp se tomó del teléfono 2 del archivo'); }
  if (t1.extension) N.push(`Extensión: ${t1.extension}`);
  if (t2.numero && t2.numero !== c.telefono) N.push(`Otro teléfono: ${t2.numero}${t2.extension ? ' ext. ' + t2.extension : ''}`);
  else if (t2.extension) N.push(`Extensión (teléfono 2): ${t2.extension}`);

  const correos = limpiarCorreos(v('correo'));
  const deLaEmpresa = (x: string) => { const [l, d] = x.split('@') as [string, string]; return propios.dominios.includes(d) || propios.locales.includes(l); };
  for (const x of correos.validos.filter(deLaEmpresa))
    N.push(`En el archivo venía un correo de la propia empresa (${x}) como correo del cliente; se guarda aquí y no como correo del cliente`);
  const delCliente = correos.validos.filter(x => !deLaEmpresa(x));
  c.correo = delCliente[0] ?? '';
  if (delCliente.length > 1) N.push('Otros correos: ' + delCliente.slice(1).join(', '));
  R.push(...correos.problemas);

  const rfc = v('rfc').toUpperCase().replace(/[\s-]/g, '');
  if (RFC_GENERICOS.has(rfc)) N.push(`RFC genérico de público general en el archivo: ${rfc}`);
  else if (RFC.test(rfc)) { c.rfc = rfc; c.razonSocial = (v('razonSocial') || nombreOriginal).toUpperCase(); }
  else if (rfc) R.push(`RFC con formato incorrecto: "${v('rfc')}"`);
  else if (destinos.includes('rfc')) N.push('El archivo no trae RFC');
  if (c.rfc) N.push('Para poder facturar falta: régimen fiscal, código postal fiscal y uso de CFDI');

  const estatus = v('estatus');
  if (estatus && !/^activ/i.test(estatus)) { c.inactivo = true; N.push(`Estatus en el sistema anterior: ${estatus}`); R.push(`Cliente con estatus "${estatus}" en el sistema anterior`); }
  const limite = v('limiteCredito');
  if (limite && Number(limite.replace(/[$,\s]/g, '')) !== 0) N.push(`Límite de crédito: ${Number.isFinite(Number(limite.replace(/[$,\s]/g, ''))) ? '$' + Number(limite.replace(/[$,\s]/g, '')).toLocaleString('es-MX') : limite}`);
  const moneda = v('moneda');
  if (moneda && !/nacional|peso|mxn/i.test(moneda)) N.push(`Moneda: ${moneda}`);
  if (v('notas')) N.push(`Notas del archivo: ${v('notas')}`);
  destinos.forEach((d, i) => { if (d === 'nota' && espacios(f.valores[i])) N.push(`${espacios(encabezados[i]) || 'Columna ' + (i + 1)}: ${espacios(f.valores[i])}`); });
  if (destinos.includes('clave') && !c.clave) N.push('El archivo no trae clave de cliente');
  if (!c.telefono && !c.correo) R.push('Sin teléfono ni correo válidos');
  return c;
}

// ---------- Duplicados dentro del archivo ----------

export interface Grupo { llave: string; miembros: number[] }
/** Agrupa los registros que tienen el mismo RFC o el mismo nombre (índices de `clientes`). */
export function agruparDuplicados(clientes: ClienteImportado[]): Grupo[] {
  const padre = clientes.map((_, i) => i);
  const raiz = (x: number): number => (padre[x] === x ? x : (padre[x] = raiz(padre[x]!)));
  const unir = (llave: (c: ClienteImportado) => string) => {
    const vistos = new Map<string, number>();
    clientes.forEach((c, i) => {
      if (c.error) return;
      const k = llave(c);
      if (!k) return;
      const j = vistos.get(k);
      if (j === undefined) vistos.set(k, i); else padre[raiz(i)] = raiz(j);
    });
  };
  unir(c => c.rfc);
  unir(c => nombreComparable(c.nombre));
  const grupos = new Map<number, number[]>();
  clientes.forEach((c, i) => { if (!c.error) { const r = raiz(i); grupos.set(r, [...(grupos.get(r) ?? []), i]); } });
  return [...grupos.values()].filter(g => g.length > 1).map(m => ({ llave: m.map(i => clientes[i]!.filas[0]).join('-'), miembros: m }));
}

const puntaje = (c: ClienteImportado) =>
  (c.inactivo ? -10 : 0) + (c.telefono ? 3 : 0) + (c.correo ? 2 : 0) + (c.clave ? 1 : 0) + (c.notas.some(n => n.startsWith('Contacto')) ? 1 : 0);
const localCorreo = (c: ClienteImportado) => c.correo.split('@')[0];

export interface Decision { principal: number; juntar: number[] }
/** Sugerencia: queda el más completo; se separan los que claramente son otra sucursal (clave y correo distintos). */
export function sugerirDecision(clientes: ClienteImportado[], g: Grupo): Decision {
  const principal = [...g.miembros].sort((a, b) => puntaje(clientes[b]!) - puntaje(clientes[a]!)
    || clientes[b]!.nombre.length - clientes[a]!.nombre.length || a - b)[0]!;
  const p = clientes[principal]!;
  const juntar = g.miembros.filter(i => i !== principal && !(() => {
    const o = clientes[i]!;
    return !!(p.clave && o.clave && p.clave !== o.clave && p.correo && o.correo && localCorreo(p) !== localCorreo(o));
  })());
  return { principal, juntar };
}

/** Junta los registros en el principal. Sus datos distintos se escriben completos en las notas. */
export function juntarRegistros(principal: ClienteImportado, otros: ClienteImportado[]): ClienteImportado {
  const r: ClienteImportado = { ...principal, filas: [...principal.filas], notas: [...principal.notas], revisar: [...principal.revisar] };
  const claves = [r.clave, ...otros.map(o => o.clave)].filter(Boolean);
  r.clave = [...new Set(claves)].join(', ');
  for (const o of otros) {
    r.filas.push(...o.filas);
    for (const campo of ['telefono', 'correo', 'rfc', 'razonSocial', 'condiciones', 'vendedor', 'empresaEvento'] as const)
      if (!r[campo] && o[campo]) r[campo] = o[campo];
    const datos = [
      `nombre "${o.nombre}"`, o.clave && `clave ${o.clave}`, o.telefono && `WhatsApp ${o.telefono}`, o.correo && `correo ${o.correo}`,
      o.rfc && `RFC ${o.rfc}`, o.condiciones && `condiciones ${o.condiciones}`, o.vendedor && `vendedor ${o.vendedor}`,
    ].filter(Boolean).join(' · ');
    r.notas.push(`Se juntó con otro registro duplicado del archivo (fila ${o.filas.join(', ')}): ${datos}`);
    for (const n of o.notas) if (!r.notas.includes(n)) r.notas.push(`Del registro de la fila ${o.filas[0]}: ${n}`);
    for (const x of o.revisar) if (!r.revisar.includes(x) && x !== 'Sin teléfono ni correo válidos') r.revisar.push(`Del registro de la fila ${o.filas[0]}: ${x}`);
  }
  if (r.telefono || r.correo) r.revisar = r.revisar.filter(x => x !== 'Sin teléfono ni correo válidos');
  return r;
}

/** Añade "Comparte el mismo correo con…" entre clientes distintos. */
export function marcarCompartidos(clientes: ClienteImportado[]) {
  for (const [campo, texto] of [['correo', 'el mismo correo'], ['telefono', 'el mismo teléfono']] as const) {
    const por = new Map<string, ClienteImportado[]>();
    for (const c of clientes) if (!c.error && c[campo]) por.set(c[campo], [...(por.get(c[campo]) ?? []), c]);
    for (const lista of por.values()) if (lista.length > 1)
      for (const c of lista) c.notas.push(`Comparte ${texto} con: ` + lista.filter(o => o !== c).map(o => o.nombre).join(', '));
  }
}

/** Texto final de las notas internas. */
export function textoNotas(c: ClienteImportado, archivo: string, fecha: string) {
  const lineas = [`Importado de "${archivo}" el ${fecha} (fila ${c.filas.join(', ')}).`, ...c.notas.map(n => '• ' + n)];
  if (c.revisar.length) lineas.push('', 'POR REVISAR:', ...c.revisar.map(n => '• ' + n));
  return lineas.join('\n');
}
