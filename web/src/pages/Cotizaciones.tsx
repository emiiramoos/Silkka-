import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Search, LayoutGrid, List, MessageCircle, FileText, Plus } from 'lucide-react';
import { api } from '../api.ts';
import { pesos } from '../../../src/shared/calculo.ts';
import { ESTADOS, ESTADO_INFO, type Estado } from '../../../src/shared/tipos.ts';
import { Boton, Cargando, EstadoEtiqueta, Vacio, claseInput, cx, haceCuanto, PUNTO_ESTADO } from '../components/ui.tsx';
import type { FilaCot } from './Inicio.tsx';

const COLUMNAS: { titulo: string; estados: Estado[]; punto: string }[] = [
  { titulo: 'Por revisar', estados: ['borrador'], punto: PUNTO_ESTADO.borrador },
  { titulo: 'Aprobadas', estados: ['aprobada'], punto: PUNTO_ESTADO.aprobada },
  { titulo: 'Enviadas', estados: ['enviada'], punto: PUNTO_ESTADO.enviada },
  { titulo: 'Ganadas', estados: ['ganada'], punto: PUNTO_ESTADO.ganada },
  { titulo: 'Sin venta', estados: ['perdida', 'rechazada'], punto: PUNTO_ESTADO.perdida },
];

const leerVista = () => {
  try {
    return localStorage.getItem('silkka_vista') === 'lista' ? 'lista' : 'tablero';
  } catch {
    return 'tablero';
  }
};

export function Cotizaciones() {
  const [params, setParams] = useSearchParams();
  const [todas, setTodas] = useState<FilaCot[] | null>(null);
  const [q, setQ] = useState('');
  const [vista, setVista] = useState<'tablero' | 'lista'>(leerVista);
  const estado = (params.get('estado') as Estado | null) ?? '';

  useEffect(() => {
    const t = setTimeout(() => api<FilaCot[]>(`/cotizaciones?q=${encodeURIComponent(q)}`).then(setTodas), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q]);

  const cambiarVista = (v: 'tablero' | 'lista') => {
    setVista(v);
    try {
      localStorage.setItem('silkka_vista', v);
    } catch {
      /* sin almacenamiento */
    }
  };

  const conteo = useMemo(() => {
    const m: Record<string, number> = {};
    todas?.forEach((c) => (m[c.estado] = (m[c.estado] ?? 0) + 1));
    return m;
  }, [todas]);
  const filtradas = todas?.filter((c) => !estado || c.estado === estado) ?? [];
  const verLista = vista === 'lista' || !!estado;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-bold">Cotizaciones</h1>
        <Link to="/cotizaciones/nueva" className="hidden md:block">
          <Boton variante="primario" icono={<Plus className="size-4" />}>
            Nueva cotización
          </Boton>
        </Link>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-neutral-400" />
          <input className={cx(claseInput, 'pl-10')} placeholder="Buscar por cliente, evento, folio o teléfono" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex rounded-xl border border-neutral-300 bg-white p-1">
          {(
            [
              ['tablero', 'Tablero', LayoutGrid],
              ['lista', 'Lista', List],
            ] as const
          ).map(([v, t, I]) => (
            <button
              key={v}
              onClick={() => {
                cambiarVista(v);
                if (v === 'tablero') setParams({});
              }}
              className={cx('flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-sm', !verLista === (v === 'tablero') ? 'bg-tinta text-white' : 'text-neutral-600')}
            >
              <I className="size-4" /> {t}
            </button>
          ))}
        </div>
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
        <Chip activo={!estado} onClick={() => setParams({})}>
          Todas <span className="text-neutral-400">{todas?.length ?? ''}</span>
        </Chip>
        {ESTADOS.map((e) => (
          <Chip
            key={e}
            activo={estado === e}
            onClick={() => {
              setParams({ estado: e });
            }}
          >
            <span className={cx('size-2 rounded-full', PUNTO_ESTADO[e])} />
            {ESTADO_INFO[e].nombre} <span className="text-neutral-400">{conteo[e] ?? 0}</span>
          </Chip>
        ))}
      </div>

      {!todas ? (
        <Cargando />
      ) : todas.length === 0 && !q ? (
        <Vacio
          icono={<FileText className="size-6" />}
          titulo="Todavía no hay cotizaciones"
          texto="Crea la primera, o espera a que el agente de WhatsApp mande una."
          accion={
            <Link to="/cotizaciones/nueva">
              <Boton variante="primario" icono={<Plus className="size-4" />}>
                Crear cotización
              </Boton>
            </Link>
          }
        />
      ) : verLista ? (
        <Lista filas={filtradas} />
      ) : (
        <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-4 md:mx-0 md:grid md:grid-cols-5 md:overflow-visible md:px-0">
          {COLUMNAS.map((col) => {
            const items = filtradas.filter((c) => col.estados.includes(c.estado));
            const suma = items.reduce((s, c) => s + c.total, 0);
            return (
              <div key={col.titulo} className="flex w-[78vw] shrink-0 snap-start flex-col gap-3 rounded-2xl bg-neutral-200/50 p-3 md:w-auto">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2 font-semibold">
                    <span className={cx('size-2.5 rounded-full', col.punto)} />
                    {col.titulo}
                    <span className="rounded-full bg-white px-2 text-xs text-neutral-500">{items.length}</span>
                  </div>
                </div>
                <div className="px-1 text-xs text-neutral-500 tabular-nums">{pesos(suma)}</div>
                {items.map((c) => (
                  <TarjetaCot key={c.id} c={c} />
                ))}
                {items.length === 0 && <p className="py-6 text-center text-sm text-neutral-400">Vacío</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap',
        activo ? 'border-tinta bg-tinta text-white' : 'border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400',
      )}
    >
      {children}
    </button>
  );
}

function TarjetaCot({ c }: { c: FilaCot }) {
  return (
    <Link to={`/cotizaciones/${c.id}`} className="block rounded-xl border border-neutral-200 bg-white p-3 shadow-sm transition hover:border-acento/60 hover:shadow">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold">{c.clienteEmpresa || c.clienteNombre}</div>
          {c.clienteEmpresa && <div className="truncate text-xs text-neutral-500">{c.clienteNombre}</div>}
        </div>
        {c.origen === 'whatsapp' && (
          <span title="Llegó por WhatsApp" className="grid size-6 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600">
            <MessageCircle className="size-3.5" />
          </span>
        )}
      </div>
      <div className="mt-3 flex items-end justify-between gap-2">
        <div className="font-display text-lg font-bold tabular-nums">{pesos(c.total)}</div>
        <div className="text-right text-xs whitespace-nowrap text-neutral-500">
          {c.piezas} pzas
          <br />
          {c.folio}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-neutral-100 pt-2 text-xs text-neutral-400">
        <span>{haceCuanto(c.actualizado)}</span>
        {(c.estado === 'perdida' || c.estado === 'rechazada') && <EstadoEtiqueta estado={c.estado} />}
      </div>
    </Link>
  );
}

function Lista({ filas }: { filas: FilaCot[] }) {
  const ir = useNavigate();
  if (filas.length === 0) return <p className="py-12 text-center text-neutral-500">No hay cotizaciones con ese filtro.</p>;
  return (
    <>
      <div className="hidden overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm md:block">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left text-xs tracking-wide text-neutral-500 uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Folio</th>
              <th className="px-4 py-3 font-medium">Cliente</th>
              <th className="px-4 py-3 font-medium">Estado</th>
              <th className="px-4 py-3 text-right font-medium">Piezas</th>
              <th className="px-4 py-3 text-right font-medium">Total</th>
              <th className="px-4 py-3 font-medium">Actualizada</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((c) => (
              <tr key={c.id} onClick={() => ir(`/cotizaciones/${c.id}`)} className="cursor-pointer border-t border-neutral-100 hover:bg-neutral-50">
                <td className="px-4 py-3 font-medium">
                  <span className="flex items-center gap-1.5">
                    {c.folio}
                    {c.origen === 'whatsapp' && <MessageCircle className="size-3.5 text-emerald-600" aria-label="WhatsApp" />}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium">{c.clienteEmpresa || c.clienteNombre}</div>
                  {c.clienteEmpresa && <div className="text-xs text-neutral-500">{c.clienteNombre}</div>}
                </td>
                <td className="px-4 py-3">
                  <EstadoEtiqueta estado={c.estado} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{c.piezas}</td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{pesos(c.total)}</td>
                <td className="px-4 py-3 text-neutral-500">{haceCuanto(c.actualizado)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-2 md:hidden">
        {filas.map((c) => (
          <li key={c.id}>
            <Link to={`/cotizaciones/${c.id}`} className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-3">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{c.clienteEmpresa || c.clienteNombre}</div>
                <div className="text-xs text-neutral-500">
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
    </>
  );
}
