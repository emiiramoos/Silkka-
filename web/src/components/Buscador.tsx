import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.ts';
import { useEmpresa } from '../empresa.tsx';
import { Boton, Cargando, claseInput, cx } from './ui.tsx';

import { normalizar, coincideFolio } from '../../../src/shared/busqueda.ts';
export function Resaltado({ texto, q }: { texto: string; q: string }) {
  const consulta = normalizar(q.trim());
  if (!consulta) return <>{texto}</>;
  const normal = normalizar(texto);
  if (!normal.includes(consulta) && /^(?:slk|pre)-\d+$/i.test(consulta)) {
    return <>{texto.split(/((?:SLK|PRE)-\d+)/i).map((parte, i) =>
      coincideFolio(parte, consulta) ? <mark key={i} className="rounded bg-amber-100 text-inherit">{parte}</mark> : parte
    )}</>;
  }
  const partes = [];
  let desde = 0;
  let posicion = normal.indexOf(consulta);
  while (posicion >= 0) {
    partes.push(texto.slice(desde, posicion));
    partes.push(<mark key={posicion} className="rounded bg-amber-100 text-inherit">{texto.slice(posicion, posicion + consulta.length)}</mark>);
    desde = posicion + consulta.length;
    posicion = normal.indexOf(consulta, desde);
  }
  partes.push(texto.slice(desde));
  return <>{partes}</>;
}
interface Resultado {
  id: number;
  nombre?: string;
  empresaEvento?: string;
  telefono?: string;
  rfc?: string;
  folio?: string;
  titulo?: string;
  clienteNombre?: string;
  clienteEmpresa?: string;
  clienteTelefono?: string;
  clienteRfc?: string;
  coincidencia?: string;
}
const GRUPOS = [
  ['clientes', 'Clientes'],
  ['cotizaciones', 'Cotizaciones'],
  ['cotizacionesClientes', 'Cotizaciones de clientes que coinciden'],
] as const;
type Grupo = typeof GRUPOS[number][0];
type Resultados = Record<Grupo, Resultado[]> & { totales: Record<Grupo, number> };

export function Buscador({ superior = false }: { superior?: boolean }) {
  const { empresa } = useEmpresa();
  const ir = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [datos, setDatos] = useState<Resultados>();
  const [error, setError] = useState('');
  const [todas, setTodas] = useState(false);
  const [activo, setActivo] = useState(-1);
  useEffect(() => {
    if (!superior) return;
    const tecla = (e: KeyboardEvent) => {
      const escribiendo = (e.target as HTMLElement).closest('input,textarea,select,[contenteditable="true"]');
      if ((e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !escribiendo)) {
        e.preventDefault(); setAbierto(true); input.current?.focus();
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [superior]);
  useEffect(() => {
    let vigente = true;
    setDatos(undefined); setError(''); setActivo(-1);
    if (!q.trim()) return;
    const timer = setTimeout(() => {
      api<Resultados>(`/buscar?empresa=${empresa.clave}&q=${encodeURIComponent(q)}&todas=${todas ? 1 : 0}`)
        .then(d => vigente && setDatos(d)).catch(e => vigente && setError(e.message));
    }, 180);
    return () => { vigente = false; clearTimeout(timer); };
  }, [q, empresa.clave, todas]);
  const filas = datos ? GRUPOS.flatMap(([grupo]) => datos[grupo].map(d => ({ ...d, grupo }))) : [];
  const abrir = (d: Resultado & { grupo: Grupo }) => {
    setAbierto(false);
    ir(`/${empresa.clave}/${d.grupo === 'clientes' ? 'clientes' : 'cotizaciones'}/${d.id}`);
  };
  return <div className="relative min-w-0 text-neutral-900" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setAbierto(false);
  }}>
    <input ref={input} className={cx(claseInput, !superior && 'min-h-14 text-lg')} role="combobox" aria-expanded={abierto && !!q.trim()}
      aria-controls={superior ? 'busqueda-superior' : 'busqueda-inicio'} aria-activedescendant={activo >= 0 ? `${superior ? 'sup' : 'ini'}-resultado-${activo}` : undefined}
      aria-label="Buscar clientes y cotizaciones" placeholder={superior ? 'Buscar · Ctrl+K' : 'Buscar cliente, teléfono, RFC, folio o título'}
      value={q} onFocus={() => setAbierto(true)} onChange={e => { setQ(e.target.value); setAbierto(true); setTodas(false); }}
      onKeyDown={e => {
        if (e.key === 'Escape') { setAbierto(false); return; }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); setAbierto(true);
          setActivo(n => filas.length ? (n + (e.key === 'ArrowDown' ? 1 : -1) + filas.length) % filas.length : -1);
        }
        if (e.key === 'Enter' && filas[activo]) { e.preventDefault(); abrir(filas[activo]!); }
      }} />
    {abierto && q.trim() && <div id={superior ? 'busqueda-superior' : 'busqueda-inicio'} role="listbox" aria-label="Resultados de búsqueda"
      className="absolute inset-x-0 top-full z-40 mt-2 max-h-[65vh] overflow-auto rounded-xl border border-neutral-200 bg-superficie p-3 shadow-lg">
      {error && <p role="alert">{error}</p>}
      {!datos && !error && <Cargando texto="Buscando coincidencias" />}
      {datos && !filas.length && <p>No encontramos coincidencias.</p>}
      {datos && GRUPOS.map(([grupo, etiqueta]) => <section key={grupo} aria-label={etiqueta}>
        <h3 className="my-2 font-sans text-sm font-semibold">{etiqueta} ({datos.totales[grupo]})</h3>
        {datos[grupo].map(d => {
          const indice = filas.findIndex(f => f.grupo === grupo && f.id === d.id);
          const texto = [d.folio, d.titulo, d.nombre, d.empresaEvento, d.telefono, d.rfc, d.clienteNombre, d.clienteEmpresa, d.clienteTelefono, d.clienteRfc, d.coincidencia].filter(Boolean).join(' · ');
          return <button key={d.id} id={`${superior ? 'sup' : 'ini'}-resultado-${indice}`} role="option" aria-selected={activo === indice}
            className={cx('block min-h-11 w-full rounded-lg p-2 text-left text-sm hover:bg-neutral-100', activo === indice && 'bg-acento-claro')}
            ref={el => { if (activo === indice) el?.scrollIntoView({ block: 'nearest' }); }} onClick={() => abrir({ ...d, grupo })}>
            <Resaltado texto={texto} q={q} />
          </button>;
        })}
        {datos.totales[grupo] > datos[grupo].length && <Boton variante="fantasma" onClick={() => setTodas(true)}>Ver todas</Boton>}
      </section>)}
    </div>}
  </div>;
}
