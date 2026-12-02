import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, Save, AlertTriangle } from 'lucide-react';
import { api } from '../api.ts';
import { useYo } from '../main.tsx';
import { aCentavos, calcularTotales, pesos } from '../../../src/shared/calculo.ts';
import { Boton, Campo, Cargando, Tarjeta, claseInput, cx, useAviso } from '../components/ui.tsx';
import type { Cot } from './DetalleCotizacion.tsx';

const TECNICAS = ['Bordado', 'Sublimado', 'Serigrafía', 'DTF', 'Vinil textil', 'Grabado láser', 'Otro'];
const CARGOS_RAPIDOS = ['Ponchado', 'Pantalla', 'Diseño', 'Urgencia', 'Envío'];
const nuevoId = () => Math.random().toString(36).slice(2, 9);

interface ProdForm { id: string; nombre: string; descripcion: string; tecnicas: string[]; precio: string; cantidad: string }
interface CargoForm { id: string; nombre: string; monto: string }

const prodVacio = (): ProdForm => ({ id: nuevoId(), nombre: '', descripcion: '', tecnicas: [], precio: '', cantidad: '' });
const aPesosTexto = (c: number) => (c ? String(c / 100) : '');

export function EditorCotizacion() {
  const { id } = useParams();
  const editando = !!id;
  const ir = useNavigate();
  const yo = useYo();
  const avisar = useAviso();
  const [listo, setListo] = useState(!editando);
  const [estadoPrevio, setEstadoPrevio] = useState<string>('borrador');
  const [version, setVersion] = useState(0);
  const [guardando, setGuardando] = useState(false);
  const [usuarios, setUsuarios] = useState<{ id: number; nombre: string; activo: number }[]>([]);

  const [cliente, setCliente] = useState({ nombre: '', empresaEvento: '', telefono: '', correo: '' });
  const [productos, setProductos] = useState<ProdForm[]>([prodVacio()]);
  const [cargos, setCargos] = useState<CargoForm[]>([]);
  const [descuento, setDescuento] = useState('');
  const [entrega, setEntrega] = useState('10 a 15 días hábiles');
  const [notas, setNotas] = useState('');
  const [asignado, setAsignado] = useState<number | null>(yo.id);

  useEffect(() => {
    api('/usuarios').then(setUsuarios);
    if (!id) return;
    api<Cot>(`/cotizaciones/${id}`).then((c) => {
      setCliente({ nombre: c.cliente.nombre, empresaEvento: c.cliente.empresaEvento, telefono: c.cliente.telefono, correo: c.cliente.correo });
      setProductos(
        c.contenido.productos.map((p) => ({ id: p.id, nombre: p.nombre, descripcion: p.descripcion, tecnicas: p.tecnicas, precio: aPesosTexto(p.precioUnitario), cantidad: String(p.cantidad) })),
      );
      setCargos(c.contenido.cargos.map((x) => ({ id: x.id, nombre: x.nombre, monto: aPesosTexto(x.monto) })));
      setDescuento(c.contenido.descuentoPct ? String(c.contenido.descuentoPct) : '');
      setEntrega(c.contenido.entrega);
      setNotas(c.contenido.notasCliente);
      setAsignado(c.asignadoA);
      setEstadoPrevio(c.estado);
      setVersion(c.version);
      setListo(true);
    });
  }, [id]);

  const contenido = useMemo(
    () => ({
      productos: productos.map((p) => ({
        id: p.id,
        nombre: p.nombre.trim(),
        descripcion: p.descripcion.trim(),
        tecnicas: p.tecnicas,
        cantidad: Math.max(0, Math.floor(Number(p.cantidad) || 0)),
        precioUnitario: aCentavos(p.precio),
      })),
      cargos: cargos.filter((x) => x.nombre.trim() || x.monto).map((x) => ({ id: x.id, nombre: x.nombre.trim(), monto: aCentavos(x.monto) })),
      descuentoPct: Math.min(100, Math.max(0, Number(descuento) || 0)),
      anticipoPct: 50,
      entrega: entrega.trim(),
      notasCliente: notas.trim(),
    }),
    [productos, cargos, descuento, entrega, notas],
  );
  const tot = calcularTotales(contenido);

  const faltantes = [
    !cliente.nombre.trim() && 'el nombre del cliente',
    contenido.productos.some((p) => !p.nombre) && 'el nombre de cada producto',
    contenido.productos.some((p) => p.cantidad < 1) && 'la cantidad de cada producto',
    contenido.productos.some((p) => p.precioUnitario <= 0) && 'el precio de cada producto',
    contenido.cargos.some((x) => !x.nombre || x.monto <= 0) && 'nombre y monto de cada cargo',
  ].filter(Boolean) as string[];

  const guardar = async () => {
    if (faltantes.length) return avisar('Falta: ' + faltantes.join(', '), 'error');
    setGuardando(true);
    try {
      const body = { cliente, titulo: cliente.empresaEvento, contenido, asignadoA: asignado };
      if (editando) {
        await api(`/cotizaciones/${id}`, { metodo: 'PUT', body: { ...body, version } });
        avisar('Cambios guardados');
        ir(`/cotizaciones/${id}`);
      } else {
        const r = await api<{ id: number; folio: string }>('/cotizaciones', { body });
        avisar(`Cotización ${r.folio} creada. Ahora debe aprobarla el dueño.`);
        ir(`/cotizaciones/${r.id}`);
      }
    } catch (e) {
      avisar((e as Error).message, 'error');
    } finally {
      setGuardando(false);
    }
  };

  if (!listo) return <Cargando />;
  const setP = (i: number, cambio: Partial<ProdForm>) => setProductos((ps) => ps.map((p, n) => (n === i ? { ...p, ...cambio } : p)));
  const setC = (i: number, cambio: Partial<CargoForm>) => setCargos((cs) => cs.map((x, n) => (n === i ? { ...x, ...cambio } : x)));

  return (
    <div className="flex flex-col gap-5">
      <Link to={editando ? `/cotizaciones/${id}` : '/cotizaciones'} className="flex w-fit items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900">
        <ArrowLeft className="size-4" /> {editando ? 'Volver sin guardar' : 'Cotizaciones'}
      </Link>
      <h1 className="font-display text-3xl font-bold">{editando ? 'Editar cotización' : 'Nueva cotización'}</h1>

      {editando && estadoPrevio !== 'borrador' && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" />
          Al guardar, esta cotización regresa a <b>&nbsp;Por revisar&nbsp;</b> y el dueño tendrá que aprobarla otra vez.
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-5">
          <Tarjeta titulo="1. Cliente">
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo etiqueta="Nombre *">
                <input className={claseInput} value={cliente.nombre} onChange={(e) => setCliente({ ...cliente, nombre: e.target.value })} placeholder="Ej. Andrea Pech" />
              </Campo>
              <Campo etiqueta="Empresa o evento">
                <input className={claseInput} value={cliente.empresaEvento} onChange={(e) => setCliente({ ...cliente, empresaEvento: e.target.value })} placeholder="Ej. Liga Cancún de Fútbol" />
              </Campo>
              <Campo etiqueta="WhatsApp" ayuda="10 dígitos. Sirve para encontrar al cliente después.">
                <input className={claseInput} inputMode="tel" value={cliente.telefono} onChange={(e) => setCliente({ ...cliente, telefono: e.target.value })} placeholder="998 123 4567" />
              </Campo>
              <Campo etiqueta="Correo">
                <input className={claseInput} type="email" value={cliente.correo} onChange={(e) => setCliente({ ...cliente, correo: e.target.value })} />
              </Campo>
            </div>
          </Tarjeta>

          <Tarjeta titulo="2. Productos">
            <div className="flex flex-col gap-4">
              {productos.map((p, i) => (
                <div key={p.id} className="rounded-xl border border-neutral-200 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-sm font-semibold text-neutral-500">Producto {i + 1}</span>
                    {productos.length > 1 && (
                      <button onClick={() => setProductos((ps) => ps.filter((_, n) => n !== i))} className="grid size-9 cursor-pointer place-items-center rounded-lg text-neutral-400 hover:bg-red-50 hover:text-red-600" aria-label="Quitar producto">
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </div>
                  <div className="grid gap-4">
                    <Campo etiqueta="Nombre del producto *">
                      <input className={claseInput} value={p.nombre} onChange={(e) => setP(i, { nombre: e.target.value })} placeholder="Ej. Jersey cuello V full print" />
                    </Campo>
                    <Campo etiqueta="Descripción" ayuda="Tela, corte, colores, tallas y dónde va cada técnica.">
                      <textarea className={cx(claseInput, 'min-h-20')} value={p.descripcion} onChange={(e) => setP(i, { descripcion: e.target.value })} placeholder="Ej. Dry-fit azul marino con mangas blancas. Escudo bordado en pecho izquierdo (8 cm)…" />
                    </Campo>
                    <div>
                      <span className="text-sm font-medium text-neutral-700">Técnicas</span>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {TECNICAS.map((t) => {
                          const on = p.tecnicas.includes(t);
                          return (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setP(i, { tecnicas: on ? p.tecnicas.filter((x) => x !== t) : [...p.tecnicas, t] })}
                              className={cx('min-h-9 cursor-pointer rounded-full border px-3 text-sm', on ? 'border-acento bg-acento text-white' : 'border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400')}
                            >
                              {t}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                      <Campo etiqueta="Precio por pieza *" ayuda="Sin IVA">
                        <div className="relative">
                          <span className="absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400">$</span>
                          <input className={cx(claseInput, 'pl-7')} inputMode="decimal" value={p.precio} onChange={(e) => setP(i, { precio: e.target.value })} placeholder="0" />
                        </div>
                      </Campo>
                      <Campo etiqueta="Piezas *">
                        <input className={claseInput} inputMode="numeric" value={p.cantidad} onChange={(e) => setP(i, { cantidad: e.target.value.replace(/\D/g, '') })} placeholder="0" />
                      </Campo>
                      <div className="col-span-2 flex flex-col justify-center rounded-xl bg-neutral-50 px-3 sm:col-span-1">
                        <span className="text-xs text-neutral-500">Importe</span>
                        <span className="font-semibold tabular-nums">{pesos(aCentavos(p.precio) * (Number(p.cantidad) || 0))}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              <Boton onClick={() => setProductos((ps) => [...ps, prodVacio()])} icono={<Plus className="size-4" />} className="w-full border-dashed">
                Agregar otro producto
              </Boton>
            </div>
          </Tarjeta>

          <Tarjeta titulo="3. Cargos únicos">
            <p className="mb-3 text-sm text-neutral-500">Se cobran una sola vez por pedido (no por pieza) y no llevan descuento.</p>
            <div className="mb-4 flex flex-wrap gap-2">
              {CARGOS_RAPIDOS.filter((n) => !cargos.some((x) => x.nombre === n)).map((n) => (
                <button key={n} onClick={() => setCargos((cs) => [...cs, { id: nuevoId(), nombre: n, monto: '' }])} className="flex min-h-9 cursor-pointer items-center gap-1 rounded-full border border-dashed border-neutral-300 px-3 text-sm text-neutral-600 hover:border-acento hover:text-acento">
                  <Plus className="size-3.5" /> {n}
                </button>
              ))}
              <button onClick={() => setCargos((cs) => [...cs, { id: nuevoId(), nombre: '', monto: '' }])} className="flex min-h-9 cursor-pointer items-center gap-1 rounded-full border border-dashed border-neutral-300 px-3 text-sm text-neutral-600 hover:border-acento hover:text-acento">
                <Plus className="size-3.5" /> Otro
              </button>
            </div>
            {cargos.length > 0 && (
              <div className="flex flex-col gap-2">
                {cargos.map((x, i) => (
                  <div key={x.id} className="flex items-center gap-2">
                    <input className={cx(claseInput, 'flex-1')} value={x.nombre} onChange={(e) => setC(i, { nombre: e.target.value })} placeholder="Concepto" aria-label="Concepto del cargo" />
                    <div className="relative w-32">
                      <span className="absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400">$</span>
                      <input className={cx(claseInput, 'pl-7')} inputMode="decimal" value={x.monto} onChange={(e) => setC(i, { monto: e.target.value })} placeholder="0" aria-label="Monto" />
                    </div>
                    <button onClick={() => setCargos((cs) => cs.filter((_, n) => n !== i))} className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-neutral-400 hover:bg-red-50 hover:text-red-600" aria-label="Quitar cargo">
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Tarjeta>

          <Tarjeta titulo="4. Condiciones">
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo etiqueta="Descuento (%)" ayuda="Solo aplica a los productos.">
                <input className={claseInput} inputMode="decimal" value={descuento} onChange={(e) => setDescuento(e.target.value)} placeholder="0" />
              </Campo>
              <Campo etiqueta="Tiempo de entrega">
                <input className={claseInput} value={entrega} onChange={(e) => setEntrega(e.target.value)} />
              </Campo>
              <Campo etiqueta="Atiende" className="sm:col-span-2">
                <select className={claseInput} value={asignado ?? ''} onChange={(e) => setAsignado(e.target.value ? Number(e.target.value) : null)}>
                  <option value="">Nadie</option>
                  {usuarios.filter((u) => u.activo).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo etiqueta="Notas para el cliente" ayuda="Salen en la hoja de cotización." className="sm:col-span-2">
                <textarea className={cx(claseInput, 'min-h-20')} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej. Incluye diseño del escudo y 1 mockup sin costo." />
              </Campo>
            </div>
          </Tarjeta>
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <Tarjeta titulo="Total">
            <dl className="flex flex-col gap-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-neutral-500">Piezas</dt><dd className="tabular-nums">{tot.piezas}</dd></div>
              <div className="flex justify-between"><dt className="text-neutral-500">Productos</dt><dd className="tabular-nums">{pesos(tot.subtotalProductos)}</dd></div>
              {tot.descuento > 0 && <div className="flex justify-between text-emerald-700"><dt>Descuento {contenido.descuentoPct}%</dt><dd className="tabular-nums">−{pesos(tot.descuento)}</dd></div>}
              {tot.totalCargos > 0 && <div className="flex justify-between"><dt className="text-neutral-500">Cargos únicos</dt><dd className="tabular-nums">{pesos(tot.totalCargos)}</dd></div>}
              <div className="flex justify-between"><dt className="text-neutral-500">IVA 16%</dt><dd className="tabular-nums">{pesos(tot.iva)}</dd></div>
            </dl>
            <div className="mt-3 flex items-baseline justify-between rounded-xl bg-tinta px-4 py-3 text-white">
              <span className="text-sm">Total</span>
              <span className="font-display text-2xl font-bold tabular-nums">{pesos(tot.total)}</span>
            </div>
            <div className="mt-2 flex justify-between px-1 text-sm text-neutral-500">
              <span>Anticipo 50%</span>
              <span className="tabular-nums">{pesos(tot.anticipo)}</span>
            </div>
            {faltantes.length > 0 && (
              <p className="mt-4 rounded-xl bg-neutral-50 px-3 py-2 text-xs text-neutral-500">Falta: {faltantes.join(', ')}.</p>
            )}
            <Boton variante="primario" grande className="mt-4 w-full" icono={<Save className="size-4" />} cargando={guardando} onClick={guardar}>
              {editando ? 'Guardar cambios' : 'Crear cotización'}
            </Boton>
            {!editando && <p className="mt-2 text-center text-xs text-neutral-400">Se guarda como "Por revisar" hasta que el dueño la apruebe.</p>}
          </Tarjeta>
        </div>
      </div>
    </div>
  );
}
