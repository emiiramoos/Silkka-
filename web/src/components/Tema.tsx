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
/** La X de NEXUZ en vector (nítida a cualquier tamaño) con animación: se arma al entrar, la recorre un brillo y respira. */
export function XNexuz({ className = '', animada = true }: { className?: string; animada?: boolean }) {
  const izquierda = 'M7 8H71L189 126L71 244H7L125 126Z';
  const arriba = 'M252 8H316L201.5 122.5L169.5 90.5Z';
  const abajo = 'M252 244H316L201.5 129.5L169.5 161.5Z';
  return (
    <svg viewBox="0 0 324 252" role="img" aria-label="NEXUZ" className={`nx-xv ${animada ? 'nx-xv-animada' : ''} ${className}`}>
      <defs>
        <linearGradient id="nx-xv-relleno" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3d3dff" /><stop offset=".55" stopColor="#2323ff" /><stop offset="1" stopColor="#1a1ae6" />
        </linearGradient>
        <linearGradient id="nx-xv-brillo" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity=".75" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id="nx-xv-forma"><path d={izquierda} /><path d={arriba} /><path d={abajo} /></clipPath>
      </defs>
      <g fill="url(#nx-xv-relleno)">
        <path className="nx-xv-izq" d={izquierda} />
        <path className="nx-xv-arr" d={arriba} />
        <path className="nx-xv-abj" d={abajo} />
      </g>
      <g clipPath="url(#nx-xv-forma)"><rect className="nx-xv-luz" x="-260" y="-40" width="90" height="340" fill="url(#nx-xv-brillo)" transform="rotate(20 162 126)" /></g>
    </svg>
  );
}
/** Slogan con letras que aparecen una por una y un brillo que lo recorre. */
export function Slogan({ className = '' }: { className?: string }) {
  const texto = 'MOVE SMARTER, GROW FASTER';
  return (
    <p className={`nx-slogan font-tecnica ${className}`} aria-label={texto}>
      {texto.split('').map((l, i) => <span key={i} aria-hidden style={{ animationDelay: `${0.9 + i * 0.045}s` }}>{l === ' ' ? '\u00a0' : l}</span>)}
    </p>
  );
}
export function Ambiente() {
  return <div className="nx-ambiente" aria-hidden><div className="nx-lineas" /><div className="nx-orbe nx-orbe-1" /><div className="nx-orbe nx-orbe-2" /><div className="nx-orbe nx-orbe-3" /></div>;
}
