import type { Contenido, Totales } from './tipos.ts';

export const IVA_PCT = 16;

/** Porcentaje (máximo 2 decimales) → puntos base enteros: 24.08 % → 2408. */
export const puntosBase = (pct: number) => Math.round(pct * 100);

/** monto × puntos base / 10 000, redondeado half-up, todo con enteros (sin errores de punto flotante). */
export function porcentaje(montoCentavos: number, pb: number) {
  const n = montoCentavos * pb + 5000;
  return (n - (n % 10000)) / 10000;
}

/**
 * Totales de la cotización, todo en centavos.
 * Orden: productos → descuento (solo productos) → + cargos por pedido → IVA 16 % → anticipo sobre el total.
 */
export function calcularTotales(c: Pick<Contenido, 'productos' | 'cargos' | 'descuentoPct' | 'anticipoPct'>): Totales {
  const subtotalProductos = c.productos.reduce((s, p) => s + p.precioUnitario * p.cantidad, 0);
  const totalCargos = c.cargos.reduce((s, x) => s + x.monto, 0);
  const descuento = porcentaje(subtotalProductos, puntosBase(c.descuentoPct));
  const base = subtotalProductos - descuento + totalCargos;
  const iva = porcentaje(base, IVA_PCT * 100);
  const total = base + iva;
  const anticipo = porcentaje(total, puntosBase(c.anticipoPct));
  return {
    piezas: c.productos.reduce((s, p) => s + p.cantidad, 0),
    subtotalProductos,
    totalCargos,
    subtotal: subtotalProductos + totalCargos,
    descuento,
    base,
    iva,
    total,
    anticipo,
    saldo: total - anticipo,
  };
}

export const pesos = (centavos: number) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(centavos / 100);

/**
 * Texto en pesos → centavos. Acepta "230", "230.5", "230.50", "$1,230.50".
 * Devuelve null si el texto es ambiguo o no es un importe ("12,50", "230abc", "1.234,5").
 */
export function aCentavos(v: string): number | null {
  const s = v.trim().replace(/^\$\s*/, '');
  if (!s) return null;
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const enteros = Number(m[1]!.replace(/,/g, ''));
  const dec = Number((m[2] ?? '').padEnd(2, '0'));
  const r = enteros * 100 + dec;
  return Number.isSafeInteger(r) ? r : null;
}

/** Centavos → texto editable sin símbolo: 23050 → "230.50", 23000 → "230". */
export const aTextoPesos = (c: number) => (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));
