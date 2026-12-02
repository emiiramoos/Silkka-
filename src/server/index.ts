import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync, readFileSync } from 'node:fs';
import { abrirDB } from './db.ts';
import { crearApp } from './app.ts';

try {
  process.loadEnvFile?.('.env');
} catch {
  /* sin .env: se usan las variables del sistema */
}

const db = abrirDB();
const app = crearApp(db);

// Pantallas del CRM (ya compiladas con `npm run build`)
if (existsSync('dist/web/index.html')) {
  app.use('/*', serveStatic({ root: './dist/web' }));
  app.get('*', (c) => c.html(readFileSync('dist/web/index.html', 'utf8')));
}

const port = Number(process.env.PORT || 3000);
serve({ fetch: app.fetch, port }, () => console.log(`CRM SILKKA listo en http://localhost:${port}`));
