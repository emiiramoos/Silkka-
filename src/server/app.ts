import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { timingSafeEqual } from 'node:crypto';
import { z, ZodError } from 'zod';
import type { DB } from './db.ts';
import { transaccion } from './db.ts';
import * as auth from './auth.ts';
import * as cot from './cotizaciones.ts';
import { ErrorNegocio, type Usuario } from './cotizaciones.ts';
import { cotizacionAutomaticaSchema, nuevaCotizacionSchema, ESTADOS } from '../shared/tipos.ts';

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

export function crearApp(db: DB) {
  const app = new Hono<Env>();

  app.onError((err, c) => {
    if (err instanceof ErrorNegocio) return c.json({ error: err.message }, err.status as 400);
    if (err instanceof ZodError) return c.json({ error: err.issues[0]?.message ?? 'Datos inválidos', detalles: err.issues }, 400);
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
    const s = auth.iniciarSesion(db, d.email, d.password);
    setCookie(c, COOKIE, s.token, { httpOnly: true, sameSite: 'Lax', path: '/', maxAge: s.maxAge, secure: c.req.url.startsWith('https') });
    return c.json({ ok: true });
  });

  app.post('/api/entrar', async (c) => {
    const d = z.object({ email: z.string(), password: z.string() }).parse(await c.req.json());
    const s = auth.iniciarSesion(db, d.email, d.password);
    setCookie(c, COOKIE, s.token, { httpOnly: true, sameSite: 'Lax', path: '/', maxAge: s.maxAge, secure: c.req.url.startsWith('https') });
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
    return c.json({ id: r.id, folio: r.folio, estado: 'borrador', duplicada: r.duplicada }, r.duplicada ? 200 : 201);
  });

  // ---------- Todo lo demás requiere sesión ----------
  app.use('/api/*', async (c, next) => {
    const u = auth.usuarioDeSesion(db, getCookie(c, COOKIE));
    if (!u) return c.json({ error: 'Tu sesión terminó. Vuelve a entrar.' }, 401);
    c.set('usuario', u);
    await next();
  });

  const soloDueno = (c: Context<Env>) => {
    if (c.get('usuario').rol !== 'dueno') throw new ErrorNegocio('Solo el dueño puede hacer esto.', 403);
  };

  app.get('/api/yo', (c) => c.json(c.get('usuario')));

  app.get('/api/usuarios', (c) =>
    c.json(db.prepare('SELECT id, nombre, email, rol, activo FROM usuarios ORDER BY rol, nombre').all()),
  );
  app.post('/api/usuarios', async (c) => {
    soloDueno(c);
    const d = z
      .object({ nombre: z.string().min(1, 'Escribe el nombre'), email: z.string().email('Correo inválido'), password: z.string(), rol: z.enum(['dueno', 'equipo']) })
      .parse(await c.req.json());
    return c.json({ id: auth.crearUsuario(db, d) }, 201);
  });
  app.post('/api/usuarios/:id/activo', async (c) => {
    soloDueno(c);
    const id = idParam(c);
    if (id === c.get('usuario').id) throw new ErrorNegocio('No puedes desactivarte a ti mismo.');
    const { activo } = z.object({ activo: z.boolean() }).parse(await c.req.json());
    db.prepare('UPDATE usuarios SET activo = ? WHERE id = ?').run(activo ? 1 : 0, id);
    if (!activo) db.prepare('DELETE FROM sesiones WHERE usuario_id = ?').run(id);
    return c.json({ ok: true });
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
    const d = nuevaCotizacionSchema.extend({ version: z.number().int() }).parse(await c.req.json());
    cot.actualizarCotizacion(db, idParam(c), d, c.get('usuario'));
    return c.json({ ok: true });
  });
  app.post('/api/cotizaciones/:id/accion', async (c) => {
    const d = z.object({ accion: z.enum(cot.ACCIONES), version: z.number().int() }).parse(await c.req.json());
    cot.aplicarAccion(db, idParam(c), d.accion, d.version, c.get('usuario'));
    return c.json({ ok: true });
  });
  app.post('/api/cotizaciones/:id/notas', async (c) => {
    const { texto } = z.object({ texto: z.string().trim().min(1, 'Escribe la nota') }).parse(await c.req.json());
    cot.agregarNota(db, idParam(c), texto, c.get('usuario'));
    return c.json({ ok: true }, 201);
  });

  /**
   * La hoja SIEMPRE corresponde a la versión pedida (?v=). Si esa versión no está aprobada por el dueño,
   * lleva la marca "BORRADOR · NO ENVIAR" para que nadie la mande al cliente por error.
   */
  const datosHoja = (c: Context) => {
    const q = cot.obtenerCotizacion(db, idParam(c));
    const v = Number(c.req.query('v') ?? q.version);
    if (v !== q.version) throw new ErrorNegocio('Esa versión ya cambió. Recarga la página para ver la actual.', 409);
    const atiende = q.asignadoA
      ? (db.prepare('SELECT nombre FROM usuarios WHERE id = ?').get(q.asignadoA) as { nombre: string } | undefined)?.nombre
      : undefined;
    const aprobada = q.versionAprobada === q.version && ['aprobada', 'enviada', 'ganada'].includes(q.estado);
    return { q, aprobada, html: hojaHTML({ folio: q.folio, fecha: q.creado, atiende, cliente: q.cliente, contenido: q.contenido, borrador: !aprobada }) };
  };
  app.get('/api/cotizaciones/:id/hoja', (c) => c.html(datosHoja(c).html));
  app.get('/api/cotizaciones/:id/pdf', async (c) => {
    const { q, html } = datosHoja(c);
    const pdf = await htmlAPdf(html);
    const descargar = c.req.query('descargar') === '1';
    return c.body(new Uint8Array(pdf), 200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${descargar ? 'attachment' : 'inline'}; filename="Cotizacion-${q.folio}.pdf"`,
    });
  });

  app.get('/api/clientes', (c) => c.json(cot.listarClientes(db, c.req.query('q')?.trim())));
  app.get('/api/clientes/:id', (c) => c.json(cot.obtenerCliente2(db, idParam(c))));
  app.put('/api/clientes/:id/notas', async (c) => {
    const { notas } = z.object({ notas: z.string() }).parse(await c.req.json());
    db.prepare('UPDATE clientes SET notas = ? WHERE id = ?').run(notas, idParam(c));
    return c.json({ ok: true });
  });

  app.all('/api/*', (c) => c.json({ error: 'No existe' }, 404));
  return app;
}
