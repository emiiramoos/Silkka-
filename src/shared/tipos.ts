import { z } from 'zod';

/** Estados de una cotización, en el orden en que normalmente avanzan. */
export const ESTADOS = ['borrador', 'aprobada', 'enviada', 'ganada', 'perdida', 'rechazada'] as const;
export type Estado = (typeof ESTADOS)[number];

/** Textos que ve el equipo: nombre corto y una explicación sencilla. */
export const ESTADO_INFO: Record<Estado, { nombre: string; ayuda: string }> = {
  borrador: { nombre: 'Por revisar', ayuda: 'Lista para que el dueño la revise. El cliente todavía no la ve.' },
  aprobada: { nombre: 'Aprobada', ayuda: 'El dueño la aprobó. Falta enviarla al cliente.' },
  enviada: { nombre: 'Enviada', ayuda: 'El cliente ya la tiene. Esperando su respuesta.' },
  ganada: { nombre: 'Ganada', ayuda: 'El cliente aceptó. ¡A producción!' },
  perdida: { nombre: 'Perdida', ayuda: 'El cliente no aceptó o no respondió.' },
  rechazada: { nombre: 'Rechazada', ayuda: 'El dueño decidió no enviarla.' },
};

export const ORIGENES = ['manual', 'whatsapp'] as const;
export type Origen = (typeof ORIGENES)[number];

/** Montos SIEMPRE en centavos enteros. */
const centavos = z.number().int().min(0);

export const productoSchema = z.object({
  id: z.string().min(1),
  nombre: z.string().trim().min(1, 'Escribe el nombre del producto'),
  descripcion: z.string().default(''),
  tecnicas: z.array(z.string().trim().min(1)).default([]),
  cantidad: z.number().int().min(1, 'La cantidad debe ser al menos 1'),
  precioUnitario: centavos,
  tallas: z.record(z.string(), z.number().int().min(0)).optional(),
});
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
  descuentoPct: z.number().min(0).max(100).default(0),
  anticipoPct: z.number().min(0).max(100).default(50),
  entrega: z.string().default('10 a 15 días hábiles'),
  notasCliente: z.string().default(''),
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
