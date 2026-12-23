import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync, readFileSync } from 'node:fs';
import { abrirDB } from './db.ts';
import { crearApp } from './app.ts';
import { respaldoDiario } from './importar.ts';

try {
  process.loadEnvFile?.('.env');
} catch {
  /* sin .env: se usan las variables del sistema */
}

const db = abrirDB();
const app = crearApp(db);

// Pantallas del CRM (ya compiladas con `npm run build`)
if (existsSync('dist/web/index.html')) {
  // La página siempre se pide fresca (así cada actualización se ve al instante);
  // los archivos con huella (/assets/…) sí se guardan en el navegador.
  app.use('/*', async (c, next) => {
    await next();
    if ((c.res.headers.get('content-type') ?? '').includes('text/html')) c.res.headers.set('Cache-Control', 'no-cache');
    else if (c.req.path.startsWith('/assets/')) c.res.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  });
  app.use('/*', serveStatic({ root: './dist/web' }));
  app.get('*', (c) => c.html(readFileSync('dist/web/index.html', 'utf8')));
}

// Respaldo automático diario (se revisa al arrancar y cada hora; guarda los últimos 14 días).
const revisarRespaldo = () => {
  try {
    const ruta = respaldoDiario(db);
    if (ruta) console.log(`Respaldo diario listo: ${ruta}`);
  } catch (e) {
    console.error('No se pudo sacar el respaldo diario:', e);
  }
};
setTimeout(revisarRespaldo, 60_000).unref();
setInterval(revisarRespaldo, 3600_000).unref();

const port = Number(process.env.PORT || 3000);
serve({ fetch: app.fetch, port }, () => console.log(`NEXUZ listo en http://localhost:${port}`));
