import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ClipboardCheck, Send, TrendingUp, Trophy, MessageCircle, FileText, Plus } from 'lucide-react';
import { api } from '../api.ts';
import { useYo } from '../main.tsx';
import { pesos } from '../../../src/shared/calculo.ts';
import { ESTADO_INFO, type Estado } from '../../../src/shared/tipos.ts';
import { Boton, Cargando, EstadoEtiqueta, Tarjeta, haceCuanto, PUNTO_ESTADO, cx } from '../components/ui.tsx';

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
  const [r, setR] = useState<Resumen | null>(null);
  useEffect(() => {
    api<Resumen>('/resumen').then(setR);
  }, []);
  if (!r) return <Cargando />;

  const de = (e: Estado) => r.porEstado.find((x) => x.estado === e) ?? { n: 0, monto: 0 };
  const kpis = [
    { t: 'Por revisar', v: de('borrador').n, s: yo.rol === 'dueno' ? 'Esperan tu aprobación' : 'Esperan al dueño', i: ClipboardCheck, c: 'text-amber-600 bg-amber-50', a: '/cotizaciones?estado=borrador' },
    { t: 'Listas para enviar', v: de('aprobada').n, s: 'Ya aprobadas', i: Send, c: 'text-sky-600 bg-sky-50', a: '/cotizaciones?estado=aprobada' },
    { t: 'Cotizado este mes', v: pesos(r.mes.monto), s: `${r.mes.n} cotizaciones`, i: TrendingUp, c: 'text-violet-600 bg-violet-50', a: '/cotizaciones' },
    { t: 'Ganado este mes', v: pesos(r.ganadasMes.monto), s: `${r.ganadasMes.n} pedidos`, i: Trophy, c: 'text-emerald-600 bg-emerald-50', a: '/cotizaciones?estado=ganada' },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-neutral-500">{saludo()},</p>
          <h1 className="font-display text-3xl font-bold md:text-4xl">{yo.nombre.split(' ')[0]}</h1>
        </div>
        <Link to="/cotizaciones/nueva" className="hidden md:block">
          <Boton variante="primario" grande icono={<Plus className="size-5" />}>
            Nueva cotización
          </Boton>
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 md:gap-4">
        {kpis.map(({ t, v, s, i: I, c, a }) => (
          <Link key={t} to={a} className="group rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm transition hover:border-neutral-300 hover:shadow md:p-5">
            <div className={cx('mb-3 grid size-10 place-items-center rounded-xl', c)}>
              <I className="size-5" />
            </div>
            <div className="text-sm text-neutral-500">{t}</div>
            <div className="font-display text-2xl font-bold tabular-nums md:text-3xl">{v}</div>
            <div className="text-xs text-neutral-400">{s}</div>
          </Link>
        ))}
      </div>

      <Tarjeta className="!p-4 md:!p-5">
        <div className="mb-3 text-sm font-medium text-neutral-500">Así avanza una cotización</div>
        <ol className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {(['borrador', 'aprobada', 'enviada', 'ganada'] as Estado[]).map((e, n) => (
            <li key={e} className="flex items-start gap-2 rounded-xl bg-neutral-50 p-3">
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
      </Tarjeta>

      <div className="grid gap-6 lg:grid-cols-5">
        <Tarjeta
          titulo="Pendientes"
          className="lg:col-span-3"
          accion={
            <Link to="/cotizaciones" className="flex items-center gap-1 text-sm font-medium text-acento">
              Ver todas <ArrowRight className="size-4" />
            </Link>
          }
        >
          {r.atencion.length === 0 ? (
            <p className="py-8 text-center text-neutral-500">Nada pendiente. ¡Todo al día!</p>
          ) : (
            <ul className="-mx-2 flex flex-col">
              {r.atencion.map((c) => (
                <li key={c.id}>
                  <Link to={`/cotizaciones/${c.id}`} className="flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-neutral-50">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{c.clienteEmpresa || c.clienteNombre}</span>
                        {c.origen === 'whatsapp' && <MessageCircle className="size-3.5 text-emerald-600" aria-label="Llegó por WhatsApp" />}
                      </div>
                      <div className="truncate text-sm text-neutral-500">
                        {c.folio} · {haceCuanto(c.actualizado)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold tabular-nums">{pesos(c.total)}</div>
                      <EstadoEtiqueta estado={c.estado} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>

        <Tarjeta titulo="Actividad reciente" className="lg:col-span-2">
          {r.actividad.length === 0 ? (
            <p className="py-8 text-center text-neutral-500">Aquí verás lo que hace tu equipo.</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {r.actividad.map((a) => (
                <li key={a.id} className="flex gap-3">
                  <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-neutral-100 text-neutral-500">
                    <FileText className="size-4" />
                  </div>
                  <div className="min-w-0 text-sm">
                    <p className="text-neutral-800">{a.mensaje}</p>
                    <p className="text-xs text-neutral-400">
                      <Link to={`/cotizaciones/${a.cotizacionId}`} className="font-medium text-acento">
                        {a.folio}
                      </Link>{' '}
                      · {haceCuanto(a.creado)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
      </div>
    </div>
  );
}
