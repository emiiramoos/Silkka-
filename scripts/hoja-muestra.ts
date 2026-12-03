import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { abrirDB } from '../src/server/db.ts';
import { configEmpresa, empresa } from '../src/server/empresas.ts';
import { hojaHTML, type DatosHoja } from '../src/server/hoja.ts';
import { clienteSchema, contenidoSchema } from '../src/shared/tipos.ts';

export const datosMuestra = (cantidad = 4): DatosHoja => ({
  folio: 'PRE-0001', fecha: '2026-12-03T15:00:00Z', atiende: 'María López',
  cliente: clienteSchema.parse({ nombre: 'Ana Pérez', empresaEvento: 'Hotel del Caribe', telefono: '998 123 4567', correo: 'compras@example.com' }),
  contenido: contenidoSchema.parse({
    productos: Array.from({ length: cantidad }, (_, i) => ({ id: `p${i}`, sku: `PRE-${i + 1}`, nombre: ['Camisa Oxford', 'Pantalón ejecutivo', 'Polo de trabajo', 'Mandil'][i % 4], descripcion: 'Uniforme de uso diario, tela de alta resistencia.', tecnicas: ['Bordado de logotipo'], tallas: { M: 10, G: 10 }, cantidad: 20, precioUnitario: 35000 })),
    cargos: [{ id: 'c', nombre: 'Ponchado', monto: 25000 }], descuentoPct: 5, anticipoPct: 50, entrega: '30 días hábiles', notasCliente: 'Confirmar tallas antes de producción.',
  }),
});

const db = abrirDB(':memory:');
try {
  const carpeta = resolve('data/muestras');
  mkdirSync(carpeta, { recursive: true });
  for (const plantilla of ['silkka', 'pre', 'generica'] as const) {
    const cfg = configEmpresa(db, empresa(db, plantilla === 'silkka' ? 'silkka' : 'pre').id);
    cfg.plantilla_hoja = plantilla;
    if (plantilla === 'generica') { cfg.nombre = 'Empresa de ejemplo'; cfg.logo = ''; }
    writeFileSync(resolve(carpeta, `${plantilla}.html`), hojaHTML({ ...datosMuestra(), folio: plantilla === 'silkka' ? 'SLK-0001' : 'PRE-0001' }, cfg));
    if (plantilla === 'pre') writeFileSync(resolve(carpeta, 'pre-multipagina.html'), hojaHTML(datosMuestra(18), cfg));
  }
  console.log(`Muestras escritas en ${carpeta}`);
} finally { db.close(); }
