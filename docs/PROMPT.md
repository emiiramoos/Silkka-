# Proyecto: Agente cotizador de SILKKA por WhatsApp

## Contexto
SILKKA Publicidad es un taller de sublimado, bordado, DTF y serigrafía en Cancún (silkka.com.mx · IG @silkkapublicidadd · FB facebook.com/SilkkaPublicidad · slogan "Imagina | Crea | Proyecta").
Atendemos clientes por WhatsApp con un **agente diseñador** que platica con el cliente, le manda mockups y ajusta el diseño hasta que el cliente lo aprueba.
Ahora necesito el **agente cotizador**, que entra en acción cuando el diseño ya está aprobado.

Vamos a usar **Kapso** (WhatsApp Business API). Ya tengo cuenta, en el plan gratis.
Antes de escribir código de la integración, lee la documentación actual de Kapso (https://docs.kapso.ai) y dime qué llaves o configuración necesitas de mi parte. No inventes endpoints.

## Qué tiene que hacer (flujo completo)
1. **Handoff del diseñador.** Cuando el cliente aprueba el diseño, el diseñador entrega una **ficha técnica en JSON** (el esquema está abajo) con la imagen del diseño aprobado y todos los detalles de la prenda. La ficha se va llenando durante la plática, no solo mirando la imagen. La lectura de la imagen (visión) sirve únicamente para verificar o completar datos.
2. **Datos que faltan.** Si en la ficha faltan tallas, cantidades o algún dato que cambie el precio, el agente se los pregunta al cliente por WhatsApp antes de cotizar.
3. **Precio con fórmula, no con la IA.** El precio se calcula con código determinista a partir de mi lista de precios (`lista-precios-silkka.xlsx`):
   `precio unitario = Prendas[código] + Σ Extras[código] + Σ Técnicas[código por zona]`
   Luego se aplica el descuento de la pestaña **Volumen** según el total de piezas. Los **Cargos fijos** (ponchado, pantalla, diseño, urgencia, envío) se suman una sola vez por pedido.
   Si un código no existe o su precio está vacío, **no cotices**: avísame a mí qué falta.
   La IA solo hace tres cosas: elegir los códigos a partir de la ficha, escribir el **nombre del producto** (ej. "Jersey cuello V full print") y escribir la **descripción** (tela, corte, cuello, mangas, técnicas por zona, colores, tallas).
4. **PDF.** Genera el PDF con **exactamente el mismo diseño** que `cotizador-plantilla.html`: hoja carta, encabezado negro con el logo, franja de redes, título del evento, tabla, totales con IVA 16%, recuadro de anticipo 50% y saldo, términos, y pie con "Gracias por tu confianza" e "Imagina | Crea | Proyecta". Renderiza esa plantilla con Playwright o Puppeteer en el servidor; no la rediseñes.
5. **Mi aprobación SIEMPRE.** Ninguna cotización llega al cliente sin que yo la apruebe. El borrador en PDF me llega a mi WhatsApp con botones **Aprobar / Editar / Rechazar**:
   - **Aprobar:** se le envía al cliente como documento, con un mensaje corto.
   - **Editar:** yo escribo el cambio en lenguaje normal (ej. "la polo a 230", "quita el ponchado"), se regenera el PDF y me vuelve a llegar.
   - **Rechazar:** no se envía nada.
   Esta regla no se puede desactivar con configuración.
6. **Registro.** Guarda cada cotización con folio consecutivo (SLK-0001…), estado (borrador / aprobada / enviada / rechazada), el cliente y el PDF.

## Tipografías y marca (importante)
- La plantilla usa **Saira** (500, 600, 700 y 700 itálica) e **Inter** (400, 500, 600). Descarga los archivos de fuente (licencia OFL, de Google Fonts) a `assets/fonts/` y cárgalos con `@font-face` locales. El PDF tiene que verse idéntico aunque el servidor no tenga internet.
- Si te adjunto el archivo de la tipografía de mi slogan, úsalo para "Imagina | Crea | Proyecta" y para "Gracias por tu confianza". Si no te lo adjunto, usa Saira 700 itálica como está en la plantilla.
- El logo blanco va sobre el fondo negro (`logo-silkka-blanco.png`). `logo-silkka-negro.png` es para fondos claros.
- Color de acento: `#00a3ff`, configurable.
- Nada de emojis dentro del PDF.

## Ficha técnica (contrato entre diseñador y cotizador)
```json
{
  "cliente": {"nombre": "", "telefono_wa": "", "empresa_o_evento": ""},
  "diseno_aprobado_url": "",
  "productos": [
    {
      "prenda_codigo": "JER-SUB",
      "extras_codigos": ["EX-CUEV", "EX-CONT"],
      "tecnicas": [
        {"codigo": "SUB-FULL", "zona": "toda la prenda"},
        {"codigo": "BOR-CH", "zona": "pecho izquierdo", "detalle": "escudo 8 cm"},
        {"codigo": "DTF-NUM", "zona": "espalda", "detalle": "número y nombre por jugador"}
      ],
      "colores": "azul marino con mangas blancas",
      "tallas": {"CH": 4, "M": 8, "G": 6, "XG": 2},
      "notas": ""
    }
  ],
  "cargos": ["PONCH"],
  "urgente": false
}
```
Valida la ficha con un esquema (zod o similar). Los códigos tienen que existir en la lista de precios.

## Cómo trabajar
- Stack: Node + TypeScript. Antes de elegir la base de datos (SQLite o Supabase) y el hosting (Railway, Render, Fly…), explícame en dos líneas cada opción y espera mi elección.
- Las llaves (Kapso, OpenAI o Anthropic, mi número de WhatsApp) van en `.env`, nunca en el código. Deja un `.env.example`.
- La lista de precios se lee del `.xlsx`. Haz un comando para recargarla cuando yo la actualice.
- Pruebas automáticas para el motor de precios (volumen, extras, cargos fijos, IVA, anticipo) con al menos 6 casos, entre ellos un jersey full print con bordado y DTF.
- **Codex:** usa Codex como segundo par de ojos. Pídele que revise el plan antes de empezar a programar, que revise el motor de precios y el flujo de aprobación cuando estén listos, y que te ayude si te atoras. Si Codex y tú no coinciden en algo importante, avísame.
- Ve por fases y muéstrame cada una funcionando antes de pasar a la siguiente:
  1. Motor de precios + pruebas.
  2. Generador de PDF idéntico a la plantilla (mándame un PDF de ejemplo con la ficha de arriba).
  3. Integración con Kapso: borrador a mi WhatsApp y botones de aprobación.
  4. Envío al cliente y registro.
  5. Conexión con el agente diseñador mediante la ficha.
- Al final dame un README en español: cómo correrlo, cómo actualizar precios y cómo probarlo con mi número.

## Archivos adjuntos
- `cotizador-plantilla.html`: el diseño exacto de la cotización (logo incluido) y los términos y condiciones.
- `logo-silkka-blanco.png` y `logo-silkka-negro.png`
- `lista-precios-silkka.xlsx`: mi lista de precios (Prendas, Extras, Técnicas, Volumen, Cargos fijos).
- (Opcional) el archivo de fuente de mi slogan.
