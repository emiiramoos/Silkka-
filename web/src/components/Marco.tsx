import { SelectorEmpresa, useEmpresa } from '../empresa.tsx';
import { Buscador } from './Buscador.tsx';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { NavLink, Link } from '../empresa.tsx';
import { Home, FileText, Users, UserCog, LogOut, Plus } from 'lucide-react';
import { api } from '../api.ts';
import { useYo } from '../main.tsx';
import { cx } from './ui.tsx';

const NAV = [
  { a: '/', t: 'Inicio', i: Home, fin: true },
  { a: '/cotizaciones', t: 'Cotizaciones', i: FileText },
  { a: '/clientes', t: 'Clientes', i: Users },
  { a: '/equipo', t: 'Equipo', i: UserCog },
];

export function Marco({ children }: { children: ReactNode }) {
  const yo = useYo();
  const { empresa } = useEmpresa();
  const nav = yo.rol === 'dueno' ? [...NAV, { a: '/empresas', t: 'Empresas', i: Users }] : NAV;
  const { pathname } = useLocation();
  // "Cotizaciones" no se marca cuando estás creando una nueva
  const activo = (a: string, isActive: boolean) => isActive && !(a === '/cotizaciones' && pathname === `/${empresa.clave}/cotizaciones/nueva`);
  const salir = async () => {
    await api('/salir', { metodo: 'POST' });
    location.href = '/';
  };
  return (
    <div className="min-h-dvh md:pl-64">
      {/* Barra lateral (computadora) */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-tinta text-white md:flex">
        <Link to="/" className="flex items-center gap-3 px-6 pt-7 pb-6">
          <div className="leading-tight">
            <div className="font-display text-lg font-bold tracking-wide">NEXUZ</div>
            <div className="text-xs text-neutral-400">Cotizaciones</div>
          </div>
        </Link>
        <div className="px-4">
          <div className="mb-4"><SelectorEmpresa /></div>
          <Link
            to="/cotizaciones/nueva"
            className="mb-5 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-acento font-semibold text-tinta hover:bg-[#25b1ff]"
          >
            <Plus className="size-4" /> Nueva cotización
          </Link>
        </div>
        <nav className="flex flex-col gap-1 px-3">
          {nav.map(({ a, t, i: I, fin }) => (
            <NavLink
              key={a}
              to={a}
              end={fin}
              className={({ isActive }) =>
                cx(
                  'flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors',
                  activo(a, isActive) ? 'bg-white/10 font-medium text-white' : 'text-neutral-400 hover:bg-white/5 hover:text-white',
                )
              }
            >
              <I className="size-5" />
              {t}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto border-t border-white/10 p-4">
          <div className="mb-3 px-2">
            <div className="truncate text-sm font-medium">{yo.nombre}</div>
            <div className="text-xs text-neutral-400">{yo.rol === 'dueno' ? 'Dueño' : 'Equipo'}</div>
          </div>
          <button onClick={salir} className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-xl px-2 text-sm text-neutral-400 hover:bg-white/5 hover:text-white">
            <LogOut className="size-4" /> Cerrar sesión
          </button>
        </div>
        <div className="px-6 pb-5 font-display text-[13px] font-bold italic text-neutral-500">
          Imagina <span className="text-acento not-italic">|</span> Crea <span className="text-acento not-italic">|</span> Proyecta
        </div>
      </aside>

      {/* Encabezado (celular) */}
      <header className="sticky top-0 z-30 flex items-center justify-between bg-tinta px-4 py-3 text-white md:hidden">
        <Link to="/" className="flex items-center gap-2">
          <span className="font-display font-bold">NEXUZ</span>
        </Link>
        <div className="mx-2 flex-1"><SelectorEmpresa /></div>
        <button onClick={salir} aria-label="Cerrar sesión" className="grid size-10 place-items-center rounded-lg text-neutral-400">
          <LogOut className="size-5" />
        </button>
      </header>

      <div className="relative z-40 mx-auto max-w-7xl px-4 pt-4 md:px-8"><Buscador superior /></div>
      <main className="mx-auto max-w-7xl px-4 pt-5 pb-[calc(var(--alto-barra)+env(safe-area-inset-bottom)+24px)] md:px-8 md:pt-8 md:pb-12">{children}</main>

      {/* Navegación inferior (celular): 5 destinos iguales, "Nueva" incluido */}
      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-30 grid h-[calc(var(--alto-barra)+env(safe-area-inset-bottom))] grid-flow-col auto-cols-fr gap-1 border-t border-neutral-200 bg-white px-1 pt-1 pb-[calc(env(safe-area-inset-bottom)+4px)] md:hidden"
      >
        {[...NAV.slice(0, 2), { a: '/cotizaciones/nueva', t: 'Nueva', i: Plus, fin: true }, ...nav.slice(2)].map(({ a, t, i: I, fin }) => (
          <NavLink
            key={a}
            to={a}
            end={fin}
            className={({ isActive }) =>
              cx(
                'flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium',
                activo(a, isActive) ? 'bg-acento-claro text-acento-texto' : 'text-neutral-500',
              )
            }
          >
            {a === '/cotizaciones/nueva' ? (
              <span className="grid size-6 place-items-center rounded-md bg-acento text-tinta">
                <I className="size-4.5" />
              </span>
            ) : (
              <span className="grid size-6 place-items-center">
                <I className="size-5" />
              </span>
            )}
            {t}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
