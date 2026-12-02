import type { Contenido, Totales } from './tipos.ts';

export const IVA_PCT = 16;

/** Redondeo half-up a centavo entero (los valores son siempre ≥ 0). */
export const redondear = (n: number) => Math.floor(n + 0.5 + 1e-9);

/**
 * Totales de la cotización, todo en centavos.
 * Orden: productos → descuento (solo productos) → + cargos únicos → IVA 16 % → anticipo sobre el total.
 */
export function calcularTotales(c: Pick<Contenido, 'productos' | 'cargos' | 'descuentoPct' | 'anticipoPct'>): Totales {
  const subtotalProductos = c.productos.reduce((s, p) => s + p.precioUnitario * p.cantidad, 0);
  const totalCargos = c.cargos.reduce((s, x) => s + x.monto, 0);
  const descuento = redondear((subtotalProductos * c.descuentoPct) / 100);
  const base = subtotalProductos - descuento + totalCargos;
  const iva = redondear((base * IVA_PCT) / 100);
  const total = base + iva;
  const anticipo = redondear((total * c.anticipoPct) / 100);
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

/** "230" o "230.50" → 23050 centavos. */
export const aCentavos = (v: string | number) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? redondear(n * 100) : 0;
};
