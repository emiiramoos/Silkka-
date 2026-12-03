import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ClipboardCheck, Send, TrendingUp, Trophy, MessageCircle, FileText, Plus, ChevronRight, ChevronDown } from 'lucide-react';
import { useYo } from '../main.tsx';
import { pesos } from '../../../src/shared/calculo.ts';
import { ESTADO_INFO, type Estado } from '../../../src/shared/tipos.ts';
import { Boton, Cargando, ErrorCarga, Tarjeta, TituloPagina, Vacio, claseEnlace, haceCuanto, PUNTO_ESTADO, cx, useCarga } from '../components/ui.tsx';

export interface FilaCot {
  id: number;
  folio: string;
  titulo: string;
  estado: Estado;
  origen: 'manual' | 'whatsapp';
  total: number;
  piezas: number;
  version: number;
  actualizado: string;
  clienteId: number;
  clienteNombre: string;
  clienteEmpresa: string;
  asignadoNombre: string | null;
}

interface Resumen {
  porEstado: { estado: Estado; n: number; monto: number }[];
  mes: { n: number; monto: number };
  ganadasMes: { n: number; monto: number };
  atencion: FilaCot[];
  actividad: { id: number; tipo: string; mensaje: string; creado: string; cotizacionId: number; folio: string }[];
}

const saludo = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
};

export function Inicio() {
  const yo = useYo();
  const { datos: r, error, reintentar } = useCarga<Resumen>('/resumen');
  const [todaActividad, setTodaActividad] = useState(false);
  if (error) return <ErrorCarga texto={error} reintentar={reintentar} />;
  if (!r) return <Cargando />;

  const de = (e: Estado) => r.porEstado.find((x) => x.estado === e) ?? { n: 0, monto: 0 };
  const total = r.porEstado.reduce((s, x) => s + x.n, 0);
  const grupos = [
    {
      estado: 'borrador' as const,
      titulo: 'Por revisar',
      ayuda: yo.rol === 'dueno' ? 'Revisa y aprueba para que se puedan enviar.' : 'Esperando que el dueño las apruebe.',
      icono: ClipboardCheck,
    },
    { estado: 'aprobada' as const, titulo: 'Listas para enviar', ayuda: 'Ya aprobadas. Descarga el PDF y mándalo al cliente.', icono: Send },
  ];
  const pendientes = de('borrador').n + de('aprobada').n;
  const actividad = todaActividad ? r.actividad : r.actividad.slice(0, 4);

  return (
    <div className="flex flex-col gap-5">
      <TituloPagina
        sub={
          total === 0
            ? 'Empieza creando tu primera cotización.'
            : pendientes === 0
              ? 'No tienes nada pendiente. Todo al día.'
              : `Tienes ${pendientes} ${pendientes === 1 ? 'cotización pendiente' : 'cotizaciones pendientes'}.`
        }
      >
        {saludo()}, {yo.nombre.split(' ')[0]}
      </TituloPagina>

      <div className="grid gap-5 lg:grid-cols-3 lg:items-start">
        <div className="flex flex-col gap-5 lg:col-span-2">
          {total === 0 ? (
            <Vacio
              icono={<FileText />}
              titulo="Aún no hay cotizaciones"
              texto="Cuando crees una, o llegue una por WhatsApp, aparecerá aquí para revisarla."
              accion={
                <Link to="/cotizaciones/nueva">
                  <Boton variante="primario" icono={<Plus className="size-4" />}>
                    Crear la primera
                  </Boton>
                </Link>
              }
            />
          ) : (
            grupos.map((g) => {
              const filas = r.atencion.filter((c) => c.estado === g.estado);
              const n = de(g.estado).n;
              const I = g.icono;
              return (
                <Tarjeta
                  key={g.estado}
                  titulo={
                    <span className="flex items-center gap-2">
                      <span className={cx('grid size-7 place-items-center rounded-lg', g.estado === 'borrador' ? 'bg-amber-50 text-amber-700' : 'bg-sky-50 text-sky-700')}>
                        <I className="size-4" />
                      </span>
                      {g.titulo}
                      <span className="rounded-full bg-neutral-100 px-2 text-xs font-medium text-neutral-600">{n}</span>
                    </span>
                  }
                  accion={
                    n > filas.length && (
                      <Link to={`/cotizaciones?estado=${g.estado}`} className={cx(claseEnlace, 'flex items-center gap-1 text-sm')}>
                        Ver las {n} <ArrowRight className="size-4" />
                      </Link>
                    )
                  }
                >
                  <p className="-mt-1 mb-2 text-sm text-neutral-500">{g.ayuda}</p>
                  {filas.length === 0 ? (
                    <p className="rounded-lg bg-neutral-50 px-3 py-3 text-sm text-neutral-500">Nada aquí por ahora.</p>
                  ) : (
                    <ul className="-mx-2 flex flex-col divide-y divide-neutral-100">
                      {filas.map((c) => (
                        <li key={c.id}>
                          <Link to={`/cotizaciones/${c.id}`} className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-neutral-50">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate font-semibold">{c.clienteEmpresa || c.clienteNombre}</span>
                                {c.origen === 'whatsapp' && <MessageCircle className="size-3.5 shrink-0 text-emerald-700" aria-label="Llegó por WhatsApp" />}
                              </div>
                              <div className="truncate text-xs text-neutral-500">
                                {c.folio} · {c.piezas} piezas · {haceCuanto(c.actualizado)}
                              </div>
                            </div>
                            <div className="font-semibold tabular-nums">{pesos(c.total)}</div>
                            <ChevronRight className="size-4 shrink-0 text-neutral-400" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </Tarjeta>
              );
            })
          )}
        </div>

        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-3">
            <Link to="/cotizaciones" className="rounded-xl border border-neutral-200 bg-white p-4 hover:border-neutral-300">
              <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-500">
                <TrendingUp className="size-3.5" /> Cotizado este mes
              </div>
              <div className="mt-1 font-display text-[22px] leading-tight font-bold tabular-nums">{pesos(r.mes.monto)}</div>
              <div className="text-xs text-neutral-500">{r.mes.n} cotizaciones</div>
            </Link>
            <Link to="/cotizaciones?estado=ganada" className="rounded-xl border border-neutral-200 bg-white p-4 hover:border-neutral-300">
              <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-500">
                <Trophy className="size-3.5" /> Ganado este mes
              </div>
              <div className="mt-1 font-display text-[22px] leading-tight font-bold text-emerald-800 tabular-nums">{pesos(r.ganadasMes.monto)}</div>
              <div className="text-xs text-neutral-500">{r.ganadasMes.n} pedidos</div>
            </Link>
          </div>

          <Tarjeta titulo="Actividad reciente">
            {r.actividad.length === 0 ? (
              <p className="text-sm text-neutral-500">Aquí verás lo que hace tu equipo: quién creó, aprobó o envió cada cotización.</p>
            ) : (
              <>
                <ul className="flex flex-col gap-3.5">
                  {actividad.map((a) => (
                    <li key={a.id} className="flex gap-2.5">
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-neutral-300" />
                      <div className="min-w-0 text-sm">
                        <p className="text-neutral-800">{a.mensaje}</p>
                        <p className="text-xs text-neutral-500">
                          <Link to={`/cotizaciones/${a.cotizacionId}`} className={claseEnlace}>
                            {a.folio}
                          </Link>{' '}
                          · {haceCuanto(a.creado)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
                {r.actividad.length > 4 && (
                  <button onClick={() => setTodaActividad((v) => !v)} className={cx(claseEnlace, 'mt-3 cursor-pointer text-sm')}>
                    {todaActividad ? 'Mostrar menos' : 'Mostrar más'}
                  </button>
                )}
              </>
            )}
          </Tarjeta>
        </div>
      </div>

      <details className="group rounded-xl border border-neutral-200 bg-white">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold md:px-5">
          ¿Cómo avanza una cotización?
          <ChevronDown className="size-4 text-neutral-500 transition group-open:rotate-180" />
        </summary>
        <ol className="grid gap-2 px-4 pb-4 sm:grid-cols-2 md:px-5 lg:grid-cols-4">
          {(['borrador', 'aprobada', 'enviada', 'ganada'] as Estado[]).map((e, n) => (
            <li key={e} className="flex items-start gap-2 rounded-lg bg-neutral-50 p-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-tinta text-xs font-bold text-white">{n + 1}</span>
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold">
                  <span className={cx('size-2 rounded-full', PUNTO_ESTADO[e])} />
                  {ESTADO_INFO[e].nombre}
                </div>
                <div className="text-xs leading-snug text-neutral-500">{ESTADO_INFO[e].ayuda}</div>
              </div>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
