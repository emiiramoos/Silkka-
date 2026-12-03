/** Comparaciones parciales sin distinguir mayúsculas ni acentos. */
export function normalizar(texto: unknown): string {
  return String(texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Acepta tanto SLK-0012 como 12, 0012 o slk-12. */
export function coincideFolio(folio: string, consulta: string): boolean {
  const q = normalizar(consulta.trim());
  const valor = normalizar(folio);
  if (valor.includes(q)) return true;
  const partes = /^(?:([a-z]+)-)?0*(\d+)$/.exec(q);
  if (!partes) return false;
  const [prefijo, numero] = valor.split('-');
  return (!partes[1] || partes[1] === prefijo) && String(Number(numero)).includes(partes[2]!);
}

/** 0 = el folio es exactamente el buscado (SLK-0003 para "3" o "slk-3"), 1 = empieza igual, 2 = solo lo contiene. */
export function rangoFolio(folio: string, consulta: string): number {
  const q = normalizar(consulta.trim());
  const valor = normalizar(folio);
  const partes = /^(?:([a-z]+)-)?0*(\d+)$/.exec(q);
  const [prefijo, numero] = valor.split('-');
  if (valor === q || (partes && (!partes[1] || partes[1] === prefijo) && Number(numero) === Number(partes[2]))) return 0;
  if (partes && (!partes[1] || partes[1] === prefijo) && String(Number(numero)).startsWith(partes[2]!)) return 1;
  return 2;
}
