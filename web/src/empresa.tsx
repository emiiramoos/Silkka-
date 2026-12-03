import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link as RouterLink, NavLink as RouterNavLink, Navigate, useLocation, useNavigate, type LinkProps, type NavLinkProps } from 'react-router-dom';
import { ChevronDown, Check } from 'lucide-react';
import { api } from './api.ts';
import { Cargando, ErrorCarga } from './components/ui.tsx';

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
  siguiente_folio: number;
  prefijo_folio: string;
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
  return <details className="nx-empresa" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.open = false; }} onKeyDown={e => { if (e.key === 'Escape') { e.currentTarget.open = false; e.currentTarget.querySelector('summary')?.focus(); } }}>
    <summary aria-label={`Empresa activa: ${empresa.nombre}`}><span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: empresa.color }} /><span className="min-w-0 flex-1 truncate">{empresa.nombre}</span><ChevronDown className="size-3 shrink-0" /></summary>
    <div className="nx-empresa-menu" aria-label="Cambiar empresa">{empresas.map(e => <button key={e.clave} aria-current={e.clave === empresa.clave} onClick={evento => { const menu = evento.currentTarget.closest('details'); if (menu) menu.open = false; ir('/' + e.clave + '/'); }}><span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: e.color }} />{e.nombre}{e.clave === empresa.clave && <Check className="ml-auto size-4" />}</button>)}</div>
  </details>;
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
