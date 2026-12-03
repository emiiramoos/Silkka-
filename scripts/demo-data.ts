/**
 * Carga datos de ejemplo para probar el CRM.
 * Uso: npm run demo   (crea data/demo.db; no toca tu base real)
 */
import { rmSync } from 'node:fs';
import { abrirDB } from '../src/server/db.ts';
import { crearUsuario } from '../src/server/auth.ts';
import { actualizarCotizacion, aplicarAccion, crearCotizacion, agregarNota, type Usuario } from '../src/server/cotizaciones.ts';
import type { Contenido } from '../src/shared/tipos.ts';

const ruta = process.env.DB_PATH || 'data/demo.db';
for (const s of ['', '-wal', '-shm']) rmSync(ruta + s, { force: true });
const db = abrirDB(ruta);

const dueno: Usuario = { id: crearUsuario(db, { nombre: 'Emilio Ramos', email: 'dueno@silkka.mx', password: 'silkka2026', rol: 'dueno' }), nombre: 'Emilio Ramos', email: 'dueno@silkka.mx', rol: 'dueno' };
const caro: Usuario = { id: crearUsuario(db, { nombre: 'Carolina Ek', email: 'equipo@silkka.mx', password: 'silkka2026', rol: 'equipo' }), nombre: 'Carolina Ek', email: 'equipo@silkka.mx', rol: 'equipo' };

const c = (o: Partial<Contenido> & Pick<Contenido, 'productos'>): Contenido => ({ cargos: [], descuentoPct: 0, anticipoPct: 50, entrega: '10 a 15 días hábiles', notasCliente: '', ...o });

const ejemplos = [
  {
    cliente: { nombre: 'Jorge Canul', empresaEvento: 'Liga Cancún de Fútbol', telefono: '998 214 5521', correo: '' },
    contenido: c({
      productos: [
        {
          id: 'p1',
          nombre: 'Jersey cuello V full print',
          descripcion:
            'Dry-fit, corte regular, cuello V con contraste, manga corta.\nAzul marino con mangas blancas.\nSublimado total, escudo bordado pecho izquierdo (8 cm), número y nombre DTF en espalda.\nTallas: CH 4, M 8, G 6, XG 2.',
          tecnicas: ['Sublimado', 'Bordado', 'DTF'],
          cantidad: 20,
          precioUnitario: 38500,
          tallas: { CH: 4, M: 8, G: 6, XG: 2 },
        },
      ],
      cargos: [{ id: 'c1', nombre: 'Ponchado del escudo', monto: 45000 }],
      descuentoPct: 5,
      notasCliente: 'Incluye diseño del jersey y 1 mockup sin costo.',
    }),
    origen: 'whatsapp' as const,
    pasos: [],
  },
  {
    cliente: { nombre: 'Andrea Pech', empresaEvento: 'Boda Andrea & Luis', telefono: '998 000 0000', correo: 'andrea@correo.mx' },
    contenido: c({
      productos: [
        { id: 'p1', nombre: 'Playera polo bordada', descripcion: 'Polo piqué blanca, logo bordado al frente lado izquierdo (8 cm), hilo dorado', tecnicas: ['Bordado'], cantidad: 40, precioUnitario: 23000 },
        { id: 'p2', nombre: 'Gorra bordada', descripcion: 'Gorra trucker negra, iniciales bordadas al frente', tecnicas: ['Bordado'], cantidad: 40, precioUnitario: 18000 },
        { id: 'p3', nombre: 'Abanico sublimado', descripcion: 'Abanico de tela con diseño a full color por ambos lados', tecnicas: ['Sublimado'], cantidad: 120, precioUnitario: 4500 },
      ],
      notasCliente: 'Incluye diseño del logo de la boda y 1 mockup sin costo.',
    }),
    pasos: [] as const,
  },
  {
    cliente: { nombre: 'Mariana Solís', empresaEvento: 'Hotel Coral Beach', telefono: '998 887 1290', correo: '' },
    contenido: c({ productos: [{ id: 'p1', nombre: 'Filipina bordada', descripcion: 'Filipina blanca manga larga, logo bordado pecho', tecnicas: ['Bordado'], cantidad: 60, precioUnitario: 42000 }], descuentoPct: 10 }),
    pasos: ['enviar'] as const,
  },
  {
    cliente: { nombre: 'Luis Chan', empresaEvento: 'Carrera 10K Cancún', telefono: '998 555 7781', correo: '' },
    contenido: c({ productos: [{ id: 'p1', nombre: 'Playera dry-fit sublimada', descripcion: 'Playera corredor, sublimado frente y espalda', tecnicas: ['Sublimado'], cantidad: 250, precioUnitario: 9500 }], descuentoPct: 12 }),
    pasos: ['enviar', 'aprobar'] as const,
  },
  {
    cliente: { nombre: 'Sofía Herrera', empresaEvento: 'Café La Ceiba', telefono: '998 123 4567', correo: '' },
    contenido: c({ productos: [{ id: 'p1', nombre: 'Mandil serigrafiado', descripcion: 'Mandil de gabardina negro, logo a 1 tinta', tecnicas: ['Serigrafía'], cantidad: 15, precioUnitario: 16000 }], cargos: [{ id: 'c1', nombre: 'Pantalla', monto: 35000 }] }),
    pasos: ['enviar', 'no_aprobada'] as const,
  },
  {
    cliente: { nombre: 'Ricardo Poot', empresaEvento: 'Despacho Poot & Asociados', telefono: '998 442 1180', correo: '' },
    contenido: c({ productos: [{ id: 'p1', nombre: 'Camisa oxford bordada', descripcion: 'Camisa oxford azul cielo, logo bordado', tecnicas: ['Bordado'], cantidad: 12, precioUnitario: 39000 }] }),
    pasos: [] as const,
  },
];

for (const e of ejemplos) {
  const r = crearCotizacion(db, { cliente: e.cliente, guardarCliente:true, titulo: e.cliente.empresaEvento, contenido: e.contenido, origen: 'origen' in e ? e.origen : 'manual' }, 'origen' in e ? null : caro);
  for (const p of e.pasos) aplicarAccion(db, r.id, p, 1, caro, p === 'aprobar' ? {pago:{monto:500000,tipo:'anticipo',metodo:'transferencia',fecha:new Date().toISOString().slice(0,10),nota:'Anticipo del pedido'}} : {});
}
 // Enviada al cliente y después modificada: el cliente conserva la versión 1 mientras la versión 2 queda lista para enviar
const gym = {
  cliente: { nombre: 'Daniel Ku', empresaEvento: 'Gimnasio Fuerza Caribe', telefono: '998 310 2288', correo: '' },
  titulo: 'Gimnasio Fuerza Caribe',
  contenido: c({ productos: [{ id: 'p1', nombre: 'Tank top sublimado', descripcion: 'Tank top dry-fit negro, logo sublimado al frente', tecnicas: ['Sublimado'], cantidad: 50, precioUnitario: 12000 }] }),
};
const g = crearCotizacion(db, { ...gym }, caro);
aplicarAccion(db, g.id, 'enviar', 1, caro);
actualizarCotizacion(
  db,
  g.id,
  { contenido: c({ productos: [{ ...gym.contenido.productos[0]!, cantidad: 80, precioUnitario: 11000 }], notasCliente: 'Precio especial por volumen.' }), version: 1 },
  caro,
);
agregarNota(db, g.id, 'Daniel pidió subir a 80 piezas si le mejoramos el precio.', caro);
agregarNota(db, 1, 'El cliente pidió que el azul sea igual al del uniforme del año pasado.', caro);
const automatica = crearCotizacion(db,{...gym,origen:'whatsapp'},null);
aplicarAccion(db,automatica.id,'visto_bueno',1,dueno);
// Empresa ficticia con factura y cliente frecuente con dos pedidos.
const fiscal = { requiereFactura:true, rfc:'SDE260101AB1', razonSocial:'SILKKA DEMOSTRACION SA DE CV', regimenFiscal:'601', cpFiscal:'77500', usoCfdi:'G03', correoFacturacion:'facturas@ejemplo.mx' };
const empresa = crearCotizacion(db,{ cliente:{...ejemplos[2].cliente,...fiscal}, guardarCliente:true, titulo:'Uniformes con factura',contenido:ejemplos[2].contenido },caro);
const frecuenteId = (db.prepare("SELECT id FROM clientes WHERE nombre='Luis Chan'").get() as {id:number}).id;
const frecuente = crearCotizacion(db,{clienteId:frecuenteId,titulo:'Segundo pedido',contenido:ejemplos[3].contenido},caro);
aplicarAccion(db,frecuente.id,'aprobar',1,caro,{pago:{monto:100000,tipo:'anticipo',metodo:'efectivo',fecha:new Date().toISOString().slice(0,10),nota:'Cliente frecuente'}});
const publico = crearCotizacion(db,{publicoGeneral:true,titulo:'Venta de mostrador',contenido:c({productos:[{id:'p',nombre:'Gorra bordada',descripcion:'',tecnicas:['Bordado'],cantidad:1,precioUnitario:18000}]})},caro);
aplicarAccion(db,publico.id,'aprobar',1,caro,{pago:{monto:20880,tipo:'total',metodo:'tarjeta',fecha:new Date().toISOString().slice(0,10),nota:'Pagada completa'}});
const error = crearCotizacion(db,{cliente:ejemplos[0].cliente,titulo:'Captura incorrecta',contenido:ejemplos[0].contenido},caro);
aplicarAccion(db,error.id,'error',1,caro,{motivo:'El nombre del contacto se capturó mal.'});
crearCotizacion(db,{cliente:{...ejemplos[0].cliente,nombre:'José Canul'},titulo:'Cotización corregida',contenido:ejemplos[0].contenido,reemplazaA:error.id},caro);
db.prepare("UPDATE eventos SET creado=datetime('now','-5 days') WHERE tipo='enviar' AND cotizacion_id=3").run();

// Clientes propios de Uniformes PRE y cinco pedidos escolares y empresariales.
const uniformes = [
  { nombre: 'Laura Méndez', empresaEvento: 'Colegio del Caribe', producto: 'Uniforme escolar diario', cantidad: 80, precio: 42000 },
  { nombre: 'José Pérez', empresaEvento: 'Primaria Benito Juárez', producto: 'Conjunto deportivo escolar', cantidad: 120, precio: 35000 },
  { nombre: 'Mónica Ávila', empresaEvento: 'Clínica del Sol', producto: 'Uniforme clínico', cantidad: 25, precio: 59000 },
  { nombre: 'Raúl Gómez', empresaEvento: 'Restaurante La Palma', producto: 'Filipina y mandil', cantidad: 18, precio: 48000 },
  { nombre: 'Elena Díaz', empresaEvento: 'Servicios Riviera', producto: 'Camisa empresarial bordada', cantidad: 40, precio: 39000 },
];
for (const [i, ejemplo] of uniformes.entries()) {
  const cotizacion = crearCotizacion(db, {
    empresa: 'pre', guardarCliente: true, titulo: ejemplo.producto,
    cliente: { nombre: ejemplo.nombre, empresaEvento: ejemplo.empresaEvento, telefono: `998200000${i}`, correo: '' },
    contenido: c({ productos: [{ id: 'p1', nombre: ejemplo.producto, descripcion: 'Tallas y colores por confirmar.', tecnicas: ['Bordado'], cantidad: ejemplo.cantidad, precioUnitario: ejemplo.precio }] }),
  }, caro);
  if (i === 1) aplicarAccion(db, cotizacion.id, 'enviar', 1, caro);
  if (i === 2) aplicarAccion(db, cotizacion.id, 'aprobar', 1, caro, {
    pago: { monto: 200000, tipo: 'anticipo', metodo: 'transferencia', fecha: new Date().toISOString().slice(0, 10), nota: 'Anticipo de uniformes' },
  });
}
console.log(`Datos de ejemplo listos en ${ruta}.\nEntra con dueno@silkka.mx / silkka2026 (dueño) o equipo@silkka.mx / silkka2026 (equipo).`);
