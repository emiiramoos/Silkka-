import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { timingSafeEqual } from 'node:crypto';
import { z, ZodError } from 'zod';
import type { DB } from './db.ts';
import { transaccion } from './db.ts';
import * as auth from './auth.ts';
import * as cot from './cotizaciones.ts';
import { ErrorNegocio, type Usuario } from './cotizaciones.ts';
import { cotizacionAutomaticaSchema, nuevaCotizacionSchema, editarCotizacionSchema, clienteSchema, pagoSchema, ESTADOS } from '../shared/tipos.ts';

/** Comparación en tiempo constante de dos textos. */
function iguales(a: string, b: string) {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}
import { hojaHTML } from './hoja.ts';
import { htmlAPdf } from './pdf.ts';

type Env = { Variables: { usuario: Usuario } };
const COOKIE = 'silkka_sesion';

/** La cookie va con `Secure` siempre, salvo en la propia computadora (localhost) sin HTTPS. */
const cookieSegura = (c: Context) => {
  const host = (c.req.header('host') ?? '').split(':')[0];
  return c.req.url.startsWith('https') || !['localhost', '127.0.0.1', '::1', '[::1]'].includes(host!);
};
/** IP de quien se conecta (para limitar intentos de entrada). Detrás de un proxy usa X-Forwarded-For solo si TRUST_PROXY=1. */
const origenDe = (c: Context) => {
  if (process.env.TRUST_PROXY === '1') {
    const xff = c.req.header('x-forwarded-for');
    if (xff) return xff.split(',')[0]!.trim();
  }
  const env = c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined;
  return env?.incoming?.socket?.remoteAddress ?? 'local';
};
const ponerSesion = (c: Context, s: { token: string; maxAge: number }) =>
  setCookie(c, COOKIE, s.token, { httpOnly: true, sameSite: 'Lax', path: '/', maxAge: s.maxAge, secure: cookieSegura(c) });

export function crearApp(db: DB) {
  const app = new Hono<Env>();

  app.onError((err, c) => {
    if (err instanceof ErrorNegocio) return c.json({ error: err.message }, err.status as 400);
    if (err instanceof ZodError) {
      const problema = err.issues[0];
      const mensaje = problema?.code === 'unrecognized_keys' ? 'La solicitud incluye campos que no se pueden cambiar o no están permitidos.'
        : problema?.message && !/^(Invalid|Too |Unrecognized)/.test(problema.message) ? problema.message : 'Revisa los datos: hay un campo vacío o con formato incorrecto.';
      return c.json({ error: mensaje, detalles: err.issues }, 400);
    }
    console.error(err);
    return c.json({ error: 'Algo salió mal en el servidor. Intenta de nuevo.' }, 500);
  });

  // Protección CSRF: las acciones con sesión solo se aceptan desde el mismo sitio y como JSON
  app.use('/api/*', async (c, next) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && !c.req.path.startsWith('/api/v1/')) {
      const origen = c.req.header('origin');
      const host = c.req.header('x-forwarded-host') ?? c.req.header('host');
      if (origen && (() => { try { return new URL(origen).host !== host; } catch { return true; } })())
        return c.json({ error: 'Solicitud bloqueada por seguridad.' }, 403);
      const tipo = c.req.header('content-type') ?? '';
      if (c.req.method !== 'DELETE' && !tipo.startsWith('application/json')) return c.json({ error: 'Formato no válido.' }, 415);
    }
    await next();
  });

  const idParam = (c: Context) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id)) throw new ErrorNegocio('Identificador inválido', 400);
    return id;
  };

  // ---------- Sesión ----------
  app.get('/api/estado', (c) => c.json({ necesitaConfigurar: !auth.hayUsuarios(db) }));

  app.post('/api/configurar', async (c) => {
    const d = z
      .object({ nombre: z.string().trim().min(1, 'Escribe tu nombre'), email: z.string().email('Correo inválido'), password: z.string(), clave: z.string().default('') })
      .parse(await c.req.json());
    const clave = process.env.CLAVE_INSTALACION ?? '';
    if (!clave) throw new ErrorNegocio('Falta CLAVE_INSTALACION en el archivo .env del servidor.', 503);
    if (!iguales(d.clave, clave)) throw new ErrorNegocio('La clave de instalación no es correcta.', 403);
    // Comprobación y alta en la misma transacción: solo puede existir un primer dueño
    transaccion(db, () => {
      if (auth.hayUsuarios(db)) throw new ErrorNegocio('El sistema ya está configurado.', 409);
      auth.crearUsuario(db, { nombre: d.nombre, email: d.email, password: d.password, rol: 'dueno' });
    });
    ponerSesion(c, await auth.iniciarSesion(db, d.email, d.password, origenDe(c)));
    return c.json({ ok: true });
  });

  app.post('/api/entrar', async (c) => {
    const d = z.object({ email: z.string(), password: z.string() }).parse(await c.req.json());
    ponerSesion(c, await auth.iniciarSesion(db, d.email, d.password, origenDe(c)));
    return c.json({ ok: true });
  });

  app.post('/api/salir', (c) => {
    const tk = getCookie(c, COOKIE);
    if (tk) auth.cerrarSesion(db, tk);
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  // ---------- Automatización (agente de WhatsApp) ----------
  app.post('/api/v1/cotizaciones', async (c) => {
    const esperado = process.env.AUTOMATION_TOKEN ?? '';
    const m = /^Bearer (.+)$/.exec(c.req.header('authorization') ?? '');
    if (!esperado || !m || !iguales(m[1]!, esperado)) return c.json({ error: 'No autorizado' }, 401);
    const d = cotizacionAutomaticaSchema.parse(await c.req.json());
    const r = cot.crearCotizacion(db, { ...d, origen: 'whatsapp' }, null);
    const actual = cot.obtenerCotizacion(db, r.id);
    return c.json({ id: r.id, folio: r.folio, estado: actual.estado, envio: actual.envio, duplicada: r.duplicada }, r.duplicada ? 200 : 201);
  });

  // ---------- Todo lo demás requiere sesión ----------
  app.use('/api/*', async (c, next) => {
    const u = auth.usuarioDeSesion(db, getCookie(c, COOKIE));
    if (!u) return c.json({ error: 'Tu sesión terminó. Vuelve a entrar.' }, 401);
    c.set('usuario', u);
    await next();
  });

  const soloDueno = (c: Context<Env>) => {
    if (!(db.prepare("SELECT id FROM usuarios WHERE id=? AND rol='dueno' AND activo=1").get(c.get('usuario').id))) throw new ErrorNegocio('Solo el dueño puede hacer esto.', 403);
  };

  app.get('/api/yo', (c) => c.json(c.get('usuario')));

  app.get('/api/usuarios', (c) =>
    c.json(db.prepare('SELECT id, nombre, email, rol, activo FROM usuarios ORDER BY rol, nombre').all()),
  );
  app.post('/api/usuarios', async (c) => {
    soloDueno(c);
    const d = z
      .object({ nombre: z.string().trim().min(1, 'Escribe el nombre'), email: z.string().email('Correo inválido'), password: z.string(), rol: z.enum(['dueno', 'equipo']) })
      .parse(await c.req.json());
    soloDueno(c);
    return c.json({ id: auth.crearUsuario(db, d) }, 201);
  });
  app.post('/api/usuarios/:id/activo', async (c) => {
    const { activo } = z.object({ activo: z.boolean() }).parse(await c.req.json());
    // Rol, sesión y "último dueño" se revisan dentro de la transacción
    cot.cambiarActivo(db, c.get('usuario'), idParam(c), activo);
    return c.json({ ok: true });
  });
  app.patch('/api/usuarios/:id', async c => {
    soloDueno(c);
    const {nombre} = z.object({nombre:z.string().trim().min(1,'Escribe el nombre')}).strict().parse(await c.req.json());
    soloDueno(c);
    const r = db.prepare('UPDATE usuarios SET nombre=? WHERE id=?').run(nombre,idParam(c));
    if (!r.changes) throw new ErrorNegocio('No encontramos a esa persona.',404);
    return c.json({ok:true});
  });
  app.post('/api/usuarios/:id/password', async c => {
    soloDueno(c);
    const {password} = z.object({password:z.string()}).strict().parse(await c.req.json());
    soloDueno(c);
    auth.cambiarPassword(db,idParam(c),password);
    return c.json({ok:true});
  });
  app.post('/api/yo/password', async (c) => {
    const { password } = z.object({ password: z.string() }).parse(await c.req.json());
    auth.cambiarPassword(db, c.get('usuario').id, password);
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  app.get('/api/resumen', (c) => c.json(cot.resumen(db)));

  app.get('/api/cotizaciones', (c) => {
    const estado = c.req.query('estado');
    return c.json(
      cot.listarCotizaciones(db, {
        q: c.req.query('q')?.trim() || undefined,
        envio: c.req.query('envio'),
        estado: estado && (ESTADOS as readonly string[]).includes(estado) ? estado : undefined,
      }),
    );
  });
  app.post('/api/cotizaciones', async (c) => {
    const d = nuevaCotizacionSchema.parse(await c.req.json());
    return c.json(cot.crearCotizacion(db, d, c.get('usuario')), 201);
  });
  app.get('/api/cotizaciones/:id', (c) => c.json(cot.obtenerCotizacion(db, idParam(c))));
  app.put('/api/cotizaciones/:id', async (c) => {
    const body = await c.req.json();
    if ('cliente' in body || 'clienteId' in body) throw new ErrorNegocio('Los datos del cliente no se pueden cambiar. Marca esta cotización como Error y crea una nueva.');
    if ('folio' in body) throw new ErrorNegocio('El folio es fijo y no se puede editar.');
    const d = editarCotizacionSchema.parse(body);
    cot.actualizarCotizacion(db, idParam(c), d, c.get('usuario'));
    return c.json({ ok: true });
  });
  app.post('/api/cotizaciones/:id/accion', async (c) => {
    const d = z.object({ accion: z.enum(cot.ACCIONES), version: z.number().int(), pago: pagoSchema.optional(), motivo: z.string().optional() }).strict().parse(await c.req.json());
    cot.aplicarAccion(db, idParam(c), d.accion, d.version, c.get('usuario'), d);
    return c.json({ ok: true });
  });
  app.post('/api/cotizaciones/:id/pagos', async c => {
    cot.registrarPago(db,idParam(c),pagoSchema.parse(await c.req.json()),c.get('usuario'));
    return c.json({ ok:true },201);
  });
  app.post('/api/cotizaciones/:id/notas', async (c) => {
    const { texto } = z.object({ texto: z.string().trim().min(1, 'Escribe la nota') }).strict().parse(await c.req.json());
    cot.agregarNota(db, idParam(c), texto, c.get('usuario'));
    return c.json({ ok: true }, 201);
  });

  /**
   * La hoja corresponde a la versión pedida (?v=): la actual o la que tiene el cliente.
   * Vista interna: si la versión no está aprobada lleva la marca "BORRADOR · NO ENVIAR".
   * PDF: versiones manuales congeladas al guardar; versiones del agente con visto bueno del dueño.
   */
  const hoja = (c: Context) => {
    const id = idParam(c);
    const v = Number(c.req.query('v'));
    if (!Number.isInteger(v)) throw new ErrorNegocio('Falta la versión.', 400);
    return cot.hojaDeVersion(db, id, v);
  };
  app.get('/api/cotizaciones/:id/hoja', (c) => {
    const h = hoja(c);
    return c.html(hojaHTML(h.datos, h.cfg));
  });
  app.get('/api/cotizaciones/:id/pdf', async (c) => {
    const h = hoja(c);
    if (!h.aprobada) throw new ErrorNegocio('Esta versión no tiene visto bueno del dueño. No se puede descargar para el cliente.', 403);
    const pdf = await htmlAPdf(hojaHTML(h.datos, h.cfg));
    const descargar = c.req.query('descargar') === '1';
    return c.body(new Uint8Array(pdf), 200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${descargar ? 'attachment' : 'inline'}; filename="Cotizacion-${h.folio}-v${c.req.query('v')}.pdf"`,
      'Cache-Control': 'private, no-store',
    });
  });

  app.get('/api/clientes', (c) => c.json(cot.listarClientes(db, c.req.query('q')?.trim(), c.req.query('factura'))));
  app.get('/api/clientes/buscar-telefono', c => c.json(cot.buscarTelefono(db,c.req.query('tel') ?? '')));
  app.post('/api/clientes', async c => c.json({ id: cot.guardarFicha(db,clienteSchema.parse(await c.req.json())) },201));
  app.put('/api/clientes/:id', async c => {
    cot.guardarFicha(db,clienteSchema.parse(await c.req.json()),idParam(c));
    return c.json({ ok:true });
  });
  app.post('/api/clientes/:id/guardar', c => {
    cot.leerCliente(db,idParam(c));
    db.prepare('UPDATE clientes SET guardado=1 WHERE id=?').run(idParam(c));
    return c.json({ ok:true });
  });
  app.get('/api/clientes/:id', (c) => c.json(cot.obtenerCliente2(db, idParam(c))));
  app.put('/api/clientes/:id/notas', async (c) => {
    const { notas } = z.object({ notas: z.string() }).parse(await c.req.json());
    db.prepare('UPDATE clientes SET notas = ? WHERE id = ?').run(notas, idParam(c));
    return c.json({ ok: true });
  });

  app.all('/api/*', (c) => c.json({ error: 'No existe' }, 404));
  return app;
}
