import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';

type Tema = 'sistema' | 'claro' | 'oscuro';
const Contexto = createContext<{ tema: Tema; cambiar: (tema: Tema) => void }>({ tema: 'sistema', cambiar: () => {} });
export function ProveedorTema({ children }: { children: ReactNode }) {
  const [tema, cambiar] = useState<Tema>(() => {
    try { const t = localStorage.getItem('nexuz_tema'); if (t === 'claro' || t === 'oscuro') return t; } catch { /* Almacenamiento opcional. */ }
    return 'sistema';
  });
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const aplicar = () => {
      const oscuro = tema === 'oscuro' || (tema === 'sistema' && media.matches);
      document.documentElement.dataset.tema = oscuro ? 'oscuro' : 'claro';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--nx-fondo').trim());
    };
    aplicar();
    try { localStorage.setItem('nexuz_tema', tema); } catch { /* Funciona también sin localStorage. */ }
    media.addEventListener('change', aplicar);
    return () => media.removeEventListener('change', aplicar);
  }, [tema]);
  useEffect(() => {
    const visibilidad = () => { document.documentElement.dataset.pausado = String(document.hidden); };
    visibilidad();
    document.addEventListener('visibilitychange', visibilidad);
    const media = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    let frame = 0;
    const mover = (e: PointerEvent) => {
      if (!media.matches || document.hidden) return;
      const tarjeta = (e.target as HTMLElement).closest<HTMLElement>('.nx-tarjeta');
      if (!tarjeta) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = tarjeta.getBoundingClientRect();
        tarjeta.style.setProperty('--halo-x', `${e.clientX - r.left}px`);
        tarjeta.style.setProperty('--halo-y', `${e.clientY - r.top}px`);
      });
    };
    document.addEventListener('pointermove', mover, { passive: true });
    return () => { cancelAnimationFrame(frame); document.removeEventListener('pointermove', mover); document.removeEventListener('visibilitychange', visibilidad); };
  }, []);
  return <Contexto.Provider value={{ tema, cambiar }}>{children}</Contexto.Provider>;
}
export function SelectorTema() {
  const { tema, cambiar } = useContext(Contexto);
  const Icono = tema === 'sistema' ? Monitor : tema === 'claro' ? Sun : Moon;
  return <label className="nx-tema" title="Apariencia">
    <Icono key={tema} className="size-4 nx-icono-tema" aria-hidden />
    <select aria-label="Tema de la interfaz" value={tema} onChange={e => cambiar(e.target.value as Tema)}>
      <option value="claro">Claro</option><option value="oscuro">Oscuro</option><option value="sistema">Sistema</option>
    </select>
  </label>;
}
export function Logo({ className = '' }: { className?: string }) {
  return <span className={`nx-logo ${className}`}><img className="nx-logo-oscuro" src="/marca/nexuz-oscuro.png" alt="NEXUZ" /><img className="nx-logo-claro" src="/marca/nexuz-claro.png" alt="NEXUZ" /></span>;
}
export function Ambiente() {
  return <div className="nx-ambiente" aria-hidden><div className="nx-lineas" /><div className="nx-orbe nx-orbe-1" /><div className="nx-orbe nx-orbe-2" /><div className="nx-orbe nx-orbe-3" /></div>;
}
