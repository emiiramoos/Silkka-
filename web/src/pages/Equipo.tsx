import { useEmpresa } from '../empresa.tsx';
import { useEffect, useState } from 'react';
import { UserPlus, ShieldCheck, User, Bot } from 'lucide-react';
import { api } from '../api.ts';
import { useYo } from '../main.tsx';
import { Boton, Campo, Cargando, ErrorCarga, Tarjeta, TituloPagina, claseInput, cx, useAviso } from '../components/ui.tsx';

interface Miembro { empresas: string[]; id: number; nombre: string; email: string; rol: 'dueno' | 'equipo' | 'agente'; activo: number }

export function Equipo() {
  const yo = useYo();
  const { empresas } = useEmpresa();
  const avisar = useAviso();
  const [miembros, setMiembros] = useState<Miembro[] | null>(null);
  const [error, setError] = useState('');
  const [f, setF] = useState({ nombre: '', email: '', password: '', rol: 'equipo' as 'equipo' | 'dueno' });
  const [edicion, setEdicion] = useState<{id:number; tipo:'nombre'|'password'; valor:string} | null>(null);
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
      <div className="grid grid-cols-3 gap-2 sm:gap-3" aria-label="Roles">
        {[{ nombre: 'Dueño', Icono: ShieldCheck, texto: 'Administra y da visto bueno al agente.' }, { nombre: 'Equipo', Icono: User, texto: 'Cotiza, envía y registra pagos.' }, { nombre: 'Agente de IA', Icono: Bot, texto: 'Crea desde WhatsApp; requiere visto bueno.' }].map(({ nombre, Icono, texto }) => <Tarjeta key={nombre} className="p-3 md:p-4"><Icono className="mb-2 size-5 text-acento-texto" /><h2 className="font-sans text-sm font-semibold">{nombre}</h2><p className="mt-1 text-xs text-neutral-500">{texto}</p></Tarjeta>)}
      </div>
      {esDueno && edicion && <Tarjeta titulo={edicion.tipo === 'nombre' ? 'Cambiar nombre visible' : 'Restablecer contraseña'}>
        <Campo etiqueta={edicion.tipo === 'nombre' ? 'Nombre' : 'Contraseña temporal (mínimo 8 caracteres)'}>
          <input className={claseInput} type={edicion.tipo === 'password' ? 'password' : 'text'} value={edicion.valor} onChange={e => setEdicion({...edicion,valor:e.target.value})} />
        </Campo>
        {edicion.tipo === 'password' && <p>Se cerrarán todas las sesiones de esta persona.</p>}
        <Boton onClick={async () => {
          try {
            await api(`/usuarios/${edicion.id}${edicion.tipo === 'password' ? '/password' : ''}`, {
              metodo:edicion.tipo === 'nombre' ? 'PATCH' : 'POST', body:{[edicion.tipo]:edicion.valor}
            });
            setEdicion(null); cargar(); avisar('Cambios guardados.');
            if (edicion.id === yo.id) location.reload();
          } catch(e) { avisar((e as Error).message,'error'); }
        }}>Guardar</Boton><Boton onClick={() => setEdicion(null)}>Cancelar</Boton>
      </Tarjeta>}
      <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <Tarjeta titulo="Quién tiene acceso">
          <ul className="flex flex-col divide-y divide-neutral-100">
            {miembros.map((m) => (
              <li key={m.id} className={cx('grid min-w-0 grid-cols-[40px_minmax(0,1fr)] items-start gap-3 py-3 xl:grid-cols-[40px_minmax(0,1fr)_auto]', !m.activo && 'opacity-50')}>
                <span className={cx('grid size-10 shrink-0 place-items-center rounded-full', m.rol === 'dueno' ? 'bg-tinta text-white' : 'bg-neutral-100 text-neutral-600')}>
                  {m.rol === 'dueno' ? <ShieldCheck className="size-5" /> : <User className="size-5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {m.nombre} {m.id === yo.id && <span className="text-xs text-neutral-500">(tú)</span>}
                  </div>
                  {m.rol !== 'agente' && <div className="text-sm text-neutral-500 [overflow-wrap:anywhere]">{m.email}</div>}
                  <span className="mt-1 inline-flex rounded-full bg-acento-claro px-2 py-0.5 text-xs font-medium text-acento-texto">{m.rol === 'dueno' ? 'Dueño' : m.rol === 'agente' ? 'Agente de IA' : 'Equipo'}</span>
                  {esDueno && <fieldset className="mt-2 flex flex-wrap gap-3"><legend className="text-xs text-neutral-500">Empresas con acceso</legend>{empresas.map(e => <label key={e.clave} className="flex items-center gap-1 text-sm">
                    <input type="checkbox" checked={m.empresas.includes(e.clave)} onChange={async ev => {
                      const nuevas = ev.target.checked ? [...m.empresas, e.clave] : m.empresas.filter(k => k !== e.clave);
                      try {
                        await api(`/usuarios/${m.id}/empresas`, { metodo: 'PUT', body: { empresas: nuevas } });
                        cargar(); avisar('Accesos guardados.');
                        if (m.id === yo.id) location.reload();
                      } catch (err) { avisar((err as Error).message, 'error'); }
                    }} />{e.nombre}
                  </label>)}</fieldset>}
                  {!m.activo && <span className="ml-2 text-xs text-neutral-500">Sin acceso</span>}

                </div>
                <div className="col-span-2 flex flex-wrap gap-2 xl:col-span-1 xl:max-w-sm xl:justify-end">{esDueno && <>
                  <Boton onClick={() => setEdicion({id:m.id,tipo:'nombre',valor:m.nombre})}>Cambiar nombre</Boton>
                  {m.rol !== 'agente' && <Boton onClick={() => setEdicion({id:m.id,tipo:'password',valor:''})}>Restablecer contraseña</Boton>}
                </>}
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
                </div>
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
                  <input className={claseInput} type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
                </Campo>
                <Campo etiqueta="Permisos">
                  <select className={claseInput} value={f.rol} onChange={(e) => setF({ ...f, rol: e.target.value as 'equipo' | 'dueno' })}>
                    <option value="equipo">Equipo: crea y da seguimiento</option>
                    <option value="dueno">Dueño: administra y da visto bueno al agente</option>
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
