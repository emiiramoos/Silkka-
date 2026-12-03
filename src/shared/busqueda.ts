/** Comparaciones parciales sin distinguir mayúsculas ni acentos. */
export function normalizar(texto: unknown): string {
  return String(texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const FOLIO = /^(?:([a-z]+)-)?0*(\d+)$/;

/** Acepta tanto SLK-0012 como 12, 0012 o slk-12; también folios solo con número (5994). */
export function coincideFolio(folio: string, consulta: string): boolean {
  const q = normalizar(consulta.trim());
  const valor = normalizar(folio);
  if (valor.includes(q)) return true;
  const partes = FOLIO.exec(q), propio = FOLIO.exec(valor);
  if (!partes || !propio) return false;
  return (!partes[1] || partes[1] === propio[1]) && propio[2]!.includes(partes[2]!);
}

/** 0 = el folio es exactamente el buscado (SLK-0003 para "3" o "slk-3"), 1 = empieza igual, 2 = solo lo contiene. */
export function rangoFolio(folio: string, consulta: string): number {
  const q = normalizar(consulta.trim());
  const valor = normalizar(folio);
  const partes = FOLIO.exec(q), propio = FOLIO.exec(valor);
  const mismo = !!partes && !!propio && (!partes[1] || partes[1] === propio[1]);
  if (valor === q || (mismo && Number(propio![2]) === Number(partes![2]))) return 0;
  if (mismo && propio![2]!.startsWith(partes![2]!)) return 1;
  return 2;
}
