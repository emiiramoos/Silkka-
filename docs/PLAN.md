# Plan — Agente cotizador SILKKA

Requisitos completos en `docs/PROMPT.md`. Este documento describe cómo se va a construir.

## Stack
- Node 22 + TypeScript (ESM), `tsx` para desarrollo, `vitest` para pruebas.
- `zod` para validar la ficha técnica y la lista de precios.
- `exceljs` para leer `lista-precios-silkka.xlsx`.
- `playwright` (Chromium) para renderizar el PDF.
- Base de datos y hosting: **pendiente de elección del cliente** (SQLite vs Supabase; Railway / Render / Fly).
- LLM: **pendiente** (Anthropic u OpenAI). Se aísla detrás de una interfaz `LlmClient`.

## Estructura
```
src/
  precios/      carga y validación del xlsx -> snapshot JSON versionado
  motor/        motor de precios puro (sin IO)
  ficha/        esquema zod de la ficha técnica + detección de datos faltantes
  ia/           LlmClient: elegir/validar códigos, nombre y descripción, interpretar ediciones
  pdf/          plantilla (CSS y marcado copiados de cotizador-plantilla.html) + render Playwright
  kapso/        cliente HTTP de Kapso + webhook (firma verificada)
  flujo/        máquina de estados de la cotización y aprobación
  db/           repositorio (folios, cotizaciones, versiones, PDFs)
assets/         plantilla original, logos, fonts/ (Saira, Inter locales, OFL)
```

## 1. Motor de precios (determinista)
- Todo en **centavos enteros** para evitar errores de punto flotante.
- Precio unitario por producto = `Prendas[prenda] + Σ Extras[extra] + Σ Técnicas[técnica]` (cada técnica por zona suma una vez).
- Piezas por producto = Σ tallas. Total de piezas del pedido = Σ de todos los productos.
- Descuento de **Volumen** según el total de piezas del pedido (rango en la pestaña Volumen); se aplica al subtotal de productos, **no** a los cargos fijos.
- **Cargos fijos** (PONCH, pantalla, diseño, urgencia, envío) se suman una vez por pedido. `urgente: true` agrega el código de urgencia. Si urgencia es porcentaje en la hoja, se aplica sobre subtotal de productos tras descuento (a confirmar con el xlsx).
- Base = productos − descuento + cargos. IVA = 16 % de la base. Total = base + IVA. Anticipo = 50 % del total (redondeado a centavo), saldo = total − anticipo.
- Redondeo: half-up a centavo en descuento, IVA y anticipo.
- Si un código no existe o su precio está vacío → `ErrorCotizacion` con la lista de faltantes → se avisa al dueño, no se cotiza.
- Overrides manuales del dueño ("la polo a 230") se guardan como `precioUnitarioManual` en el producto y quedan registrados.
- Pruebas (≥ 6): solo prenda; prenda + extras; jersey full print + bordado + DTF con tallas; umbrales de volumen (justo antes / en el límite); cargos fijos no descontados; urgencia; IVA y anticipo con redondeo; código inexistente; precio vacío; override manual.

## 2. Lista de precios
- `npm run precios:recargar` lee el xlsx, valida con zod (códigos únicos, precios ≥ 0, rangos de volumen sin huecos/traslapes) y escribe `data/precios.json` con hash/versión.
- Cada cotización guarda la versión de precios con la que se calculó.

## 3. PDF idéntico a la plantilla
- Se copia **literal** el bloque CSS de `.sheet` y el marcado de `sheetHTML()` de la plantilla; solo cambia la fuente de datos.
- Fuentes Saira (500/600/700/700i) e Inter (400/500/600) en `assets/fonts/` incrustadas como `@font-face` locales (base64) → no requiere internet.
- Logo blanco embebido. Acento `#00a3ff` configurable por `.env`. Sin emojis.
- Mapeo: una fila por producto (cant. = piezas, P. unitario antes de descuento); los cargos fijos como filas con cantidad 1; columna Técnica con un `.tag` por técnica; fila "Descuento por volumen X %" en totales; IVA siempre; recuadro anticipo/saldo.
- Render: Playwright `page.pdf({format:'Letter', printBackground:true, margin:0})`.
- Prueba visual: snapshot PNG comparado contra la plantilla original renderizada con los mismos datos.

## 4. Flujo y aprobación
Estados: `recopilando` → `borrador` → (`editando` → `borrador` vN+1)* → `aprobada` → `enviada` | `rechazada`.
- Handoff: el diseñador hace POST de la ficha (o la entrega por función interna). Se valida con zod.
- Faltantes (tallas, cantidades, códigos que cambian precio): el agente pregunta al cliente por WhatsApp y actualiza la ficha; la detección de faltantes es determinista, la IA solo redacta la pregunta.
- La IA: valida/elige códigos existentes a partir de la ficha (salida estructurada, verificada contra la lista), escribe nombre y descripción. **Nunca** produce precios.
- Borrador → PDF → WhatsApp del dueño con botones Aprobar / Editar / Rechazar. Los IDs de botón incluyen `cotizacionId` + `versión`; un botón de una versión vieja no aprueba la nueva.
- **Solo el número del dueño (`OWNER_WA`) puede aprobar**; la comprobación está en código, sin bandera para desactivarla. El envío al cliente solo es posible desde el estado `aprobada`.
- Editar: el dueño escribe en lenguaje normal; la IA lo traduce a un parche estructurado (cambiar precio unitario, quitar/agregar cargo, cambiar cantidades/tallas, cambiar texto); el parche se aplica de forma determinista, se recalcula, nueva versión, se reenvía al dueño.
- Webhook idempotente (deduplicar por id de mensaje), firma verificada.
- Folio consecutivo `SLK-0001` asignado al crear el borrador (los rechazados conservan su folio).

## 5. Registro
Tabla `cotizaciones` (id, folio, estado, cliente, ficha JSON, versión actual, totales, versión de precios, timestamps) y `versiones` (pdf, parche aplicado, quién). PDFs en disco o almacenamiento según hosting.

## Fases
1. Motor de precios + pruebas. 2. PDF. 3. Kapso: borrador al dueño + botones. 4. Envío al cliente + registro. 5. Conexión con el agente diseñador.
