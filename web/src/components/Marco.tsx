import type { ReactNode } from 'react';
import { NavLink, Link } from 'react-router-dom';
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
  const salir = async () => {
    await api('/salir', { metodo: 'POST' });
    location.href = '/';
  };
  return (
    <div className="min-h-dvh md:pl-64">
      {/* Barra lateral (computadora) */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-tinta text-white md:flex">
        <Link to="/" className="flex items-center gap-3 px-6 pt-7 pb-6">
          <img src="/logo-silkka-blanco.png" alt="SILKKA" className="h-12" />
          <div className="leading-tight">
            <div className="font-display text-lg font-bold tracking-wide">SILKKA</div>
            <div className="text-xs text-neutral-400">Cotizaciones</div>
          </div>
        </Link>
        <div className="px-4">
          <Link
            to="/cotizaciones/nueva"
            className="mb-5 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-acento font-medium text-white hover:bg-acento-oscuro"
          >
            <Plus className="size-4" /> Nueva cotización
          </Link>
        </div>
        <nav className="flex flex-col gap-1 px-3">
          {NAV.map(({ a, t, i: I, fin }) => (
            <NavLink
              key={a}
              to={a}
              end={fin}
              className={({ isActive }) =>
                cx(
                  'flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors',
                  isActive ? 'bg-white/10 font-medium text-white' : 'text-neutral-400 hover:bg-white/5 hover:text-white',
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
          <img src="/logo-silkka-blanco.png" alt="SILKKA" className="h-8" />
          <span className="font-display font-bold">Cotizaciones</span>
        </Link>
        <button onClick={salir} aria-label="Cerrar sesión" className="grid size-10 place-items-center rounded-lg text-neutral-400">
          <LogOut className="size-5" />
        </button>
      </header>

      <main className="mx-auto max-w-7xl px-4 pt-6 pb-28 md:px-8 md:pt-8 md:pb-12">{children}</main>

      {/* Navegación inferior (celular) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {NAV.slice(0, 2).map(({ a, t, i: I, fin }) => (
          <NavLink key={a} to={a} end={fin} className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-2 text-[11px]', isActive ? 'text-acento' : 'text-neutral-500')}>
            <I className="size-5" />
            {t}
          </NavLink>
        ))}
        <Link to="/cotizaciones/nueva" className="flex flex-col items-center justify-center" aria-label="Nueva cotización">
          <span className="-mt-6 grid size-12 place-items-center rounded-full bg-acento text-white shadow-lg ring-4 ring-white">
            <Plus className="size-6" />
          </span>
        </Link>
        {NAV.slice(2).map(({ a, t, i: I }) => (
          <NavLink key={a} to={a} className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-2 text-[11px]', isActive ? 'text-acento' : 'text-neutral-500')}>
            <I className="size-5" />
            {t}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
