import { z } from 'zod';
import { REGIMENES, USOS_CFDI } from './sat.ts';

export const ESTADOS = ['espera', 'aprobada', 'no_aprobada', 'error'] as const;
export type Estado = (typeof ESTADOS)[number];
export const ENVIOS = ['revision', 'lista', 'enviada'] as const;
export type Envio = (typeof ENVIOS)[number];
export const ENVIO_INFO = { revision: 'Falta visto bueno', lista: 'Lista para enviar', enviada: 'Enviada' };
export const ESTADO_INFO: Record<Estado, { nombre: string; ayuda: string }> = {
  espera: { nombre: 'En espera', ayuda: 'Pendiente de revisión, envío o respuesta del cliente.' },
  aprobada: { nombre: 'Aprobada', ayuda: 'El cliente pagó. Pedido confirmado.' },
  no_aprobada: { nombre: 'No aprobada', ayuda: 'El cliente no compró. Se puede reabrir.' },
  error: { nombre: 'Error', ayuda: 'Captura incorrecta. Crea una cotización corregida.' },
};

export const ORIGENES = ['manual', 'whatsapp'] as const;
export type Origen = (typeof ORIGENES)[number];

/** Montos SIEMPRE en centavos enteros (tope: $10 millones por renglón). */
const centavos = z.number().int().min(0).max(1_000_000_000, 'El importe es demasiado grande');
/** Porcentajes con máximo 2 decimales (se calculan en puntos base). */
const pct = z
  .number()
  .min(0)
  .max(100)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'Usa máximo 2 decimales en el porcentaje');

export const productoSchema = z.object({
  id: z.string().min(1),
  nombre: z.string().trim().min(1, 'Escribe el nombre del producto'),
  sku: z.string().trim().optional(),
  descripcion: z.string().default(''),
  tecnicas: z.array(z.string().trim().min(1)).default([]),
  cantidad: z.number().int().min(1, 'La cantidad debe ser al menos 1').max(100_000, 'Cantidad demasiado grande'),
  precioUnitario: centavos,
  /** Desglose opcional por talla. Si se informa, debe sumar exactamente la cantidad cobrada. */
  tallas: z.record(z.string(), z.number().int().min(0)).optional(),
}).refine(
  (p) => {
    const suma = Object.values(p.tallas ?? {}).reduce((s, n) => s + n, 0);
    return suma === 0 || suma === p.cantidad;
  },
  { message: 'Las tallas no suman la cantidad de piezas', path: ['tallas'] },
);
export type Producto = z.infer<typeof productoSchema>;

export const cargoSchema = z.object({
  id: z.string().min(1),
  nombre: z.string().trim().min(1, 'Escribe el nombre del cargo'),
  monto: centavos,
});
export type Cargo = z.infer<typeof cargoSchema>;

export const contenidoSchema = z.object({
  productos: z.array(productoSchema).min(1, 'Agrega al menos un producto'),
  cargos: z.array(cargoSchema).default([]),
  descuentoPct: pct.default(0),
  anticipoPct: pct.default(50),
  entrega: z.string().default('10 a 15 días hábiles'),
  notasCliente: z.string().default(''),
}).refine((c) => c.productos.reduce((s, p) => s + p.precioUnitario * p.cantidad, 0) <= 100_000_000_000, {
  message: 'El total de la cotización es demasiado grande',
});
export type Contenido = z.infer<typeof contenidoSchema>;

export const fiscalSchema = z.object({
  requiereFactura: z.boolean().default(false),
  rfc: z.string().trim().default(''),
  razonSocial: z.string().trim().default(''),
  regimenFiscal: z.string().default(''),
  cpFiscal: z.string().trim().default(''),
  usoCfdi: z.string().default(''),
  correoFacturacion: z.string().trim().default(''),
});
const validarFiscal = (c: z.infer<typeof fiscalSchema>, ctx: z.RefinementCtx) => {
  if (!c.requiereFactura) return;
  const reglas: [keyof typeof c, boolean, string][] = [
    ['rfc', /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(c.rfc), 'Escribe un RFC válido en mayúsculas (12 o 13 caracteres)'],
    ['razonSocial', !!c.razonSocial, 'Escribe la razón social'],
    ['regimenFiscal', c.regimenFiscal in REGIMENES, 'Elige un régimen fiscal'],
    ['cpFiscal', /^\d{5}$/.test(c.cpFiscal), 'El código postal fiscal debe tener 5 dígitos'],
    ['usoCfdi', c.usoCfdi in USOS_CFDI, 'Elige un uso de CFDI'],
    ['correoFacturacion', z.email().safeParse(c.correoFacturacion).success, 'Escribe un correo válido para facturas'],
  ];
  for (const [campo, valido, mensaje] of reglas) if (!valido) ctx.addIssue({ code: 'custom', path: [campo], message: mensaje });
};
export const clienteSchema = fiscalSchema.extend({
  nombre: z.string().trim().min(1, 'Escribe el nombre del cliente'),
  empresaEvento: z.string().trim().default(''),
  telefono: z.string().trim().default(''),
  correo: z.string().trim().default(''),
  // Datos que vienen del sistema anterior (importación de Excel). Opcionales: si no llegan, no se tocan.
  clave: z.string().trim().max(500).optional(),
  condiciones: z.string().trim().max(200).optional(),
  vendedor: z.string().trim().max(200).optional(),
}).superRefine(validarFiscal);
export type ClienteEntrada = z.infer<typeof clienteSchema>;
export const nuevaCotizacionSchema = z.object({
  empresa: z.enum(['silkka','pre']).optional(),
  cliente: clienteSchema.optional(),
  clienteId: z.number().int().positive().optional(),
  guardarCliente: z.boolean().default(false),
  publicoGeneral: z.boolean().default(false),
  reemplazaA: z.number().int().positive().optional(),
  titulo: z.string().trim().default(''),
  contenido: contenidoSchema,
}).strict();
export const editarCotizacionSchema = z.object({
  titulo: z.string().trim().optional(),
  contenido: contenidoSchema,
  version: z.number().int().positive(),
}).strict();
export const cotizacionAutomaticaSchema = nuevaCotizacionSchema.extend({
  fiscal: fiscalSchema.extend({ requiereFactura:z.boolean().default(true) }).superRefine(validarFiscal).optional(),
  referenciaExterna: z.string().trim().min(1).optional(),
  disenoUrl: z.string().url().optional(),
  ficha: z.unknown().optional(),
});
export const pagoSchema = z.object({
  monto: centavos.refine(n => n > 0, 'El pago debe ser mayor a cero'),
  tipo: z.enum(['anticipo', 'total']),
  metodo: z.enum(['transferencia', 'efectivo', 'tarjeta', 'deposito', 'otro']),
  fecha: z.iso.date('Escribe una fecha válida'),
  nota: z.string().trim().default(''),
}).strict();
export type PagoEntrada = z.infer<typeof pagoSchema>;

export interface Totales {
  piezas: number;
  subtotalProductos: number;
  totalCargos: number;
  subtotal: number;
  descuento: number;
  base: number;
  iva: number;
  total: number;
  anticipo: number;
  saldo: number;
}
