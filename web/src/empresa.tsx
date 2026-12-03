import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link as RouterLink, NavLink as RouterNavLink, Navigate, useLocation, useNavigate, type LinkProps, type NavLinkProps } from 'react-router-dom';
import { api } from './api.ts';
import { Cargando, ErrorCarga, claseInput } from './components/ui.tsx';

export interface Empresa {
  id: number;
  clave: string;
  nombre: string;
  color: string;
  logo: string;
  tel: string;
  mail: string;
  web: string;
  dir: string;
  fb: string;
  ig: string;
  tt: string;
  titular: string;
  banco: string;
  cuenta: string;
  clabe: string;
  tarjeta: string;
  metodos: string;
  razon_social: string;
  terminos: string;
  etiqueta_atiende: string;
  plantilla_hoja: 'silkka' | 'pre' | 'generica';
  entrega_defecto: string;
  vigencia_dias: number;
}
interface ContextoEmpresa {
  empresa: Empresa;
  empresas: Empresa[];
  recargar: () => Promise<void>;
  ruta: (destino: string) => string;
}
const Contexto = createContext<ContextoEmpresa | null>(null);
export function useEmpresa() {
  const contexto = useContext(Contexto);
  if (!contexto) throw new Error('Falta el contexto de empresa');
  return contexto;
}
function ultimaEmpresa() {
  try { return localStorage.getItem('nexuz_empresa'); } catch { return null; }
}
export function ProveedorEmpresa({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [empresas, setEmpresas] = useState<Empresa[]>();
  const [error, setError] = useState('');
  const recargar = async () => {
    try { setEmpresas(await api<Empresa[]>('/empresas')); setError(''); }
    catch (e) { setError((e as Error).message); }
  };
  useEffect(() => { void recargar(); }, []);
  const clave = pathname.split('/')[1];
  const activa = empresas?.find(e => e.clave === clave);
  const empresa = activa || empresas?.find(e => e.clave === ultimaEmpresa()) || empresas?.[0];
  useEffect(() => {
    if (activa) try { localStorage.setItem('nexuz_empresa', activa.clave); } catch { /* Sin almacenamiento. */ }
  }, [activa]);
  if (error) return <ErrorCarga texto={error} reintentar={recargar} />;
  if (!empresas) return <Cargando />;
  if (!empresa) return <ErrorCarga texto="No tienes empresas asignadas. Pide al dueño que revise tu acceso en Equipo." />;
  if (clave && !['silkka', 'pre', 'equipo', 'empresas', 'cotizaciones', 'clientes'].includes(clave)) return <Navigate replace to="/" />;
  if (['silkka', 'pre'].includes(clave!) && !activa) return <ErrorCarga texto="No tienes acceso a esta empresa." />;
  const ruta = (destino: string) => /^\/(cotizaciones|clientes)(\/|\?|$)/.test(destino) || destino === '/'
    ? '/' + empresa.clave + destino : destino;
  return <Contexto.Provider value={{ empresa, empresas, recargar, ruta }}>{children}</Contexto.Provider>;
}
export function SelectorEmpresa() {
  const { empresa, empresas } = useEmpresa();
  const ir = useNavigate();
  return <label className="flex min-w-0 items-center gap-2">
    <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: empresa.color }} />
    <select aria-label="Empresa activa" className={claseInput + ' text-neutral-900'} value={empresa.clave} onChange={e => ir('/' + e.target.value + '/')}>
      {empresas.map(e => <option key={e.clave} value={e.clave}>{e.nombre}</option>)}
    </select>
  </label>;
}
export function Link({ to, ...props }: LinkProps) {
  const { ruta } = useEmpresa();
  return <RouterLink {...props} to={typeof to === 'string' ? ruta(to) : to} />;
}
export function NavLink({ to, ...props }: NavLinkProps) {
  const { ruta } = useEmpresa();
  return <RouterNavLink {...props} to={typeof to === 'string' ? ruta(to) : to} />;
}
export function useIrEmpresa() {
  const ir = useNavigate();
  const { ruta } = useEmpresa();
  return (destino: string) => ir(ruta(destino));
}
export function RutaAnterior() {
  const { pathname, search } = useLocation();
  const { empresa } = useEmpresa();
  const [destino, setDestino] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let vigente = true;
    const m = /^\/(cotizaciones|clientes)\/(\d+)/.exec(pathname);
    if (!m) { setDestino('/' + empresa.clave + pathname + search); return; }
    api(`/${m[1]}/${m[2]}`, { empresa: null }).then(d => {
      const clave = d.empresa || (d.empresaId === 1 ? 'silkka' : 'pre');
      if (vigente) setDestino('/' + clave + pathname + search);
    }).catch(e => vigente && setError(e.message));
    return () => { vigente = false; };
  }, [pathname, search, empresa.clave]);
  if (error) return <ErrorCarga texto={error} />;
  return destino ? <Navigate replace to={destino} /> : <Cargando />;
}
