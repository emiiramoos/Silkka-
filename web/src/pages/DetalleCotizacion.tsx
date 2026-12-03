import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, Check, X, Send, Trophy, ThumbsDown, RotateCcw, Pencil, Download, ExternalLink, MessageCircle, Phone, Mail, StickyNote, Info, Lock, Maximize2,
} from 'lucide-react';
import { api } from '../api.ts';
import { useYo } from '../main.tsx';
import { pesos } from '../../../src/shared/calculo.ts';
import type { Contenido, Estado, Totales } from '../../../src/shared/tipos.ts';
import { Boton, Cargando, ErrorCarga, EstadoEtiqueta, Tarjeta, claseEnlace, claseInput, cx, fechaLarga, haceCuanto, useAviso, useCarga } from '../components/ui.tsx';
import { Progreso } from '../components/Progreso.tsx';

export interface Cot {
  id: number;
  folio: string;
  titulo: string;
  estado: Estado;
  origen: 'manual' | 'whatsapp';
  version: number;
  versionAprobada: number | null;
  versionEnviada: number | null;
  clienteTieneOtraVersion: { version: number; total: number } | null;
  disenoUrl: string | null;
  asignadoA: number | null;
  creado: string;
  actualizado: string;
  cliente: { id: number; nombre: string; empresaEvento: string; telefono: string; correo: string };
  contenido: Contenido;
  totales: Totales;
  eventos: { id: number; tipo: string; mensaje: string; creado: string; usuario: string | null }[];
}

type Accion = 'aprobar' | 'rechazar' | 'enviar' | 'ganada' | 'perdida' | 'reabrir';

export function DetalleCotizacion() {
  const { id } = useParams();
  const yo = useYo();
  const avisar = useAviso();
  const { datos: c, error, recargar, reintentar } = useCarga<Cot>(`/cotizaciones/${id}`);
  const [ocupado, setOcupado] = useState<Accion | null>(null);
  const [confirmar, setConfirmar] = useState<Accion | null>(null);
  const [nota, setNota] = useState('');
  const [guardandoNota, setGuardandoNota] = useState(false);

  if (error) return <ErrorCarga texto={error} reintentar={reintentar} />;
  if (!c) return <Cargando />;

  const hacer = async (accion: Accion) => {
    setConfirmar(null);
    setOcupado(accion);
    try {
      await api(`/cotizaciones/${c.id}/accion`, { body: { accion, version: c.version } });
      avisar(
        {
          aprobar: 'Aprobada. Ya se puede mandar al cliente.',
          rechazar: 'Rechazada. No se enviará al cliente.',
          enviar: 'Listo: marcada como enviada.',
          ganada: '¡Felicidades! Marcada como ganada.',
          perdida: 'Cerrada sin venta.',
          reabrir: 'Reabierta. Regresó a "Por revisar".',
        }[accion],
      );
    } catch (e) {
      avisar((e as Error).message, 'error');
    } finally {
      recargar();
      setOcupado(null);
    }
  };

  const guardarNota = async () => {
    if (!nota.trim()) return;
    setGuardandoNota(true);
    try {
      await api(`/cotizaciones/${c.id}/notas`, { body: { texto: nota } });
      setNota('');
      avisar('Nota guardada.');
      recargar();
    } catch (e) {
      avisar((e as Error).message, 'error');
    } finally {
      setGuardandoNota(false);
    }
  };

  const esDueno = yo.rol === 'dueno';
  const aprobada = c.versionAprobada === c.version && ['aprobada', 'enviada', 'ganada'].includes(c.estado);
  const cerrada = ['ganada', 'perdida', 'rechazada'].includes(c.estado);
  const tel = c.cliente.telefono.replace(/\D/g, '');
  const waTel = tel.length === 10 ? '52' + tel : tel;
  const pdf = (v: number, descargar = false) => `/api/cotizaciones/${c.id}/pdf?v=${v}${descargar ? '&descargar=1' : ''}`;
  const otra = c.clienteTieneOtraVersion;
  const urlWhatsApp = `https://wa.me/${waTel}?text=${encodeURIComponent(`Hola ${c.cliente.nombre.split(' ')[0]}, te comparto tu cotización ${c.folio} de SILKKA.`)}`;
  const editar = (
    <Link to={`/cotizaciones/${c.id}/editar`} className="contents">
      <Boton grande icono={<Pencil className="size-4" />} className="w-full">
        Editar
      </Boton>
    </Link>
  );

  // Siguiente paso, explicado en palabras simples
  const paso: { titulo: string; texto: ReactNode; botones: ReactNode; tono: string } = {
    borrador: {
      titulo: esDueno ? 'Revisa y aprueba' : 'Esperando al dueño',
      texto: esDueno
        ? 'Revisa productos, cantidades y precios. Si todo está bien, apruébala. Si no, edítala o recházala.'
        : 'Solo el dueño puede aprobarla. Mientras tanto puedes editarla si falta algo.',
      tono: 'border-amber-200 bg-amber-50',
      botones: esDueno ? (
        <div className="flex flex-col gap-2 sm:max-w-md">
          <Boton variante="exito" grande icono={<Check className="size-5" />} cargando={ocupado === 'aprobar'} onClick={() => hacer('aprobar')} className="w-full">
            Aprobar versión {c.version}
          </Boton>
          <div className="grid grid-cols-2 gap-2">
            {editar}
            <Boton variante="peligro" grande icono={<X className="size-5" />} onClick={() => setConfirmar('rechazar')} className="w-full">
              Rechazar
            </Boton>
          </div>
        </div>
      ) : (
        <div className="sm:max-w-xs">{editar}</div>
      ),
    },
    aprobada: {
      titulo: 'Lista para enviar',
      texto: 'El dueño ya la aprobó. Sigue estos 3 pasos:',
      tono: 'border-sky-200 bg-sky-50',
      botones: (
        <ol className="flex flex-col gap-2 sm:max-w-md">
          <PasoEnvio n={1} texto="Descarga el PDF">
            <a href={pdf(c.version, true)} className="contents">
              <Boton variante="primario" grande icono={<Download className="size-4" />} className="w-full">
                Descargar PDF
              </Boton>
            </a>
          </PasoEnvio>
          {tel && (
            <PasoEnvio n={2} texto="Abre el chat del cliente y adjunta el PDF">
              <a href={urlWhatsApp} target="_blank" rel="noreferrer" className="contents">
                <Boton grande icono={<MessageCircle className="size-4" />} className="w-full">
                  Abrir WhatsApp
                </Boton>
              </a>
            </PasoEnvio>
          )}
          <PasoEnvio n={tel ? 3 : 2} texto="Cuando ya lo tenga el cliente">
            <Boton grande icono={<Send className="size-4" />} cargando={ocupado === 'enviar'} onClick={() => hacer('enviar')} className="w-full">
              Marcar como enviada
            </Boton>
          </PasoEnvio>
        </ol>
      ),
    },
    enviada: {
      titulo: '¿Qué respondió el cliente?',
      texto: 'Cuando el cliente confirme (o diga que no), márcalo aquí para llevar la cuenta.',
      tono: 'border-violet-200 bg-violet-50',
      botones: (
        <div className="grid gap-2 sm:max-w-md sm:grid-cols-2">
          <Boton variante="exito" grande icono={<Trophy className="size-4" />} cargando={ocupado === 'ganada'} onClick={() => hacer('ganada')}>
            Marcar como ganada
          </Boton>
          <Boton grande icono={<ThumbsDown className="size-4" />} onClick={() => setConfirmar('perdida')}>
            Cerrar sin venta
          </Boton>
        </div>
      ),
    },
    ganada: { titulo: '¡Pedido ganado!', texto: 'Esta cotización se convirtió en pedido.', tono: 'border-emerald-200 bg-emerald-50', botones: null },
    perdida: {
      titulo: 'Cerrada sin venta',
      texto: 'Si el cliente regresa, puedes reabrirla y volver a empezar.',
      tono: 'border-neutral-200 bg-white',
      botones: (
        <Boton grande icono={<RotateCcw className="size-4" />} cargando={ocupado === 'reabrir'} onClick={() => hacer('reabrir')}>
          Reabrir
        </Boton>
      ),
    },
    rechazada: {
      titulo: 'Rechazada por el dueño',
      texto: 'No se envió al cliente. Puedes reabrirla para corregirla.',
      tono: 'border-red-200 bg-red-50',
      botones: (
        <Boton grande icono={<RotateCcw className="size-4" />} cargando={ocupado === 'reabrir'} onClick={() => hacer('reabrir')}>
          Reabrir
        </Boton>
      ),
    },
  }[c.estado];

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <Link to="/cotizaciones" className="flex w-fit items-center gap-1 text-sm text-neutral-600 hover:text-neutral-900">
        <ArrowLeft className="size-4" /> Cotizaciones
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h1 className="font-display text-[28px] leading-tight font-bold md:text-[32px]">{c.cliente.empresaEvento || c.cliente.nombre}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-neutral-500">
            <EstadoEtiqueta estado={c.estado} />
            <span className="whitespace-nowrap">
              {c.folio} · versión {c.version}
            </span>
            {c.origen === 'whatsapp' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                <MessageCircle className="size-3" /> Llegó por WhatsApp
              </span>
            )}
          </div>
        </div>
        <div className="sm:text-right">
          <div className="text-xs text-neutral-500">Total con IVA</div>
          <div className="font-display text-[28px] leading-tight font-bold tabular-nums">{pesos(c.totales.total)}</div>
        </div>
      </div>

      <div className="rounded-xl border border-neutral-200 bg-white px-3 py-3 md:px-5">
        <Progreso estado={c.estado} />
      </div>

      {/* En celular, lo que se cotiza va antes de aprobar: la hoja carta no se lee a ese tamaño */}
      {c.estado === 'borrador' && (
        <div className="lg:hidden">
          <ResumenProductos c={c} />
        </div>
      )}

      {otra && (
        <div className="rounded-xl border border-violet-200 bg-violet-50 p-4 md:p-5">
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 size-5 shrink-0 text-violet-700" />
            <div className="min-w-0 flex-1">
              <h2 className="font-sans text-base font-semibold">El cliente tiene la versión {otra.version}</h2>
              <p className="text-sm text-neutral-700">
                Le enviaron la versión {otra.version} ({pesos(otra.total)}). Esta versión {c.version} todavía no la ve. Si el cliente responde sobre la que ya tiene, regístralo aquí:
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Boton variante="exito" icono={<Trophy className="size-4" />} cargando={ocupado === 'ganada'} onClick={() => hacer('ganada')}>
                  Aceptó la versión {otra.version}
                </Boton>
                <Boton icono={<ThumbsDown className="size-4" />} onClick={() => setConfirmar('perdida')}>
                  Cerrar sin venta
                </Boton>
                <a href={pdf(otra.version)} target="_blank" rel="noreferrer" className={cx(claseEnlace, 'inline-flex min-h-10 items-center gap-1 px-2 text-sm')}>
                  <ExternalLink className="size-4" /> Ver la que tiene
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Siguiente paso */}
      <section className={cx('rounded-xl border p-4 md:p-5', paso.tono)} aria-label="Siguiente paso">
        <div className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">Siguiente paso</div>
        <h2 className="mt-0.5 font-sans text-lg font-semibold">{paso.titulo}</h2>
        <p className="text-sm text-neutral-700">{paso.texto}</p>
        {paso.botones && <div className="mt-3">{paso.botones}</div>}
        {c.estado === 'borrador' && (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-neutral-600">
            <Lock className="size-3.5" /> Ninguna cotización llega al cliente sin la aprobación del dueño.
          </p>
        )}
      </section>

      {c.estado !== 'borrador' && (
        <div className="lg:hidden">
          <ResumenProductos c={c} />
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto font-sans text-base font-semibold">{aprobada ? 'Hoja para el cliente' : 'Vista previa (interna)'}</h2>
            {aprobada ? (
              <>
                <a href={pdf(c.version)} target="_blank" rel="noreferrer">
                  <Boton icono={<ExternalLink className="size-4" />}>Ver PDF</Boton>
                </a>
                <a href={pdf(c.version, true)}>
                  <Boton icono={<Download className="size-4" />}>Descargar</Boton>
                </a>
              </>
            ) : (
              <a href={`/api/cotizaciones/${c.id}/hoja?v=${c.version}`} target="_blank" rel="noreferrer">
                <Boton icono={<Maximize2 className="size-4" />}>Ver en grande</Boton>
              </a>
            )}
            {!cerrada && c.estado !== 'borrador' && (
              <Link to={`/cotizaciones/${c.id}/editar`}>
                <Boton icono={<Pencil className="size-4" />}>Editar</Boton>
              </Link>
            )}
          </div>
          {!aprobada && !cerrada && (
            <p className="flex items-center gap-1.5 text-xs text-neutral-600">
              <Lock className="size-3.5" /> El PDF para el cliente se habilita cuando el dueño aprueba. Mientras, la vista lleva la marca "BORRADOR · NO ENVIAR".
            </p>
          )}
          <VistaHoja src={`/api/cotizaciones/${c.id}/hoja?v=${c.version}`} />
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Tarjeta titulo="Cliente" accion={<Link to={`/clientes/${c.cliente.id}`} className={cx(claseEnlace, 'text-sm')}>Ver historial</Link>}>
            <div className="font-semibold">{c.cliente.nombre}</div>
            {c.cliente.empresaEvento && <div className="text-sm text-neutral-500">{c.cliente.empresaEvento}</div>}
            <div className="mt-3 flex flex-col gap-1 text-sm">
              {tel && (
                <a href={`https://wa.me/${waTel}`} target="_blank" rel="noreferrer" className="flex min-h-9 items-center gap-2 text-neutral-700 hover:text-acento-texto">
                  <Phone className="size-4 text-neutral-400" /> {c.cliente.telefono}
                </a>
              )}
              {c.cliente.correo && (
                <a href={`mailto:${c.cliente.correo}`} className="flex min-h-9 items-center gap-2 text-neutral-700 hover:text-acento-texto">
                  <Mail className="size-4 text-neutral-400" /> {c.cliente.correo}
                </a>
              )}
            </div>
          </Tarjeta>

          <div className="hidden lg:block">
            <ResumenProductos c={c} />
          </div>

          <Tarjeta titulo="Historial y notas">
            <label className="mb-4 block">
              <span className="text-sm font-medium text-neutral-700">Nota interna</span>
              <textarea
                className={cx(claseInput, 'mt-1 min-h-20 resize-y')}
                placeholder="Ej. El cliente pidió cambiar el color del cuello"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && guardarNota()}
              />
              <span className="mt-1 flex items-center justify-between gap-2">
                <span className="text-xs text-neutral-500">Solo la ve el equipo. El cliente nunca la ve.</span>
                <Boton variante="oscuro" onClick={guardarNota} cargando={guardandoNota} disabled={!nota.trim()} icono={<StickyNote className="size-4" />}>
                  Guardar nota
                </Boton>
              </span>
            </label>
            <ol className="relative flex flex-col gap-4 border-l border-neutral-200 pl-4">
              {c.eventos.map((e) => (
                <li key={e.id} className="relative">
                  <span className={cx('absolute top-1.5 -left-[21px] size-2.5 rounded-full ring-4 ring-white', e.tipo === 'nota' ? 'bg-acento' : 'bg-neutral-300')} />
                  {e.tipo === 'nota' ? (
                    <div className="rounded-lg bg-acento-claro px-3 py-2 text-sm">
                      <div className="text-xs font-semibold text-acento-texto">Nota de {e.usuario}</div>
                      {e.mensaje}
                    </div>
                  ) : (
                    <p className="text-sm text-neutral-700">{e.mensaje}</p>
                  )}
                  <p className="mt-0.5 text-xs text-neutral-500" title={fechaLarga(e.creado)}>
                    {haceCuanto(e.creado)}
                  </p>
                </li>
              ))}
            </ol>
          </Tarjeta>
        </div>
      </div>

      {confirmar && (
        <Confirmacion
          titulo={confirmar === 'rechazar' ? '¿Rechazar esta cotización?' : '¿Cerrar sin venta?'}
          texto={confirmar === 'rechazar' ? 'No se enviará al cliente. Podrás reabrirla después si cambias de opinión.' : 'Quedará en "Sin venta". Podrás reabrirla si el cliente regresa.'}
          boton={confirmar === 'rechazar' ? 'Sí, rechazar' : 'Sí, cerrar sin venta'}
          alConfirmar={() => hacer(confirmar)}
          alCancelar={() => setConfirmar(null)}
        />
      )}
    </div>
  );
}

function PasoEnvio({ n, texto, children }: { n: number; texto: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white text-sm font-bold text-sky-800 ring-1 ring-sky-200">{n}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-xs text-neutral-600">{texto}</span>
        {children}
      </div>
    </li>
  );
}

/** Lo que se cotiza, legible en cualquier pantalla. */
function ResumenProductos({ c }: { c: Cot }) {
  const t = c.totales;
  return (
    <Tarjeta titulo={`Qué se cotiza · ${t.piezas} piezas`}>
      <ul className="flex flex-col divide-y divide-neutral-100">
        {c.contenido.productos.map((p) => (
          <li key={p.id} className="py-2.5 first:pt-0">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-medium">{p.nombre}</div>
                <div className="text-xs text-neutral-500 tabular-nums">
                  {p.cantidad} × {pesos(p.precioUnitario)}
                  {p.tecnicas.length > 0 && ` · ${p.tecnicas.join(', ')}`}
                </div>
                {p.tallas && Object.values(p.tallas).some(Boolean) && (
                  <div className="text-xs text-neutral-500">
                    Tallas: {Object.entries(p.tallas).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(' · ')}
                  </div>
                )}
              </div>
              <div className="font-semibold tabular-nums">{pesos(p.precioUnitario * p.cantidad)}</div>
            </div>
          </li>
        ))}
        {c.contenido.cargos.map((x) => (
          <li key={x.id} className="flex justify-between gap-3 py-2.5 text-sm">
            <span>
              {x.nombre} <span className="text-xs text-neutral-500">· por pedido</span>
            </span>
            <span className="font-semibold tabular-nums">{pesos(x.monto)}</span>
          </li>
        ))}
      </ul>
      <dl className="mt-2 flex flex-col gap-1.5 border-t border-neutral-200 pt-3 text-sm">
        <Fila t="Subtotal" v={pesos(t.subtotal)} />
        {t.descuento > 0 && <Fila t={`Descuento ${c.contenido.descuentoPct}% (productos)`} v={'−' + pesos(t.descuento)} />}
        <Fila t="IVA 16%" v={pesos(t.iva)} />
        <Fila t="Total" v={pesos(t.total)} fuerte />
        <Fila t={`Anticipo ${c.contenido.anticipoPct}%`} v={pesos(t.anticipo)} />
        <Fila t="Saldo contra entrega" v={pesos(t.saldo)} />
      </dl>
      {(c.contenido.entrega || c.contenido.notasCliente) && (
        <div className="mt-3 flex flex-col gap-1 rounded-lg bg-neutral-50 p-3 text-xs text-neutral-600">
          {c.contenido.entrega && (
            <div>
              <span className="font-semibold">Entrega:</span> {c.contenido.entrega}
            </div>
          )}
          {c.contenido.notasCliente && (
            <div className="whitespace-pre-line">
              <span className="font-semibold">Notas para el cliente:</span> {c.contenido.notasCliente}
            </div>
          )}
        </div>
      )}
    </Tarjeta>
  );
}

const Fila = ({ t, v, fuerte }: { t: string; v: string; fuerte?: boolean }) => (
  <div className={cx('flex justify-between gap-3', fuerte && 'text-base font-semibold')}>
    <dt className={fuerte ? '' : 'text-neutral-500'}>{t}</dt>
    <dd className="tabular-nums">{v}</dd>
  </div>
);

/** Muestra la hoja tamaño carta (816 px) escalada al ancho disponible. */
export function VistaHoja({ src }: { src: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);
  const [alto, setAlto] = useState(1056);
  useEffect(() => {
    const el = caja.current!;
    const ro = new ResizeObserver(() => setEscala(Math.min(1, el.clientWidth / 816)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={caja} className="overflow-hidden rounded-xl border border-neutral-200 bg-white" style={{ height: alto * escala }}>
      <iframe
        title="Vista de la cotización"
        src={src}
        onLoad={(e) => setAlto(Math.max(1056, e.currentTarget.contentDocument?.documentElement.scrollHeight ?? 1056))}
        style={{ width: 816, height: alto, transform: `scale(${escala})`, transformOrigin: 'top left', border: 0 }}
      />
    </div>
  );
}

function Confirmacion({ titulo, texto, boton, alConfirmar, alCancelar }: { titulo: string; texto: string; boton: string; alConfirmar: () => void; alCancelar: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && alCancelar();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [alCancelar]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={alCancelar}>
      <div role="dialog" aria-modal="true" aria-label={titulo} className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-sans text-lg font-semibold">{titulo}</h2>
        <p className="mt-2 text-sm text-neutral-600">{texto}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Boton onClick={alCancelar}>Cancelar</Boton>
          <Boton variante="oscuro" onClick={alConfirmar} autoFocus>
            {boton}
          </Boton>
        </div>
      </div>
    </div>
  );
}
