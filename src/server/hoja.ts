/**
 * Hojas por empresa. SILKKA conserva el CSS y el marcado de assets/cotizador-plantilla.html;
 * PRE y genérica usan una composición independiente con impresión tamaño carta.
 */
import { ESTILOS_PRE } from './pre.ts';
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
  plantilla_hoja: 'silkka' as 'silkka' | 'pre' | 'generica',
  razon_social: '',
  etiqueta_atiende: 'Atiende',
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
  /** Venta a público en general (no se guarda en Clientes) */
  publicoGeneral?: boolean;
  /** Título de la cotización (la hoja de PRE lo muestra en su banda azul) */
  titulo?: string;
}

export function hojaHTML(d: DatosHoja, cfg: ConfigHoja = config()): string {
  if (cfg.plantilla_hoja === 'pre') return hojaPre(d, cfg);
  if (cfg.plantilla_hoja === 'generica') return hojaModerna(d, cfg);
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
      ['Razón social', cfg.razon_social],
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
  <div class="dt"><span>Fecha</span><b>${t(fecha(f))}</b><span>Válida hasta</span><b>${t(fecha(vence))}</b>${d.atiende ? `<span>${t(cfg.etiqueta_atiende || 'Atiende')}</span><b>${t(d.atiende)}</b>` : ''}${c.entrega ? `<span>Entrega</span><b>${t(c.entrega)}</b>` : ''}</div></div>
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

/** PRE y genérica comparten la composición moderna; SILKKA conserva su marcado histórico. */
function hojaModerna(d: DatosHoja, cfg: ConfigHoja): string {
  const c = d.contenido, cl = d.cliente, tot = calcularTotales(c);
  const f = new Date(d.fecha.includes('T') ? d.fecha : d.fecha.replace(' ', 'T') + 'Z');
  const lista = (items: string[]) => `<ul>${items.map(s => `<li>${t(s)}</li>`).join('')}</ul>`;
  const terminos = cfg.terminos.replace(/\{vig\}/g, String(cfg.vig)).replace(/\{ant\}/g, String(c.anticipoPct)).split('\n').map(s => s.trim()).filter(Boolean);
  const grupos: { texto: string; hijos: string[] }[] = [];
  for (const linea of terminos) {
    if (linea.startsWith('-') && grupos.length) grupos[grupos.length - 1]!.hijos.push(linea.slice(1).trim());
    else grupos.push({ texto: linea.replace(/^-\s*/, ''), hijos: [] });
  }
  const fila = (nombre: string, valor: number, clase = '') => `<div class="importe ${clase}"><span>${t(nombre)}</span><b>${pesos(valor)}</b></div>`;
  const logo = cfg.logo === 'silkka' ? LOGO : cfg.logo;
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Cotización ${t(d.folio)}</title><style>
${FUENTES}
:root{--acc:${esc(cfg.acc)}}
*{box-sizing:border-box}body{margin:0;background:white;color:#26334b;font:10px/1.4 Inter,sans-serif;font-variant-numeric:tabular-nums}
@page{size:letter;margin:10mm 12mm}
.sheet{width:100%;position:relative}h1,h2,h3,p{margin:0}h1,h2,h3{font-weight:600;letter-spacing:1px}h2{font-size:10px;text-transform:uppercase;color:#0B1F6B;margin-bottom:5px}b,strong{font-weight:600}
header{display:flex;justify-content:space-between;align-items:center;padding-bottom:12px}header img{width:165px;height:58px;object-fit:contain;object-position:left center}.contacto{display:grid;gap:4px;max-width:65%}.contacto span{display:flex;align-items:center;gap:7px}svg{width:12px;height:12px;fill:none;stroke:#0A5BD3;stroke-width:1.8;flex-shrink:0}
.banda{background:linear-gradient(110deg,#0B1F6B,#0A5BD3 68%,#18B4F0);color:white;padding:10px 16px;border-bottom:3px solid #FF6A00;display:flex;justify-content:space-between;align-items:center;break-inside:avoid}.banda h1{font-size:16px}.folio{font-size:21px;font-weight:600;letter-spacing:1px}.datos{display:grid;grid-template-columns:auto auto;gap:3px 13px}.cliente{margin:12px 0;padding:8px 12px;background:#F3F6FB;border-left:3px solid #0A5BD3;break-inside:avoid}.cliente h3{font-size:13px;letter-spacing:0;margin-bottom:4px}.cliente p{margin-top:2px}
table{width:100%;border-collapse:collapse;table-layout:fixed}thead{display:table-header-group}th{background:#0B1F6B;color:white;font-weight:600;text-align:left;padding:7px 6px}td{padding:6px 6px;border-bottom:1px dashed #cbd4e3;vertical-align:top;overflow-wrap:anywhere}tr:nth-child(even) td{background:#F3F6FB}tr{break-inside:avoid}.num{text-align:right;white-space:nowrap}.producto b{font-size:11px}.descripcion{white-space:pre-line;margin:3px 0}.producto ul{margin:2px 0;padding-left:14px}ul{padding-left:15px;margin:4px 0}li::marker{color:#FF6A00}li{margin:2px 0}
.resumen{display:flex;gap:22px;margin-top:13px;align-items:flex-start;break-inside:avoid}.pago{flex:1;overflow-wrap:anywhere}.pago p{margin:3px 0}.totales{width:270px;border:1px dashed #0A5BD3;padding:7px}.importe{display:flex;justify-content:space-between;gap:10px;padding:3px 4px}.total{background:#0B1F6B;color:white;border-left:4px solid #FF6A00;padding:9px 7px;margin:5px -1px;font-size:14px}.saldo{border-top:1px dashed #cbd4e3;margin-top:4px}.notas{white-space:pre-line;margin-top:9px}.terminos{margin-top:12px;border-top:1px dashed #9baecb;padding-top:9px;font-size:8.2px;line-height:1.3}.terminos h2{break-after:avoid}.terminos li{break-inside:avoid}.terminos ul ul{margin:2px 0}footer{text-align:center;color:#0B1F6B;margin-top:12px;padding-top:9px;border-top:2px solid #18B4F0;font-weight:600;break-inside:avoid}
.marca{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:5}.marca span{transform:rotate(-30deg);font:600 44px Inter,sans-serif;letter-spacing:4px;color:rgba(229,72,77,.22);border:6px solid rgba(229,72,77,.22);padding:8px 28px;white-space:nowrap}
@media screen{body{background:#edf0f5}.sheet{width:816px;min-height:1056px;margin:auto;padding:38px 45px;background:white}}
${cfg.plantilla_hoja === 'pre' ? ESTILOS_PRE : ''}
</style></head><body><main class="sheet" data-plantilla="${t(cfg.plantilla_hoja)}">
<header>${logo ? `<img src="${esc(logo)}" alt="${t(cfg.nombre)}">` : `<h1>${t(cfg.nombre)}</h1>`}<div class="contacto">${([['ph',cfg.tel],['ml',cfg.mail],['wb',cfg.web],['pin',cfg.dir]] as const).filter(x=>x[1]).map(([k,v])=>`<span>${ic(k)}${t(v)}</span>`).join('')}</div></header>
<section class="banda"><div><h1>COTIZACIÓN</h1><div class="folio">${t(d.folio)}</div></div><div class="datos"><span>Fecha</span><b>${t(fecha(f))}</b><span>Vigencia</span><b>${cfg.vig} días hábiles</b><span>${t(cfg.etiqueta_atiende || 'Vendedor')}</span><b>${t(d.atiende)}</b>${c.entrega ? `<span>Entrega</span><b>${t(c.entrega)}</b>` : ''}</div></section>
<section class="cliente"><h2>Datos del cliente</h2><h3>${t(/^público (en )?general$/i.test(cl.nombre) ? 'PÚBLICO GENERAL' : cl.empresaEvento || cl.nombre)}</h3>${cl.empresaEvento ? `<p>Contacto: ${t(cl.nombre)}</p>` : ''}${cl.telefono ? `<p>Teléfono: ${t(cl.telefono)}</p>` : ''}${cl.correo ? `<p>Email: ${t(cl.correo)}</p>` : ''}${cl.requiereFactura ? `<p>Razón social: ${t(cl.razonSocial)}</p><p>RFC: ${t(cl.rfc)}</p>` : ''}</section>
<table><colgroup><col style="width:9%"><col style="width:46%"><col style="width:17%"><col style="width:7%"><col style="width:21%"></colgroup><thead><tr><th>SKU</th><th>Productos</th><th class="num">Precio</th><th class="num">#</th><th class="num">Total</th></tr></thead><tbody>${c.productos.map(p => {
    const tallas = Object.entries(p.tallas || {}).map(([talla,n])=>`${talla}: ${n}`).join(' · ');
    const especificaciones = [...p.tecnicas, ...(tallas ? [`Tallas: ${tallas}`] : [])];
    return `<tr><td>${t(p.sku)}</td><td class="producto"><b>${t(p.nombre)}</b>${p.descripcion ? `<p class="descripcion">${t(p.descripcion)}</p>` : ''}${especificaciones.length ? `${cfg.plantilla_hoja === 'pre' ? '' : '<p>Especificaciones:</p>'}${lista(especificaciones)}` : ''}</td><td class="num">${pesos(p.precioUnitario)}</td><td class="num">${p.cantidad}</td><td class="num"><b>${pesos(p.precioUnitario*p.cantidad)}</b></td></tr>`;
  }).join('')}</tbody></table>
<div class="resumen"><section class="pago"><h2>Forma de pago</h2><p>${t(cfg.met)}</p><h2 style="margin-top:9px">Datos bancarios</h2>${[['Razón social',cfg.razon_social],['Titular',cfg.tit],['Banco',cfg.ban],['Cuenta',cfg.cta],['CLABE',cfg.clabe],['Tarjeta',cfg.tar]].filter(x=>x[1]).map(([k,v])=>`<p>${k}: <b>${t(v)}</b></p>`).join('')}${c.cargos.length ? `<h2 style="margin-top:9px">Cargos por pedido</h2>${lista(c.cargos.map(x=>`${x.nombre}: ${pesos(x.monto)}`))}` : ''}</section><section class="totales">${fila('Subtotal',tot.subtotalProductos)}${tot.descuento ? fila(`Descuento (${c.descuentoPct}%)`, -tot.descuento) : ''}${fila('Cargos',tot.totalCargos)}${fila('+IVA (16 %)',tot.iva)}${fila('Total MXN',tot.total,'total')}${fila(`Anticipo (${c.anticipoPct}%)`,tot.anticipo)}${fila('Saldo',tot.saldo,'saldo')}</section></div>
${c.notasCliente ? `<section class="notas"><h2>Notas</h2>${t(c.notasCliente)}</section>` : ''}
${grupos.length ? `<section class="terminos"><h2>Términos</h2><ul>${grupos.map(g=>`<li>${t(g.texto)}${g.hijos.length ? lista(g.hijos) : ''}</li>`).join('')}</ul></section>` : ''}<footer>Gracias por hacer negocios con nosotros</footer>
${d.borrador ? '<div class="marca"><span>BORRADOR · NO ENVIAR</span></div>' : ''}</main></body></html>`;
}

/** Íconos rellenos como los de la hoja original de PRE (teléfono, sobre, globo y marcador). */
const IP: Record<string, string> = {
  ph: '<path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/>',
  ml: '<rect x="1" y="4" width="22" height="16" rx="1"/><path d="M1.5 5 12 13.5 22.5 5M1.5 19.5l8-7M22.5 19.5l-8-7" fill="none" stroke="#fff" stroke-width="1.7"/>',
  wb: '<circle cx="12" cy="12" r="11"/><g fill="none" stroke="#fff" stroke-width="1.5"><ellipse cx="12" cy="12" rx="4.6" ry="11"/><path d="M12 1v22M1 12h22M2.6 6.5h18.8M2.6 17.5h18.8"/></g>',
  pin: '<path fill-rule="evenodd" d="M12 1a8 8 0 0 0-8 8c0 5.6 8 14 8 14s8-8.4 8-14a8 8 0 0 0-8-8zm0 4.6a3.4 3.4 0 1 1 0 6.8 3.4 3.4 0 0 1 0-6.8z"/>',
};

/**
 * Hoja de Uniformes PRE: copia su formato original (medido sobre su PDF, en puntos):
 * logo y contacto con íconos en círculo, "COTIZACIÓN", banda azul con el título, FOLIO / Vendedor / Fecha,
 * DATOS del cliente, tabla azul, pago y términos a la izquierda, totales a la derecha y pie azul.
 */
function hojaPre(d: DatosHoja, cfg: ConfigHoja): string {
  const c = d.contenido, cl = d.cliente, tot = calcularTotales(c);
  const f = new Date(d.fecha.includes('T') ? d.fecha : d.fecha.replace(' ', 'T') + 'Z');
  const azul = '#00467e';
  const fechaPre = (x: Date) => {
    const p = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Cancun' }).formatToParts(x);
    const v = (k: string) => p.find(q => q.type === k)?.value ?? '';
    return `${v('day')} de ${v('month')}, ${v('year')}`;
  };
  const nombreGenerico = /^p[uú]blico (en )?general$/i.test(cl.nombre);
  const publico = !!d.publicoGeneral || nombreGenerico;
  const banda = d.titulo?.trim() || (nombreGenerico ? '' : cl.nombre);
  const datos1 = publico ? 'PUBLICO GENERAL' : cl.nombre;
  const datos2 = publico ? 'PUBLICO GENERAL' : cl.empresaEvento || (cl.requiereFactura ? cl.razonSocial : '');
  const extras = [
    !publico && cl.requiereFactura && cl.razonSocial && cl.razonSocial !== datos2 ? cl.razonSocial : '',
    cl.requiereFactura && cl.rfc ? `RFC: ${cl.rfc}` : '',
    cl.requiereFactura && cl.cpFiscal ? `C.P. ${cl.cpFiscal}` : '',
    cl.telefono ? `Tel: ${cl.telefono}` : '', cl.correo,
  ].filter(Boolean);
  const terminos = cfg.terminos.replace(/\{vig\}/g, String(cfg.vig)).replace(/\{ant\}/g, String(c.anticipoPct)).split('\n').map(x => x.trim()).filter(Boolean);
  const contacto = ([['ph', 'Teléfono', cfg.tel, ''], ['ml', 'Email', cfg.mail, ''], ['wb', 'Sitio Web', cfg.web, ''], ['pin', 'Dirección', cfg.dir, 'dir']] as const)
    .filter(x => x[2]).map(([k, et, v, cls]) => `<div class="ct"><span class="ico"><svg viewBox="0 0 24 24">${IP[k]}</svg></span><div class="tx ${cls}"><b>${et}</b><span>${t(v)}</span></div></div>`).join('');
  const productos = c.productos.map(p => {
    const tallas = Object.entries(p.tallas || {}).filter(([, n]) => n > 0).map(([talla, n]) => `${talla}: ${n}`).join(' · ');
    const espec = [...p.tecnicas, ...(tallas ? [`Tallas: ${tallas}`] : [])];
    return `<tr><td class="sku">${t(p.sku)}</td><td class="prod"><b>${t(p.nombre)}</b>${p.descripcion ? `<p class="des">${t(p.descripcion)}</p>` : ''}${espec.length ? `<div class="esp"><p>Especificaciones:</p>${espec.map(x => `<p>- ${t(x)}</p>`).join('')}</div>` : ''}</td><td class="n">${pesos(p.precioUnitario)}</td><td class="q">${p.cantidad}</td><td class="n"><b>${pesos(p.precioUnitario * p.cantidad)}</b></td></tr>`;
  }).join('') + c.cargos.map(x => `<tr><td class="sku"></td><td class="prod"><b>${t(x.nombre)}</b></td><td class="n">${pesos(x.monto)}</td><td class="q">1</td><td class="n"><b>${pesos(x.monto)}</b></td></tr>`).join('');
  const banco = ([['Razón Social', cfg.razon_social || cfg.tit], ['Banco', cfg.ban], ['Cuenta', cfg.cta], ['Clabe Interbancaria', cfg.clabe], ['Tarjeta', cfg.tar]] as const)
    .filter(x => x[1]).map(([k, v]) => `<p>${k}: ${t(v)}</p>`).join('');
  const fila = (nombre: string, valor: string, clase = '') => `<tr class="${clase}"><td>${nombre}</td><td>${valor}</td></tr>`;
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Cotización ${t(d.folio)}</title><style>
:root{--acc:${esc(cfg.acc)}}
*{box-sizing:border-box}html,body{margin:0;background:#fff}
body{color:#000;font:8.4pt/12pt 'Liberation Sans',Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@page{size:letter;margin:16pt 15.6pt 16pt 16pt}
p{margin:0}b{font-weight:700}
.sheet{width:580.4pt;position:relative}
.top{position:relative;height:90.4pt}
.top img{position:absolute;left:9pt;top:17.4pt;width:114.6pt;height:60pt;object-fit:contain;object-position:left center}
.top .nom{position:absolute;left:9pt;top:30pt;font-size:16pt;font-weight:700}
.contacto{position:absolute;left:250.8pt;top:9.8pt;display:grid;grid-template-columns:145.2pt 150pt;grid-auto-rows:28.8pt}
.ct{display:flex;align-items:center;gap:4.8pt;align-self:start}
.ico{display:grid;place-items:center;width:18.6pt;height:19.2pt;border:1.9pt solid ${azul};border-radius:50%;flex-shrink:0}
.ico svg{width:9.4pt;height:9.4pt;fill:${azul}}
.tx b{display:block;font-size:8.4pt;line-height:9.3pt}.tx span{display:block;font-size:7.14pt;line-height:12pt;max-width:100pt}
.ct:nth-child(even) .tx b{margin-bottom:1.8pt}.tx.dir span{text-transform:uppercase}
h1{margin:0;padding-right:9pt;text-align:right;font-size:21.61pt;line-height:21.61pt;font-weight:700}
.cab{display:grid;grid-template-columns:338.5pt 232.9pt;column-gap:9pt;margin-top:6.85pt;align-items:start}
.cab>div{padding-bottom:6pt}
.banda{background:${azul};color:#fff;height:52.9pt;padding:6pt 9.6pt;font-weight:700;line-height:9.6pt;text-transform:uppercase;overflow:hidden}
.meta{display:grid;grid-template-columns:56.4pt 141.1pt auto;padding-left:9.6pt;margin-top:9.66pt}.meta b,.meta span{display:block}
.et{display:inline-block;background:${azul};color:#fff;font-weight:700;line-height:9.6pt;padding:6pt 9.6pt}
.d1{font-size:14.4pt;line-height:1.15;margin-top:11.4pt;text-transform:uppercase}.d1.pg{font-weight:700}
.d2{font-size:10.8pt;line-height:1.15;font-weight:700;margin-top:4.8pt;text-transform:uppercase}
.ex{font-size:7.14pt;line-height:12pt}.d2+.ex,.d1+.ex{margin-top:4pt}
.prods{width:562.4pt;margin:13.1pt 9pt 0;border-collapse:collapse;table-layout:fixed}.prods thead{display:table-header-group}
.prods th{background:${azul};color:#fff;font-weight:700;line-height:9.6pt;padding:6pt 4.8pt;text-align:left}
.prods th.c{text-align:center}.prods th.n{text-align:right}
.prods td{background:#f9f9f9;padding:6pt 4.8pt;line-height:9.6pt;vertical-align:middle}.prods tr{break-inside:avoid}
td.prod{vertical-align:top}.prod b{display:block;text-transform:uppercase}
.des{font-size:7.14pt;line-height:12pt;margin-top:4.8pt;max-width:300pt;text-transform:uppercase;white-space:pre-line}
.esp{font-size:7.14pt;line-height:9.6pt;margin-top:12.1pt;margin-bottom:1.9pt}
td.sku{text-align:center;vertical-align:top}td.n{text-align:right;white-space:nowrap}td.q{text-align:center;font-weight:700}
.pie{display:grid;grid-template-columns:375.1pt 187.3pt;margin:0 9pt;padding-bottom:3.9pt}
.pago{padding:4.8pt 4.8pt 0}.pago .db{margin-top:9.6pt}.pago .tm{margin-top:12pt}.pago .tl{max-width:290pt}
.tot{border-collapse:collapse;width:187.3pt;align-self:start;table-layout:fixed}.tot td{padding:6pt 5pt 6pt 4.6pt;line-height:9.6pt;background:#fff}
.tot td:first-child{width:75.7pt}.tot td:last-child{text-align:right}.tot tr+tr td{border-top:.6pt solid #ddd}
.tot .iva{font-size:6.72pt;position:relative;top:-1.2pt}
.tot tr.total td{background:${azul};color:#fff;font-weight:700}.tot small{font-size:7.14pt;font-weight:700}
.gracias{background:${azul};color:#fff;text-align:center;font-size:10.8pt;line-height:12pt;padding:9.3pt 0;break-inside:avoid}
.marca{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:5}.marca span{transform:rotate(-30deg);font:700 44px Arial,sans-serif;letter-spacing:4px;color:rgba(229,72,77,.22);border:6px solid rgba(229,72,77,.22);padding:8px 28px;white-space:nowrap}
@media screen{body{background:#edf0f5}.sheet{width:612pt;min-height:792pt;margin:auto;padding:16pt 15.6pt 16pt 16pt;background:#fff}}
</style></head><body><main class="sheet" data-plantilla="pre">
<div class="top">${cfg.logo ? `<img src="${esc(cfg.logo)}" alt="${t(cfg.nombre)}">` : `<b class="nom">${t(cfg.nombre)}</b>`}<div class="contacto">${contacto}</div></div>
<h1>COTIZACIÓN</h1>
<div class="cab"><div><div class="banda">${t(banda)}</div>
<div class="meta"><div><b>FOLIO</b><span>${t(d.folio)}</span></div><div><b>${t(cfg.etiqueta_atiende || 'Vendedor')}</b><span>${t((d.atiende || '').toUpperCase())}</span></div><div><b>Fecha</b><span>${t(fechaPre(f))}</span></div></div></div>
<div class="datos"><span class="et">DATOS</span><p class="d1${publico ? ' pg' : ''}">${t(datos1)}</p>${datos2 ? `<p class="d2">${t(datos2)}</p>` : ''}${extras.map(x => `<p class="ex">${t(x)}</p>`).join('')}</div></div>
<table class="prods"><colgroup><col style="width:32.4pt"><col style="width:396.7pt"><col style="width:47.5pt"><col style="width:22.8pt"><col style="width:63pt"></colgroup>
<thead><tr><th class="c">SKU</th><th>Productos</th><th class="n">Precio</th><th class="c">#</th><th class="n">Total</th></tr></thead><tbody>${productos}</tbody></table>
<div class="pie"><div class="pago"><p><b>Método de pago:</b> ${t(cfg.met)}</p>${banco ? `<p class="db"><b>Datos Bancarios:</b></p>${banco}` : ''}${c.notasCliente ? `<p class="tm" style="white-space:pre-line"><b>Notas:</b> ${t(c.notasCliente)}</p>` : ''}
${terminos.length ? `<div class="tl"><p class="tm">Términos:</p>${terminos.map(x => x.startsWith('-') ? `<p>- ${t(x.slice(1).trim())}</p>` : `<p>• ${t(x)}</p>`).join('')}</div>` : ''}</div>
<table class="tot">${fila('Subtotal', pesos(tot.subtotal))}${tot.descuento ? fila(`Descuento (${c.descuentoPct}%)`, '-' + pesos(tot.descuento)) : ''}${fila('+IVA <span class="iva">(16%)</span>', pesos(tot.iva))}${fila('Total', `${pesos(tot.total)} <small>MXN</small>`, 'total')}</table></div>
<div class="gracias">Gracias por hacer negocios con nosotros</div>
${d.borrador ? '<div class="marca"><span>BORRADOR · NO ENVIAR</span></div>' : ''}</main></body></html>`;
}
