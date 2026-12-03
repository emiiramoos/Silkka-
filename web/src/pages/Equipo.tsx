import { useEffect, useState } from 'react';
import { UserPlus, ShieldCheck, User } from 'lucide-react';
import { api } from '../api.ts';
import { useYo } from '../main.tsx';
import { Boton, Campo, Cargando, ErrorCarga, Tarjeta, TituloPagina, claseInput, cx, useAviso } from '../components/ui.tsx';

interface Miembro { id: number; nombre: string; email: string; rol: 'dueno' | 'equipo'; activo: number }

export function Equipo() {
  const yo = useYo();
  const avisar = useAviso();
  const [miembros, setMiembros] = useState<Miembro[] | null>(null);
  const [error, setError] = useState('');
  const [f, setF] = useState({ nombre: '', email: '', password: '', rol: 'equipo' as 'equipo' | 'dueno' });
  const [pass, setPass] = useState('');
  const cargar = () =>
    api<Miembro[]>('/usuarios')
      .then((m) => (setMiembros(m), setError('')))
      .catch((e: Error) => setError(e.message === 'Failed to fetch' ? 'No hay conexión con el servidor.' : e.message));
  useEffect(() => {
    cargar();
  }, []);

  const agregar = async () => {
    try {
      await api('/usuarios', { body: f });
      avisar(`${f.nombre} ya puede entrar con su correo y la contraseña que le diste.`);
      setF({ nombre: '', email: '', password: '', rol: 'equipo' });
      cargar();
    } catch (e) {
      avisar((e as Error).message, 'error');
    }
  };

  if (error && !miembros) return <ErrorCarga texto={error} reintentar={cargar} />;
  if (!miembros) return <Cargando />;
  const esDueno = yo.rol === 'dueno';

  return (
    <div className="flex flex-col gap-5">
      <TituloPagina sub="Quién puede entrar al sistema y qué puede hacer.">Equipo</TituloPagina>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Tarjeta titulo="Quién tiene acceso">
          <ul className="flex flex-col divide-y divide-neutral-100">
            {miembros.map((m) => (
              <li key={m.id} className={cx('flex items-center gap-3 py-3', !m.activo && 'opacity-50')}>
                <span className={cx('grid size-10 place-items-center rounded-full', m.rol === 'dueno' ? 'bg-tinta text-white' : 'bg-neutral-100 text-neutral-600')}>
                  {m.rol === 'dueno' ? <ShieldCheck className="size-5" /> : <User className="size-5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {m.nombre} {m.id === yo.id && <span className="text-xs text-neutral-500">(tú)</span>}
                  </div>
                  <div className="truncate text-sm text-neutral-500">
                    {m.email} · {m.rol === 'dueno' ? 'Dueño: da visto bueno' : 'Equipo'}
                    {!m.activo && ' · sin acceso'}
                  </div>
                </div>
                {esDueno && m.id !== yo.id && (
                  <Boton
                    variante={m.activo ? 'peligro' : 'secundario'}
                    onClick={async () => {
                      try {
                        await api(`/usuarios/${m.id}/activo`, { body: { activo: !m.activo } });
                        avisar(m.activo ? `${m.nombre} ya no puede entrar.` : `${m.nombre} puede volver a entrar.`);
                      } catch (e) {
                        avisar((e as Error).message, 'error');
                      }
                      cargar();
                    }}
                  >
                    {m.activo ? 'Quitar acceso' : 'Dar acceso'}
                  </Boton>
                )}
              </li>
            ))}
          </ul>
        </Tarjeta>

        <div className="flex flex-col gap-5">
          {esDueno && (
            <Tarjeta titulo="Agregar a alguien">
              <div className="flex flex-col gap-3">
                <Campo etiqueta="Nombre">
                  <input className={claseInput} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
                </Campo>
                <Campo etiqueta="Correo">
                  <input className={claseInput} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
                </Campo>
                <Campo etiqueta="Contraseña temporal" ayuda="Mínimo 8 caracteres. Compártesela por WhatsApp.">
                  <input className={claseInput} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
                </Campo>
                <Campo etiqueta="Permisos">
                  <select className={claseInput} value={f.rol} onChange={(e) => setF({ ...f, rol: e.target.value as 'equipo' | 'dueno' })}>
                    <option value="equipo">Equipo: crea y da seguimiento</option>
                    <option value="dueno">Dueño: además aprueba y rechaza</option>
                  </select>
                </Campo>
                <Boton variante="primario" icono={<UserPlus className="size-4" />} onClick={agregar}>
                  Agregar
                </Boton>
              </div>
            </Tarjeta>
          )}
          <Tarjeta titulo="Cambiar mi contraseña">
            <div className="flex flex-col gap-3">
              <input className={claseInput} type="password" autoComplete="new-password" placeholder="Nueva contraseña" value={pass} onChange={(e) => setPass(e.target.value)} />
              <Boton
                variante="oscuro"
                onClick={async () => {
                  try {
                    await api('/yo/password', { body: { password: pass } });
                    location.href = '/';
                  } catch (e) {
                    avisar((e as Error).message, 'error');
                  }
                }}
              >
                Cambiar y volver a entrar
              </Boton>
            </div>
          </Tarjeta>
        </div>
      </div>
    </div>
  );
}
