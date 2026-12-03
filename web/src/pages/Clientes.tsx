import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Search, Users, Phone, Mail, MessageCircle } from 'lucide-react';
import { api } from '../api.ts';
import { pesos } from '../../../src/shared/calculo.ts';
import { Boton, Cargando, ErrorCarga, EstadoEtiqueta, Tarjeta, TituloPagina, Vacio, claseInput, cx, haceCuanto, useAviso, useCarga } from '../components/ui.tsx';
import type { FilaCot } from './Inicio.tsx';

interface FilaCliente { id: number; nombre: string; empresaEvento: string; telefono: string; correo: string; cotizaciones: number; ganado: number; ultima: string | null }

const iniciales = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');

export function Clientes() {
  const [q, setQ] = useState('');
  const [qDiferida, setQDiferida] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQDiferida(q), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q]);
  const { datos: filas, error, reintentar } = useCarga<FilaCliente[]>(`/clientes?q=${encodeURIComponent(qDiferida)}`);
  const [ultimas, setUltimas] = useState<FilaCliente[] | null>(null);
  useEffect(() => {
    if (filas) setUltimas(filas);
  }, [filas]);
  const lista = filas ?? ultimas;

  return (
    <div className="flex flex-col gap-5">
      <TituloPagina sub="Se guardan solos al crear cotizaciones. Se reconocen por su WhatsApp.">Clientes</TituloPagina>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-neutral-400" />
        <input className={cx(claseInput, 'pl-10')} placeholder="Buscar por nombre, evento o teléfono" aria-label="Buscar clientes" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {error && !lista ? (
        <ErrorCarga texto={error} reintentar={reintentar} />
      ) : !lista ? (
        <Cargando />
      ) : lista.length === 0 ? (
        q ? (
          <Vacio icono={<Users />} titulo={`Ningún cliente coincide con "${q}"`} texto="Prueba con otra parte del nombre o los últimos dígitos del teléfono." accion={<Boton onClick={() => setQ('')}>Limpiar búsqueda</Boton>} />
        ) : (
          <Vacio icono={<Users />} titulo="Aún no hay clientes" texto="Los clientes se guardan solos al crear la primera cotización." />
        )
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {lista.map((c) => (
            <li key={c.id}>
              <Link to={`/clientes/${c.id}`} className="flex h-full items-start gap-3 rounded-xl border border-neutral-200 bg-white p-4 transition hover:border-neutral-300">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-tinta font-display font-bold text-white">{iniciales(c.nombre)}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{c.nombre}</div>
                  <div className="truncate text-sm text-neutral-500">{c.empresaEvento || c.telefono || '—'}</div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500">
                    <span>{c.cotizaciones} {c.cotizaciones === 1 ? 'cotización' : 'cotizaciones'}</span>
                    {c.ganado > 0 && <span className="font-medium text-emerald-800 tabular-nums">Ganado {pesos(c.ganado)}</span>}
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
  const { datos: c, error, reintentar } = useCarga<Omit<FilaCliente, 'cotizaciones'> & { notas: string; cotizaciones: FilaCot[] }>(`/clientes/${id}`);
  const [notas, setNotas] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  if (error) return <ErrorCarga texto={error} reintentar={reintentar} />;
  if (!c) return <Cargando />;
  const textoNotas = notas ?? c.notas;
  const tel = c.telefono.replace(/\D/g, '');
  const ganado = c.cotizaciones.filter((x) => x.estado === 'ganada').reduce((s, x) => s + x.total, 0);

  return (
    <div className="flex flex-col gap-5">
      <Link to="/clientes" className="flex w-fit items-center gap-1 text-sm text-neutral-600 hover:text-neutral-900">
        <ArrowLeft className="size-4" /> Clientes
      </Link>
      <div className="flex flex-wrap items-center gap-4">
        <span className="grid size-14 place-items-center rounded-full bg-tinta font-display text-xl font-bold text-white">{iniciales(c.nombre)}</span>
        <div className="flex-1">
          <h1 className="font-display text-[28px] leading-tight font-bold md:text-[32px]">{c.nombre}</h1>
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
                <Link to={`/cotizaciones/${x.id}`} className="flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-neutral-50">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{x.titulo || x.folio}</div>
                    <div className="text-sm text-neutral-500">{x.folio} · {x.piezas} piezas · {haceCuanto(x.actualizado)}</div>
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
              <span className="mt-2 text-neutral-500">Total ganado: <b className="text-emerald-800 tabular-nums">{pesos(ganado)}</b></span>
            </div>
          </Tarjeta>
          <Tarjeta titulo="Notas internas del cliente">
            <textarea className={cx(claseInput, 'min-h-28')} aria-label="Notas internas del cliente" value={textoNotas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej. Prefiere tallas grandes, paga por transferencia…" />
            <p className="mt-1 text-xs text-neutral-500">Solo las ve el equipo.</p>
            <Boton
              className="mt-3 w-full"
              variante="oscuro"
              cargando={guardando}
              disabled={notas === null || notas === c.notas}
              onClick={async () => {
                setGuardando(true);
                try {
                  await api(`/clientes/${c.id}/notas`, { metodo: 'PUT', body: { notas: textoNotas } });
                  c.notas = textoNotas;
                  setNotas(null);
                  avisar('Notas guardadas');
                } catch (e) {
                  avisar((e as Error).message, 'error');
                } finally {
                  setGuardando(false);
                }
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
