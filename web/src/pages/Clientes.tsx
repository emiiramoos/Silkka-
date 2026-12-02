import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Search, Users, Phone, Mail, MessageCircle } from 'lucide-react';
import { api } from '../api.ts';
import { pesos } from '../../../src/shared/calculo.ts';
import { Boton, Cargando, EstadoEtiqueta, Tarjeta, Vacio, claseInput, cx, haceCuanto, useAviso } from '../components/ui.tsx';
import type { FilaCot } from './Inicio.tsx';

interface FilaCliente { id: number; nombre: string; empresaEvento: string; telefono: string; correo: string; cotizaciones: number; ganado: number; ultima: string | null }

const iniciales = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');

export function Clientes() {
  const [q, setQ] = useState('');
  const [filas, setFilas] = useState<FilaCliente[] | null>(null);
  useEffect(() => {
    const t = setTimeout(() => api<FilaCliente[]>(`/clientes?q=${encodeURIComponent(q)}`).then(setFilas), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-3xl font-bold">Clientes</h1>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-neutral-400" />
        <input className={cx(claseInput, 'pl-10')} placeholder="Buscar por nombre, evento o teléfono" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!filas ? (
        <Cargando />
      ) : filas.length === 0 ? (
        <Vacio icono={<Users className="size-6" />} titulo={q ? 'Sin resultados' : 'Aún no hay clientes'} texto="Los clientes se guardan solos al crear una cotización." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filas.map((c) => (
            <li key={c.id}>
              <Link to={`/clientes/${c.id}`} className="flex h-full items-start gap-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm transition hover:border-neutral-300 hover:shadow">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-tinta font-display font-bold text-white">{iniciales(c.nombre)}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{c.nombre}</div>
                  <div className="truncate text-sm text-neutral-500">{c.empresaEvento || c.telefono || '—'}</div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500">
                    <span>{c.cotizaciones} {c.cotizaciones === 1 ? 'cotización' : 'cotizaciones'}</span>
                    {c.ganado > 0 && <span className="font-medium text-emerald-700">Ganado {pesos(c.ganado)}</span>}
                    {c.ultima && <span>{haceCuanto(c.ultima)}</span>}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DetalleCliente() {
  const { id } = useParams();
  const avisar = useAviso();
  const [c, setC] = useState<(FilaCliente & { notas: string; cotizaciones: FilaCot[] }) | null>(null);
  const [notas, setNotas] = useState('');
  useEffect(() => {
    api(`/clientes/${id}`).then((d) => {
      setC(d);
      setNotas(d.notas);
    });
  }, [id]);
  if (!c) return <Cargando />;
  const tel = c.telefono.replace(/\D/g, '');
  const ganado = c.cotizaciones.filter((x) => x.estado === 'ganada').reduce((s, x) => s + x.total, 0);

  return (
    <div className="flex flex-col gap-5">
      <Link to="/clientes" className="flex w-fit items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900">
        <ArrowLeft className="size-4" /> Clientes
      </Link>
      <div className="flex flex-wrap items-center gap-4">
        <span className="grid size-14 place-items-center rounded-full bg-tinta font-display text-xl font-bold text-white">{iniciales(c.nombre)}</span>
        <div className="flex-1">
          <h1 className="font-display text-3xl font-bold">{c.nombre}</h1>
          {c.empresaEvento && <p className="text-neutral-500">{c.empresaEvento}</p>}
        </div>
        {tel && (
          <a href={`https://wa.me/${tel.length === 10 ? '52' + tel : tel}`} target="_blank" rel="noreferrer">
            <Boton variante="exito" icono={<MessageCircle className="size-4" />}>WhatsApp</Boton>
          </a>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Tarjeta titulo={`Cotizaciones (${c.cotizaciones.length})`}>
          <ul className="-mx-2 flex flex-col">
            {c.cotizaciones.map((x) => (
              <li key={x.id}>
                <Link to={`/cotizaciones/${x.id}`} className="flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-neutral-50">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{x.folio}</div>
                    <div className="text-sm text-neutral-500">{x.piezas} piezas · {haceCuanto(x.actualizado)}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold tabular-nums">{pesos(x.total)}</div>
                    <EstadoEtiqueta estado={x.estado} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Tarjeta>
        <div className="flex flex-col gap-5">
          <Tarjeta titulo="Datos">
            <div className="flex flex-col gap-2 text-sm">
              {c.telefono && <span className="flex items-center gap-2"><Phone className="size-4 text-neutral-400" />{c.telefono}</span>}
              {c.correo && <span className="flex items-center gap-2"><Mail className="size-4 text-neutral-400" />{c.correo}</span>}
              <span className="mt-2 text-neutral-500">Total ganado: <b className="text-emerald-700">{pesos(ganado)}</b></span>
            </div>
          </Tarjeta>
          <Tarjeta titulo="Notas del cliente">
            <textarea className={cx(claseInput, 'min-h-28')} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej. Prefiere tallas grandes, paga por transferencia…" />
            <Boton
              className="mt-3 w-full"
              variante="oscuro"
              onClick={async () => {
                await api(`/clientes/${c.id}/notas`, { metodo: 'PUT', body: { notas } });
                avisar('Notas guardadas');
              }}
            >
              Guardar notas
            </Boton>
          </Tarjeta>
        </div>
      </div>
    </div>
  );
}
