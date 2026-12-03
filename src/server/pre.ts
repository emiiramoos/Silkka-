/** Términos tal como vienen en la cotización original de Uniformes PRE. */
export const TERMINOS_PRE = `Vigencia de la cotización: 15 días hábiles.
Se requiere del 50% de anticipo y saldo contra entrega.
El tiempo de entrega comenzará a correr a partir de que se haya recibido:
- Orden de Compra, cotización con firma de autorización o anticipo.
- Requisición de pedido con la información completa (tallas, cantidades, descripción, tela, bordado, serigrafía, sublimado)
- Boceto revisado y autorizado por el cliente según sea el caso.
Tiempo de entrega: 30 DÍAS HÁBILES.
El tono de la tela puede llegar a tener una pequeña variación.
- Los pantalones se entregan sin dobladillo.
El costo de la paquetería va por cuenta del cliente, si es fuera de Cancún
GARANTÍA: Aplica por defecto de fabricación, el cliente cuenta con 10 días naturales a partir de la fecha en la que recibe su pedido para notificar vía email, cualquier detalle detectada en la prenda.`;

/** Versión anterior (redactada por nosotros); se reemplaza solo si el dueño no la cambió. */
export const TERMINOS_PRE_ANTERIOR = `Vigencia de la cotización: 15 días hábiles.
Se requiere del 50% de anticipo y saldo contra entrega.
El tiempo de entrega comenzará a correr a partir de que se haya recibido:
- Orden de compra, cotización con firma de autorización o anticipo.
- Requisición de pedido con la información completa (tallas, cantidades, descripción, tela, bordado, serigrafía, sublimado).
- Boceto revisado y autorizado por el cliente según sea el caso.
Tiempo de entrega: 30 días hábiles.
El tono de la tela puede llegar a tener una pequeña variación.
Los pantalones se entregan sin dobladillo.
El costo de la paquetería va por cuenta del cliente si es fuera de Cancún.
GARANTÍA: aplica por defecto de fabricación; el cliente cuenta con 10 días naturales a partir de la fecha en que recibe su pedido para notificar vía email cualquier detalle detectado en la prenda.`;

/** Carta PRE: tamaños en puntos reales, sin reducir la escala al imprimir. */
export const ESTILOS_PRE = `
.sheet[data-plantilla="pre"]{font-size:9pt;line-height:1.2}
[data-plantilla="pre"] header{padding-bottom:7px}
[data-plantilla="pre"] .contacto{gap:2px}
[data-plantilla="pre"] h2{font-size:9pt;letter-spacing:.6px;margin-bottom:3px}
[data-plantilla="pre"] .banda{padding:7px 12px}
[data-plantilla="pre"] .datos{gap:2px 10px}
[data-plantilla="pre"] .cliente{display:grid;grid-template-columns:1fr 1fr;gap:2px 14px;margin:8px 0;padding:6px 10px}
[data-plantilla="pre"] .cliente h2,[data-plantilla="pre"] .cliente h3{grid-column:1/-1;margin:0}
[data-plantilla="pre"] .cliente p{margin:0;overflow-wrap:anywhere}
[data-plantilla="pre"] th{padding:5px}
[data-plantilla="pre"] td{padding:5px;line-height:1.15}
[data-plantilla="pre"] .producto b{font-size:9pt}
[data-plantilla="pre"] .descripcion{margin:2px 0}
[data-plantilla="pre"] .producto ul{list-style:none;padding:0;margin:2px 0 0}
[data-plantilla="pre"] .producto li{display:inline;margin:0}
[data-plantilla="pre"] .producto li+li::before{content:" · "}
[data-plantilla="pre"] .resumen{gap:15px;margin-top:8px}
[data-plantilla="pre"] .pago p{margin:2px 0}
[data-plantilla="pre"] .pago h2{margin-top:5px!important}
[data-plantilla="pre"] .pago h2:first-child{margin-top:0!important}
[data-plantilla="pre"] .pago ul{margin:2px 0}
[data-plantilla="pre"] .totales{width:260px;flex-shrink:0;padding:5px}
[data-plantilla="pre"] .importe{padding:2px 4px}
[data-plantilla="pre"] .total{padding:6px;margin:3px 0}
[data-plantilla="pre"] .notas{margin-top:7px}
[data-plantilla="pre"] .terminos{font-size:7.5pt;line-height:1.2;margin-top:7px;padding-top:6px}
[data-plantilla="pre"] .terminos>ul{columns:2;column-gap:22px;margin:0;padding-left:13px}
[data-plantilla="pre"] .terminos li{margin:0 0 3px;break-inside:avoid}
[data-plantilla="pre"] .terminos ul ul{padding-left:12px}
[data-plantilla="pre"] footer{margin-top:7px;padding-top:6px}
`;
