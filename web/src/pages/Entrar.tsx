import { useState, type FormEvent } from 'react';
import { Logo, SelectorTema } from '../components/Tema.tsx';
import { api } from '../api.ts';

function CampoNx({ etiqueta, ayuda, children }: { etiqueta: string; ayuda?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-neutral-700">{etiqueta}</span>
      {children}
      {ayuda && <span className="mt-1.5 block text-xs text-neutral-500">{ayuda}</span>}
    </label>
  );
}

export function Entrar({ configurar, alEntrar }: { configurar: boolean; alEntrar: () => void }) {
  const [f, setF] = useState({ nombre: '', email: '', password: '', clave: '' });
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setCargando(true);
    try {
      await api(configurar ? '/configurar' : '/entrar', { body: f });
      alEntrar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="nx-entrada nx-fondo relative isolate min-h-dvh overflow-hidden text-neutral-900">
      <div className="absolute right-4 top-4 z-10"><SelectorTema /></div>
      <div aria-hidden className="nx-lineas absolute inset-0 -z-10" />
      <div aria-hidden className="absolute inset-0 -z-10">
        <div className="nx-orbe nx-orbe-1" />
        <div className="nx-orbe nx-orbe-2" />
        <div className="nx-orbe nx-orbe-3" />
      </div>

      <div className="mx-auto grid min-h-dvh max-w-6xl items-center gap-10 px-6 py-10 md:grid-cols-2 md:gap-16">
        {/* Marca: solo la X y el slogan */}
        <div className="nx-marca-entrada nx-aparecer flex flex-col items-center text-center">
          <img src="/marca/x.png" alt="NEXUZ" className="nx-x h-24 w-auto md:h-56" />
          <Logo className="mt-6 h-10 md:h-14" />
          <p className="mt-6 font-tecnica text-[11px] tracking-[0.35em] text-neutral-600 md:mt-10 md:text-sm">MOVE SMARTER, GROW FASTER</p>
        </div>

        <form onSubmit={enviar} className="nx-vidrio nx-aparecer nx-aparecer-2 mx-auto w-full max-w-sm rounded-3xl p-7 md:p-8">
          <Logo className="nx-entrada-logo" />
          <h1 className="font-display text-2xl font-semibold tracking-tight">{configurar ? 'Bienvenido' : 'Entrar'}</h1>
          <p className="mt-1 mb-6 text-sm text-neutral-500">
            {configurar ? 'Crea tu cuenta de dueño. Después podrás agregar a tu equipo.' : 'Usa el correo y la contraseña que te dio el dueño.'}
          </p>
          <div className="flex flex-col gap-4">
            {configurar && (
              <CampoNx etiqueta="Tu nombre">
                <input className="nx-input" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} required autoFocus />
              </CampoNx>
            )}
            <CampoNx etiqueta="Correo">
              <input className="nx-input" type="email" autoComplete="email" placeholder="tu@correo.com" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required autoFocus={!configurar} />
            </CampoNx>
            <CampoNx etiqueta="Contraseña" ayuda={configurar ? 'Mínimo 8 caracteres' : undefined}>
              <input className="nx-input" type="password" autoComplete={configurar ? 'new-password' : 'current-password'} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
            </CampoNx>
            {configurar && (
              <CampoNx etiqueta="Clave de instalación" ayuda="Es la CLAVE_INSTALACION del servidor. Solo se pide esta vez.">
                <input className="nx-input" type="password" autoComplete="off" value={f.clave} onChange={(e) => setF({ ...f, clave: e.target.value })} required />
              </CampoNx>
            )}
            {error && <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/15 px-3 py-2 text-sm text-red-800">{error}</p>}
            <button type="submit" disabled={cargando} className="nx-boton mt-2">
              {cargando ? 'Entrando…' : configurar ? 'Crear cuenta y entrar' : 'Entrar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
