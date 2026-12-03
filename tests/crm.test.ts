import { describe, expect, it, beforeEach } from 'vitest';
import { calcularTotales, aCentavos } from '../src/shared/calculo.ts';
import { abrirDB, migrar, type DB } from '../src/server/db.ts';
import { reiniciarLimites } from '../src/server/auth.ts';
import { contenidoSchema } from '../src/shared/tipos.ts';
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

  const hoja = (id: number, v: number, tipo = 'hoja') => app.request(`/api/cotizaciones/${id}/${tipo}?v=${v}`, { headers: { cookie: cookies.equipo } });

  it('la hoja lleva marca de borrador hasta que se aprueba, y no sirve con versión vieja', async () => {
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    expect(await (await hoja(json.id, 1)).text()).toContain('BORRADOR');
    await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'aprobar', version: 1 });
    expect(await (await hoja(json.id, 1)).text()).not.toContain('BORRADOR');
    await pedir('equipo', 'PUT', `/api/cotizaciones/${json.id}`, { ...nueva, version: 1 });
    expect((await hoja(json.id, 1)).status).toBe(409);
  });

  it('el servidor no entrega PDF de una versión sin aprobar', async () => {
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    expect((await hoja(json.id, 1, 'pdf')).status).toBe(403);
  });

  it('una versión aprobada conserva el banco con el que se aprobó', async () => {
    process.env.SILKKA_BANCO = 'Banco Uno';
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    await pedir('dueno', 'POST', `/api/cotizaciones/${json.id}/accion`, { accion: 'aprobar', version: 1 });
    process.env.SILKKA_BANCO = 'Banco Dos';
    const html = await (await hoja(json.id, 1)).text();
    delete process.env.SILKKA_BANCO;
    expect(html).toContain('Banco Uno');
    expect(html).not.toContain('Banco Dos');
  });

  it('si el cliente acepta la versión enviada mientras se prepara otra, se registra sobre la enviada', async () => {
    const { json } = await pedir('equipo', 'POST', '/api/cotizaciones', nueva);
    const accion = (quien: string, accion: string, version: number) => pedir(quien, 'POST', `/api/cotizaciones/${json.id}/accion`, { accion, version });
    await accion('dueno', 'aprobar', 1);
    await accion('equipo', 'enviar', 1);
    const cambio = { ...nueva, contenido: contenido({ descuentoPct: 10 }), version: 1 };
    await pedir('equipo', 'PUT', `/api/cotizaciones/${json.id}`, cambio);
    let q = (await pedir('equipo', 'GET', `/api/cotizaciones/${json.id}`)).json;
    expect(q.estado).toBe('borrador');
    expect(q.clienteTieneOtraVersion).toEqual({ version: 1, total: 812000 });
    // El cliente todavía puede descargar (y el equipo reenviar) la versión que recibió
    expect((await hoja(json.id, 1, 'pdf')).status).not.toBe(409);
    expect((await hoja(json.id, 2, 'pdf')).status).toBe(403);
    expect((await accion('equipo', 'ganada', 2)).status).toBe(200);
    q = (await pedir('equipo', 'GET', `/api/cotizaciones/${json.id}`)).json;
    expect(q.estado).toBe('ganada');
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
