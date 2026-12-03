/**
 * Hoja de cotización. Usa el CSS y el marcado de assets/cotizador-plantilla.html sin cambios
 * de diseño; solo cambia de dónde vienen los datos.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { calcularTotales, pesos } from '../shared/calculo.ts';
import type { Contenido, ClienteEntrada } from '../shared/tipos.ts';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const plantilla = readFileSync(raiz + 'assets/cotizador-plantilla.html', 'utf8');

/** CSS de la hoja copiado literal de la plantilla (desde "/* hoja *\/" hasta antes de los @media del editor). */
const CSS_HOJA = plantilla.slice(plantilla.indexOf('/* hoja */'), plantilla.indexOf('@media(max-width:1000px)'));
const LOGO = plantilla.match(/const LOGO='(data:image\/png;base64,[^']+)'/)![1];
const TERMINOS = plantilla.match(/const TERMS=`([\s\S]*?)`;/)![1];

const fuente = (familia: string, peso: number, estilo: string, archivo: string) =>
  `@font-face{font-family:${familia};font-weight:${peso};font-style:${estilo};font-display:block;src:url(data:font/woff2;base64,${readFileSync(
    raiz + 'assets/fonts/' + archivo,
  ).toString('base64')}) format('woff2')}`;

const FUENTES = [
  fuente('Saira', 500, 'normal', 'saira-latin-500-normal.woff2'),
  fuente('Saira', 600, 'normal', 'saira-latin-600-normal.woff2'),
  fuente('Saira', 700, 'normal', 'saira-latin-700-normal.woff2'),
  fuente('Saira', 700, 'italic', 'saira-latin-700-italic.woff2'),
  fuente('Inter', 400, 'normal', 'inter-latin-400-normal.woff2'),
  fuente('Inter', 500, 'normal', 'inter-latin-500-normal.woff2'),
  fuente('Inter', 600, 'normal', 'inter-latin-600-normal.woff2'),
].join('\n');

// Íconos de la franja de redes (mismos trazos que la plantilla)
const I: Record<string, string> = {
  ph: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/>',
  ml: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  wb: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  pin: '<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  fb: '<path d="M14 8h3V4h-3a4 4 0 0 0-4 4v3H7v4h3v6h4v-6h3l1-4h-4V8z"/>',
  ig: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".6"/>',
  tt: '<path d="M14 3v11a4 4 0 1 1-4-4M14 3c0 3 2.5 5 5 5"/>',
};
const ic = (k: string) => `<svg viewBox="0 0 24 24">${I[k]}</svg>`;
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
// Sin emojis dentro del PDF
const sinEmoji = (s: unknown) => String(s ?? '').replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '');
const t = (s: unknown) => esc(sinEmoji(s));

const e = process.env;
export const config = () => ({
  nombre: 'SILKKA',
  logo: 'silkka',
  acc: e.ACCENT_COLOR || '#00a3ff',
  tel: e.SILKKA_TEL || '',
  mail: e.SILKKA_MAIL || '',
  web: e.SILKKA_WEB || 'silkka.com.mx',
  dir: e.SILKKA_DIR || '',
  fb: e.SILKKA_FB || 'facebook.com/SilkkaPublicidad',
  ig: e.SILKKA_IG || '@silkkapublicidadd',
  tt: e.SILKKA_TT || '',
  tit: e.SILKKA_TITULAR || '',
  ban: e.SILKKA_BANCO || '',
  cta: e.SILKKA_CUENTA || '',
  clabe: e.SILKKA_CLABE || '',
  tar: e.SILKKA_TARJETA || '',
  met: e.SILKKA_METODOS || 'Transferencia, depósito o efectivo',
  vig: Number(e.VIGENCIA_DIAS || 15),
  terminos: TERMINOS,
});
/** Datos del negocio que salen en la hoja. Se congelan al guardar cada versión manual o dar visto bueno a la del agente. */
export type ConfigHoja = ReturnType<typeof config>;

const fecha = (d: Date) => d.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Cancun' });

export interface DatosHoja {
  folio: string;
  fecha: string; // ISO o 'YYYY-MM-DD HH:MM:SS' (UTC de SQLite)
  atiende?: string;
  cliente: ClienteEntrada;
  contenido: Contenido;
  /** Marca de agua para versiones que el dueño no ha aprobado */
  borrador?: boolean;
}

export function hojaHTML(d: DatosHoja, cfg: ConfigHoja = config()): string {
  const c = d.contenido;
  const tot = calcularTotales(c);
  const f = new Date(d.fecha.includes('T') ? d.fecha : d.fecha.replace(' ', 'T') + 'Z');
  const vence = new Date(f);
  vence.setDate(vence.getDate() + cfg.vig);
  const ant = c.anticipoPct;

  const contact = (
    [
      ['wb', cfg.web],
      ['ig', cfg.ig],
      ['fb', cfg.fb],
      ['tt', cfg.tt],
      ['ph', cfg.tel],
      ['ml', cfg.mail],
      ['pin', cfg.dir],
    ] as const
  )
    .filter((x) => x[1])
    .map(([k, v]) => `<span>${ic(k)}${t(v)}</span>`)
    .join('');
  const terms = cfg.terminos.replace(/\{vig\}/g, String(cfg.vig))
    .replace(/\{ant\}/g, String(ant))
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const pay = (
    [
      ['Titular', cfg.tit],
      ['Banco', cfg.ban],
      ['Cuenta', cfg.cta],
      ['CLABE', cfg.clabe],
      ['Tarjeta', cfg.tar],
    ] as const
  ).filter((x) => x[1]);

  const filas = [
    ...c.productos.map((p) => ({
      con: p.nombre,
      des: p.descripcion,
      tags: p.tecnicas,
      can: p.cantidad,
      pre: p.precioUnitario,
    })),
    ...c.cargos.map((x) => ({ con: x.nombre, des: '', tags: ['Cargo único'], can: 1, pre: x.monto })),
  ];
  const cl = d.cliente;

  const sheet = `<div class="sh">${cfg.logo ? `<img src="${esc(cfg.logo === 'silkka' ? LOGO : cfg.logo)}" alt="${t(cfg.nombre)}">` : `<h2>${t(cfg.nombre)}</h2>`}<div class="tt"><h2>COTIZACIÓN</h2><div class="fo">Folio <b>${t(d.folio)}</b></div></div></div>
  ${contact ? `<div class="cbar">${contact}</div>` : ''}
  <div class="meta"><div class="cl"><h3>${t(cl.empresaEvento || cl.nombre) || '&nbsp;'}</h3>${cl.empresaEvento && cl.nombre ? `<p><span>Contacto</span><b>${t(cl.nombre)}</b></p>` : ''}${cl.telefono ? `<p><span>Teléfono</span>${t(cl.telefono)}</p>` : ''}${cl.requiereFactura ? `<p><span>Razón social</span>${t(cl.razonSocial)}</p><p><span>RFC</span>${t(cl.rfc)}</p>` : ''}${cl.correo ? `<p><span>Correo</span>${t(cl.correo)}</p>` : ''}</div>
  <div class="dt"><span>Fecha</span><b>${t(fecha(f))}</b><span>Válida hasta</span><b>${t(fecha(vence))}</b>${d.atiende ? `<span>Atiende</span><b>${t(d.atiende)}</b>` : ''}${c.entrega ? `<span>Entrega</span><b>${t(c.entrega)}</b>` : ''}</div></div>
  <table class="tb"><thead><tr><th style="width:30px">#</th><th>Producto</th><th>Técnica</th><th class="n">Cant.</th><th class="n">P. unitario</th><th class="n">Importe</th></tr></thead><tbody>
  ${filas
    .map(
      (i, n) =>
        `<tr><td>${n + 1}</td><td class="c"><b>${t(i.con)}</b><small>${t(i.des)}</small></td><td>${i.tags.map((x) => `<span class="tag">${t(x)}</span>`).join(' ')}</td><td class="n">${i.can}</td><td class="n">${pesos(i.pre)}</td><td class="n"><b>${pesos(i.pre * i.can)}</b></td></tr>`,
    )
    .join('')}
  </tbody></table>
  <div class="bot"><div class="pay">${c.notasCliente ? `<div class="lab">Notas</div><p style="margin-bottom:12px;white-space:pre-line">${t(c.notasCliente)}</p>` : ''}
   <div class="lab">Forma de pago</div>${cfg.met ? `<p>${t(cfg.met)}</p>` : ''}${pay.map(([k, v]) => `<p>${k}: <b>${t(v)}</b></p>`).join('')}</div>
   <div class="tot"><div><span>Subtotal</span><b>${pesos(tot.subtotal)}</b></div>${tot.descuento ? `<div><span>Descuento ${c.descuentoPct}%</span><b>−${pesos(tot.descuento)}</b></div>` : ''}<div><span>IVA 16%</span><b>${pesos(tot.iva)}</b></div>
   <div class="big"><span>Total</span><span>${pesos(tot.total)} <small style="font-size:11px">MXN</small></span></div>${ant ? `<div class="antb"><div class="ah"><span>Anticipo ${ant}% <small>para iniciar</small></span><span>${pesos(tot.anticipo)}</span></div><div class="as"><span>Saldo contra entrega</span><b>${pesos(tot.saldo)}</b></div></div>` : ''}</div></div>
  ${terms.length ? `<div class="terms"><div class="lab">Términos y condiciones</div><ul>${terms.map((x) => `<li>${t(x)}</li>`).join('')}</ul></div>` : ''}
  <div class="foot"><span class="ty">Gracias por tu confianza</span><span class="slo">Imagina<i>|</i>Crea<i>|</i>Proyecta</span></div>`;

  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Cotización ${t(d.folio)}</title><style>
${FUENTES}
:root{--acc:${esc(cfg.acc)}}
*{box-sizing:border-box;min-width:0}
html,body{margin:0;background:#fff}
h1,h2,h3{font-family:Saira,Inter,sans-serif;margin:0;line-height:1.1}
${CSS_HOJA}
.sheet{box-shadow:none;position:relative}
.marca{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:5}
.marca span{transform:rotate(-30deg);font:700 52px Saira,sans-serif;letter-spacing:4px;color:rgba(229,72,77,.22);border:6px solid rgba(229,72,77,.22);padding:8px 28px;white-space:nowrap}
@page{size:letter;margin:0}
</style></head><body><div class="sheet">${sheet}${d.borrador ? '<div class="marca"><span>BORRADOR · NO ENVIAR</span></div>' : ''}</div></body></html>`;
}
