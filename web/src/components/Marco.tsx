import { Ambiente, Logo, SelectorTema } from './Tema.tsx';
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
    <div className="nx-app min-h-dvh md:pl-64">
      <Ambiente />
      {/* Barra lateral (computadora) */}
      <aside className="nx-lateral fixed inset-y-0 left-0 z-40 hidden w-64 flex-col md:flex">
        <Link to="/" className="flex items-center gap-3 px-6 pt-7 pb-6">
          <div className="leading-tight">
            <Logo className="h-8" />
            <div className="mt-3 text-xs text-neutral-500">Tu espacio de trabajo</div>
          </div>
        </Link>
        <div className="px-4">
          <div className="mb-4"><SelectorEmpresa /></div>
          <Link
            to="/cotizaciones/nueva"
            className="nx-accion mb-5 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-acento font-semibold text-white hover:bg-acento-oscuro"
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
                  activo(a, isActive) ? 'nx-nav-activa font-medium' : 'text-neutral-500 hover:bg-neutral-100',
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
          <button onClick={salir} className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-xl px-2 text-sm text-neutral-400 hover:bg-superficie/5 hover:text-neutral-900">
            <LogOut className="size-4" /> Cerrar sesión
          </button>
        </div>
        <div className="px-6 pb-5 whitespace-nowrap font-tecnica text-[8px] tracking-[0.1em] text-neutral-500">MOVE SMARTER, GROW FASTER</div>
      </aside>

      {/* Encabezado (celular) */}
      <header className="nx-cabecera sticky top-0 z-30 flex items-center justify-between px-4 py-3 md:hidden">
        <Link to="/" className="flex items-center gap-2">
          <Logo className="h-5" />
        </Link>
        <div className="mx-2 min-w-0 flex-1"><SelectorEmpresa /></div>
        <button onClick={salir} aria-label="Cerrar sesión" className="grid size-10 place-items-center rounded-lg text-neutral-400">
          <LogOut className="size-5" />
        </button>
      </header>

      <div className="nx-barra relative z-30 mx-auto flex max-w-7xl items-center gap-3 px-4 pt-4 md:px-8"><div className="min-w-0 flex-1"><Buscador superior /></div><SelectorTema /></div>
      <main key={pathname} className="nx-pagina mx-auto max-w-7xl px-4 pt-5 pb-[calc(var(--alto-barra)+env(safe-area-inset-bottom)+24px)] md:px-8 md:pt-8 md:pb-12">{children}</main>

      {/* Navegación flotante: todas las secciones y acción Nueva destacada. */}
      <nav
        aria-label="Principal"
        className="nx-nav-movil fixed inset-x-0 bottom-0 z-30 grid h-[calc(var(--alto-barra)+env(safe-area-inset-bottom))] grid-flow-col auto-cols-fr gap-1 border-t border-neutral-200 bg-superficie px-1 pt-1 pb-[calc(env(safe-area-inset-bottom)+4px)] md:hidden"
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
              <span className="nx-nueva grid size-6 place-items-center rounded-md bg-acento text-white">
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
