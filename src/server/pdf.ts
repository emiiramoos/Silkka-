import { existsSync } from 'node:fs';
import { chromium, type Browser } from 'playwright';

let navegador: Promise<Browser> | null = null;

/** Abre Chromium una sola vez. Si no arranca o se cae, se olvida para que la siguiente solicitud abra uno nuevo. */
function abrir() {
  if (navegador) return navegador;
  const ruta = process.env.CHROMIUM_PATH;
  const p = chromium.launch(ruta && existsSync(ruta) ? { executablePath: ruta } : {});
  navegador = p;
  p.then(
    (b) => b.on('disconnected', () => {
      if (navegador === p) navegador = null;
    }),
    () => {
      if (navegador === p) navegador = null;
    },
  );
  return p;
}

/** Convierte el HTML de la hoja en un PDF tamaño carta. No usa internet: todo va incrustado. */
export async function htmlAPdf(html: string): Promise<Buffer> {
  let b = await abrir();
  if (!b.isConnected()) {
    navegador = null;
    b = await abrir();
  }
  const page = await b.newPage();
  try {
    await page.route('**/*', (r) => (r.request().url().startsWith('data:') ? r.continue() : r.abort()));
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    // PRE/genérica conservan sus márgenes @page y tamaños tipográficos reales.
    // Solo SILKKA usa el ajuste histórico basado en la vista de pantalla.
    const moderna = await page.locator('.sheet[data-plantilla]').count() > 0;
    if (moderna) await page.emulateMedia({ media: 'print' });
    // Si la hoja se pasa un poco de una carta (hasta 25 %), la reducimos para que quepa en una sola hoja
    // manteniendo el ancho completo. Si se pasa más, fluye a una segunda hoja.
    await page.evaluate(() => {
      const s = document.querySelector<HTMLElement>('.sheet')!;
      if (s.dataset.plantilla) return;
      const alto = s.scrollHeight;
      if (alto <= 1056 || alto > 1056 * 1.25) return;
      let z = 1056 / alto;
      for (let i = 0; i < 4; i++) {
        s.style.zoom = String(z);
        s.style.width = 816 / z + 'px';
        s.style.minHeight = 1056 / z + 'px';
        const nuevo = s.scrollHeight;
        if (nuevo <= 1056 / z + 1) break;
        z = (1056 / nuevo) * z;
      }
    });
    return await page.pdf({ format: 'Letter', printBackground: true, ...(moderna ? { preferCSSPageSize: true } : {}), margin: { top: '0', right: '0', bottom: '0', left: '0' } });
  } finally {
    await page.close();
  }
}

export async function cerrarNavegador() {
  const p = navegador;
  navegador = null;
  if (p) await (await p.catch(() => null))?.close();
}
