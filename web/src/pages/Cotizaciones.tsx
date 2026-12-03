import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Link } from '../empresa.tsx';
import { Search, LayoutGrid, List, MessageCircle, FileText, Plus, SearchX, X } from 'lucide-react';
import { api } from '../api.ts';
import { pesos } from '../../../src/shared/calculo.ts';
import { ESTADOS, ESTADO_INFO, ENVIO_INFO, ENVIOS, type Estado } from '../../../src/shared/tipos.ts';
import { Boton, Cargando, ErrorCarga, EstadoEtiqueta, TituloPagina, Vacio, claseEnlace, claseInput, cx, haceCuanto, PUNTO_ESTADO } from '../components/ui.tsx';
import type { FilaCot } from './Inicio.tsx';

const COLUMNAS = ESTADOS.map(e => ({ titulo:e === 'aprobada' ? 'Aprobadas' : e === 'no_aprobada' ? 'No aprobadas' : ESTADO_INFO[e].nombre, estados:[e], punto:PUNTO_ESTADO[e], vacio:'No hay cotizaciones aquí.' }));

type Vista = 'tablero' | 'lista';
const leerVista = (): Vista => {
  try {
    const v = localStorage.getItem('silkka_vista');
    if (v === 'lista' || v === 'tablero') return v;
  } catch {
    /* sin almacenamiento */
  }
  // En celular, la lista se lee mejor que un tablero con desplazamiento lateral
  return window.matchMedia('(min-width: 768px)').matches ? 'tablero' : 'lista';
};

export function Cotizaciones() {
  const [params, setParams] = useSearchParams();
  const [todas, setTodas] = useState<FilaCot[] | null>(null);
  const [error, setError] = useState('');
  const [intento, setIntento] = useState(0);
  const [q, setQ] = useState('');
  const [vista, setVista] = useState<Vista>(leerVista);
  const estadoParam = params.get('estado');
  const estado = ESTADOS.find(e => e === estadoParam) ?? '';

  useEffect(() => {
    let vigente = true;
    const t = setTimeout(
      () =>
        api<FilaCot[]>(`/cotizaciones?q=${encodeURIComponent(q)}`)
          .then((d) => vigente && (setTodas(d), setError('')))
          .catch((e: Error) => vigente && setError(e.message === 'Failed to fetch' ? 'No hay conexión con el servidor.' : e.message)),
      q ? 250 : 0,
    );
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [q, intento]);

  const cambiarVista = (v: Vista) => {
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
  const envio = params.get('envio') ?? '';
  const filtradas = todas?.filter(c => (!estado || c.estado === estado) && (!envio || (c.estado === 'espera' && c.envio === envio))) ?? [];
  const verLista = vista === 'lista';
  const limpiarBusqueda = () => setQ('');

  let cuerpo;
  if (error && !todas) cuerpo = <ErrorCarga texto={error} reintentar={() => setIntento((n) => n + 1)} />;
  else if (!todas) cuerpo = <Cargando />;
  else if (todas.length === 0 && !q)
    cuerpo = (
      <Vacio
        icono={<FileText />}
        titulo="Todavía no hay cotizaciones"
        texto="Crea la primera. Las que lleguen por WhatsApp también aparecerán aquí."
        accion={
          <Link to="/cotizaciones/nueva">
            <Boton variante="primario" icono={<Plus className="size-4" />}>
              Crear cotización
            </Boton>
          </Link>
        }
      />
    );
  else if (filtradas.length === 0 && q)
    cuerpo = (
      <Vacio
        icono={<SearchX />}
        titulo={`Nada coincide con "${q}"`}
        texto="Prueba con el nombre del cliente, el evento, el folio (SLK-0001) o los últimos dígitos del teléfono."
        accion={<Boton onClick={limpiarBusqueda}>Limpiar búsqueda</Boton>}
      />
    );
  else if (filtradas.length === 0 && estado)
    cuerpo = (
      <Vacio
        icono={<FileText />}
        titulo={`No hay cotizaciones en "${ESTADO_INFO[estado].nombre}"`}
        texto={ESTADO_INFO[estado].ayuda}
        accion={<Boton onClick={() => setParams({})}>Ver todas</Boton>}
      />
    );
  else if (verLista) cuerpo = <Lista filas={filtradas} />;
  else
    cuerpo = (
      <div className="min-w-0 max-w-full grid auto-cols-[minmax(200px,82vw)] grid-flow-col gap-3 overflow-x-auto pb-3 sm:auto-cols-[minmax(200px,1fr)] md:mx-0 md:px-0">
        {COLUMNAS.filter((col) => !estado || col.estados.includes(estado)).map((col) => {
          const items = filtradas.filter((c) => col.estados.includes(c.estado));
          const suma = items.reduce((s, c) => s + c.total, 0);
          return (
            <section key={col.titulo} aria-label={col.titulo} className="flex flex-col gap-2 rounded-xl bg-neutral-200/50 p-2.5">
              <header className="flex items-baseline justify-between gap-2 px-1 pt-0.5 pb-1">
                <h2 className="flex items-center gap-2 font-sans text-sm font-semibold">
                  <span className={cx('size-2.5 rounded-full', col.punto)} />
                  {col.titulo}
                  <span className="rounded-full bg-superficie px-2 text-xs font-medium text-neutral-600">{items.length}</span>
                </h2>
                {items.length > 0 && <span className="text-xs text-neutral-500 tabular-nums">{pesos(suma)}</span>}
              </header>
              {items.map((c) => (
                <TarjetaCot key={c.id} c={c} />
              ))}
              {items.length === 0 && <p className="px-1 py-3 text-xs text-neutral-500">{col.vacio}</p>}
            </section>
          );
        })}
      </div>
    );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <TituloPagina sub={todas ? `${filtradas.length} ${filtradas.length === 1 ? 'cotización' : 'cotizaciones'}${estado || q ? ' con este filtro' : ''}` : undefined}>
        Cotizaciones
      </TituloPagina>

      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-neutral-400" />
          <input
            className={cx(claseInput, 'pr-10 pl-10')}
            placeholder="Buscar cliente, evento, folio o teléfono"
            aria-label="Buscar cotizaciones"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q && (
            <button onClick={limpiarBusqueda} aria-label="Limpiar búsqueda" className="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-neutral-500 hover:bg-neutral-100">
              <X className="size-4" />
            </button>
          )}
        </div>
        <div className="flex rounded-xl border border-neutral-300 bg-superficie p-1" role="group" aria-label="Cómo ver las cotizaciones">
          {(
            [
              ['lista', 'Lista', List],
              ['tablero', 'Tablero', LayoutGrid],
            ] as const
          ).map(([v, t, I]) => (
            <button
              key={v}
              onClick={() => cambiarVista(v)}
              aria-pressed={vista === v}
              className={cx('flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium', vista === v ? 'bg-tinta text-white' : 'text-neutral-600')}
            >
              <I className="size-4" /> {t}
            </button>
          ))}
        </div>
      </div>

      <div className="min-w-0 max-w-full flex gap-2 overflow-x-auto pb-1 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Filtrar por estado">
        <Chip activo={!estado} onClick={() => setParams({})}>
          Todas <span className="opacity-60">{todas?.length ?? ''}</span>
        </Chip>
        {ESTADOS.map((e) => (
          <Chip key={e} activo={estado === e} onClick={() => setParams(estado === e ? {} : { estado: e })}>
            <span className={cx('size-2 rounded-full', PUNTO_ESTADO[e])} />
            {ESTADO_INFO[e].nombre} <span className="opacity-60">{conteo[e] ?? 0}</span>
          </Chip>
        ))}
      </div>

      <div className="flex flex-wrap gap-2" aria-label="Filtrar por sub-paso"><Chip activo={!envio} onClick={() => { const p=new URLSearchParams(params); p.delete('envio'); setParams(p); }}>Todos los sub-pasos</Chip>{ENVIOS.map(e => <Chip key={e} activo={envio === e} onClick={() => setParams({estado:'espera',envio:e})}>{ENVIO_INFO[e]}</Chip>)}</div>
      {cuerpo}
    </div>
  );
}

function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={activo}
      className={cx(
        'flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap',
        activo ? 'border-tinta bg-tinta text-white' : 'border-neutral-300 bg-superficie text-neutral-700 hover:border-neutral-400',
      )}
    >
      {children}
    </button>
  );
}

const nombreCliente = (c: FilaCot) => c.clienteEmpresa || c.clienteNombre;

function TarjetaCot({ c }: { c: FilaCot }) {
  return (
    <Link to={`/cotizaciones/${c.id}`} className="nx-tarjeta block rounded-2xl border border-neutral-200 bg-superficie p-3 transition hover:border-acento">
      <div className="line-clamp-2 text-sm font-semibold leading-snug">{c.titulo || nombreCliente(c)}</div>
      {c.titulo && c.titulo !== nombreCliente(c) ? (
        <div className="truncate text-xs text-neutral-500">{nombreCliente(c)}</div>
      ) : (
        c.clienteEmpresa && <div className="truncate text-xs text-neutral-500">{c.clienteNombre}</div>
      )}
      <p className="text-xs text-neutral-500">Creó: {c.creadoNombre}</p>
      {c.estado === 'espera' && <span className="mt-2 inline-block rounded-full bg-acento-claro px-2 py-1 text-xs text-acento-texto">{ENVIO_INFO[c.envio]}</span>}
      {c.requiereFactura ? <span className="ml-2 text-xs text-acento-texto">Factura</span> : null}
      <div className="mt-2 font-display text-lg font-bold tabular-nums">{pesos(c.total)}</div>
      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-neutral-500">
        <span className="tabular-nums">{c.piezas} piezas</span>·<span className="nx-tecnica whitespace-nowrap">{c.folio}</span>
        {c.origen === 'whatsapp' && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-800">
            <MessageCircle className="size-3" /> WhatsApp
          </span>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-neutral-100 pt-2 text-xs text-neutral-500">
        <span>{haceCuanto(c.actualizado)}</span>
        <EstadoEtiqueta estado={c.estado} />
      </div>
    </Link>
  );
}

function Lista({ filas }: { filas: FilaCot[] }) {
  return (
    <>
      <div className="hidden overflow-x-auto rounded-xl border border-neutral-200 bg-superficie md:block">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">Folio</th>
              <th className="px-4 py-3 font-medium">Cliente y evento</th>
              <th className="px-4 py-3 font-medium">Estado</th><th className="px-4 py-3 font-medium">Factura</th>
              <th className="px-4 py-3 text-right font-medium">Piezas</th>
              <th className="px-4 py-3 text-right font-medium">Total</th>
              <th className="px-4 py-3 font-medium">Último cambio</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((c) => (
              // La fila completa es clic; el folio es un enlace real para quien usa teclado
              <tr key={c.id} className="relative border-t border-neutral-100 hover:bg-neutral-50 has-[a:focus-visible]:bg-acento-claro">
                <td className="px-4 py-3 font-medium whitespace-nowrap">
                  <Link to={`/cotizaciones/${c.id}`} className={cx(claseEnlace, 'outline-none after:absolute after:inset-0')}>
                    {c.folio}
                  </Link>
                  {c.origen === 'whatsapp' && <MessageCircle className="ml-1.5 inline size-3.5 text-emerald-700" aria-label="Llegó por WhatsApp" />}
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium">{c.titulo || nombreCliente(c)}</div><p className="text-xs text-neutral-500">Creó: {c.creadoNombre}</p>
                  <div className="text-xs text-neutral-500">{[c.clienteEmpresa ? c.clienteNombre : '', c.titulo !== nombreCliente(c) ? c.titulo : ''].filter(Boolean).join(' · ')}</div>
                </td>
                <td className="px-4 py-3">
                  <EstadoEtiqueta estado={c.estado} />{c.estado === 'espera' && <p className="mt-1 text-xs">{ENVIO_INFO[c.envio]}</p>}
                </td><td className="px-4 py-3">{c.requiereFactura ? 'Factura' : '—'}</td>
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
            <Link to={`/cotizaciones/${c.id}`} className="nx-tarjeta flex items-center gap-3 rounded-2xl border border-neutral-200 bg-superficie p-3 active:bg-neutral-50">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{c.titulo || nombreCliente(c)}</div><p className="text-xs text-neutral-500">Creó: {c.creadoNombre}</p>
                <div className="truncate text-xs text-neutral-500">
                  {c.folio} · {c.piezas} piezas · {haceCuanto(c.actualizado)}
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <EstadoEtiqueta estado={c.estado} />
                  {c.origen === 'whatsapp' && <MessageCircle className="size-3.5 text-emerald-700" aria-label="Llegó por WhatsApp" />}
                </div>
              </div>
              <div className="font-semibold tabular-nums">{pesos(c.total)}</div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
