import { useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import { Boton, Campo, claseInput } from '../components/ui.tsx';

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
    <div className="grid min-h-dvh md:grid-cols-2">
      <div className="hidden flex-col justify-between bg-tinta p-12 text-white md:flex">
        <img src="/logo-silkka-blanco.png" alt="SILKKA" className="h-20 self-start" />
        <div>
          <h1 className="font-display text-5xl font-bold leading-tight">Todas tus cotizaciones, en un solo lugar.</h1>
          <p className="mt-4 max-w-md text-neutral-400">Revisa, aprueba y da seguimiento a cada cotización con tu equipo.</p>
        </div>
        <div className="font-display text-xl font-bold italic">
          Imagina <span className="mx-1 not-italic text-acento">|</span> Crea <span className="mx-1 not-italic text-acento">|</span> Proyecta
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={enviar} className="w-full max-w-sm">
          <img src="/logo-silkka-negro.png" alt="SILKKA" className="mb-8 h-16 md:hidden" />
          <h2 className="font-display text-3xl font-bold">{configurar ? 'Bienvenido' : 'Entrar'}</h2>
          <p className="mt-1 mb-6 text-neutral-500">
            {configurar ? 'Crea tu cuenta de dueño. Después podrás agregar a tu equipo.' : 'Usa el correo y la contraseña que te dio el dueño.'}
          </p>
          <div className="flex flex-col gap-4">
            {configurar && (
              <Campo etiqueta="Tu nombre">
                <input className={claseInput} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} required autoFocus />
              </Campo>
            )}
            <Campo etiqueta="Correo">
              <input className={claseInput} type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required autoFocus={!configurar} />
            </Campo>
            <Campo etiqueta="Contraseña" ayuda={configurar ? 'Mínimo 8 caracteres' : undefined}>
              <input className={claseInput} type="password" autoComplete={configurar ? 'new-password' : 'current-password'} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
            </Campo>
            {configurar && (
              <Campo etiqueta="Clave de instalación" ayuda="Está en el archivo .env del servidor (CLAVE_INSTALACION). Solo se pide esta vez.">
                <input className={claseInput} type="password" autoComplete="off" value={f.clave} onChange={(e) => setF({ ...f, clave: e.target.value })} required />
              </Campo>
            )}
            {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <Boton variante="oscuro" grande type="submit" cargando={cargando} className="mt-2 w-full">
              {configurar ? 'Crear cuenta y entrar' : 'Entrar'}
            </Boton>
          </div>
        </form>
      </div>
    </div>
  );
}
