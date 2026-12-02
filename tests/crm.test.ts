import { describe, expect, it, beforeEach } from 'vitest';
import { calcularTotales, aCentavos } from '../src/shared/calculo.ts';
import { abrirDB, type DB } from '../src/server/db.ts';
import { crearApp } from '../src/server/app.ts';
import type { Contenido } from '../src/shared/tipos.ts';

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
  it('convierte pesos a centavos', () => {
    expect(aCentavos('230')).toBe(23000);
    expect(aCentavos('$1,230.505')).toBe(123051);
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

  it('el equipo no puede aprobar; el dueño sí', async () => {
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    expect((await pedir('equipo', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'aprobar', version: 1 })).status).toBe(403);
    expect((await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'aprobar', version: 1 })).status).toBe(200);
    expect((await pedir('equipo', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'enviar', version: 1 })).status).toBe(200);
  });

  it('no se puede enviar sin aprobación, y editar obliga a aprobar de nuevo', async () => {
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    expect((await pedir('equipo', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'enviar', version: 1 })).status).toBe(409);
    await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'aprobar', version: 1 });
 await pedir('equipo', 'PUT', `/api/cotizaciones/${json.id}`, { ...nueva, version: 1 });
    const q = (await pedir('equipo', 'GET', `/api/cotizaciones/${json.id}`)).json;
    expect(q.estado).toBe('borrador');
    expect(q.version).toBe(2);
    expect((await pedir('equipo', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'enviar', version: 2 })).status).toBe(409);
  });

  it('no aprueba una versión vieja', async () => {
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    await pedir('equipo', 'PUT', `/api/cotizaciones/${json.id}`, { ...nueva, version: 1 });
    const r = await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'aprobar', version: 1 });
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
    expect((await pedir('equipo', 'PUT', `/api/cotizaciones/${json.id}`, { ...nueva, version: 1 })).status).toBe(200);
    expect((await pedir('dueno', 'PUT', `/api/cotizaciones/${json.id}`, { ...nueva, version: 1 })).status).toBe(409);
  });

  it('reabrir invalida aprobaciones de pestañas viejas', async () => {
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'rechazar', version: 1 });
    await pedir('equipo', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'reabrir', version: 1 });
    expect((await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'aprobar', version: 1 })).status).toBe(409);
    expect((await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'aprobar', version: 2 })).status).toBe(200);
  });

  it('la hoja lleva marca de borrador hasta que se aprueba, y no sirve con versión vieja', async () => {
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    const hoja = async (v: number) => app.request(`/api/cotizaciones/${json.id}/hoja?v=${v}`, { headers: { cookie: cookies.equipo } });
    expect(await (await hoja(1)).text()).toContain('BORRADOR');
    await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'aprobar', version: 1 });
    expect(await (await hoja(1)).text()).not.toContain('BORRADOR');
    await pedir('equipo', 'PUT', `/api/cotizaciones/${json.id}`, { ...nueva, version: 1 });
    expect((await hoja(1)).status).toBe(409);
  });

  it('los datos del cliente de una cotización no cambian si otra cotización los actualiza', async () => {
    const a = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    await pedir('equipo', 'POST', '/api/cotizaciones', { ...nueva, cliente: { ...nueva.cliente, empresaEvento: 'Otro evento' } });
    expect((await pedir('equipo', 'GET', `/api/cotizaciones/${a.json.id}`)).json.cliente.empresaEvento).toBe('Liga Cancún');
  });

  it('bloquea solicitudes de otro sitio y usuarios desactivados', async () => {
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    const ataque = await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'aprobar', version: 1 }, { origin: 'https://malo.com', host: 'localhost' });
    expect(ataque.status).toBe(403);
    const equipoId = (await pedir('dueno', 'GET', '/api/usuarios')).json.find((u: any) => u.rol === 'equipo').id;
    await pedir('dueno', 'POST', `/api/usuarios/${equipoId}/activo`, { activo: false });
    expect((await pedir('equipo', 'GET', '/api/cotizaciones')).status).toBe(401);
  });

  it('la automatización exige el esquema Bearer', async () => {
    const r = await pedir(null, 'POST', '/api/v1/cotizaciones', nueva, { authorization: 'token-de-prueba-123' });
    expect(r.status).toBe(401);
  });

  it('sin sesión no se ve nada', async () => {
    expect((await pedir(null, 'GET', '/api/cotizaciones')).status).toBe(401);
  });
});
