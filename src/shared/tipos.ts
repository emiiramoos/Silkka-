import { z } from 'zod';

/** Estados de una cotización, en el orden en que normalmente avanzan. */
export const ESTADOS = ['borrador', 'aprobada', 'enviada', 'ganada', 'perdida', 'rechazada'] as const;
export type Estado = (typeof ESTADOS)[number];

/** Textos que ve el equipo: nombre corto y una explicación sencilla. */
export const ESTADO_INFO: Record<Estado, { nombre: string; ayuda: string }> = {
  borrador: { nombre: 'Por revisar', ayuda: 'Esperando que el dueño la revise. El cliente todavía no la ve.' },
  aprobada: { nombre: 'Lista para enviar', ayuda: 'El dueño la aprobó. Falta mandarla al cliente.' },
  enviada: { nombre: 'Enviada', ayuda: 'El cliente ya la tiene. Esperando su respuesta.' },
  ganada: { nombre: 'Ganada', ayuda: 'El cliente aceptó. ¡A producción!' },
  perdida: { nombre: 'Sin venta', ayuda: 'El cliente no aceptó o no respondió.' },
  rechazada: { nombre: 'Rechazada por el dueño', ayuda: 'El dueño decidió no enviarla.' },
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

export const clienteSchema = z.object({
  nombre: z.string().trim().min(1, 'Escribe el nombre del cliente'),
  empresaEvento: z.string().trim().default(''),
  telefono: z.string().trim().default(''),
  correo: z.string().trim().default(''),
});
export type ClienteEntrada = z.infer<typeof clienteSchema>;

export const nuevaCotizacionSchema = z.object({
  cliente: clienteSchema,
  titulo: z.string().trim().default(''),
  contenido: contenidoSchema,
  asignadoA: z.number().int().nullable().optional(),
});

/** Lo que manda la automatización (agente de WhatsApp). */
export const cotizacionAutomaticaSchema = nuevaCotizacionSchema.extend({
  referenciaExterna: z.string().trim().min(1).optional(),
  disenoUrl: z.string().url().optional(),
  ficha: z.unknown().optional(),
});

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
