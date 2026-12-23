import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crearUsuario } from '../src/server/auth.ts';
import { empresa, editarEmpresa, configEmpresa } from '../src/server/empresas.ts';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { config, hojaHTML } from '../src/server/hoja.ts';
import { crearCotizacion, hojaDeVersion } from '../src/server/cotizaciones.ts';
import { clienteSchema } from '../src/shared/tipos.ts';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { calcularTotales, aCentavos } from '../src/shared/calculo.ts';
import { abrirDB, migrar, type DB } from '../src/server/db.ts';
import { reiniciarLimites } from '../src/server/auth.ts';
import { contenidoSchema } from '../src/shared/tipos.ts';
import { crearApp } from '../src/server/app.ts';
import type { Contenido } from '../src/shared/tipos.ts';

// Estas pruebas verifican permisos, respuesta HTTP y HTML entregado al renderizador.
// Chromium se prueba por separado: no es necesario para probar las reglas del CRM.
vi.mock('../src/server/pdf.ts', () => ({
  htmlAPdf: vi.fn(async (_html: string) => Buffer.from('%PDF-1.7\n')),
}));
import { htmlAPdf } from '../src/server/pdf.ts';

const contenido = (o: Partial<Contenido> = {}): Contenido => ({
  productos: [{ id: 'p1', nombre: 'Jersey', descripcion: '', tecnicas: ['Sublimado'], cantidad: 20, precioUnitario: 35000 }],
  cargos: [],
  descuentoPct: 0,
  anticipoPct: 50,
  entrega: '',
  notasCliente: '',
  ...o,
});

describe('totales', () => {
  it('suma productos, IVA y anticipo', () => {
    const t = calcularTotales(contenido());
    expect(t.subtotal).toBe(700000);
    expect(t.iva).toBe(112000);
    expect(t.total).toBe(812000);
    expect(t.anticipo).toBe(406000);
    expect(t.saldo).toBe(406000);
  });
  it('el descuento no toca los cargos únicos', () => {
    const t = calcularTotales(contenido({ descuentoPct: 10, cargos: [{ id: 'c', nombre: 'Ponchado', monto: 50000 }] }));
    expect(t.descuento).toBe(70000);
    expect(t.base).toBe(700000 - 70000 + 50000);
    expect(t.iva).toBe(108800);
  });
  it('redondea al centavo y anticipo + saldo = total', () => {
    const t = calcularTotales(contenido({ productos: [{ id: 'p', nombre: 'x', descripcion: '', tecnicas: [], cantidad: 3, precioUnitario: 3333 }], anticipoPct: 50 }));
    expect(t.iva).toBe(1600); // 9999 * 0.16 = 1599.84
    expect(t.anticipo + t.saldo).toBe(t.total);
  });
  it('convierte pesos a centavos y rechaza textos ambiguos', () => {
    expect(aCentavos('230')).toBe(23000);
    expect(aCentavos('230.5')).toBe(23050);
    expect(aCentavos('$1,230.50')).toBe(123050);
    expect(aCentavos('12,50')).toBeNull();
    expect(aCentavos('230abc')).toBeNull();
    expect(aCentavos('1.234,5')).toBeNull();
    expect(aCentavos('1.505')).toBeNull();
  });
  it('no pierde centavos con porcentajes con decimales', () => {
    const t = calcularTotales(contenido({ productos: [{ id: 'p', nombre: 'x', descripcion: '', tecnicas: [], cantidad: 1, precioUnitario: 69905625 }], descuentoPct: 24.08 }));
    expect(t.descuento).toBe(16833275);
  });
  it('las tallas deben sumar las piezas y los porcentajes llevan máximo 2 decimales', () => {
    const p = { id: 'p', nombre: 'x', descripcion: '', tecnicas: [], cantidad: 20, precioUnitario: 100 };
    expect(contenidoSchema.safeParse(contenido({ productos: [{ ...p, tallas: { M: 10, G: 8 } }] })).success).toBe(false);
    expect(contenidoSchema.safeParse(contenido({ productos: [{ ...p, tallas: { M: 10, G: 10 } }] })).success).toBe(true);
    expect(contenidoSchema.safeParse(contenido({ descuentoPct: 5.125 })).success).toBe(false);
  });
});

describe('flujo de aprobación', () => {
  let db: DB;
  let app: ReturnType<typeof crearApp>;
  const cookies: Record<string, string> = {};
  const pedir = async (quien: string | null, metodo: string, ruta: string, body?: unknown, extra: Record<string, string> = {}) => {
    const r = await app.request(ruta, {
      method: metodo,
      headers: { 'content-type': 'application/json', ...(quien ? { cookie: cookies[quien] } : {}), ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const sc = r.headers.get('set-cookie');
    return { status: r.status, json: (await r.json().catch(() => null)) as any, cookie: sc?.split(';')[0] };
  };
  const nueva = { cliente: { nombre: 'Ana', empresaEvento: 'Liga Cancún', telefono: '998 123 4567', correo: '' }, titulo: '', contenido: contenido() };

  beforeEach(async () => {
    vi.mocked(htmlAPdf).mockClear();
    reiniciarLimites();
    process.env.AUTOMATION_TOKEN = 'token-de-prueba-123';
    process.env.CLAVE_INSTALACION = 'clave-instalacion';
    db = abrirDB(':memory:');
    app = crearApp(db);
    cookies.dueno = (await pedir(null, 'POST', '/api/configurar', { nombre: 'Emilio', email: 'dueno@silkka.mx', password: 'secreta123', clave: 'clave-instalacion' })).cookie!;
    await pedir('dueno', 'POST', '/api/usuarios', { nombre: 'Caro', email: 'caro@silkka.mx', password: 'secreta123', rol: 'equipo' });
    cookies.equipo = (await pedir(null, 'POST', '/api/entrar', { email: 'caro@silkka.mx', password: 'secreta123' })).cookie!;
  });

  it('asigna folios consecutivos', async () => {
    const a = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    const b = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    expect([a.json.folio, b.json.folio]).toEqual(['SLK-0001', 'SLK-0002']);
  });

  it('solo el dueño puede dar visto bueno', async () => {
    const { json } = await pedir(null, 'POST', '/api/v1/cotizaciones', nueva, {authorization:'Bearer token-de-prueba-123'});
    expect((await pedir('equipo', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'visto_bueno', version: 1 })).status).toBe(403);
    expect((await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'visto_bueno', version: 1 })).status).toBe(200);
    expect((await pedir('equipo', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'enviar', version: 1 })).status).toBe(200);
  });

  it('no se puede enviar sin aprobación, y editar obliga a aprobar de nuevo', async () => {
    const { json } = await pedir(null, 'POST', '/api/v1/cotizaciones', nueva, {authorization:'Bearer token-de-prueba-123'});
    expect((await pedir('equipo', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'enviar', version: 1 })).status).toBe(409);
    await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'visto_bueno', version: 1 });
 await pedir('equipo', 'PUT', `/api/cotizaciones/${json.id}`, { contenido:nueva.contenido, version: 1 });
    const q = (await pedir('equipo', 'GET', `/api/cotizaciones/${json.id}`)).json;
    expect(q.estado).toBe('espera');
    expect(q.version).toBe(2);
    expect((await pedir('equipo', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'enviar', version: 2 })).status).toBe(409);
  });

  it('no aprueba una versión vieja', async () => {
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    await pedir('equipo', 'PUT', `/api/cotizaciones/${json.id}`, { contenido:nueva.contenido, version: 1 });
    const r = await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'visto_bueno', version: 1 });
    expect(r.status).toBe(409);
  });

  it('la automatización necesita la llave y no duplica', async () => {
    const body = { ...nueva, referenciaExterna: 'wa-123' };
    expect((await pedir(null, 'POST', '/api/v1/cotizaciones', body)).status).toBe(401);
    const h = { authorization: 'Bearer token-de-prueba-123' };
    const a = await pedir(null, 'POST', '/api/v1/cotizaciones', body, h);
    const b = await pedir(null, 'POST', '/api/v1/cotizaciones', body, h);
    expect(a.status).toBe(201);
    expect(b.json.duplicada).toBe(true);
    expect(b.json.folio).toBe(a.json.folio);
  });

  it('nadie más puede crear el primer dueño ni un segundo dueño', async () => {
    const otro = await pedir(null, 'POST', '/api/configurar', { nombre: 'X', email: 'x@x.mx', password: 'secreta123', clave: 'clave-instalacion' });
    expect(otro.status).toBe(409);
    const db2 = abrirDB(':memory:');
    const app2 = crearApp(db2);
    const r = await app2.request('/api/configurar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nombre: 'X', email: 'x@x.mx', password: 'secreta123', clave: 'mala' }) });
    expect(r.status).toBe(403);
  });

  it('una edición con versión vieja no pisa cambios', async () => {
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    expect((await pedir('equipo', 'PUT', `/api/cotizaciones/${json.id}`, { contenido:nueva.contenido, version: 1 })).status).toBe(200);
    expect((await pedir('dueno', 'PUT', `/api/cotizaciones/${json.id}`, { contenido:nueva.contenido, version: 1 })).status).toBe(409);
  });

  it('reabrir invalida aprobaciones de pestañas viejas', async () => {
    const { json } = await pedir(null, 'POST', '/api/v1/cotizaciones', nueva, {authorization:'Bearer token-de-prueba-123'});
    await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'no_aprobada', version: 1 });
    await pedir('equipo', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'reabrir', version: 1 });
    expect((await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'visto_bueno', version: 1 })).status).toBe(409);
    expect((await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'visto_bueno', version: 2 })).status).toBe(200);
  });

  const hoja = (id: number, v: number, tipo = 'hoja') => app.request(`/api/cotizaciones/${id}/${tipo}?v=${v}`, { headers: { cookie: cookies.equipo } });

  it('la hoja lleva marca de borrador hasta que se aprueba, y no sirve con versión vieja', async () => {
    const { json } = await pedir(null, 'POST', '/api/v1/cotizaciones', nueva, {authorization:'Bearer token-de-prueba-123'});
    expect(await (await hoja(json.id, 1)).text()).toContain('BORRADOR');
    await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'visto_bueno', version: 1 });
    expect(await (await hoja(json.id, 1)).text()).not.toContain('BORRADOR');
    await pedir('equipo', 'PUT', `/api/cotizaciones/${json.id}`, { contenido:nueva.contenido, version: 1 });
    expect((await hoja(json.id, 1)).status).toBe(409);
  });

  it('el servidor no entrega PDF de una versión sin aprobar', async () => {
    const { json } = await pedir(null, 'POST', '/api/v1/cotizaciones', nueva, {authorization:'Bearer token-de-prueba-123'});
    expect((await hoja(json.id, 1, 'pdf')).status).toBe(403);
  });

  it('una versión manual conserva el banco desde su creación', async () => {
    db.prepare("UPDATE empresas SET banco='Banco Uno' WHERE clave='silkka'").run();
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'visto_bueno', version: 1 });
    db.prepare("UPDATE empresas SET banco='Banco Dos' WHERE clave='silkka'").run();
    const html = await (await hoja(json.id, 1)).text();
    delete process.env.SILKKA_BANCO;
    expect(html).toContain('Banco Uno');
    expect(html).not.toContain('Banco Dos');
  });

  it('si el cliente acepta la versión enviada mientras se prepara otra, se registra sobre la enviada', async () => {
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    const accion = (quien: string, accion: string, version: number) => pedir(quien, 'POST', `/api/cotizaciones/${json.id}/accion`, { accion, version, ...(accion === 'aprobar' ? {pago:{monto:406000,tipo:'anticipo',metodo:'transferencia',fecha:'2026-12-03'}} : {}) });
    await accion('dueno', 'visto_bueno', 1);
    await accion('equipo', 'enviar', 1);
    const cambio = { contenido: contenido({ descuentoPct: 10 }), version: 1 };
    await pedir('equipo', 'PUT', `/api/cotizaciones/${json.id}`, cambio);
    let q = (await pedir('equipo', 'GET', `/api/cotizaciones/${json.id}`)).json;
    expect(q.estado).toBe('espera');
    expect(q.clienteTieneOtraVersion).toEqual({ version: 1, total: 812000 });
    // El cliente todavía puede descargar (y el equipo reenviar) la versión que recibió
    expect((await hoja(json.id, 1, 'pdf')).status).toBe(200);
    expect((await hoja(json.id, 2, 'pdf')).status).toBe(200);
    expect((await accion('equipo', 'aprobar', 2)).status).toBe(200);
    q = (await pedir('equipo', 'GET', `/api/cotizaciones/${json.id}`)).json;
    expect(q.estado).toBe('aprobada');
    expect(q.totales.total).toBe(812000);
    expect(q.version).toBe(3);
  });

  it('nunca se queda el sistema sin un dueño activo', async () => {
    await pedir('dueno', 'POST', '/api/usuarios', { nombre: 'Socio', email: 'socio@silkka.mx', password: 'secreta123', rol: 'dueno' });
    cookies.socio = (await pedir(null, 'POST', '/api/entrar', { email: 'socio@silkka.mx', password: 'secreta123' })).cookie!;
    const usuarios = (await pedir('dueno', 'GET', '/api/usuarios')).json;
    const id = (email: string) => usuarios.find((u: any) => u.email === email).id;
    const [a, b] = await Promise.all([
      pedir('dueno', 'POST', `/api/usuarios/${id('socio@silkka.mx')}/activo`, { activo: false }),
      pedir('socio', 'POST', `/api/usuarios/${id('dueno@silkka.mx')}/activo`, { activo: false }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 403]);
    const activos = (await pedir(a.status === 200 ? 'dueno' : 'socio', 'GET', '/api/usuarios')).json.filter((u: any) => u.rol === 'dueno' && u.activo);
    expect(activos).toHaveLength(1);
  });

  it('limita los intentos de contraseña', async () => {
    for (let i = 0; i < 8; i++) expect((await pedir(null, 'POST', '/api/entrar', { email: 'caro@silkka.mx', password: 'mala' })).status).toBe(401);
    expect((await pedir(null, 'POST', '/api/entrar', { email: 'caro@silkka.mx', password: 'secreta123' })).status).toBe(429);
  });

  it('las cotizaciones antiguas recuperan los datos del cliente de su versión guardada', async () => {
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    db.prepare('UPDATE cotizaciones SET cliente_datos = NULL WHERE id = ?').run(json.id);
    db.prepare("UPDATE clientes SET nombre = 'Otro'").run();
    migrar(db);
    expect((await pedir('equipo', 'GET', `/api/cotizaciones/${json.id}`)).json.cliente.nombre).toBe('Ana');
  });

  it('los datos del cliente de una cotización no cambian si otra cotización los actualiza', async () => {
    const a = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    await pedir('equipo', 'POST', '/api/cotizaciones', { ...nueva, cliente: { ...nueva.cliente, empresaEvento: 'Otro evento' } });
    expect((await pedir('equipo', 'GET', `/api/cotizaciones/${a.json.id}`)).json.cliente.empresaEvento).toBe('Liga Cancún');
  });

  it('bloquea solicitudes de otro sitio y usuarios desactivados', async () => {
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    const ataque = await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'visto_bueno', version: 1 }, { origin: 'https://malo.com', host: 'localhost' });
    expect(ataque.status).toBe(403);
    const equipoId = (await pedir('dueno', 'GET', '/api/usuarios')).json.find((u: any) => u.rol === 'equipo').id;
    await pedir('dueno', 'POST', `/api/usuarios/${equipoId}/activo`, { activo: false });
    expect((await pedir('equipo', 'GET', '/api/cotizaciones')).status).toBe(401);
  });

  it('la automatización exige el esquema Bearer', async () => {
    const r = await pedir(null, 'POST', '/api/v1/cotizaciones', nueva, { authorization: 'token-de-prueba-123' });
    expect(r.status).toBe(401);
  });


  const pago = { monto:406000, tipo:'anticipo', metodo:'transferencia', fecha:'2026-12-03' };
  const fiscal = { requiereFactura:true, rfc:'SDE260101AB1', razonSocial:'SILKKA DEMOSTRACION SA DE CV', regimenFiscal:'601', cpFiscal:'77500', usoCfdi:'G03', correoFacturacion:'facturas@ejemplo.mx' };
  it('el folio es fijo y no se reutiliza aunque se borre la última cotización', async () => {
    const a = (await pedir('equipo','POST','/api/cotizaciones',nueva)).json;
    expect((await pedir('equipo','PUT',`/api/cotizaciones/${a.id}`,{contenido:nueva.contenido,version:1,folio:'SLK-9999'})).status).toBe(400);
    expect((await pedir('equipo','POST','/api/cotizaciones',{...nueva,folio:'SLK-9999'})).status).toBe(400);
    db.prepare('DELETE FROM cotizaciones WHERE id=?').run(a.id);
    expect((await pedir('equipo','POST','/api/cotizaciones',nueva)).json.folio).toBe('SLK-0002');
  });
  it('PUT rechaza cliente y clienteId sin crear versión ni cambiar la copia', async () => {
    const a = (await pedir('equipo','POST','/api/cotizaciones',nueva)).json;
    for (const cambio of [{cliente:nueva.cliente},{clienteId:1}]) {
      const r = await pedir('equipo','PUT',`/api/cotizaciones/${a.id}`,{contenido:nueva.contenido,version:1,...cambio});
      expect(r.status).toBe(400); expect(r.json.error).toContain('cliente');
    }
    expect((await pedir('equipo','GET',`/api/cotizaciones/${a.id}`)).json.version).toBe(1);
  });
  it('los clientes ocasionales no se fusionan ni aparecen en Clientes, y pueden guardarse después', async () => {
    const a = (await pedir('equipo','POST','/api/cotizaciones',nueva)).json;
    await pedir('equipo','POST','/api/cotizaciones',nueva);
    const publico = (await pedir('equipo','POST','/api/cotizaciones',{publicoGeneral:true,titulo:'Venta de mostrador',contenido:nueva.contenido})).json;
    expect((await pedir('equipo','GET','/api/clientes')).json).toEqual([]);
    expect(db.prepare('SELECT id FROM clientes').all()).toHaveLength(3);
    const c = (await pedir('equipo','GET',`/api/cotizaciones/${a.id}`)).json.cliente;
    await pedir('equipo','POST',`/api/clientes/${c.id}/guardar`,{});
    expect((await pedir('equipo','GET','/api/clientes')).json).toHaveLength(1);
    expect((await pedir('equipo','GET',`/api/cotizaciones/${publico.id}`)).json.cliente.guardado).toBe(0);
    migrar(db);
    expect((await pedir('equipo','GET','/api/clientes')).json).toHaveLength(1);
  });
  it('automatización reutiliza cliente guardado por últimos diez dígitos sin modificar su ficha', async () => {
    const cl = (await pedir('equipo','POST','/api/clientes',{...nueva.cliente,...fiscal})).json;
    const h = {authorization:'Bearer token-de-prueba-123'};
    const a = await pedir(null,'POST','/api/v1/cotizaciones',{...nueva,cliente:{...nueva.cliente,nombre:'Otro',telefono:'+52 9981234567'}},h);
    const c = (await pedir('equipo','GET',`/api/cotizaciones/${a.json.id}`)).json;
    expect(c.cliente.id).toBe(cl.id); expect(c.cliente.nombre).toBe('Ana'); expect(c.cliente.rfc).toBe(fiscal.rfc);
    expect((await pedir('equipo','GET','/api/clientes/buscar-telefono?tel=529981234567')).json.id).toBe(cl.id);
    expect((await pedir('equipo','GET','/api/clientes/buscar-telefono?tel=123')).json).toBeNull();
    const ocasional = await pedir(null,'POST','/api/v1/cotizaciones',{...nueva,cliente:{...nueva.cliente,telefono:'9989999999'}},h);
    expect((await pedir('equipo','GET',`/api/cotizaciones/${ocasional.json.id}`)).json.cliente.guardado).toBe(0);
    expect((await pedir('equipo','GET','/api/clientes')).json).toHaveLength(1);
  });
  it('valida RFC y datos fiscales, los congela y permite buscar por RFC', async () => {
    expect((await pedir('equipo','POST','/api/clientes',{...nueva.cliente,...fiscal,rfc:'INVALIDO'})).status).toBe(400);
    expect((await pedir('equipo','POST','/api/clientes',{...nueva.cliente,...fiscal,cpFiscal:'7750'})).status).toBe(400);
    const cl = (await pedir('equipo','POST','/api/clientes',{...nueva.cliente,...fiscal})).json;
    const a = (await pedir('equipo','POST','/api/cotizaciones',{clienteId:cl.id,contenido:nueva.contenido})).json;
    expect((await pedir('equipo','PUT',`/api/clientes/${cl.id}`,{...nueva.cliente,...fiscal,razonSocial:'OTRA EMPRESA'})).status).toBe(200);
    expect((await pedir('equipo','GET',`/api/cotizaciones/${a.id}`)).json.cliente.razonSocial).toBe(fiscal.razonSocial);
    expect((await pedir('equipo','GET','/api/clientes?q=SDE260101AB1&factura=si')).json).toHaveLength(1);
    expect((await pedir('equipo','GET','/api/clientes?factura=no')).json).toHaveLength(0);
    const html = await (await hoja(a.id,1)).text(); expect(html).toContain('Razón social'); expect(html).toContain(fiscal.rfc);
  });
  it('aprobar exige visto bueno y pago; los pagos no pueden superar el total', async () => {
    const a = (await pedir(null,'POST','/api/v1/cotizaciones',nueva,{authorization:'Bearer token-de-prueba-123'})).json;
    const accion = (body:unknown) => pedir('equipo','POST',`/api/cotizaciones/${a.id}/accion`,body);
    expect((await accion({accion:'aprobar',version:1,pago})).status).toBe(409);
    await pedir('dueno','POST',`/api/cotizaciones/${a.id}/accion`,{accion:'visto_bueno',version:1});
    expect((await accion({accion:'aprobar',version:1})).status).toBe(400);
    expect((await accion({accion:'aprobar',version:1,pago:{...pago,monto:812001}})).status).toBe(400);
    expect((await pedir('equipo','GET',`/api/cotizaciones/${a.id}`)).json.estado).toBe('espera');
    expect((await accion({accion:'aprobar',version:1,pago})).status).toBe(200);
    expect((await pedir('equipo','POST',`/api/cotizaciones/${a.id}/pagos`,{...pago,monto:406001})).status).toBe(400);
    expect((await pedir('equipo','POST',`/api/cotizaciones/${a.id}/pagos`,{...pago,tipo:'total'})).status).toBe(201);
    const c = (await pedir('equipo','GET',`/api/cotizaciones/${a.id}`)).json;
    expect(c.pagado).toBe(c.totales.total); expect(c.pagos).toHaveLength(2);
    expect(c.eventos.filter((e:any) => e.tipo === 'pago')).toHaveLength(2);
    expect(c.pagos[0].usuario).toBe('Caro');
    expect((await accion({accion:'error',version:1,motivo:'No permitido'})).status).toBe(409);
    expect((await pedir('equipo','PUT',`/api/cotizaciones/${a.id}`,{contenido:nueva.contenido,version:1})).status).toBe(409);
  });
  it('Error exige motivo, es definitivo y una corregida conserva productos con folio nuevo', async () => {
    const a = (await pedir('equipo','POST','/api/cotizaciones',nueva)).json;
    const ruta = `/api/cotizaciones/${a.id}/accion`;
    expect((await pedir('equipo','POST',ruta,{accion:'error',version:1})).status).toBe(400);
    expect((await pedir('equipo','POST',ruta,{accion:'error',version:1,motivo:'Cliente incorrecto'})).status).toBe(200);
    expect((await pedir('equipo','POST',ruta,{accion:'reabrir',version:1})).status).toBe(409);
    const origen = (await pedir('equipo','GET',`/api/cotizaciones/${a.id}`)).json;
    const b = (await pedir('equipo','POST','/api/cotizaciones',{cliente:{nombre:'Correcto'},contenido:origen.contenido,reemplazaA:a.id})).json;
    const corregida = (await pedir('equipo','GET',`/api/cotizaciones/${b.id}`)).json;
    expect(b.folio).not.toBe(a.folio); expect(corregida.contenido).toEqual(origen.contenido); expect(corregida.cliente.nombre).toBe('Correcto');
    expect(corregida.eventos.some((e:any) => e.mensaje === `Reemplaza a ${a.folio}`)).toBe(true);
    expect((await pedir('equipo','GET',`/api/cotizaciones/${a.id}`)).json.eventos.some((e:any) => e.mensaje === `Corregida en ${b.folio}`)).toBe(true);
  });
  it('migra estados viejos una sola vez, conserva clientes y no inventa pagos', async () => {
    const estados = ['borrador','aprobada','enviada','ganada','perdida','rechazada'];
    for(const estado of estados) {
      const a = (await pedir('equipo','POST','/api/cotizaciones',nueva)).json;
      db.prepare('UPDATE cotizaciones SET estado=? WHERE id=?').run(estado,a.id);
    }
    db.exec('ALTER TABLE cotizaciones DROP COLUMN envio; ALTER TABLE cotizaciones DROP COLUMN motivo; ALTER TABLE cotizaciones DROP COLUMN reemplaza_a; ALTER TABLE clientes DROP COLUMN guardado;');
    migrar(db);
    expect(db.prepare('SELECT estado,envio FROM cotizaciones ORDER BY id').all()).toEqual([
      {estado:'espera',envio:'revision'},{estado:'espera',envio:'lista'},{estado:'espera',envio:'enviada'},
      {estado:'aprobada',envio:'revision'},{estado:'no_aprobada',envio:'revision'},{estado:'no_aprobada',envio:'revision'}]);
    expect((await pedir('equipo','GET','/api/clientes')).json).toHaveLength(6);
    migrar(db); expect((await pedir('equipo','GET','/api/cotizaciones/4')).json.estado).toBe('aprobada');
    expect(db.prepare('SELECT * FROM pagos').all()).toHaveLength(0);
  });

  it('un alta manual nunca reutiliza por teléfono a un cliente guardado', async () => {
    const cl = (await pedir('equipo','POST','/api/clientes',nueva.cliente)).json;
    const a = (await pedir('equipo','POST','/api/cotizaciones',nueva)).json;
    expect((await pedir('equipo','GET',`/api/cotizaciones/${a.id}`)).json.cliente.id).not.toBe(cl.id);
    expect((await pedir('equipo','GET','/api/clientes')).json).toHaveLength(1);
  });
  it('la automatización acepta fiscal y guardarCliente; rechaza RFC y fechas inválidas', async () => {
    const h = {authorization:'Bearer token-de-prueba-123'};
    const {requiereFactura:_,...datosFiscales} = fiscal;
    const a = await pedir(null,'POST','/api/v1/cotizaciones',{...nueva,fiscal:datosFiscales,guardarCliente:true},h);
    expect(a.status).toBe(201);
    const c = (await pedir('equipo','GET',`/api/cotizaciones/${a.json.id}`)).json;
    expect(c.cliente.requiereFactura).toBe(true); expect(c.cliente.guardado).toBe(1);
    expect((await pedir(null,'POST','/api/v1/cotizaciones',{...nueva,fiscal:{...datosFiscales,rfc:'mal'}},h)).status).toBe(400);
    await pedir('dueno','POST',`/api/cotizaciones/${a.json.id}/accion`,{accion:'visto_bueno',version:1});
    for(const cambio of [{fecha:'2026-02-30'},{monto:0},{monto:-1},{monto:1.5}])
      expect((await pedir('equipo','POST',`/api/cotizaciones/${a.json.id}/accion`,{accion:'aprobar',version:1,pago:{...pago,...cambio}})).status).toBe(400);
  });
  it('si falla el pago sobre la enviada, restaura toda la transacción sin perder la versión en preparación', async () => {
    const a = (await pedir('equipo','POST','/api/cotizaciones',nueva)).json;
    const ruta = `/api/cotizaciones/${a.id}`;
    await pedir('dueno','POST',ruta+'/accion',{accion:'visto_bueno',version:1});
    await pedir('equipo','POST',ruta+'/accion',{accion:'enviar',version:1});
    await pedir('equipo','PUT',ruta,{contenido:contenido({descuentoPct:20}),version:1});
    expect((await pedir('equipo','POST',ruta+'/accion',{accion:'aprobar',version:2,pago:{...pago,monto:900000}})).status).toBe(400);
    const c = (await pedir('equipo','GET',ruta)).json;
    expect(c.version).toBe(2); expect(c.contenido.descuentoPct).toBe(20); expect(c.estado).toBe('espera'); expect(c.pagos).toEqual([]);
    expect(db.prepare('SELECT version FROM versiones WHERE cotizacion_id=?').all(a.id)).toHaveLength(2);
  });
  it('el resumen suma pagos por fecha y los filtros separan los sub-pasos', async () => {
    const a = (await pedir(null,'POST','/api/v1/cotizaciones',nueva,{authorization:'Bearer token-de-prueba-123'})).json;
    const ruta = `/api/cotizaciones/${a.id}/accion`;
    expect((await pedir('equipo','GET','/api/cotizaciones?estado=espera&envio=revision')).json).toHaveLength(1);
    await pedir('dueno','POST',ruta,{accion:'visto_bueno',version:1});
    expect((await pedir('equipo','GET','/api/cotizaciones?estado=espera&envio=revision')).json).toHaveLength(0);
    expect((await pedir('equipo','GET','/api/cotizaciones?envio=lista')).json).toHaveLength(1);
    const hoy = new Date().toISOString().slice(0,10);
    await pedir('equipo','POST',ruta,{accion:'aprobar',version:1,pago:{...pago,fecha:'2020-01-01'}});
    await pedir('equipo','POST',`/api/cotizaciones/${a.id}/pagos`,{...pago,fecha:hoy});
    expect((await pedir('equipo','GET','/api/resumen')).json.cobradoMes).toEqual({n:1,monto:406000});
  });

  it('equipo crea y envía sin visto bueno; PDF inmediato y nuevas versiones listas', async () => {
    const a = (await pedir('equipo','POST','/api/cotizaciones',nueva)).json;
    const ruta = `/api/cotizaciones/${a.id}`;
    expect((await pedir('equipo','GET',ruta)).json.envio).toBe('lista');
    const pdf = await hoja(a.id,1,'pdf');
    expect(pdf.status).toBe(200);
    expect(htmlAPdf).toHaveBeenCalledWith(expect.stringContaining('Caro'));
    expect(vi.mocked(htmlAPdf).mock.calls[0][0]).not.toContain('BORRADOR');
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0,4).toString()).toBe('%PDF');
    expect((await pedir('equipo','POST',ruta+'/accion',{accion:'enviar',version:1})).status).toBe(200);
    expect((await pedir('equipo','PUT',ruta,{contenido:nueva.contenido,version:1})).status).toBe(200);
    const c = (await pedir('equipo','GET',ruta)).json;
    expect(c.envio).toBe('lista'); expect(c.versionEnviada).toBe(1);
    expect((await hoja(a.id,2,'pdf')).status).toBe(200);
  });

  it('el agente tiene identidad, no entra a la web y conserva el requisito tras editar', async () => {
    const agente = (await pedir('equipo','GET','/api/usuarios')).json.find((u:any) => u.rol === 'agente');
    expect(agente.nombre).toBe('Asistente SILKKA');
    expect(db.prepare('SELECT hash FROM usuarios WHERE id=?').get(agente.id)).toEqual({hash:null});
    expect((await pedir(null,'POST','/api/entrar',{email:agente.email,password:''})).status).toBe(401);
    expect((await pedir('dueno','POST',`/api/usuarios/${agente.id}/password`,{password:'temporal123'})).status).toBe(400);
    const a = (await pedir(null,'POST','/api/v1/cotizaciones',nueva,{authorization:'Bearer token-de-prueba-123'})).json;
    const ruta = `/api/cotizaciones/${a.id}`;
    expect((await pedir('equipo','GET',ruta)).json.creadoPor).toBe(agente.id);
    await pedir('equipo','PUT',ruta,{contenido:nueva.contenido,version:1});
    expect((await pedir('equipo','POST',ruta+'/accion',{accion:'visto_bueno',version:2})).status).toBe(403);
    expect((await hoja(a.id,2,'pdf')).status).toBe(403);
    expect(htmlAPdf).not.toHaveBeenCalled();
    expect((await pedir('equipo','POST',ruta+'/accion',{accion:'enviar',version:2})).status).toBe(409);
    expect((await pedir('dueno','POST',ruta+'/accion',{accion:'visto_bueno',version:2})).status).toBe(200);
    expect((await hoja(a.id,2,'pdf')).status).toBe(200);
    await pedir('dueno','POST',`/api/usuarios/${agente.id}/activo`,{activo:false});
    expect((await pedir(null,'POST','/api/v1/cotizaciones',nueva,{authorization:'Bearer token-de-prueba-123'})).status).toBe(403);
    migrar(db);
    expect(db.prepare("SELECT id FROM usuarios WHERE rol='agente'").all()).toHaveLength(1);
  });

  it('atiende conserva al creador aunque cambie su nombre y otra persona edite', async () => {
    const usuarios = (await pedir('equipo','GET','/api/usuarios')).json;
    for (const u of usuarios) {
      const esAgente = u.rol === 'agente';
      const crear = () => esAgente
        ? pedir(null,'POST','/api/v1/cotizaciones',nueva,{authorization:'Bearer token-de-prueba-123'})
        : pedir(u.rol,'POST','/api/cotizaciones',nueva);
      const a = (await crear()).json;
      expect((await pedir('dueno','PATCH',`/api/usuarios/${u.id}`,{nombre:u.nombre+' Nuevo'})).status).toBe(200);
      await pedir('dueno','PUT',`/api/cotizaciones/${a.id}`,{contenido:nueva.contenido,version:1});
      if (esAgente) await pedir('dueno','POST',`/api/cotizaciones/${a.id}/accion`,{accion:'visto_bueno',version:2});
      const html = await (await hoja(a.id,2)).text();
      expect(html).toContain(u.nombre); expect(html).not.toContain(u.nombre+' Nuevo');
      const c = (await pedir('equipo','GET',`/api/cotizaciones/${a.id}`)).json;
      expect(c.atiende).toBe(u.nombre); expect(c.creadoPor).toBe(u.id);
      const b = (await crear()).json;
      expect((await pedir('equipo','GET',`/api/cotizaciones/${b.id}`)).json.atiende).toBe(u.nombre+' Nuevo');
    }
    expect((await pedir('equipo','GET','/api/cotizaciones')).json).toHaveLength(6);
    expect((await pedir('equipo','POST','/api/cotizaciones',{...nueva,asignadoA:999})).status).toBe(400);
  });

  it('solo el dueño administra usuarios y restablecer contraseña cierra sesiones', async () => {
    const u = (await pedir('equipo','GET','/api/usuarios')).json.find((u:any) => u.rol === 'equipo');
    expect((await pedir('equipo','POST','/api/usuarios',{nombre:'X',email:'x@test.mx',password:'temporal123',rol:'dueno'})).status).toBe(403);
    for (const [metodo,ruta,body] of [
      ['PATCH',`/usuarios/${u.id}`,{nombre:'Otro'}],
      ['POST',`/usuarios/${u.id}/activo`,{activo:false}],
      ['POST',`/usuarios/${u.id}/password`,{password:'temporal123'}],
    ] as const) expect((await pedir('equipo',metodo,'/api'+ruta,body)).status).toBe(403);
    expect((await pedir('dueno','POST',`/api/usuarios/${u.id}/password`,{password:'temporal123'})).status).toBe(200);
    expect((await pedir('equipo','GET','/api/yo')).status).toBe(401);
    expect((await pedir(null,'POST','/api/entrar',{email:u.email,password:'secreta123'})).status).toBe(401);
    cookies.equipo = (await pedir(null,'POST','/api/entrar',{email:u.email,password:'temporal123'})).cookie!;
    expect((await pedir('equipo','POST','/api/yo/password',{password:'personal123'})).status).toBe(200);
    expect((await pedir('equipo','GET','/api/yo')).status).toBe(401);
    expect((await pedir(null,'POST','/api/entrar',{email:u.email,password:'personal123'})).status).toBe(200);
  });

  it('migra usuarios antiguos sin perder sesiones, referencias ni hojas; es idempotente', async () => {
    const a = (await pedir('equipo','POST','/api/cotizaciones',nueva)).json;
    const anterior = await (await hoja(a.id,1)).text();
    db.exec(`PRAGMA foreign_keys=OFF;
      DROP TABLE usuario_empresas;
      DROP TRIGGER usuario_accesos;
      DELETE FROM usuarios WHERE rol='agente';
      CREATE TABLE usuarios_viejos (
        id INTEGER PRIMARY KEY,nombre TEXT NOT NULL,email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        rol TEXT NOT NULL CHECK(rol IN ('dueno','equipo')),hash TEXT NOT NULL,
        activo INTEGER NOT NULL DEFAULT 1,creado TEXT NOT NULL DEFAULT (datetime('now')));
      INSERT INTO usuarios_viejos SELECT * FROM usuarios;
      DROP TABLE usuarios; ALTER TABLE usuarios_viejos RENAME TO usuarios;
      ALTER TABLE cotizaciones DROP COLUMN atiende;
      PRAGMA foreign_keys=ON;`);
    migrar(db); migrar(db);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect((await pedir('equipo','GET','/api/yo')).status).toBe(200);
    expect(await (await hoja(a.id,1)).text()).toBe(anterior);
    expect(db.prepare("SELECT id FROM usuarios WHERE rol='agente'").all()).toHaveLength(1);
    expect((await pedir('equipo','GET',`/api/cotizaciones/${a.id}`)).json.envio).toBe('lista');
  });
  it('mantiene folios independientes y no mezcla listas, métricas, fichas ni búsquedas', async () => {
    const a = (await pedir('equipo', 'POST', '/api/cotizaciones', { ...nueva, guardarCliente: true })).json;
    const b = (await pedir('equipo', 'POST', '/api/cotizaciones', { ...nueva, empresa: 'pre', guardarCliente: true, titulo: 'Uniformes únicos' })).json;
    const c = (await pedir('equipo', 'POST', '/api/cotizaciones', nueva)).json;
    expect([a.folio, b.folio, c.folio]).toEqual(['SLK-0001', '5995', 'SLK-0002']);
    const detalle = (await pedir('equipo', 'GET', `/api/cotizaciones/${b.id}?empresa=pre`)).json;
    expect((await pedir('equipo', 'GET', '/api/cotizaciones?empresa=silkka')).json.map((x: any) => x.id)).toEqual([c.id, a.id]);
    expect((await pedir('equipo', 'GET', '/api/clientes?empresa=silkka')).json.map((x: any) => x.id)).not.toContain(detalle.cliente.id);
    expect((await pedir('equipo', 'GET', '/api/resumen?empresa=pre')).json.mes.n).toBe(1);
    expect((await pedir('equipo', 'GET', `/api/cotizaciones/${b.id}?empresa=silkka`)).status).toBe(404);
    expect((await pedir('equipo', 'GET', `/api/clientes/${detalle.cliente.id}?empresa=silkka`)).status).toBe(404);
    const buscar = (await pedir('equipo', 'GET', '/api/buscar?empresa=silkka&q=uniformes')).json;
    expect(buscar.cotizaciones).toEqual([]);
    expect((await pedir('equipo', 'POST', '/api/cotizaciones', { ...nueva, clienteId: detalle.cliente.id })).status).toBe(403);
    migrar(db);
    expect((await pedir('equipo', 'POST', '/api/cotizaciones', { ...nueva, empresa: 'pre' })).json.folio).toBe('5996');
    expect((await pedir('equipo', 'GET', '/api/buscar?empresa=pre&q=5995')).json.cotizaciones.map((x: any) => x.folio)).toEqual(['5995']);
  });

  it('valida acceso en todas las rutas de registros, pagos, hojas y automatización', async () => {
    const b = (await pedir('equipo', 'POST', '/api/cotizaciones', { ...nueva, empresa: 'pre', guardarCliente: true })).json;
    const cl = (await pedir('equipo', 'GET', `/api/cotizaciones/${b.id}`)).json.cliente;
    const usuarios = (await pedir('dueno', 'GET', '/api/usuarios')).json;
    const equipo = usuarios.find((u: any) => u.rol === 'equipo');
    const agente = usuarios.find((u: any) => u.rol === 'agente');
    expect((await pedir('equipo', 'PUT', `/api/usuarios/${equipo.id}/empresas`, { empresas: ['silkka'] })).status).toBe(403);
    await pedir('dueno', 'PUT', `/api/usuarios/${equipo.id}/empresas`, { empresas: ['silkka'] });
    migrar(db);
    expect((await pedir('equipo', 'GET', '/api/empresas')).json.map((e: any) => e.clave)).toEqual(['silkka']);
    for (const [metodo, ruta, body] of [
      ['GET', '/api/cotizaciones?empresa=pre', undefined],
      ['POST', '/api/cotizaciones', { ...nueva, empresa: 'pre' }],
      ['GET', '/api/clientes?empresa=pre', undefined],
      ['POST', '/api/clientes?empresa=pre', nueva.cliente],
      ['GET', '/api/clientes/buscar-telefono?empresa=pre&tel=9981234567', undefined],
      ['GET', '/api/resumen?empresa=pre', undefined],
      ['GET', '/api/buscar?empresa=pre&q=Ana', undefined],
      ['GET', `/api/cotizaciones/${b.id}`, undefined],
      ['GET', `/api/cotizaciones/${b.id}.0`, undefined],
      ['PUT', `/api/cotizaciones/${b.id}`, { contenido: nueva.contenido, version: 1 }],
      ['POST', `/api/cotizaciones/${b.id}/accion`, { accion: 'enviar', version: 1 }],
      ['POST', `/api/cotizaciones/${b.id}/pagos`, pago],
      ['POST', `/api/cotizaciones/${b.id}/notas`, { texto: 'Nota' }],
      ['GET', `/api/cotizaciones/${b.id}/hoja?v=1`, undefined],
      ['GET', `/api/cotizaciones/${b.id}/pdf?v=1`, undefined],
      ['GET', `/api/clientes/${cl.id}`, undefined],
      ['PUT', `/api/clientes/${cl.id}`, nueva.cliente],
      ['POST', `/api/clientes/${cl.id}/guardar`, {}],
      ['PUT', `/api/clientes/${cl.id}/notas`, { notas: 'Nota' }],
    ] as const) expect((await pedir('equipo', metodo, ruta, body)).status, ruta).toBe(403);
    await pedir('dueno', 'PUT', `/api/usuarios/${agente.id}/empresas`, { empresas: ['silkka'] });
    expect((await pedir(null, 'POST', '/api/v1/cotizaciones', { ...nueva, empresa: 'pre' }, { authorization: 'Bearer token-de-prueba-123' })).status).toBe(403);
  });

  it('el agente reutiliza teléfono y referencia solo dentro de la empresa elegida', async () => {
    const slk = (await pedir('equipo', 'POST', '/api/clientes', nueva.cliente)).json;
    const pre = (await pedir('equipo', 'POST', '/api/clientes?empresa=pre', nueva.cliente)).json;
    const h = { authorization: 'Bearer token-de-prueba-123' };
    const entrada = { ...nueva, referenciaExterna: 'pedido-12' };
    const a = await pedir(null, 'POST', '/api/v1/cotizaciones', entrada, h);
    const b = await pedir(null, 'POST', '/api/v1/cotizaciones', { ...entrada, empresa: 'pre' }, h);
    const repetida = await pedir(null, 'POST', '/api/v1/cotizaciones', { ...entrada, empresa: 'pre' }, h);
    expect([a.status, b.status, repetida.status]).toEqual([201, 201, 200]);
    expect(repetida.json.id).toBe(b.json.id);
    expect((await pedir('equipo', 'GET', `/api/cotizaciones/${a.json.id}`)).json.cliente.id).toBe(slk.id);
    expect((await pedir('equipo', 'GET', `/api/cotizaciones/${b.json.id}`)).json.cliente.id).toBe(pre.id);
    expect(b.json.folio).toBe('5995');
  });

  it('exige título para público, conserva su contacto opcional y permite editar el título', async () => {
    const publico = { publicoGeneral: true, contenido: nueva.contenido };
    expect((await pedir('equipo', 'POST', '/api/cotizaciones', publico)).status).toBe(400);
    const a = (await pedir('equipo', 'POST', '/api/cotizaciones', { ...publico, titulo: 'Gorras evento', cliente: nueva.cliente })).json;
    const antes = (await pedir('equipo', 'GET', `/api/cotizaciones/${a.id}`)).json;
    expect(antes.cliente.nombre).toBe('Ana');
    expect(antes.cliente.telefono).toBe(nueva.cliente.telefono);
    expect((await pedir('equipo', 'PUT', `/api/cotizaciones/${a.id}`, { contenido: nueva.contenido, version: 1, titulo: '' })).status).toBe(400);
    expect((await pedir('equipo', 'PUT', `/api/cotizaciones/${a.id}`, { contenido: nueva.contenido, version: 1, titulo: 'Gorras Coco Bongo' })).status).toBe(200);
    const despues = (await pedir('equipo', 'GET', `/api/cotizaciones/${a.id}`)).json;
    expect(despues.titulo).toBe('Gorras Coco Bongo');
    expect(despues.cliente).toEqual(antes.cliente);
    expect(await (await hoja(a.id, 2)).text()).not.toContain('Gorras Coco Bongo');
  });

  it('busca por grupos sin acentos, con RFC y folios parciales, ocho resultados y ver todas', async () => {
    const cl = (await pedir('equipo', 'POST', '/api/clientes', { ...nueva.cliente, nombre: 'José Álvarez', empresaEvento: 'México', ...fiscal })).json;
    for (let i = 1; i <= 12; i++) await pedir('equipo', 'POST', '/api/cotizaciones', { clienteId: cl.id, titulo: `Promoción ${i}`, contenido: nueva.contenido });
    const buscar = async (q: string, todas = false) => (await pedir('equipo', 'GET', `/api/buscar?empresa=silkka&q=${encodeURIComponent(q)}${todas ? '&todas=1' : ''}`)).json;
    const porCliente = await buscar('JOSE ALV');
    expect(porCliente.clientes).toHaveLength(1);
    expect(porCliente.cotizaciones).toEqual([]);
    expect(porCliente.cotizacionesClientes).toHaveLength(8);
    expect(porCliente.totales.cotizacionesClientes).toBe(12);
    expect((await buscar('jose', true)).cotizacionesClientes).toHaveLength(12);
    expect((await buscar('promocion')).cotizaciones).toHaveLength(8);
    expect((await buscar(fiscal.rfc.toLowerCase())).cotizacionesClientes).toHaveLength(8);
    for (const q of ['12', '0012', 'slk-12']) expect((await buscar(q)).cotizaciones.map((x: any) => x.folio)).toContain('SLK-0012');
    expect((await pedir('equipo', 'GET', '/api/clientes?q=jose')).json).toHaveLength(1);
    expect((await pedir('equipo', 'GET', '/api/cotizaciones?q=promocion')).json).toHaveLength(12);
    expect((await buscar('%')).cotizaciones).toHaveLength(0);
  });

  it('solo el dueño edita empresas y la hoja congela datos, color y nombre de PRE', async () => {
    const empresas = (await pedir('dueno', 'GET', '/api/empresas')).json;
    const { id, clave, siguiente_folio, prefijo_folio, activa, ...datos } = empresas.find((e: any) => e.clave === 'pre');
    const entrada = { ...datos, banco: 'Banco PRE', tel: '5551234567', nombre: 'Uniformes PRE', color: '#1f2a6b' };
    expect((await pedir('equipo', 'PUT', '/api/empresas/pre', entrada)).status).toBe(403);
    expect((await pedir('dueno', 'PUT', '/api/empresas/pre', { ...entrada, siguiente_folio: 1 })).status).toBe(400);
    expect((await pedir('dueno', 'PUT', '/api/empresas/pre', entrada)).status).toBe(200);
    expect((await pedir('dueno', 'PUT', '/api/empresas/pre', { ...entrada, siguiente_folio: 6100 })).status).toBe(200);
    expect((await pedir('dueno', 'PUT', '/api/empresas/pre', { ...entrada, siguiente_folio: 6099 })).status).toBe(400);
    const a = (await pedir('equipo', 'POST', '/api/cotizaciones', { ...nueva, empresa: 'pre' })).json;
    expect(a.folio).toBe('6100');
    const html = await (await hoja(a.id, 1)).text();
    for (const texto of ['Uniformes PRE', 'Banco PRE', '5551234567', '--acc:#1f2a6b']) expect(html.includes(texto)).toBe(true);
    expect(html.includes('alt="SILKKA"')).toBe(false);
    await pedir('dueno', 'PUT', '/api/empresas/pre', { ...entrada, banco: 'Banco cambiado' });
    expect(await (await hoja(a.id, 1)).text()).toBe(html);
    const respuesta = await app.request('/api/empresas/pre/hoja', { headers: { cookie: cookies.dueno } });
    expect((await respuesta.text()).includes('Banco cambiado')).toBe(true);
  });

  it('aplica entrega y anticipo de PRE solo a cotizaciones nuevas sin valores explícitos', async () => {
    const { entrega, anticipoPct, ...sinDefectos } = contenido();
    const nuevaPre = { ...nueva, empresa: 'pre', contenido: sinDefectos };
    const a = (await pedir('equipo', 'POST', '/api/cotizaciones', nuevaPre)).json;
    const detalle = (await pedir('equipo', 'GET', `/api/cotizaciones/${a.id}?empresa=pre`)).json;
    expect(detalle.contenido.entrega).toBe('30 días hábiles');
    expect(detalle.contenido.anticipoPct).toBe(50);
    const b = (await pedir('equipo', 'POST', '/api/cotizaciones', { ...nuevaPre, contenido: { ...sinDefectos, entrega: 'Una semana', anticipoPct: 0 } })).json;
    const explicita = (await pedir('equipo', 'GET', `/api/cotizaciones/${b.id}?empresa=pre`)).json;
    expect(explicita.contenido.entrega).toBe('Una semana');
    expect(explicita.contenido.anticipoPct).toBe(0);
  });

  it('sin sesión no se ve nada', async () => {
    expect((await pedir(null, 'GET', '/api/cotizaciones')).status).toBe(401);
  });
});

describe('migración de la base anterior a NEXUZ', () => {
  it('guarda logos en el directorio de la BD y congela la imagen en la versión', () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'nexuz-logo-'));
    const db = abrirDB(join(carpeta, 'crm.db'));
    try {
      const e = empresa(db, 'pre');
      const { id, clave, siguiente_folio, prefijo_folio, activa, ...datos } = e;
      const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
      const logo = 'data:image/png;base64,' + png;
      editarEmpresa(db, 'pre', { ...datos, logo });
      const guardada = empresa(db, 'pre');
      expect(guardada.logo).toMatch(/^logo-pre-.*\.png$/);
      expect(readFileSync(join(carpeta, guardada.logo)).toString('base64')).toBe(png);
      const uid = crearUsuario(db, { nombre: 'Dueño', email: 'logo@ejemplo.mx', password: 'secreta123', rol: 'dueno' });
      const c = crearCotizacion(db, { empresa: 'pre', titulo: 'Logo', cliente: { nombre: 'Cliente' }, contenido: contenido() }, { id: uid, nombre: 'Dueño', email: 'logo@ejemplo.mx', rol: 'dueno' });
      const congelada = db.prepare('SELECT hoja FROM versiones WHERE cotizacion_id=?').get(c.id) as { hoja: string };
      // El logo se guarda una sola vez y la versión solo lo señala.
      expect(JSON.parse(congelada.hoja).cfg.logo).toMatch(/^img:[0-9a-f]{64}$/);
      crearCotizacion(db, { empresa: 'pre', titulo: 'Logo 2', cliente: { nombre: 'Cliente' }, contenido: contenido() }, { id: uid, nombre: 'Dueño', email: 'logo@ejemplo.mx', rol: 'dueno' });
      expect(db.prepare('SELECT COUNT(*) AS n FROM imagenes').get()).toEqual({ n: 1 });
      editarEmpresa(db, 'pre', { ...datos, logo: '' });
      expect(db.prepare('SELECT hoja FROM versiones WHERE cotizacion_id=?').get(c.id)).toEqual(congelada);
      // Aunque la empresa ya no tenga logo, la hoja vieja sale con el que tenía.
      expect(hojaDeVersion(db, c.id, 1).cfg.logo).toBe(logo);
      // Hojas antiguas con la imagen dentro se convierten al arrancar.
      db.prepare('UPDATE versiones SET hoja=? WHERE cotizacion_id=?').run(JSON.stringify({ cfg: { logo }, atiende: 'x' }), c.id);
      migrar(db);
      expect(JSON.parse((db.prepare('SELECT hoja FROM versiones WHERE cotizacion_id=?').get(c.id) as { hoja: string }).hoja).cfg.logo).toMatch(/^img:/);
      expect(hojaDeVersion(db, c.id, 1).cfg.logo).toBe(logo);
      expect(() => editarEmpresa(db, 'pre', { ...datos, logo: 'data:image/png;base64,' + Buffer.alloc(1024 * 1024 + 1).toString('base64') })).toThrow();
      expect(() => editarEmpresa(db, 'pre', { ...datos, logo: 'data:image/svg+xml;base64,PHN2Zz4=' })).toThrow();
      expect(() => editarEmpresa(db, 'pre', { ...datos, logo: '../../archivo.png' })).toThrow();
    } finally {
      db.close();
      rmSync(carpeta, { recursive: true, force: true });
    }
  });
  it('conserva datos, hojas, pagos, eventos, sesiones y consecutivo; correrla dos veces no cambia permisos ni configuración', async () => {
    const anterior = new DatabaseSync(':memory:');
    anterior.exec(readFileSync(new URL('./fixtures/crm-anterior.sql', import.meta.url), 'utf8'));
    anterior.exec(`PRAGMA foreign_keys=ON;
      INSERT INTO usuarios(id,nombre,email,rol,hash) VALUES(7,'Dueño histórico','historico@ejemplo.mx','dueno','hash-conservado');
      INSERT INTO sesiones VALUES('sesion-historica',7,'2099-01-01');
      INSERT INTO folios VALUES(1,92);
      INSERT INTO clientes(id,nombre,empresa_evento,telefono,guardado,notas) VALUES(21,'María López','Pedido histórico','9981234567',1,'Nota original');
      INSERT INTO clientes(id,nombre,guardado) VALUES(22,'Cliente sin cotizaciones',0);`);
    const cliente = clienteSchema.parse({ nombre: 'María López', telefono: '9981234567' });
    const hojaGuardada = JSON.stringify({ cfg: { ...config(), ban: 'Banco histórico' }, atiende: 'Nombre histórico' });
    anterior.prepare(`INSERT INTO cotizaciones(id,folio,cliente_id,titulo,estado,envio,contenido,total,piezas,creado_por,atiende,cliente_datos,version_aprobada,version_enviada,referencia_externa)
      VALUES(31,'SLK-0087',21,'Pedido conservado','aprobada','enviada',?,812000,20,7,'Nombre histórico',?,1,1,'pedido-anterior')`)
      .run(JSON.stringify(contenido()), JSON.stringify(cliente));
    anterior.prepare('INSERT INTO versiones(cotizacion_id,version,cliente_datos,contenido,total,usuario_id,atiende,hoja) VALUES(31,1,?,?,812000,7,?,?)')
      .run(JSON.stringify(cliente), JSON.stringify(contenido()), 'Nombre histórico', hojaGuardada);
    anterior.exec(`INSERT INTO pagos(id,cotizacion_id,monto,tipo,metodo,fecha,nota,usuario_id)
      VALUES(41,31,406000,'anticipo','transferencia','2026-01-02','Pago real conservado',7);
      INSERT INTO eventos(id,cotizacion_id,tipo,mensaje,usuario_id) VALUES(51,31,'pago','Mensaje original',7);`);
    const tablas = ['clientes', 'cotizaciones', 'versiones', 'pagos', 'eventos', 'sesiones'];
    const antes = Object.fromEntries(tablas.map(t => [t, anterior.prepare(`SELECT * FROM ${t}`).all()]));
    vi.stubEnv('SILKKA_BANCO', 'Banco inicial');
    vi.stubEnv('SILKKA_TEL', '5559998888');
    try {
      migrar(anterior);
      for (const tabla of tablas) {
        const despues = anterior.prepare(`SELECT * FROM ${tabla}`).all();
        expect(despues).toHaveLength(antes[tabla]!.length);
        antes[tabla]!.forEach((fila, i) => expect(despues[i]).toMatchObject(fila));
      }
      expect(anterior.prepare('SELECT empresa_id FROM clientes').all()).toEqual([{ empresa_id: 1 }, { empresa_id: 1 }]);
      expect(anterior.prepare('SELECT empresa_id FROM cotizaciones').all()).toEqual([{ empresa_id: 1 }]);
      for (const tabla of ['pagos', 'eventos', 'versiones']) {
        expect(anterior.prepare(`SELECT e.clave FROM ${tabla} h JOIN cotizaciones c ON c.id=h.cotizacion_id JOIN empresas e ON e.id=c.empresa_id`).all()).toEqual([{ clave: 'silkka' }]);
      }
      expect(anterior.prepare("SELECT banco,tel,siguiente_folio FROM empresas WHERE clave='silkka'").get()).toEqual({ banco: 'Banco inicial', tel: '5559998888', siguiente_folio: 93 });
      expect(anterior.prepare('SELECT hoja FROM versiones').get()).toEqual({ hoja: hojaGuardada });
      for (const tabla of ['clientes', 'cotizaciones']) expect(anterior.prepare(`PRAGMA table_info(${tabla})`).all().find(c => c.name === 'empresa_id')?.notnull).toBe(1);
      anterior.exec("UPDATE empresas SET banco='Banco editado' WHERE clave='silkka'; DELETE FROM usuario_empresas WHERE usuario_id=7 AND empresa_id=2;");
      migrar(anterior);
      expect(anterior.prepare("SELECT banco FROM empresas WHERE clave='silkka'").get()).toEqual({ banco: 'Banco editado' });
      expect(anterior.prepare('SELECT empresa_id FROM usuario_empresas WHERE usuario_id=7').all()).toEqual([{ empresa_id: 1 }]);
      expect(anterior.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
      const usuario = { id: 7, nombre: 'Dueño histórico', email: 'historico@ejemplo.mx', rol: 'dueno' as const };
      const siguiente = crearCotizacion(anterior, { titulo: 'Nueva', cliente, contenido: contenido() }, usuario);
      expect(siguiente.folio).toBe('SLK-0093');
      migrar(anterior);
      expect(crearCotizacion(anterior, { titulo: 'Otra', cliente, contenido: contenido() }, usuario).folio).toBe('SLK-0094');
      expect(crearCotizacion(anterior, { titulo: '', cliente, contenido: contenido(), referenciaExterna: 'pedido-anterior', origen: 'whatsapp' }, null)).toMatchObject({ id: 31, folio: 'SLK-0087', duplicada: true });
    } finally {
      vi.unstubAllEnvs();
      anterior.close();
    }
  });
});

describe('búsqueda por folio', () => {
  it('muestra primero el folio exacto', async () => {
    const { rangoFolio, coincideFolio } = await import('../src/shared/busqueda.ts');
    const folios = ['SLK-0013', 'SLK-0003', 'SLK-0030'].filter(f => coincideFolio(f, 'slk-3'));
    folios.sort((a, b) => rangoFolio(a, 'slk-3') - rangoFolio(b, 'slk-3'));
    expect(folios[0]).toBe('SLK-0003');
    expect(rangoFolio('PRE-0003', 'slk-3')).toBe(2);
    const pre = ['15994', '5994', '5995'].filter(f => coincideFolio(f, '5994'));
    pre.sort((x, y) => rangoFolio(x, '5994') - rangoFolio(y, '5994'));
    expect(pre).toEqual(['5994', '15994']);
    expect(coincideFolio('5994', '599')).toBe(true);
    expect(coincideFolio('5994', 'slk-5994')).toBe(false);
  });
});

describe('folios numéricos de Uniformes PRE', () => {
  it('pasa PRE a folios sin prefijo que siguen su consecutivo, conserva los anteriores y actualiza sus términos', async () => {
    const { TERMINOS_PRE, TERMINOS_PRE_ANTERIOR } = await import('../src/server/pre.ts');
    const { siguienteFolio } = await import('../src/server/db.ts');
    const db = abrirDB(':memory:');
    try {
      db.prepare("UPDATE empresas SET prefijo_folio='PRE', siguiente_folio=3, terminos=?, dir='Lote 19, Calle Onix, SM 531' WHERE clave='pre'").run(TERMINOS_PRE_ANTERIOR);
      migrar(db); migrar(db);
      expect(db.prepare("SELECT prefijo_folio, siguiente_folio, terminos, dir FROM empresas WHERE clave='pre'").get())
        .toEqual({ prefijo_folio: '', siguiente_folio: 5995, terminos: TERMINOS_PRE, dir: 'LOTE 19 CALLE ONIX SMZA 531' });
      const pre = empresa(db, 'pre').id;
      expect([siguienteFolio(db, pre), siguienteFolio(db, pre), siguienteFolio(db, 1)]).toEqual(['5995', '5996', 'SLK-0001']);
      db.prepare("UPDATE empresas SET terminos='Mis términos', siguiente_folio=7000 WHERE clave='pre'").run();
      migrar(db);
      expect(db.prepare("SELECT terminos, siguiente_folio FROM empresas WHERE clave='pre'").get()).toEqual({ terminos: 'Mis términos', siguiente_folio: 7000 });
    } finally { db.close(); }
  });
});


describe('plantillas de hoja', () => {
  const datos = () => ({ folio: 'PRE-0001', fecha: '2026-12-03T15:00:00Z', atiende: 'Ana',
    cliente: clienteSchema.parse({ nombre: 'Público en general' }), contenido: contenido(), borrador: true });

  it('PRE incluye logo incrustado, vendedor, información comercial, tallas y totales', () => {
    const db = abrirDB(':memory:');
    try {
      const cfg = configEmpresa(db, empresa(db, 'pre').id);
      const d = datos();
      d.contenido = contenido({ productos: [{ ...contenido().productos[0]!, sku: 'CAM-1', descripcion: 'Tela fresca', tallas: { M: 10, G: 10 } }], cargos: [{ id: 'c', nombre: 'Ponchado', monto: 10000 }], descuentoPct: 5, notasCliente: 'Confirmar boceto' });
      const html = hojaHTML(d, cfg);
      expect(html).toContain('data-plantilla="pre"');
      expect(html).toContain('data:image/png;base64,' + readFileSync(new URL('../assets/logo-pre.png', import.meta.url)).toString('base64'));
      for (const texto of ['Vendedor', 'PUBLICO GENERAL', '998 937 0850', 'comercializacion@uniformespre.com', 'LOTE 19 CALLE ONIX SMZA 531', 'Confecciones y Uniformes Pre S de RL de CV', 'BANCA AFIRME SA DE CV', '11581018004', '062691115810180041', 'Transferencia bancaria', '15 días hábiles', '30 DÍAS HÁBILES', 'GARANTÍA:', 'CAM-1', 'Tela fresca', 'Tallas: M: 10 · G: 10', 'Sublimado', 'Ponchado', 'Confirmar boceto', 'Descuento (5%)', '+IVA <span class="iva">(16%)</span>', 'MXN', 'Datos Bancarios:', 'Clabe Interbancaria', 'BORRADOR · NO ENVIAR', 'Gracias por hacer negocios con nosotros']) expect(html).toContain(texto);
      expect(html).toContain('<p>- Orden de Compra');
      expect(html).toContain('<span>PRE-0001</span>');
      const conTitulo = hojaHTML({ ...d, titulo: 'COTIZACIÓN SERVILLETAS', cliente: clienteSchema.parse({ nombre: 'Jesus Notarion', empresaEvento: 'Palace Company' }) }, cfg);
      expect(conTitulo).toContain('<div class="banda">COTIZACIÓN SERVILLETAS</div>');
      expect(conTitulo).toContain('<p class="d1">Jesus Notarion</p><p class="d2">Palace Company</p>');
      expect(html).not.toContain('alt="SILKKA"');
      expect(hojaHTML({ ...d, borrador: false }, cfg)).not.toContain('BORRADOR · NO ENVIAR');
      expect(hojaHTML(d, { ...cfg, plantilla_hoja: 'generica' })).toContain('data-plantilla="generica"');
    } finally { db.close(); }
  });

  it('escapa términos y subviñetas y elimina emojis en todas las plantillas', () => {
    for (const plantilla_hoja of ['pre', 'silkka', 'generica'] as const) {
      const html = hojaHTML(datos(), { ...config(), plantilla_hoja, terminos: '<script>alert("x")</script> 😀\n- <img src=x onerror=alert(1)> 🧵' });
      expect(html).toContain('&lt;script&gt;');
      expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<img src=x');
      expect(html).not.toMatch(/[😀🧵]/u);
    }
  });

  it('conserva exactamente la salida de SILKKA anterior al cambio', () => {
    const cfg = { ...config(), tel: '998', ban: 'Banco', tit: 'Titular', cta: '123', clabe: '456', acc: '#00a3ff', mail: '', web: 'silkka.com.mx', dir: '', fb: 'facebook.com/SilkkaPublicidad', ig: '@silkkapublicidadd', tt: '', tar: '', met: 'Transferencia, depósito o efectivo', vig: 15 };
    const d = { ...datos(), folio: 'SLK-0001', cliente: clienteSchema.parse({ nombre: 'Cliente' }), contenido: contenidoSchema.parse({ productos: [{ id: 'p', nombre: 'Jersey', descripcion: 'Tela', tecnicas: ['Bordado'], cantidad: 20, precioUnitario: 35000 }], cargos: [{ id: 'c', nombre: 'Envío', monto: 10000 }], descuentoPct: 5 }) };
    // SHA-256 de la salida obtenida con hoja.ts original, antes de modificarlo.
    expect(createHash('sha256').update(hojaHTML(d, cfg)).digest('hex')).toBe('d94a028abcfa60e94c13629d89263f9e29457e51d08b5ab7a52a639e17e36e57');
    const { plantilla_hoja, razon_social, etiqueta_atiende, ...historica } = cfg;
    expect(hojaHTML(d, historica as ReturnType<typeof config>)).toBe(hojaHTML(d, cfg));
  });

  it('migra sin sobrescribir datos existentes y conserva las ediciones al reiniciar', () => {
    const db = abrirDB(':memory:');
    try {
      // Recrea la tabla de empresas con las columnas anteriores a esta migración.
      for (const campo of ['razon_social', 'terminos', 'etiqueta_atiende', 'entrega_defecto', 'plantilla_hoja']) db.exec(`ALTER TABLE empresas DROP COLUMN ${campo}`);
      db.exec("UPDATE empresas SET tel='Personalizado', banco='', logo='', color='#123456' WHERE clave='pre'");
      migrar(db);
      const pre = empresa(db, 'pre');
      expect(pre.tel).toBe('Personalizado');
      expect(pre.color).toBe('#123456');
      expect(pre.banco).toBe('BANCA AFIRME SA DE CV');
      expect(pre.plantilla_hoja).toBe('pre');
      expect(empresa(db, 'silkka').terminos).toBe(config().terminos);
      db.exec("UPDATE empresas SET terminos='', logo='', entrega_defecto='20 días' WHERE clave='pre'");
      const antes = empresa(db, 'pre');
      migrar(db); migrar(db);
      expect(empresa(db, 'pre')).toEqual(antes);
    } finally { db.close(); }
  });
});
