import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, Check, X, Send, Trophy, ThumbsDown, RotateCcw, Pencil, Download, ExternalLink, MessageCircle, Phone, Mail, StickyNote, Info, Lock,
} from 'lucide-react';
import { api } from '../api.ts';
import { useYo } from '../main.tsx';
import { pesos } from '../../../src/shared/calculo.ts';
import type { Contenido, Estado, Totales } from '../../../src/shared/tipos.ts';
import { Boton, Cargando, EstadoEtiqueta, Tarjeta, claseInput, cx, fechaLarga, haceCuanto, useAviso } from '../components/ui.tsx';

export interface Cot {
  id: number;
  folio: string;
  titulo: string;
  estado: Estado;
  origen: 'manual' | 'whatsapp';
  version: number;
  versionAprobada: number | null;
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
  const [c, setC] = useState<Cot | null>(null);
  const [ocupado, setOcupado] = useState<Accion | null>(null);
  const [confirmar, setConfirmar] = useState<Accion | null>(null);
  const [nota, setNota] = useState('');

  const cargar = useCallback(() => api<Cot>(`/cotizaciones/${id}`).then(setC), [id]);
  useEffect(() => {
    cargar();
  }, [cargar]);
  if (!c) return <Cargando />;

  const hacer = async (accion: Accion) => {
    setConfirmar(null);
    setOcupado(accion);
    try {
      await api(`/cotizaciones/${c.id}/accion`, { body: { accion, version: c.version } });
      avisar(
        {
          aprobar: 'Cotización aprobada. Ya se puede enviar al cliente.',
          rechazar: 'Cotización rechazada. No se enviará.',
          enviar: 'Marcada como enviada al cliente.',
          ganada: '¡Felicidades! Marcada como ganada.',
          perdida: 'Marcada como perdida.',
          reabrir: 'Cotización reabierta.',
        }[accion],
      );
      await cargar();
    } catch (e) {
      avisar((e as Error).message, 'error');
      await cargar();
    } finally {
      setOcupado(null);
    }
  };

  const guardarNota = async () => {
    if (!nota.trim()) return;
    try {
      await api(`/cotizaciones/${c.id}/notas`, { body: { texto: nota } });
      setNota('');
      cargar();
    } catch (e) {
      avisar((e as Error).message, 'error');
    }
  };

  const esDueno = yo.rol === 'dueno';
  const aprobada = c.versionAprobada === c.version && ['aprobada', 'enviada', 'ganada'].includes(c.estado);
  const cerrada = ['ganada', 'perdida', 'rechazada'].includes(c.estado);
  const tel = c.cliente.telefono.replace(/\D/g, '');
  const waTel = tel.length === 10 ? '52' + tel : tel;

  // Siguiente paso, explicado en palabras simples
  const paso: { titulo: string; texto: string; botones: ReactNode } = {
    borrador: {
      titulo: esDueno ? 'Revisa y aprueba' : 'Esperando al dueño',
      texto: esDueno
        ? 'Revisa la hoja. Si todo está bien, apruébala. Si algo no está bien, edítala o recházala.'
        : 'Solo el dueño puede aprobarla. Mientras tanto puedes editarla si falta algo.',
      botones: esDueno ? (
        <>
          <Boton variante="exito" grande icono={<Check className="size-5" />} cargando={ocupado === 'aprobar'} onClick={() => hacer('aprobar')}>
            Aprobar
          </Boton>
          <Link to={`/cotizaciones/${c.id}/editar`}>
            <Boton grande icono={<Pencil className="size-4" />} className="w-full">
              Editar
            </Boton>
          </Link>
          <Boton variante="peligro" grande icono={<X className="size-5" />} onClick={() => setConfirmar('rechazar')}>
            Rechazar
          </Boton>
        </>
      ) : (
        <Link to={`/cotizaciones/${c.id}/editar`}>
          <Boton grande icono={<Pencil className="size-4" />}>
            Editar
          </Boton>
        </Link>
      ),
    },
    aprobada: {
      titulo: 'Lista para enviar',
      texto:
        'El dueño ya la aprobó. Descarga el PDF, mándalo al cliente por WhatsApp y marca que ya se envió. Si la editas, tendrá que aprobarse otra vez.',
      botones: (
        <>
          <Boton variante="primario" grande icono={<Send className="size-4" />} cargando={ocupado === 'enviar'} onClick={() => hacer('enviar')}>
            Ya la envié al cliente
          </Boton>
          {tel && (
            <a href={`https://wa.me/${waTel}?text=${encodeURIComponent(`Hola ${c.cliente.nombre.split(' ')[0]}, te comparto tu cotización ${c.folio} de SILKKA.`)}`} target="_blank" rel="noreferrer">
              <Boton grande icono={<MessageCircle className="size-4" />} className="w-full">
                Abrir WhatsApp
              </Boton>
            </a>
          )}
        </>
      ),
    },
    enviada: {
      titulo: '¿Qué respondió el cliente?',
      texto: 'Cuando el cliente confirme (o diga que no), márcalo aquí para llevar la cuenta.',
      botones: (
        <>
          <Boton variante="exito" grande icono={<Trophy className="size-4" />} cargando={ocupado === 'ganada'} onClick={() => hacer('ganada')}>
            Aceptó: ganada
          </Boton>
          <Boton grande icono={<ThumbsDown className="size-4" />} onClick={() => setConfirmar('perdida')}>
            No aceptó
          </Boton>
        </>
      ),
    },
    ganada: { titulo: '¡Pedido ganado!', texto: 'Esta cotización se convirtió en pedido.', botones: null },
    perdida: {
      titulo: 'No se concretó',
      texto: 'Si el cliente regresa, puedes reabrirla y volver a empezar.',
      botones: (
        <Boton grande icono={<RotateCcw className="size-4" />} cargando={ocupado === 'reabrir'} onClick={() => hacer('reabrir')}>
          Reabrir
        </Boton>
      ),
    },
    rechazada: {
      titulo: 'Rechazada por el dueño',
      texto: 'No se envió al cliente. Puedes reabrirla para corregirla.',
      botones: (
        <Boton grande icono={<RotateCcw className="size-4" />} cargando={ocupado === 'reabrir'} onClick={() => hacer('reabrir')}>
          Reabrir
        </Boton>
      ),
    },
  }[c.estado];

  return (
    <div className="flex flex-col gap-5">
      <Link to="/cotizaciones" className="flex w-fit items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900">
        <ArrowLeft className="size-4" /> Cotizaciones
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-3xl font-bold">{c.cliente.empresaEvento || c.cliente.nombre}</h1>
            <EstadoEtiqueta estado={c.estado} grande />
          </div>
          <p className="mt-1 text-neutral-500">
            {c.folio} · versión {c.version}
            {c.origen === 'whatsapp' && (
              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
                <MessageCircle className="size-3" /> Llegó por WhatsApp
              </span>
            )}
          </p>
        </div>
        <div className="sm:text-right">
          <div className="text-sm text-neutral-500">Total con IVA</div>
          <div className="font-display text-3xl font-bold tabular-nums">{pesos(c.totales.total)}</div>
        </div>
      </div>

      {/* Siguiente paso */}
      <div
        className={cx(
          'rounded-2xl border p-5',
          c.estado === 'borrador' ? 'border-amber-200 bg-amber-50' : c.estado === 'aprobada' ? 'border-sky-200 bg-sky-50' : c.estado === 'ganada' ? 'border-emerald-200 bg-emerald-50' : 'border-neutral-200 bg-white',
        )}
      >
        <div className="flex items-start gap-3">
          <Info className="mt-0.5 size-5 shrink-0 text-neutral-500" />
          <div className="flex-1">
            <h2 className="text-lg font-semibold">{paso.titulo}</h2>
            <p className="text-sm text-neutral-600">{paso.texto}</p>
            {paso.botones && <div className="mt-4 grid gap-2 sm:flex sm:flex-wrap">{paso.botones}</div>}
            {c.estado === 'borrador' && !esDueno && (
              <p className="mt-3 flex items-center gap-1.5 text-xs text-neutral-500">
                <Lock className="size-3.5" /> Ninguna cotización llega al cliente sin la aprobación del dueño.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <a href={`/api/cotizaciones/${c.id}/pdf?v=${c.version}`} target="_blank" rel="noreferrer">
              <Boton icono={<ExternalLink className="size-4" />}>{aprobada ? 'Ver PDF' : 'Ver borrador'}</Boton>
            </a>
            {aprobada && (
              <a href={`/api/cotizaciones/${c.id}/pdf?descargar=1&v=${c.version}`}>
                <Boton icono={<Download className="size-4" />}>Descargar PDF</Boton>
              </a>
            )}
            {!cerrada && c.estado !== 'borrador' && (
              <Link to={`/cotizaciones/${c.id}/editar`}>
                <Boton icono={<Pencil className="size-4" />}>Editar</Boton>
              </Link>
            )}
          </div>
          {!aprobada && !cerrada && (
            <p className="text-xs text-neutral-500">Mientras no esté aprobada, el PDF lleva la marca "BORRADOR · NO ENVIAR".</p>
          )}
          <VistaHoja src={`/api/cotizaciones/${c.id}/hoja?v=${c.version}`} />
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Tarjeta titulo="Cliente" accion={<Link to={`/clientes/${c.cliente.id}`} className="text-sm font-medium text-acento">Ver historial</Link>}>
            <div className="font-semibold">{c.cliente.nombre}</div>
            {c.cliente.empresaEvento && <div className="text-sm text-neutral-500">{c.cliente.empresaEvento}</div>}
            <div className="mt-3 flex flex-col gap-2 text-sm">
              {tel && (
                <a href={`https://wa.me/${waTel}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-neutral-700 hover:text-acento">
                  <Phone className="size-4 text-neutral-400" /> {c.cliente.telefono}
                </a>
              )}
              {c.cliente.correo && (
                <a href={`mailto:${c.cliente.correo}`} className="flex items-center gap-2 text-neutral-700 hover:text-acento">
                  <Mail className="size-4 text-neutral-400" /> {c.cliente.correo}
                </a>
              )}
            </div>
          </Tarjeta>

          <Tarjeta titulo="Resumen">
            <dl className="flex flex-col gap-1.5 text-sm">
              <Fila t="Piezas" v={String(c.totales.piezas)} />
              <Fila t="Subtotal" v={pesos(c.totales.subtotal)} />
              {c.totales.descuento > 0 && <Fila t={`Descuento ${c.contenido.descuentoPct}%`} v={'−' + pesos(c.totales.descuento)} />}
              <Fila t="IVA 16%" v={pesos(c.totales.iva)} />
              <div className="my-1 border-t border-neutral-200" />
              <Fila t="Total" v={pesos(c.totales.total)} fuerte />
              <Fila t={`Anticipo ${c.contenido.anticipoPct}%`} v={pesos(c.totales.anticipo)} />
              <Fila t="Saldo contra entrega" v={pesos(c.totales.saldo)} />
            </dl>
          </Tarjeta>

          <Tarjeta titulo="Historial y notas">
            <div className="mb-4 flex gap-2">
              <input
                className={claseInput}
                placeholder="Escribe una nota para el equipo…"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && guardarNota()}
              />
              <Boton variante="oscuro" onClick={guardarNota} aria-label="Guardar nota">
                <StickyNote className="size-4" />
              </Boton>
            </div>
            <ol className="relative flex flex-col gap-4 border-l border-neutral-200 pl-4">
              {c.eventos.map((e) => (
                <li key={e.id} className="relative">
                  <span className={cx('absolute top-1.5 -left-[21px] size-2.5 rounded-full ring-4 ring-white', e.tipo === 'nota' ? 'bg-acento' : 'bg-neutral-300')} />
                  {e.tipo === 'nota' ? (
                    <div className="rounded-xl bg-sky-50 px-3 py-2 text-sm">
                      <div className="text-xs font-medium text-sky-700">{e.usuario}</div>
                      {e.mensaje}
                    </div>
                  ) : (
                    <p className="text-sm text-neutral-700">{e.mensaje}</p>
                  )}
                  <p className="mt-0.5 text-xs text-neutral-400" title={fechaLarga(e.creado)}>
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
          titulo={confirmar === 'rechazar' ? '¿Rechazar esta cotización?' : '¿Marcar como perdida?'}
          texto={confirmar === 'rechazar' ? 'No se enviará al cliente. Podrás reabrirla después si cambias de opinión.' : 'Quedará en "Sin venta". Podrás reabrirla si el cliente regresa.'}
          boton={confirmar === 'rechazar' ? 'Sí, rechazar' : 'Sí, marcar perdida'}
          alConfirmar={() => hacer(confirmar)}
          alCancelar={() => setConfirmar(null)}
        />
      )}
    </div>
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
    <div ref={caja} className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm" style={{ height: alto * escala }}>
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
      <div role="dialog" aria-modal="true" className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-xl font-bold">{titulo}</h2>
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
