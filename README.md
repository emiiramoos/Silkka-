# NEXUZ · CRM de cotizaciones

Espacios separados para **SILKKA** y **Uniformes PRE**, con una sola cuenta por persona.

Sistema web para que tú y tu equipo **guarden, revisen, aprueben y den seguimiento** a todas las cotizaciones. Funciona en computadora y en celular.

## Cómo funciona (para el equipo)

Al crear una cotización, sigue tres pasos:

1. **¿Para qué empresa?** Se preselecciona la activa y se confirma siempre; si solo tienes acceso a una, se omite este paso.
2. **¿Para quién?** Público en general, Cliente guardado o Nuevo cliente. Público en general exige un título y permite nombre y WhatsApp opcionales. Nuevo cliente trae **Guardar cliente** marcado y muestra fiscales al marcar **Requiere factura**.
3. **Productos y condiciones.** El editor conserva sus cálculos y controles.

El título se puede editar y aparece en tarjetas, listas, detalle y búsqueda; no sale en el PDF.
Los accesos desde un cliente, Repetir pedido y Crear cotización corregida conservan la empresa y omiten los pasos conocidos.
Un cliente nuevo solo aparece en Clientes si marcas **Guardar cliente para futuras compras**.
Si su WhatsApp coincide con uno guardado, aparece un aviso para elegirlo. Las altas manuales
nunca fusionan clientes por teléfono. También puedes guardar al cliente después, desde su cotización.

| Estado | Qué significa |
|---|---|
| **En espera** | Tiene uno de tres sub-pasos: **Falta visto bueno → Lista para enviar → Enviada**. |
| **Aprobada** | El cliente pagó anticipo o total. El pedido está confirmado. |
| **No aprobada** | El cliente no compró. Se puede reabrir con una nueva versión. |
| **Error** | Se capturó mal. Exige motivo y es definitivo. Usa **Crear cotización corregida**. |

- **Las cotizaciones que crea el Asistente de IA necesitan el visto bueno del dueño antes de enviarse.**
  Esta regla no se puede desactivar. Sin visto bueno, el PDF está bloqueado y la vista interna lleva **BORRADOR · NO ENVIAR**,
  incluso si una persona edita la cotización.
- Las cotizaciones creadas por dueño o equipo nacen **En espera / Lista para enviar**, con PDF disponible de inmediato.
  Al crear o editar cada versión manual se congelan banco, términos y vigencia; en las del agente se congelan al dar visto bueno.
- **Atiende** es el nombre del creador, guardado en la copia de la versión desde el alta. No se elige ni se cambia.
  Renombrar un perfil afecta solo cotizaciones nuevas; las anteriores y sus ediciones conservan su nombre original.
- **Aprobar significa registrar un pago**, no dar visto bueno. Se capturan monto, tipo, método, fecha
  y una nota opcional. Se pueden agregar pagos del saldo; nunca se permite cobrar más del total.
- Una edición cambia título, prendas, cargos, descuento, anticipo, entrega y notas.
  Crea una nueva versión lista para enviar si es manual; si es del agente requiere otro visto bueno. El folio y la copia de contacto y fiscales no cambian.
- Si el cliente pagó la versión enviada mientras se preparaba otra, se restaura la enviada y se
  registra la aceptación en el historial. Los cambios anteriores quedan en las versiones guardadas.
- **Error** no se reabre. La corregida tiene nuevo folio, permite corregir o cambiar al cliente y deja
  referencias en ambos historiales: **Reemplaza a… / Corregida en…**.
- Los folios de SILKKA (**SLK-####**) y de Uniformes PRE (solo número, por ejemplo **5995**) son automáticos, fijos y tienen consecutivos independientes; nunca se reutilizan. El dueño puede subir el siguiente folio en Empresas (nunca bajarlo).
- Cada movimiento y pago conserva quién lo registró. Las notas internas solo las ve el equipo.
- Siempre queda al menos un dueño activo. Tras 8 contraseñas incorrectas, la cuenta se bloquea 15 minutos.

### Clientes e historial

Clientes muestra solo fichas guardadas. Puedes buscar por nombre, empresa, teléfono o RFC y filtrar
**Todos / Facturan / No facturan**. La ficha separa pedidos aprobados de otras cotizaciones, muestra
comprado, número de pedidos y último pedido. **Repetir pedido** abre un nuevo formulario con los
mismos productos y condiciones; al guardarlo recibe un folio nuevo.

**Nueva cotización para este cliente** carga contacto y fiscales en solo lectura. La ficha del cliente
se puede editar, pero eso no altera cotizaciones anteriores: cada una conserva su copia.

Si requiere factura, captura RFC en mayúsculas, razón social, régimen fiscal, código postal fiscal,
uso de CFDI y correo para facturas. Los catálogos están en `src/shared/sat.ts`, según los catálogos
[CFDI del SAT](https://www.sat.gob.mx/minisitio/Factura/emite_cfdi.htm), con las claves solicitadas
para el CRM. Se valida formato y pertenencia al catálogo; esto no timbra ni comprueba la situación fiscal ante el SAT.
La hoja agrega razón social y RFC con el mismo estilo de Contacto/Teléfono.

### Pantallas

- **Inicio:** falta visto bueno, listas para enviar y esperando respuesta. Las enviadas hace más de
  tres días muestran **Dar seguimiento**. Cotizado este mes suma cotizaciones; cobrado suma pagos según su fecha.
- **Cotizaciones:** tablero En espera / Aprobadas / No aprobadas / Error, o lista, con filtros por estado y sub-paso.
- **Detalle:** siguiente paso, hoja, contacto y fiscales congelados, pagos, saldo e historial.
- **Clientes:** fichas guardadas e historial de pedidos.
- **Equipo:** todos ven la lista; solo el dueño administra usuarios.

### Roles y acceso

- **Dueño:** hace lo mismo que el equipo; además administra usuarios y da visto bueno a las cotizaciones del agente.
- **Equipo:** crea, edita, envía, registra pagos, marca No aprobada / Error y guarda clientes.
- **Agente de IA:** usuario de WhatsApp, sin contraseña ni acceso web, llamado por defecto **Asistente SILKKA**.

Cada persona ve las cotizaciones y clientes de las empresas que tiene asignadas. Por defecto, usuarios existentes y nuevos tienen acceso a ambas. El dueño cambia los accesos con casillas en **Equipo**. La restricción se valida en el servidor, también para pagos, hojas y PDF.
El dueño crea usuarios con nombre, correo, contraseña temporal y rol dueño/equipo; cambia cualquier nombre visible,
quita o da acceso y restablece contraseñas temporales cerrando las sesiones de esa persona.
Cada persona puede cambiar su contraseña desde Equipo. Siempre debe quedar al menos un dueño activo.
Desactivar al agente bloquea las altas por automatización; nunca se le puede asignar contraseña.

### Empresas y navegación

El selector con nombre y punto de color cambia el espacio tanto en computadora como en celular.
Las rutas son `/silkka/…` y `/pre/…`; Inicio, Cotizaciones, Clientes y métricas pertenecen a la empresa activa.
`/` abre la última empresa usada con acceso (o la primera disponible). Los enlaces anteriores, como
`/cotizaciones/12`, redirigen a la empresa del registro después de validar el permiso.
`/equipo` y `/empresas` son globales. El contexto y hook para la interfaz están en `web/src/empresa.tsx` (`useEmpresa()`).

**Empresas**, disponible solo para el dueño, permite editar nombre, color, contacto, redes, datos bancarios,
formas de pago, vigencia y logo, con vista previa después de guardar. Los logos aceptan PNG/JPG de hasta 1 MB;
se guardan junto al archivo SQLite, en el disco de datos. Las versiones anteriores conservan su copia,
incluido el logo incrustado. SILKKA mantiene su plantilla original; PRE usa esa plantilla con su marca o su nombre si no tiene logo.

El buscador de Inicio y de la barra superior (`Ctrl+K` o `/`) agrupa Clientes, Cotizaciones y
Cotizaciones de clientes que coinciden. Busca sin acentos ni mayúsculas y acepta folios como `12`, `0012` o `slk-12`.
Muestra hasta ocho por grupo y **Ver todas**; se recorre con flechas, Enter y Esc.

### Migración automática

Al abrir una base anterior a NEXUZ, `migrar` crea las empresas y asigna todos los clientes y cotizaciones
existentes a **SILKKA**. Pagos, eventos y versiones conservan su relación con esas cotizaciones; usuarios,
sesiones y hojas históricas se conservan. El siguiente folio SLK se calcula con el mayor valor entre el
contador previo y los folios existentes, incluso si hay huecos o folios eliminados. PRE usa folios numéricos que continúan su consecutivo (empieza en `5995`); las cotizaciones PRE-#### creadas antes conservan su folio.
La migración es idempotente: no restaura permisos retirados ni sobrescribe datos de empresa editados.
Las referencias de automatización anteriores siguen funcionando y las nuevas son únicas dentro de cada empresa.

Los valores `SILKKA_*`, `ACCENT_COLOR` y `VIGENCIA_DIAS` solo se usan para inicializar SILKKA.
Después se editan desde Empresas; cambiar las variables ya no modifica sus datos. PRE inicia con color `#1f2a6b`
y datos de contacto y pago vacíos. La migración comprueba las claves foráneas antes de confirmar el cambio multiempresa.

Al abrir una base existente se agregan los campos y la tabla de pagos sin borrar datos. Los clientes
con al menos una cotización quedan guardados. La migración corre una sola vez para convertir:

| Antes | Ahora |
|---|---|
| borrador | espera / revision |
| aprobada (visto bueno) | espera / lista |
| enviada | espera / enviada |
| ganada | aprobada |
| perdida o rechazada | no_aprobada |

Las ventas antiguas conservan sus importes, copias y versiones. **No se inventan pagos históricos**:
una venta migrada puede mostrar saldo hasta que se registren sus pagos reales. La migración crea el agente si falta y le atribuye las cotizaciones de WhatsApp, conservando usuarios y sesiones.
Las manuales pendientes quedan listas; sus hojas existentes se conservan y las versiones sin hoja se congelan
con los datos disponibles al migrar. El nombre histórico se recupera de la hoja existente o del perfil del creador. Respalda el archivo SQLite antes de actualizar la instalación.

### Importar clientes desde Excel o CSV

En **Clientes → Importar Excel o CSV** (solo el dueño) se sube un `.xlsx` o `.csv` de la empresa activa.
El archivo se lee en el navegador; al servidor solo llegan las filas y no se guarda una copia.

1. **Prueba sin guardar**: muestra cuántos clientes son nuevos, cuántos ya estaban, cuántos se juntan
   por duplicados y cuántos quedan por revisar, y a qué campo va cada columna.
2. **Duplicados del archivo** (mismo RFC o mismo nombre): se elige cuál queda y cuáles se juntan.
   La sugerencia deja juntos los registros, salvo los que traen clave y correo distintos (sucursales).
3. **Importar**: antes de guardar, NEXUZ hace un respaldo automático. Cada importación se puede **deshacer**.

Reglas de limpieza: teléfonos como WhatsApp México (`+52` y 10 dígitos), nombres con mayúscula inicial
(respetando siglas y "SA de CV"), correos en minúsculas. **No se tira nada**: lo que no tiene campo propio
(contactos, teléfono 2, extensiones, estatus, crédito, moneda, columnas desconocidas) y cada problema
encontrado quedan en las **notas internas** del cliente. Los incompletos se importan marcados **Por revisar**
(filtro en Clientes; en la ficha, botón *Ya lo revisé*).

Los clientes que ya existen (misma clave, RFC y nombre, o mismo nombre) **no se borran ni se sobreescriben**;
solo si el dueño marca la casilla se llenan sus campos vacíos. Por eso subir el mismo archivo dos veces no duplica a nadie.

### Respaldos

En **Empresas → Respaldos** el dueño puede **descargar un respaldo** (copia completa de la base en un archivo `.db`)
y **regresar a un respaldo**: uno automático o uno descargado. Los automáticos viven en `/data/respaldos`:
uno **diario** (se guardan los últimos 14 días) y uno antes de cada importación o restauración (los 20 más recientes).

Cada cotización guarda una copia de los datos de la empresa tal como estaban al guardarla o al darle visto bueno,
así su PDF sale igual aunque después cambien el logo, el banco o las condiciones. Los logos se guardan una sola vez
(tabla `imagenes`) y las cotizaciones solo los señalan, para no repetir la imagen en cada una.
Antes de restaurar, NEXUZ guarda el estado actual por si hay que volver. Las sesiones abiertas se conservan.
El respaldo contiene datos personales: guárdalo en un lugar seguro y nunca en el repositorio.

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

El agente de WhatsApp crea cotizaciones con una llamada HTTP; `creado_por` es el usuario con rol `agente`. Llegan como **En espera / Falta visto bueno** y con el ícono de WhatsApp.

1. En `.env` pon una llave larga en `AUTOMATION_TOKEN`.
2. El agente llama:

```bash
curl -X POST https://TU-DOMINIO/api/v1/cotizaciones \
  -H "Authorization: Bearer $AUTOMATION_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "empresa": "silkka",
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
- `empresa` acepta `silkka` o `pre`; si se omite, usa `silkka`. El agente también necesita acceso a esa empresa.
- `referenciaExterna` evita duplicados dentro de la empresa: si el agente manda la misma dos veces, regresa la cotización que ya existe.
- Responde `{ "id", "folio", "estado": "espera", "envio": "revision", "duplicada" }` (si es duplicada, devuelve su estado actual).

### API del flujo

Todas las rutas `/api/…` requieren sesión salvo la automatización y las rutas de acceso.
En listas, métricas, búsqueda y altas de clientes, indica `?empresa=silkka|pre` o la cabecera `X-Empresa`.
Las altas de cotización también aceptan `empresa` en el cuerpo. Se conserva SILKKA como valor por defecto
para integraciones anteriores. Los detalles pueden resolver la empresa por su ID; si se especifica otra,
responden 404, y sin permiso responden 403.

- `GET /api/empresas`: empresas accesibles para la persona.
- `PUT /api/empresas/:clave`: solo dueño; nombre, color, tel, mail, web, dir, fb, ig, tt, titular, banco,
  cuenta, clabe, tarjeta, metodos, vigencia_dias y logo opcional (data URL PNG/JPG; vacío quita el logo).
  Clave, prefijo y consecutivo no son editables.
- `GET /api/empresas/:clave/hoja`: vista previa de los datos guardados, solo dueño.
- `PUT /api/usuarios/:id/empresas`: solo dueño, `{ "empresas": ["silkka", "pre"] }`.
- `GET /api/buscar?empresa=pre&q=texto`: `clientes`, `cotizaciones`, `cotizacionesClientes` y `totales`;
  hasta ocho por grupo. `&todas=1` devuelve todas las coincidencias.

- `GET /api/clientes?q=…&factura=si|no`: solo guardados; omite factura para todos.
- `GET /api/clientes/buscar-telefono?tel=…`: cliente guardado con los mismos últimos 10 dígitos, o `null`.
- `POST /api/clientes`, `GET/PUT /api/clientes/:id`, `POST /api/clientes/:id/guardar`.
- `POST /api/cotizaciones`: `clienteId` para elegir guardado; `cliente` y `guardarCliente` para nuevo;
  `publicoGeneral: true` y `titulo` obligatorio para mostrador. `reemplazaA` vincula una corrección de una cotización en Error.
- `PUT /api/cotizaciones/:id`: `contenido`, `version` y `titulo` opcional. `asignadoA` ya no se acepta.
  `cliente`, `clienteId` y `folio` se rechazan con 400.
- `POST /api/cotizaciones/:id/accion`: `accion`, `version`, `motivo` opcional (obligatorio en Error).
  Acciones: `visto_bueno`, `enviar`, `aprobar`, `no_aprobada`, `reabrir`, `error`.
- `aprobar` exige `pago: { monto, tipo, metodo, fecha, nota? }`. Monto en centavos, tipo `anticipo|total`,
  método `transferencia|efectivo|tarjeta|deposito|otro`, fecha `YYYY-MM-DD` válida.
- `GET /api/usuarios`: lista visible para todos. Solo dueño: `POST /api/usuarios`, `PATCH /api/usuarios/:id`
  con `{ nombre }`, `POST /api/usuarios/:id/activo` con `{ activo }` y `POST /api/usuarios/:id/password` con `{ password }`.
- `POST /api/yo/password`: cambia la contraseña propia y cierra sus sesiones.
- `POST /api/cotizaciones/:id/pagos`: el mismo objeto de pago, solo para Aprobadas.
- `GET /api/cotizaciones?estado=espera&envio=revision`: filtros combinables con `q`.

La automatización reutiliza un cliente **guardado** por teléfono dentro de la misma empresa sin modificar su ficha. Si no encuentra
coincidencia crea uno ocasional, salvo `guardarCliente: true`. Acepta `fiscal` opcional con
`rfc`, `razonSocial`, `regimenFiscal`, `cpFiscal`, `usoCfdi`, `correoFacturacion`; incluirlo activa
`requiereFactura` por defecto. También se pueden enviar estos datos dentro de `cliente` con `requiereFactura: true`.

### Verificación

```bash
npx tsc --noEmit -p .
npx vitest run
npx vite build
```

La prueba con `tests/fixtures/crm-anterior.sql` crea una base poblada con el esquema previo (datos de prueba, sin información personal de producción), migra dos veces y verifica conservación de datos y consecutivo.

Las pruebas del CRM sustituyen el renderizador Chromium para verificar permisos y el HTML que recibe.
La generación visual real del PDF requiere Chromium instalado y un entorno que permita ejecutarlo.

El demo incluye al agente de IA, cotizaciones manuales listas sin visto bueno y cotizaciones de WhatsApp con y sin visto bueno.
Uniformes PRE tiene cinco cotizaciones escolares y empresariales con clientes guardados propios.
También incluye clientes guardados con y sin factura, dos pedidos de un cliente frecuente, venta de
público en general, Error con su corregida, todos los estados/sub-pasos y un envío pendiente de seguimiento.
El RFC empresarial del demo es ficticio y solo ejemplifica el formato.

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

## Publicar en Railway

El proyecto ya trae `Dockerfile` y `railway.json`. Railway arma la imagen sola (con Chromium para los PDF).

1. Crea tu cuenta en railway.com e inicia sesión con GitHub. La tarjeta se pone **ahí**, en *Billing*, nunca se comparte.
2. *New Project* → *Deploy from GitHub repo* → elige este repositorio y la rama que vas a usar.
3. En el servicio, *Settings* → *Volumes* (o clic derecho → *Attach volume*): monta un volumen en **`/data`**.
   Ahí vive la base de datos; sin volumen se borra todo en cada actualización.
4. *Variables*: copia las de `.env.example` **menos `DB_PATH` y `PORT`**, y llena al menos `CLAVE_INSTALACION`, `AUTOMATION_TOKEN`
   y, opcionalmente, los datos iniciales de SILKKA (`SILKKA_*`); después se administran en Empresas. `DB_PATH=/data/silkka.db` y `TRUST_PROXY=1` ya vienen en el Dockerfile.
   Si hay un volumen conectado, la app guarda la base dentro de él aunque `DB_PATH` diga otra cosa; si no hay volumen, la pantalla de entrar muestra un aviso en rojo.
5. *Settings* → *Networking* → *Generate Domain* para tener la dirección (luego puedes poner un dominio propio, p. ej. crm.silkka.com.mx).
6. Abre la dirección, crea la cuenta del dueño con la `CLAVE_INSTALACION` y desde *Equipo* da de alta a tu equipo.

Cada vez que se sube un cambio a esa rama, Railway vuelve a publicar solo, y los datos del volumen se conservan.
