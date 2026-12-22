// Lee .xlsx y .csv directamente en el navegador. El archivo no se sube: solo se mandan las filas.
// Sin librerías externas: el .xlsx es un ZIP con XML adentro; se descomprime con DecompressionStream.

export interface Hoja { encabezados: string[]; filas: { fila: number; valores: string[] }[]; hoja: string }

export async function leerHojaCalculo(archivo: File): Promise<Hoja> {
  const nombre = archivo.name.toLowerCase();
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  if (nombre.endsWith('.csv') || nombre.endsWith('.txt')) return aHoja(leerCSV(decodificar(bytes)), 'CSV');
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return leerXLSX(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error('Ese archivo es de Excel antiguo (.xls). Ábrelo en Excel y guárdalo como .xlsx o .csv.');
  throw new Error('Elige un archivo de Excel (.xlsx) o CSV.');
}

/** Toma la primera fila con datos como encabezados. */
function aHoja(tabla: string[][], hoja: string): Hoja {
  const inicio = tabla.findIndex(f => f.some(v => v.trim()));
  if (inicio < 0) throw new Error('El archivo está vacío.');
  const encabezados = tabla[inicio]!.map(v => v.trim());
  const filas = tabla.slice(inicio + 1).map((valores, i) => ({ fila: inicio + i + 2, valores: encabezados.map((_, j) => valores[j] ?? '') }));
  while (filas.length && !filas[filas.length - 1]!.valores.some(v => v.trim())) filas.pop();
  return { encabezados, filas, hoja };
}

// ---------- CSV ----------
function decodificar(bytes: Uint8Array) {
  const utf8 = new TextDecoder('utf-8').decode(bytes);
  // Excel en español guarda los CSV en Windows-1252 si no se elige UTF-8.
  return (utf8.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(bytes) : utf8).replace(/^\uFEFF/, '');
}
function leerCSV(texto: string): string[][] {
  const primera = texto.split(/\r?\n/, 1)[0] ?? '';
  const sep = [',', ';', '\t'].sort((a, b) => primera.split(b).length - primera.split(a).length)[0]!;
  const filas: string[][] = [];
  let fila: string[] = [], campo = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i]!;
    if (comillas) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') comillas = false;
      else campo += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === sep) { fila.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo); filas.push(fila); fila = []; campo = '';
    } else campo += ch;
  }
  if (campo || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

// ---------- XLSX ----------
async function descomprimir(datos: Uint8Array, metodo: number) {
  if (metodo === 0) return datos;
  if (metodo !== 8) throw new Error('El archivo de Excel usa una compresión que no se puede leer. Guárdalo de nuevo como .xlsx.');
  const flujo = new Blob([datos as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(flujo).arrayBuffer());
}
function zip(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let fin = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error('El archivo de Excel está dañado o incompleto.');
  const total = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const entradas = new Map<string, { metodo: number; tamano: number; local: number }>();
  for (let n = 0; n < total; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const metodo = v.getUint16(p + 10, true), tamano = v.getUint32(p + 20, true);
    const largoNombre = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true), comentario = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    entradas.set(new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + largoNombre)), { metodo, tamano, local });
    p += 46 + largoNombre + extra + comentario;
  }
  return async (nombre: string) => {
    const e = entradas.get(nombre);
    if (!e) return null;
    const inicio = e.local + 30 + v.getUint16(e.local + 26, true) + v.getUint16(e.local + 28, true);
    return new TextDecoder().decode(await descomprimir(bytes.subarray(inicio, inicio + e.tamano), e.metodo));
  };
}
const xml = (t: string) => new DOMParser().parseFromString(t, 'application/xml');
const hijos = (n: Element | Document, nombre: string) => [...n.getElementsByTagNameNS('*', nombre)];
const columna = (ref: string) => [...(ref.match(/^[A-Z]+/)?.[0] ?? 'A')].reduce((s, c) => s * 26 + c.charCodeAt(0) - 64, 0) - 1;

async function leerXLSX(bytes: Uint8Array): Promise<Hoja> {
  const leer = zip(bytes);
  const libro = await leer('xl/workbook.xml');
  if (!libro) throw new Error('Ese archivo no parece de Excel (.xlsx).');
  const hojas = hijos(xml(libro), 'sheet').filter(s => !s.getAttribute('state'));
  const hoja = hojas[0];
  if (!hoja) throw new Error('El archivo no tiene hojas visibles.');
  const rid = hoja.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? hoja.getAttribute('r:id');
  const rels = xml((await leer('xl/_rels/workbook.xml.rels')) ?? '<r/>');
  const destino = hijos(rels, 'Relationship').find(r => r.getAttribute('Id') === rid)?.getAttribute('Target') ?? 'worksheets/sheet1.xml';
  const ruta = destino.startsWith('/') ? destino.slice(1) : 'xl/' + destino.replace(/^\.\//, '');
  const compartidos = hijos(xml((await leer('xl/sharedStrings.xml')) ?? '<sst/>'), 'si').map(si => hijos(si, 't').map(t => t.textContent ?? '').join(''));
  const contenido = await leer(ruta);
  if (!contenido) throw new Error('No se pudo leer la hoja del archivo.');
  const tabla: string[][] = [];
  for (const r of hijos(xml(contenido), 'row')) {
    const fila: string[] = [];
    let siguiente = 0;
    for (const c of hijos(r, 'c')) {
      const ref = c.getAttribute('r');
      const j = ref ? columna(ref) : siguiente;
      siguiente = j + 1;
      const tipo = c.getAttribute('t');
      const v = hijos(c, 'v')[0]?.textContent ?? '';
      let valor = v;
      if (tipo === 's') valor = compartidos[Number(v)] ?? '';
      else if (tipo === 'inlineStr') valor = hijos(c, 't').map(t => t.textContent ?? '').join('');
      else if (tipo === 'b') valor = v === '1' ? 'Sí' : 'No';
      else if (!tipo || tipo === 'n') { const n = Number(v); valor = v && Number.isFinite(n) ? (Number.isInteger(n) ? BigInt(Math.round(n)).toString() : String(n)) : v; }
      fila[j] = valor;
    }
    const numero = Number(r.getAttribute('r')) || tabla.length + 1;
    while (tabla.length < numero - 1) tabla.push([]);
    tabla[numero - 1] = Array.from(fila, x => x ?? '');
  }
  return aHoja(tabla, hoja.getAttribute('name') ?? 'Hoja 1');
}
