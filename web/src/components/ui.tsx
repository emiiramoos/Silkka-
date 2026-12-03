import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { CheckCircle2, AlertCircle, Loader2, RotateCw } from 'lucide-react';
import { api } from '../api.ts';
import { ESTADO_INFO, type Estado } from '../../../src/shared/tipos.ts';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Variante = 'primario' | 'secundario' | 'peligro' | 'exito' | 'fantasma' | 'oscuro';
const VAR: Record<Variante, string> = {
  primario: 'nx-accion bg-acento text-white hover:bg-acento-oscuro border-acento font-semibold',
  secundario: 'bg-superficie text-neutral-900 border-neutral-300 hover:bg-neutral-50',
  peligro: 'bg-superficie text-red-700 border-red-200 hover:bg-red-50',
  exito: 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800',
  fantasma: 'bg-transparent border-transparent text-neutral-600 hover:bg-neutral-200/60',
  oscuro: 'bg-tinta text-white border-tinta hover:bg-neutral-800',
};

export function Boton({
  variante = 'secundario',
  cargando,
  icono,
  grande,
  className,
  children,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; cargando?: boolean; icono?: ReactNode; grande?: boolean }) {
  return (
    <button
      {...p}
      disabled={p.disabled || cargando}
      className={cx(
        'nx-control inline-flex items-center justify-center gap-2 rounded-full border font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap',
        grande ? 'min-h-12 px-5 text-base' : 'min-h-10 px-4 text-sm',
        VAR[variante],
        className,
      )}
    >
      {cargando ? <Loader2 className="size-4 animate-spin" /> : icono}
      {children}
    </button>
  );
}

export function Campo({ etiqueta, ayuda, error, children, className }: { etiqueta: string; ayuda?: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block min-w-0', className)} data-error={error ? '' : undefined}>
      <span className="text-sm font-medium text-neutral-700">{etiqueta}</span>
      <div className="mt-1">{children}</div>
      {ayuda && !error && <span className="mt-1 block text-xs text-neutral-500">{ayuda}</span>}
      {error && (
        <span className="mt-1 flex items-center gap-1 text-xs font-medium text-red-700" role="alert">
          <AlertCircle className="size-3.5 shrink-0" />
          {error}
        </span>
      )}
    </label>
  );
}

export const claseInput =
  'w-full min-w-0 min-h-11 rounded-xl border border-neutral-300 bg-superficie px-3 py-2 text-[16px] outline-none focus:border-acento focus:ring-2 focus:ring-acento/20 placeholder:text-neutral-400 aria-[invalid=true]:border-red-400 aria-[invalid=true]:ring-red-100';

const COLOR_ESTADO: Record<Estado, string> = {
  espera:'bg-amber-100 text-amber-800 ring-amber-200', aprobada:'bg-emerald-100 text-emerald-800 ring-emerald-200',
  no_aprobada:'bg-neutral-100 text-neutral-700 ring-neutral-300', error:'bg-neutral-200 text-neutral-600 ring-neutral-300',
};
export const PUNTO_ESTADO: Record<Estado, string> = { espera:'bg-amber-500', aprobada:'bg-emerald-500', no_aprobada:'bg-neutral-400', error:'bg-neutral-500' };

export function EstadoEtiqueta({ estado, grande }: { estado: Estado; grande?: boolean }) {
  return (
    <span
      data-estado={estado} title={ESTADO_INFO[estado].ayuda}
      className={cx('inline-flex items-center gap-1.5 rounded-full ring-1 font-medium whitespace-nowrap', grande ? 'px-3 py-1 text-sm' : 'px-2.5 py-0.5 text-xs', COLOR_ESTADO[estado])}
    >
      <span className={cx('size-1.5 rounded-full', PUNTO_ESTADO[estado])} />
      {ESTADO_INFO[estado].nombre}
    </span>
  );
}

export function Tarjeta({ titulo, accion, children, className }: { titulo?: ReactNode; accion?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('nx-tarjeta min-w-0 rounded-3xl border border-neutral-200 bg-superficie p-5 md:p-6', className)}>
      {(titulo || accion) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          {titulo && <h2 className="font-sans text-base font-semibold">{titulo}</h2>}
          {accion}
        </div>
      )}
      {children}
    </section>
  );
}

/** Título de página: Sora, mismo tamaño en todas las pantallas. */
export function TituloPagina({ children, sub, accion }: { children: ReactNode; sub?: ReactNode; accion?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-[28px] leading-tight font-bold md:text-[32px]">{children}</h1>
        {sub && <p className="mt-0.5 text-sm text-neutral-500">{sub}</p>}
      </div>
      {accion}
    </div>
  );
}

/** Enlace de texto en el azul legible. */
export const claseEnlace = 'font-medium text-acento-texto hover:underline underline-offset-2';

export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <div className="nx-esqueleto" role="status" aria-label={texto}>
      <span className="sr-only">{texto}</span>
      <div /><div /><div />
    </div>
  );
}

export function Vacio({ icono, titulo, texto, accion }: { icono: ReactNode; titulo: string; texto?: string; accion?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-neutral-300 bg-superficie/60 px-4 py-8 text-center md:py-10">
      <div className="grid size-8 place-items-center rounded-full bg-neutral-100 text-neutral-500 [&>svg]:size-4">{icono}</div>
      <h3 className="font-sans text-base font-semibold">{titulo}</h3>
      {texto && <p className="max-w-sm text-sm text-neutral-500">{texto}</p>}
      {accion && <div className="mt-1">{accion}</div>}
    </div>
  );
}

/** Pantalla de error con salida: nunca dejamos a nadie viendo un "Cargando…" para siempre. */
export function ErrorCarga({ texto, reintentar }: { texto: string; reintentar?: () => void }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-xl border border-red-200 bg-superficie px-6 py-10 text-center">
      <div className="grid size-10 place-items-center rounded-full bg-red-50 text-red-700">
        <AlertCircle className="size-5" />
      </div>
      <p className="font-medium text-neutral-900">{texto}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {reintentar && (
          <Boton onClick={reintentar} icono={<RotateCw className="size-4" />}>
            Intentar de nuevo
          </Boton>
        )}
        <a href="/" className="inline-flex min-h-10 items-center rounded-xl px-4 text-sm font-medium text-neutral-600 hover:bg-neutral-200/60">
          Ir al inicio
        </a>
      </div>
    </div>
  );
}

/**
 * Carga datos de la API. Maneja error y reintento, y descarta respuestas de una ruta anterior
 * (si cambias de cotización rápido, no se mezclan).
 */
export function useCarga<T>(ruta: string | null) {
  const [estado, setEstado] = useState<{ ruta: string | null; datos?: T; error?: string }>({ ruta: null });
  const [n, setN] = useState(0);
  const actual = useRef(ruta);
  actual.current = ruta;
  useEffect(() => {
    if (!ruta) return;
    let vigente = true;
    api<T>(ruta)
      .then((datos) => vigente && actual.current === ruta && setEstado({ ruta, datos }))
      .catch((e: Error) =>
        vigente && actual.current === ruta &&
        setEstado({ ruta, error: e.message === 'Failed to fetch' ? 'No hay conexión con el servidor.' : e.message }),
      );
    return () => {
      vigente = false;
    };
  }, [ruta, n]);
  const recargar = useCallback(() => setN((x) => x + 1), []);
  const reintentar = useCallback(() => {
    setEstado({ ruta: null });
    setN((x) => x + 1);
  }, []);
  const deEstaRuta = estado.ruta === ruta;
  return {
    datos: deEstaRuta ? estado.datos : undefined,
    error: deEstaRuta ? estado.error : undefined,
    recargar,
    reintentar,
    setDatos: (d: T) => setEstado({ ruta, datos: d }),
  };
}

// ---------- Avisos ----------
type Aviso = { id: number; texto: string; tipo: 'ok' | 'error' };
const CtxAviso = createContext<(texto: string, tipo?: 'ok' | 'error') => void>(() => {});
export const useAviso = () => useContext(CtxAviso);

export function ProveedorAvisos({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const avisar = useCallback((texto: string, tipo: 'ok' | 'error' = 'ok') => {
    const id = Date.now() + Math.random();
    setAvisos((a) => [...a, { id, texto, tipo }]);
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), tipo === 'error' ? 6000 : 3000);
  }, []);
  return (
    <CtxAviso.Provider value={avisar}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--alto-barra)+env(safe-area-inset-bottom)+12px)] z-50 flex flex-col items-center gap-2 px-4 md:bottom-6" role="status">
        {avisos.map((a) => (
          <div
            key={a.id}
            className={cx(
              'pointer-events-auto flex max-w-md items-center gap-2 rounded-xl px-4 py-3 text-sm text-white shadow-lg',
              a.tipo === 'ok' ? 'nx-aviso-ok bg-tinta' : 'bg-red-600',
            )}
          >
            {a.tipo === 'ok' ? <CheckCircle2 className="size-4 text-acento" /> : <AlertCircle className="size-4" />}
            {a.texto}
          </div>
        ))}
      </div>
    </CtxAviso.Provider>
  );
}

// ---------- Fechas ----------
export const aFecha = (s: string) => new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
export function haceCuanto(s: string) {
  const seg = (Date.now() - aFecha(s).getTime()) / 1000;
  if (seg < 60) return 'hace un momento';
  if (seg < 3600) return `hace ${Math.floor(seg / 60)} min`;
  if (seg < 86400) return `hace ${Math.floor(seg / 3600)} h`;
  const d = Math.floor(seg / 86400);
  if (d === 1) return 'ayer';
  if (d < 30) return `hace ${d} días`;
  return aFecha(s).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
}
export const fechaLarga = (s: string) =>
  aFecha(s).toLocaleString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export function fechaCorta(s: string) {
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00`) : aFecha(s);
  return fecha.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '');
}
