import { Ambiente, Logo, SelectorTema } from './Tema.tsx';
import { SelectorEmpresa, useEmpresa } from '../empresa.tsx';
import { Buscador } from './Buscador.tsx';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { NavLink, Link } from '../empresa.tsx';
import { Home, FileText, Users, UserCog, LogOut, Plus, MoreHorizontal, Search, X } from 'lucide-react';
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
  const [panel, setPanel] = useState<'mas' | 'buscar' | null>(null);
  const esInicio = pathname.replace(/\/$/, '') === `/${empresa.clave}`;
  useEffect(() => { setPanel(null); }, [pathname]);
  // "Cotizaciones" no se marca cuando estás creando una nueva
  const activo = (a: string, isActive: boolean) => isActive && !(a === '/cotizaciones' && pathname === `/${empresa.clave}/cotizaciones/nueva`);
  // Se manda como JSON (el servidor rechaza acciones sin ese formato) y, pase lo que pase, se vuelve a la entrada.
  const salir = async () => {
    try { await api('/salir', { body: {} }); } catch { /* la sesión ya pudo haber terminado */ }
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
      <header className="nx-cabecera sticky top-0 z-30 flex items-center justify-between px-4 pb-3 pt-[calc(env(safe-area-inset-top)+12px)] md:hidden">
        <Link to="/" className="flex items-center gap-2">
          <Logo className="h-5" />
        </Link>
        <div className="mx-2 min-w-0 flex-1"><SelectorEmpresa /></div>
        {!esInicio && <button onClick={() => setPanel('buscar')} aria-label="Abrir buscador" aria-haspopup="dialog" className="grid size-11 shrink-0 place-items-center rounded-full text-acento-texto">
          <Search className="size-5" />
        </button>}
      </header>

      <div className="nx-barra relative z-30 mx-auto hidden max-w-7xl items-center justify-end gap-3 px-4 pt-4 md:flex md:px-8">{!esInicio && <div className="min-w-0 flex-1"><Buscador superior /></div>}<SelectorTema /></div>
      <main key={pathname} className="nx-pagina mx-auto max-w-7xl px-4 pt-5 pb-[calc(var(--alto-barra)+env(safe-area-inset-bottom)+24px)] md:px-8 md:pt-8 md:pb-12">{children}</main>

      {/* Navegación flotante: todas las secciones y acción Nueva destacada. */}
      <nav
        aria-label="Principal"
        className="nx-nav-movil fixed inset-x-0 bottom-0 z-30 grid h-[calc(var(--alto-barra)+env(safe-area-inset-bottom))] grid-flow-col auto-cols-fr gap-1 border-t border-neutral-200 bg-superficie px-1 pt-1 pb-[calc(env(safe-area-inset-bottom)+4px)] md:hidden"
      >
        {[...NAV.slice(0, 2), { a: '/cotizaciones/nueva', t: 'Nueva', i: Plus, fin: true }, NAV[2]!].map(({ a, t, i: I, fin }) => (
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
        <button onClick={() => setPanel('mas')} aria-expanded={panel === 'mas'} aria-controls="nx-panel-movil" aria-haspopup="dialog" className={cx('flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium', ['/equipo', '/empresas'].includes(pathname) ? 'bg-acento-claro text-acento-texto' : 'text-neutral-500')}><MoreHorizontal className="size-6" />Más</button>
      </nav>
      {panel && <PanelMovil tipo={panel} cerrar={() => setPanel(null)}>
        {panel === 'buscar' ? <Buscador superior /> : <>
          <p className="mb-4 text-sm text-neutral-500">{yo.nombre}</p>
          <nav aria-label="Más secciones" className="grid gap-2">
            <Link to="/equipo" className="nx-opcion-movil"><UserCog className="size-5" />Equipo</Link>
            {yo.rol === 'dueno' && <Link to="/empresas" className="nx-opcion-movil"><Users className="size-5" />Empresas</Link>}
          </nav>
          <div className="my-4 flex items-center justify-between gap-3 border-y border-neutral-200 py-4"><span className="text-sm">Apariencia</span><SelectorTema /></div>
          <button onClick={salir} className="nx-opcion-movil w-full text-red-700"><LogOut className="size-5" />Cerrar sesión</button>
        </>}
      </PanelMovil>}
    </div>
  );
}

/** El diálogo nativo contiene el foco, vuelve al activador y bloquea el fondo. */
function PanelMovil({ tipo, cerrar, children }: { tipo: 'mas' | 'buscar'; cerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const alCerrar = useRef(cerrar);
  alCerrar.current = cerrar;
  useEffect(() => {
    const dialogo = ref.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogo.showModal();
    if (tipo === 'buscar') dialogo.querySelector('input')?.focus();
    const escritorio = matchMedia('(min-width: 768px)');
    const cambiar = () => { if (escritorio.matches) alCerrar.current(); };
    escritorio.addEventListener('change', cambiar);
    return () => { dialogo.close(); document.body.style.overflow = overflow; escritorio.removeEventListener('change', cambiar); };
  }, [tipo]);
  return <dialog ref={ref} id="nx-panel-movil" className={cx('nx-panel-movil', tipo === 'buscar' && 'nx-busqueda-completa')} aria-labelledby="nx-panel-titulo" onCancel={e => { e.preventDefault(); cerrar(); }} onClick={e => {
    if (e.target !== e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) cerrar();
  }}>
    <div className="mb-5 flex items-center justify-between gap-4"><h2 id="nx-panel-titulo" className="text-xl font-semibold">{tipo === 'buscar' ? 'Buscar' : 'Más opciones'}</h2><button aria-label="Cerrar" onClick={cerrar} className="grid size-11 place-items-center rounded-full bg-neutral-100"><X className="size-5" /></button></div>
    {children}
  </dialog>;
}
