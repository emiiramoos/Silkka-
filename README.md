# CRM de cotizaciones · SILKKA Publicidad

*Imagina | Crea | Proyecta*

Sistema web para que tú y tu equipo **guarden, revisen, aprueben y den seguimiento** a todas las cotizaciones. Funciona en computadora y en celular.

Más adelante, el agente de WhatsApp va a crear cotizaciones **solo**, y caerán aquí como "Por revisar" para que el dueño las apruebe (ver [Conexión con la automatización](#conexión-con-la-automatización)).

## Cómo funciona (para el equipo)

Cada cotización avanza así:

| Paso | Estado | Qué significa | Quién actúa |
|---|---|---|---|
| 1 | **Por revisar** | Se creó (a mano o desde WhatsApp). El cliente todavía no la ve. | El dueño la **aprueba**, la **edita** o la **rechaza**. |
| 2 | **Lista para enviar** | El dueño ya dio el visto bueno. | Cualquiera descarga el PDF, lo manda por WhatsApp y pulsa **"Marcar como enviada"**. |
| 3 | **Enviada** | El cliente ya la tiene. | Cuando responda: **"Marcar como ganada"** o **"Cerrar sin venta"**. |
| 4 | **Ganada** / **Sin venta** | Se cerró. | Si el cliente regresa, se puede **reabrir**. |

Reglas que el sistema hace cumplir siempre:

- **Solo el dueño aprueba o rechaza.** Una cotización no se puede marcar como enviada si no está aprobada.
- **Si alguien edita una cotización aprobada, regresa a "Por revisar"** y hay que aprobarla de nuevo.
- Si dos personas tienen abierta la misma cotización y una la cambia, la otra no puede aprobar la versión vieja.
- **El servidor solo genera el PDF de versiones aprobadas.** Antes de aprobar solo hay una vista previa interna con la marca **"BORRADOR · NO ENVIAR"**.
- Al aprobar, se congelan los datos del negocio de esa versión (banco, términos, vigencia, quién atiende): si después cambias el `.env`, esa cotización no cambia.
- Cada versión queda guardada. Si se edita una cotización ya enviada, el cliente conserva la versión que recibió; si responde sobre esa, se registra **"Aceptó la versión N"** y se restaura exactamente lo que se le mandó.
- Siempre queda al menos un dueño activo. Tras 8 contraseñas incorrectas, la cuenta se bloquea 15 minutos.
- Cada movimiento queda en el **historial**, con quién lo hizo y cuándo. También se pueden dejar **notas** para el equipo.

Pantallas:

- **Inicio:** lo pendiente, lo cotizado y ganado del mes, y la actividad reciente.
- **Cotizaciones:** tablero por estado o lista, con buscador por cliente, evento, folio o teléfono.
- **Detalle:** la hoja de cotización tal como la verá el cliente, botones del siguiente paso, PDF, cliente e historial.
- **Clientes:** se guardan solos al crear cotizaciones (se reconocen por su WhatsApp).
- **Equipo:** el dueño agrega personas y les quita el acceso.

## Correrlo en tu computadora

Necesitas **Node 22.13 o más nuevo**.

```bash
npm install
```

```bash
cp .env.example .env
```

Edita `.env`:

- `CLAVE_INSTALACION`: una clave larga que solo tú conozcas. Se pide **una sola vez**, al crear la cuenta del dueño, para que nadie más pueda crearla.
- Tus datos de contacto y bancarios (salen en el PDF).

```bash
npm run build
```

```bash
npm start
```

Abre http://localhost:3000. La primera vez te pide crear la **cuenta del dueño** (con la clave de instalación).

### Probar con datos de ejemplo

```bash
npm run demo
```

```bash
DB_PATH=data/demo.db npm start
```

Entra con `dueno@silkka.mx` / `silkka2026` (dueño) o `equipo@silkka.mx` / `silkka2026` (equipo).

### Para programar

```bash
npm run dev
```

Abre http://localhost:5173 (las pantallas se recargan solas al guardar cambios).

```bash
npm test
```

## El PDF

La hoja usa **exactamente el diseño de `assets/cotizador-plantilla.html`**: el servidor copia su CSS, sus términos y su logo, y genera el PDF tamaño carta con Chromium (Playwright). Las tipografías Saira e Inter están en `assets/fonts/` (licencia OFL), así que el PDF se ve igual aunque el servidor no tenga internet. Si la hoja se pasa un poco de una carta, se ajusta para caber en una sola hoja.

En el servidor necesitas el navegador de Playwright:

```bash
npx playwright install --with-deps chromium
```

## Conexión con la automatización

El agente de WhatsApp crea cotizaciones con una llamada HTTP. Llegan como **"Por revisar"** y con el ícono de WhatsApp.

1. En `.env` pon una llave larga en `AUTOMATION_TOKEN`.
2. El agente llama:

```bash
curl -X POST https://TU-DOMINIO/api/v1/cotizaciones \
  -H "Authorization: Bearer $AUTOMATION_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "referenciaExterna": "wa-conversacion-123",
    "cliente": { "nombre": "Jorge Canul", "empresaEvento": "Liga Cancún", "telefono": "9982145521", "correo": "" },
    "contenido": {
      "productos": [{
        "id": "p1",
        "nombre": "Jersey cuello V full print",
        "descripcion": "Dry-fit azul marino…",
        "tecnicas": ["Sublimado", "Bordado", "DTF"],
        "cantidad": 20,
        "precioUnitario": 38500
      }],
      "cargos": [{ "id": "c1", "nombre": "Ponchado", "monto": 45000 }],
      "descuentoPct": 5
    },
    "disenoUrl": "https://…/diseno.png",
    "ficha": { "…": "ficha técnica original" }
  }'
```

- Los montos van en **centavos** (`38500` = $385.00), sin IVA. Los porcentajes llevan máximo 2 decimales.
- `tallas` es opcional (`{"CH": 4, "M": 8}`); si se manda, debe sumar exactamente `cantidad`.
- `referenciaExterna` evita duplicados: si el agente manda la misma dos veces, regresa la cotización que ya existe.
- Responde `{ "id", "folio", "estado": "borrador", "duplicada" }`.

## Estructura

```
src/shared/     tipos, estados y cálculo de totales (centavos, IVA 16 %, anticipo 50 %)
src/server/     API (Hono), base de datos (SQLite), sesiones, hoja y PDF
web/            pantallas (React + Tailwind)
assets/         plantilla original, logos y tipografías
scripts/        datos de ejemplo
tests/          pruebas automáticas
docs/           requisitos y plan del cotizador automático
```

La base de datos es un archivo SQLite (`data/silkka.db`). En el hosting debe vivir en un **disco persistente**.

En el hosting, la cookie de sesión siempre va con `Secure` (solo HTTPS). Si el servidor está detrás de un proxy (Railway, Cloudflare), pon `TRUST_PROXY=1` en `.env` para que el límite de intentos use la IP real.
