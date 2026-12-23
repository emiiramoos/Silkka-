import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { abrirDB, type DB } from '../src/server/db.ts';
import { crearApp } from '../src/server/app.ts';
import { reiniciarLimites } from '../src/server/auth.ts';
import { limpiarTelefono, limpiarCorreos, mayusculaInicial, mapearColumnas, limpiarFila, agruparDuplicados, sugerirDecision } from '../src/shared/importar.ts';

describe('limpieza de datos', () => {
  it('deja los teléfonos en formato de WhatsApp México', () => {
    expect(limpiarTelefono('998 555 0101').numero).toBe('+529985550101');
    expect(limpiarTelefono('(+52)9845550102').numero).toBe('+529845550102');
    expect(limpiarTelefono('0447715550103').numero).toBe('+527715550103');
    expect(limpiarTelefono('019845550104').numero).toBe('+529845550104');
    expect(limpiarTelefono('984 555 01 05 - Ext 1234')).toMatchObject({ numero: '+529845550105', extension: '1234' });
    expect(limpiarTelefono('5550106')).toMatchObject({ numero: '', problema: expect.stringContaining('sin lada') });
    expect(limpiarTelefono('99855501070').problema).toContain('11 dígitos');
    expect(limpiarTelefono('Fulana de Tal').esTexto).toBe(true);
  });
  it('separa varios correos, los pasa a minúsculas y avisa los mal escritos', () => {
    expect(limpiarCorreos('Ventas@Ejemplo.com; compras@ejemplo.com').validos).toEqual(['ventas@ejemplo.com', 'compras@ejemplo.com']);
    expect(limpiarCorreos('fulano@gmail.com.').validos).toEqual(['fulano@gmail.com']);
    expect(limpiarCorreos('rh.ejemplo.com.mx').problemas[0]).toContain('mal escrito');
    expect(limpiarCorreos('compras@hote').problemas[0]).toContain('cortado');
    expect(limpiarCorreos('https//sitio.com/x').problemas[0]).toContain('página web');
  });
  it('pone mayúscula inicial respetando siglas y razón social', () => {
    expect(mayusculaInicial('  PLAYA OPERADORA DE HOTELES SA DE CV ')).toBe('Playa Operadora de Hoteles SA de CV');
    expect(mayusculaInicial('SERVICIOS DEL SURESTE S DE RL DE CV')).toBe('Servicios del Sureste S de RL de CV');
    expect(mayusculaInicial('MX INVERSIONES')).toBe('MX Inversiones');
    expect(mayusculaInicial('HOTELES DEL MAR (sucursal centro)')).toBe('Hoteles del Mar (Sucursal Centro)');
  });
  it('no tira ninguna columna: lo que no tiene campo va a notas', () => {
    const enc = ['Clave', 'Nombre', 'Contacto 1', 'Teléfono 1', 'E-mail', 'Zona', 'Estatus', 'Moneda'];
    const d = mapearColumnas(enc);
    expect(d).toEqual(['clave', 'nombre', 'contacto', 'telefono', 'correo', 'nota', 'estatus', 'moneda']);
    const c = limpiarFila(enc, d, { fila: 2, valores: ['C1', 'HOTEL SOL', 'ana pérez', '998 111 2233', 'uniformespre@gmail.com', 'Norte', 'Baja', 'Dolar americano'] },
      { dominios: ['uniformespre.com'], locales: ['uniformespre'] });
    expect(c.nombre).toBe('Hotel Sol');
    expect(c.correo).toBe('');
    expect(c.notas).toEqual(expect.arrayContaining(['Contacto: Ana Pérez', 'Zona: Norte', 'Estatus en el sistema anterior: Baja', 'Moneda: Dolar americano']));
    expect(c.notas.some(n => n.includes('uniformespre@gmail.com'))).toBe(true);
    expect(c.revisar).toEqual(['Cliente con estatus "Baja" en el sistema anterior']);
  });
  it('agrupa duplicados por RFC o nombre y separa sucursales con clave y correo distintos', () => {
    const enc = ['Clave', 'Nombre', 'RFC', 'E-mail'];
    const d = mapearColumnas(enc);
    const cs = [
      ['RAD', 'RADIO EJEMPLO S A DE C V', 'REJ130709AB8', 'admon@gmail.com'],
      ['REJ', 'RADIO EJEMPLO SA DE CV', 'REJ130709AB8', 'admon@gamil.com'],
      ['NORTE', 'SERVICIOS DE PRUEBA', 'SPR040112CD6', 'rh@norte.example'],
      ['SUR', 'SERVICIOS DE PRUEBA SA DE CV', 'SPR040112CD6', 'compras@sur.example'],
    ].map((v, i) => limpiarFila(enc, d, { fila: i + 2, valores: v }));
    const g = agruparDuplicados(cs);
    expect(g.map(x => x.miembros)).toEqual([[0, 1], [2, 3]]);
    expect(sugerirDecision(cs, g[0]!).juntar).toEqual([1]);
    expect(sugerirDecision(cs, g[1]!).juntar).toEqual([]);
  });
});

describe('importación de clientes', () => {
  let db: DB;
  let app: ReturnType<typeof crearApp>;
  let carpeta: string;
  const cookies: Record<string, string> = {};
  const pedir = async (quien: string | null, metodo: string, ruta: string, body?: unknown) => {
    const r = await app.request(ruta, {
      method: metodo,
      headers: { 'content-type': 'application/json', 'x-empresa': 'pre', ...(quien ? { cookie: cookies[quien] } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const sc = r.headers.get('set-cookie');
    return { status: r.status, json: (await r.clone().json().catch(() => null)) as any, cookie: sc?.split(';')[0], r };
  };
  const encabezados = ['Clave', 'Nombre', 'Contacto 1', 'RFC', 'Teléfono 1', 'E-mail', 'Estatus', 'Vendedor'];
  const filas = [
    ['A1', 'HOTEL ARENA SA DE CV', 'LUIS KU', 'HAR010101AB1', '998 100 2000', 'compras@arena.mx', 'Activo', 'JUANITA'],
    ['A2', 'HOTEL ARENA', '', 'HAR010101AB1', '', 'compras@arena.mx', 'Activo', ''],
    ['', 'JUAN PEREZ', '', '', '', '', 'Activo', ''],
    ['B1', 'MARINA AZUL', '', '', '01 998 300 4000', 'MARINA@AZUL.MX', 'Activo', ''],
    ['', '', '', '', '', '', '', ''],
  ].map((valores, i) => ({ fila: i + 2, valores }));
  const entrada = (o: object = {}) => ({ archivo: 'Clientes.xlsx', encabezados, filas, ...o });

  beforeEach(async () => {
    reiniciarLimites();
    process.env.CLAVE_INSTALACION = 'clave-instalacion';
    carpeta = mkdtempSync(join(tmpdir(), 'nexuz-resp-'));
    process.env.RESPALDOS_DIR = carpeta;
    db = abrirDB(':memory:');
    app = crearApp(db);
    cookies.dueno = (await pedir(null, 'POST', '/api/configurar', { nombre: 'Dueño', email: 'dueno@pre.mx', password: 'secreta123', clave: 'clave-instalacion' })).cookie!;
    await pedir('dueno', 'POST', '/api/usuarios', { nombre: 'Caro', email: 'caro@pre.mx', password: 'secreta123', rol: 'equipo' });
    cookies.equipo = (await pedir(null, 'POST', '/api/entrar', { email: 'caro@pre.mx', password: 'secreta123' })).cookie!;
    // Un cliente que ya estaba (tiene correo vacío y notas propias que no se deben tocar)
    await pedir('dueno', 'POST', '/api/clientes', { nombre: 'Marina Azul', telefono: '', correo: '' });
  });
  afterEach(() => { rmSync(carpeta, { recursive: true, force: true }); delete process.env.RESPALDOS_DIR; });

  const clientesPre = () => db.prepare('SELECT * FROM clientes WHERE empresa_id=(SELECT id FROM empresas WHERE clave=?) ORDER BY id').all('pre') as any[];

  it('la vista previa no guarda nada y cuenta nuevos, existentes y duplicados', async () => {
    const { status, json } = await pedir('dueno', 'POST', '/api/importar/vista-previa', entrada());
    expect(status).toBe(200);
    expect(json.conteos).toMatchObject({ filas: 4, vacias: 1, juntados: 1, nuevos: 2, existentes: 1, completables: 1, errores: 0 });
    expect(json.grupos[0].miembros.map((m: any) => m.fila)).toEqual([2, 3]);
    expect(clientesPre()).toHaveLength(1);
  });

  it('solo el dueño puede importar y descargar respaldos', async () => {
    expect((await pedir('equipo', 'POST', '/api/importar/vista-previa', entrada())).status).toBe(403);
    expect((await pedir('equipo', 'POST', '/api/importar', entrada())).status).toBe(403);
    expect((await pedir('equipo', 'GET', '/api/respaldo/descargar')).status).toBe(403);
  });

  it('importa, junta duplicados en notas, no sobreescribe y repetirla no duplica', async () => {
    const { status, json } = await pedir('dueno', 'POST', '/api/importar', entrada());
    expect(status).toBe(201);
    expect(json).toMatchObject({ nuevos: 2, completados: 0, juntados: 1 });
    expect(json.respaldo).toMatch(/^nexuz-antes-de-importar-/);
    const cs = clientesPre();
    expect(cs).toHaveLength(3);
    const arena = cs.find(c => c.nombre === 'Hotel Arena SA de CV');
    expect(arena).toMatchObject({ clave: 'A1, A2', telefono: '+529981002000', correo: 'compras@arena.mx', rfc: 'HAR010101AB1', vendedor: 'Juanita', revisar: 0 });
    expect(arena.notas).toContain('Contacto: Luis Ku');
    expect(arena.notas).toContain('Se juntó con otro registro duplicado del archivo (fila 3)');
    const juan = cs.find(c => c.nombre === 'Juan Perez');
    expect(juan.revisar).toBe(1);
    expect(juan.notas).toContain('POR REVISAR:');
    // El cliente que ya existía no se tocó (no se dijo que sí a completar)
    expect(cs.find(c => c.nombre === 'Marina Azul')).toMatchObject({ correo: '', telefono: '', notas: '' });

    const otra = await pedir('dueno', 'POST', '/api/importar', entrada());
    expect(otra.status).toBe(400);
    expect(otra.json.error).toContain('No hay nada que importar');
    expect(clientesPre()).toHaveLength(3);
    const previa = await pedir('dueno', 'POST', '/api/importar/vista-previa', entrada());
    expect(previa.json.conteos).toMatchObject({ nuevos: 0, existentes: 3 });
  });

  it('completa solo campos vacíos de los que ya existen, y solo si se pide', async () => {
    const { json } = await pedir('dueno', 'POST', '/api/importar', entrada({ completarExistentes: true }));
    expect(json.completados).toBe(1);
    const marina = clientesPre().find(c => c.nombre === 'Marina Azul');
    expect(marina).toMatchObject({ telefono: '+529983004000', correo: 'marina@azul.mx', clave: 'B1' });
  });

  it('respeta la decisión de dejar separados los duplicados', async () => {
    const { json } = await pedir('dueno', 'POST', '/api/importar', entrada({ decisiones: { '2-3': { principal: 2, juntar: [] } } }));
    expect(json).toMatchObject({ nuevos: 3, juntados: 0 });
  });

  it('deshacer quita lo importado y regresa los campos completados', async () => {
    const { json } = await pedir('dueno', 'POST', '/api/importar', entrada({ completarExistentes: true }));
    const r = await pedir('dueno', 'POST', `/api/importar/${json.id}/deshacer`);
    expect(r.json).toMatchObject({ borrados: 2, conservados: 0 });
    const cs = clientesPre();
    expect(cs).toHaveLength(1);
    expect(cs[0]).toMatchObject({ nombre: 'Marina Azul', telefono: '', correo: '', clave: '' });
    expect((await pedir('dueno', 'POST', `/api/importar/${json.id}/deshacer`)).status).toBe(400);
  });

  it('el respaldo descargado se puede restaurar y regresa todo como estaba', async () => {
    const d = await pedir('dueno', 'GET', '/api/respaldo/descargar');
    expect(d.status).toBe(200);
    expect(d.r.headers.get('content-disposition')).toMatch(/attachment; filename="nexuz-respaldo-/);
    const bytes = Buffer.from(await d.r.arrayBuffer());
    expect(bytes.subarray(0, 15).toString()).toBe('SQLite format 3');
    await pedir('dueno', 'POST', '/api/importar', entrada());
    expect(clientesPre()).toHaveLength(3);
    expect((await pedir('dueno', 'POST', '/api/respaldo/restaurar', { confirmacion: 'si', archivo: bytes.toString('base64') })).status).toBe(400);
    const r = await pedir('dueno', 'POST', '/api/respaldo/restaurar', { confirmacion: 'RESTAURAR', archivo: bytes.toString('base64') });
    expect(r.status).toBe(200);
    expect(r.json.seguridad).toMatch(/^nexuz-antes-de-restaurar-/);
    expect(clientesPre()).toHaveLength(1);
    // La sesión sigue abierta y los usuarios están completos
    expect((await pedir('dueno', 'GET', '/api/yo')).status).toBe(200);
    expect((await pedir('equipo', 'GET', '/api/clientes')).status).toBe(200);
  });

  it('se puede regresar al respaldo automático que se hizo antes de importar', async () => {
    await pedir('dueno', 'POST', '/api/importar', entrada());
    const lista = (await pedir('dueno', 'GET', '/api/respaldo')).json;
    expect(lista[0].nombre).toMatch(/^nexuz-antes-de-importar-/);
    await pedir('dueno', 'POST', '/api/respaldo/restaurar', { confirmacion: 'RESTAURAR', nombre: lista[0].nombre });
    expect(clientesPre()).toHaveLength(1);
    expect((await pedir('dueno', 'POST', '/api/respaldo/restaurar', { confirmacion: 'RESTAURAR', nombre: '../silkka.db' })).status).toBe(404);
  });

  it('rechaza archivos que no son respaldos', async () => {
    const archivo = join(carpeta, 'x.db');
    writeFileSync(archivo, 'hola');
    const r = await pedir('dueno', 'POST', '/api/respaldo/restaurar', { confirmacion: 'RESTAURAR', archivo: Buffer.from('hola').toString('base64') });
    expect(r.status).toBe(400);
  });

  it('la búsqueda encuentra por teléfono escrito de cualquier forma, clave y correo', async () => {
    await pedir('dueno', 'POST', '/api/importar', entrada());
    const buscar = async (q: string) => (await pedir('equipo', 'GET', `/api/clientes?q=${encodeURIComponent(q)}`)).json.map((c: any) => c.nombre);
    expect(await buscar('998 100 2000')).toEqual(['Hotel Arena SA de CV']);
    expect(await buscar('(998) 100-2000')).toEqual(['Hotel Arena SA de CV']);
    expect(await buscar('+52 998 1002000')).toEqual(['Hotel Arena SA de CV']);
    expect(await buscar('A2')).toContain('Hotel Arena SA de CV');
    expect(await buscar('compras@arena')).toEqual(['Hotel Arena SA de CV']);
    expect(await buscar('arena')).toEqual(['Hotel Arena SA de CV']);
    expect((await pedir('equipo', 'GET', '/api/clientes?revisar=si')).json.map((c: any) => c.nombre)).toEqual(['Juan Perez']);
  });
});

describe('dónde se guarda la base', () => {
  it('en Railway con volumen, la base siempre va dentro del volumen', async () => {
    const { rutaDB, sinDiscoPermanente } = await import('../src/server/db.ts');
    expect(rutaDB({ DB_PATH: 'data/silkka.db', RAILWAY_VOLUME_MOUNT_PATH: '/data' })).toBe('/data/silkka.db');
    expect(rutaDB({ DB_PATH: '/data/silkka.db', RAILWAY_VOLUME_MOUNT_PATH: '/data' })).toBe('/data/silkka.db');
    expect(rutaDB({ RAILWAY_VOLUME_MOUNT_PATH: '/data' })).toBe('/data/silkka.db');
    expect(rutaDB({ DB_PATH: 'data/demo.db' })).toBe('data/demo.db');
    expect(sinDiscoPermanente({ RAILWAY_ENVIRONMENT: 'production' })).toBe(true);
    expect(sinDiscoPermanente({ RAILWAY_ENVIRONMENT: 'production', RAILWAY_VOLUME_MOUNT_PATH: '/data' })).toBe(false);
    expect(sinDiscoPermanente({})).toBe(false);
  });
});

describe('cerrar sesión', () => {
  it('cierra la sesión como lo hace el botón de la app', async () => {
    reiniciarLimites();
    process.env.CLAVE_INSTALACION = 'clave-instalacion';
    const db = abrirDB(':memory:');
    const app = crearApp(db);
    const r = await app.request('/api/configurar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nombre: 'D', email: 'd@x.mx', password: 'secreta123', clave: 'clave-instalacion' }) });
    const cookie = r.headers.get('set-cookie')!.split(';')[0]!;
    const salir = await app.request('/api/salir', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{}' });
    expect(salir.status).toBe(200);
    expect((await app.request('/api/yo', { headers: { cookie } })).status).toBe(401);
  });
});

describe('respaldo diario', () => {
  it('saca uno al día y guarda solo los últimos 14', async () => {
    const { respaldoDiario, listarRespaldos } = await import('../src/server/importar.ts');
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    process.env.RESPALDOS_DIR = mkdtempSync(join(tmpdir(), 'diario-'));
    try {
      const db = abrirDB(':memory:');
      expect(respaldoDiario(db)).toBeTruthy();
      expect(respaldoDiario(db)).toBeNull(); // ya hay uno de hoy
      const { utimesSync } = await import('node:fs');
      for (let i = 0; i < 16; i++) {
        for (const r of listarRespaldos(db)) { const t = new Date(Date.parse(r.creado) - 86400_000); utimesSync(join(process.env.RESPALDOS_DIR!, r.nombre), t, t); }
        expect(respaldoDiario(db)).toBeTruthy();
      }
      expect(listarRespaldos(db).filter(r => r.nombre.startsWith('nexuz-diario-'))).toHaveLength(14);
    } finally {
      delete process.env.RESPALDOS_DIR;
    }
  });
});
