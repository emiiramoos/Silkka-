import { useEmpresa } from '../empresa.tsx';
import { Resaltado } from '../components/Buscador.tsx';
import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Link, useIrEmpresa } from '../empresa.tsx';
import { ArrowLeft, Plus, Trash2, Save, AlertTriangle, Check, ChevronDown } from 'lucide-react';
import { api } from '../api.ts';
import { useYo } from '../main.tsx';
import { aCentavos, aTextoPesos, calcularTotales, pesos } from '../../../src/shared/calculo.ts';
import { Boton, Campo, Cargando, ErrorCarga, Tarjeta, TituloPagina, claseInput, cx, useAviso } from '../components/ui.tsx';
import type { Cot } from './DetalleCotizacion.tsx';

import { DatosCliente, ClienteLectura, clienteVacio, erroresCliente } from '../components/DatosCliente.tsx';
import type { ClienteEntrada } from '../../../src/shared/tipos.ts';

const TECNICAS = ['Bordado', 'Sublimado', 'Serigrafía', 'DTF', 'Vinil textil', 'Grabado láser', 'Otro'];
const CARGOS_RAPIDOS = ['Ponchado', 'Pantalla', 'Diseño', 'Urgencia', 'Envío'];
const nuevoId = () => Math.random().toString(36).slice(2, 9);

interface ProdForm { sku?: string; id: string; nombre: string; descripcion: string; tecnicas: string[]; precio: string; cantidad: string; tallas?: Record<string, number> }
interface CargoForm { id: string; nombre: string; monto: string }

const prodVacio = (): ProdForm => ({ id: nuevoId(), nombre: '', descripcion: '', tecnicas: [], precio: '', cantidad: '' });
const aPesosTexto = (c: number) => (c ? aTextoPesos(c) : '');
const MSJ_PRECIO = 'Escribe un importe como 230 o 230.50';

/** Porcentaje 0–100 con máximo 2 decimales; null si no es válido. Vacío = 0. */
function leerPct(v: string): number | null {
  if (!v.trim()) return 0;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(v.trim())) return null;
  const n = Number(v);
  return n <= 100 ? n : null;
}

export function EditorCotizacion() {
  const { id } = useParams();
  const editando = !!id;
  const [params] = useSearchParams();
  const desde = params.get('desde');
  const repetir = params.get('repetir');
  const precliente = params.get('cliente');
  const fuente = id || desde || repetir;
  const { empresa, empresas } = useEmpresa();
  const [empresaElegida, setEmpresaElegida] = useState(empresa.clave);
  const pasoInicial = editando || precliente || repetir
    ? 3
    : desde || empresas.length === 1 || params.get('paso') === 'cliente' ? 2 : 1;
  const [paso, setPaso] = useState(pasoInicial);
  const [titulo, setTitulo] = useState('');
  const [modo, setModo] = useState(precliente || repetir ? 'guardado' : editando || desde ? 'nuevo' : 'publico');
  const [clienteId, setClienteId] = useState<number | undefined>();
  const [guardarCliente, setGuardarCliente] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [opciones, setOpciones] = useState<(ClienteEntrada & { id:number })[]>([]);
  const [coincidencia, setCoincidencia] = useState<(ClienteEntrada & { id:number }) | null>(null);
  const ir = useIrEmpresa();
  const yo = useYo();
  const avisar = useAviso();
  const [listo, setListo] = useState(!fuente && !precliente);
  const [errorCarga, setErrorCarga] = useState('');
  const [intento, setIntento] = useState(0);
  const [tieneEnviada, setTieneEnviada] = useState(false);
  const [version, setVersion] = useState(0);
  const [guardando, setGuardando] = useState(false);
  const [intentado, setIntentado] = useState(false);

  const [cliente, setCliente] = useState<ClienteEntrada>({ ...clienteVacio(), nombre: desde ? '' : 'Público en general' });
  const [tallasAbiertas, setTallasAbiertas] = useState<Record<string, boolean>>({});
  const [productos, setProductos] = useState<ProdForm[]>([prodVacio()]);
  const [cargos, setCargos] = useState<CargoForm[]>([]);
  const [descuento, setDescuento] = useState('');
  // Se conserva el anticipo guardado (la automatización puede mandar otro distinto de 50 %)
  const [anticipo, setAnticipo] = useState('50');
  const [entrega, setEntrega] = useState(empresa.entrega_defecto || '10 a 15 días hábiles');
  const [notas, setNotas] = useState('');
  const [atiende, setAtiende] = useState(yo.nombre);
  const [esAgente, setEsAgente] = useState(false);

  useEffect(() => {
    let vigente = true;
    if (!fuente) {
      if (precliente) api(`/clientes/${precliente}`).then(c => { if (vigente) { setCliente(c); setClienteId(c.id); setListo(true); } }).catch(e => vigente && setErrorCarga(e.message));
      return () => { vigente = false; };
    }
    setErrorCarga('');
    api<Cot>(`/cotizaciones/${fuente}`)
      .then((c) => {
        if (!vigente) return;
        setCliente(c.cliente);
        setTitulo(c.titulo);
        if (repetir && c.cliente.guardado) { setClienteId(c.cliente.id); setModo('guardado'); api(`/clientes/${c.cliente.id}`).then(cl => vigente && setCliente(cl)).catch(e => vigente && setErrorCarga(e.message)); }
        else if (repetir) setModo('nuevo');
        if (c.publicoGeneral) setModo('publico');
        setProductos(
          c.contenido.productos.map((p) => ({
            sku: p.sku, id: p.id, nombre: p.nombre, descripcion: p.descripcion, tecnicas: p.tecnicas, precio: aPesosTexto(p.precioUnitario), cantidad: String(p.cantidad), tallas: p.tallas,
          })),
        );
        setCargos(c.contenido.cargos.map((x) => ({ id: x.id, nombre: x.nombre, monto: aPesosTexto(x.monto) })));
        setDescuento(c.contenido.descuentoPct ? String(c.contenido.descuentoPct) : '');
        setAnticipo(String(c.contenido.anticipoPct));
        setEntrega(c.contenido.entrega);
        setNotas(c.contenido.notasCliente);
        if (editando) { setAtiende(c.atiende); setEsAgente(c.origen === 'whatsapp'); }
        setTieneEnviada(!!c.versionEnviada);
        setVersion(c.version);
        setListo(true);
      })
      .catch((e: Error) => vigente && setErrorCarga(e.message === 'Failed to fetch' ? 'No hay conexión con el servidor.' : e.message));
    return () => {
      vigente = false;
    };
  }, [id, fuente, precliente, repetir, intento]);
  useEffect(() => {
    let vigente = true;
    const timer = setTimeout(() => {
      if (modo === 'guardado' && !editando) api(`/clientes?q=${encodeURIComponent(busqueda)}`).then(r => vigente && setOpciones(r)).catch(e => vigente && setErrorCarga(e.message));
      if (modo === 'nuevo' && !editando) api(`/clientes/buscar-telefono?tel=${encodeURIComponent(cliente.telefono)}`).then(r => vigente && setCoincidencia(r)).catch(() => vigente && setCoincidencia(null));
    },250);
    return () => { vigente = false; clearTimeout(timer); };
  }, [modo,busqueda,cliente.telefono,editando]);
  const elegir = async (id: number) => {
    try { const c = await api(`/clientes/${id}`); setCliente(c); setClienteId(id); setModo('guardado'); setCoincidencia(null); }
    catch (e) { avisar((e as Error).message,'error'); }
  };


  const descuentoPct = leerPct(descuento);
  const anticipoPct = leerPct(anticipo);
  const contenido = useMemo(
    () => ({
      productos: productos.map((p) => ({
        id: p.id,
        ...(p.sku ? { sku: p.sku } : {}),
        nombre: p.nombre.trim(),
        descripcion: p.descripcion.trim(),
        tecnicas: p.tecnicas,
        cantidad: Math.max(0, Math.floor(Number(p.cantidad) || 0)),
        precioUnitario: aCentavos(p.precio) ?? 0,
        ...(p.tallas ? { tallas: p.tallas } : {}),
      })),
      cargos: cargos.filter((x) => x.nombre.trim() || x.monto).map((x) => ({ id: x.id, nombre: x.nombre.trim(), monto: aCentavos(x.monto) ?? 0 })),
      descuentoPct: descuentoPct ?? 0,
      anticipoPct: anticipoPct ?? 50,
      entrega: entrega.trim(),
      notasCliente: notas.trim(),
    }),
    [productos, cargos, descuentoPct, anticipoPct, entrega, notas],
  );
  const tot = calcularTotales(contenido);

  // Errores por campo (se muestran después del primer intento de guardar)
  const sumaTallas = (p: ProdForm) => Object.values(p.tallas ?? {}).reduce((s, n) => s + n, 0);
  const err = {
    cliente: !cliente.nombre.trim() ? 'Escribe el nombre del cliente' : '',
    productos: productos.map((p) => ({
      nombre: !p.nombre.trim() ? 'Escribe el nombre del producto' : '',
      precio: !p.precio.trim() ? 'Escribe el precio por pieza' : aCentavos(p.precio) === null ? MSJ_PRECIO : aCentavos(p.precio) === 0 ? 'El precio debe ser mayor a $0' : '',
      cantidad: !(Number(p.cantidad) >= 1) ? 'Mínimo 1 pieza' : '',
      tallas: sumaTallas(p) > 0 && sumaTallas(p) !== Number(p.cantidad) ? `Las tallas suman ${sumaTallas(p)} piezas, pero cobras ${Number(p.cantidad) || 0}` : '',
    })),
    cargos: cargos.map((x) =>
      !x.nombre.trim() && !x.monto
        ? { nombre: '', monto: '' }
        : {
            nombre: !x.nombre.trim() ? 'Escribe el concepto' : '',
            monto: !x.monto.trim() ? 'Escribe el monto' : aCentavos(x.monto) === null ? MSJ_PRECIO : aCentavos(x.monto) === 0 ? 'Debe ser mayor a $0' : '',
          },
    ),
    descuento: descuentoPct === null ? 'Un número de 0 a 100, máximo 2 decimales' : '',
    anticipo: anticipoPct === null ? 'Un número de 0 a 100, máximo 2 decimales' : '',
  };
  const fiscales = erroresCliente(cliente);
  const hayErrores = Object.keys(fiscales).length > 0 || (modo === 'guardado' && !clienteId && !editando) ||
    !!err.cliente ||
    err.productos.some((e) => e.nombre || e.precio || e.cantidad || e.tallas) ||
    err.cargos.some((e) => e.nombre || e.monto) ||
    !!err.descuento ||
    !!err.anticipo;
  const ver = (e: string) => (intentado ? e : '');

  const guardar = async () => {
    if (modo === 'publico' && !titulo.trim()) {
      setPaso(2);
      return avisar('Escribe el título de la cotización.', 'error');
    }
    if (hayErrores) {
      setIntentado(true);
      // Lleva a la persona al primer campo con problema
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>('[aria-invalid="true"]');
        el?.focus();
        el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
      return avisar('Revisa los campos marcados en rojo.', 'error');
    }
    setGuardando(true);
    try {
      const body = {
        ...(modo === 'guardado' ? { clienteId } : { cliente, guardarCliente: modo === 'nuevo' && guardarCliente }),
        publicoGeneral: modo === 'publico',
        empresa: empresa.clave,
        titulo,
        contenido,
        ...(desde ? { reemplazaA: Number(desde) } : {}),
      };
      if (editando) {
        await api(`/cotizaciones/${id}`, { metodo: 'PUT', body: { contenido, version, titulo } });
        avisar(esAgente ? 'Cambios guardados. Falta visto bueno del dueño.' : 'Cambios guardados. Lista para enviar.');
        ir(`/cotizaciones/${id}`);
      } else {
        const r = await api<{ id: number; folio: string }>('/cotizaciones', { body });
        avisar(`Cotización ${r.folio} creada. Lista para enviar.`);
        ir(`/cotizaciones/${r.id}`);
      }
    } catch (e) {
      avisar((e as Error).message, 'error');
    } finally {
      setGuardando(false);
    }
  };

  if (errorCarga) return <ErrorCarga texto={errorCarga} reintentar={() => setIntento((n) => n + 1)} />;
  if (!listo) return <Cargando />;
  const setP = (i: number, cambio: Partial<ProdForm>) => setProductos((ps) => ps.map((p, n) => (n === i ? { ...p, ...cambio } : p)));
  const setC = (i: number, cambio: Partial<CargoForm>) => setCargos((cs) => cs.map((x, n) => (n === i ? { ...x, ...cambio } : x)));
  const textoBoton = editando ? 'Guardar cambios' : 'Crear cotización';

  if (!editando && paso === 1) return <div className="space-y-5">
    <TituloPagina sub="Paso 1 de 3">¿Para qué empresa?</TituloPagina>
    <div className="grid gap-4 sm:grid-cols-2">{empresas.map(e => <Boton key={e.clave} grande
      className="min-h-28 justify-start" variante={empresaElegida === e.clave ? 'primario' : 'secundario'}
      aria-pressed={empresaElegida === e.clave} onClick={() => { setEmpresaElegida(e.clave); setEntrega(e.entrega_defecto || '10 a 15 días hábiles'); }}>
      <span className="size-4 rounded-full" style={{ backgroundColor: e.color }} />{e.nombre}
    </Boton>)}</div>
    <Boton variante="primario" onClick={() => {
      if (empresaElegida === empresa.clave) setPaso(2);
      else ir(`/${empresaElegida}/cotizaciones/nueva?paso=cliente`);
    }}>Continuar</Boton>
  </div>;

  return (
    <div className="flex flex-col gap-4 pb-24 md:gap-5 lg:pb-0">
      <Link to={editando ? `/cotizaciones/${id}` : '/cotizaciones'} className="flex w-fit items-center gap-1 text-sm text-neutral-600 hover:text-neutral-900">
        <ArrowLeft className="size-4" /> {editando ? 'Volver sin guardar' : 'Cotizaciones'}
      </Link>
      <TituloPagina sub={editando ? undefined : `Paso ${paso} de 3 · ${empresa.nombre}`}>
        {editando ? 'Editar cotización' : paso === 2 ? '¿Para quién?' : 'Productos y condiciones'}
      </TituloPagina>

      {editando && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" />
          <span>
            {esAgente ? 'Al guardar, esta cotización vuelve a necesitar el visto bueno del dueño.' : 'Al guardar, la nueva versión queda lista para enviar.'}
            {tieneEnviada && ' El cliente conserva la versión que ya recibió hasta que le mandes la nueva.'}
          </span>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          <div hidden={!editando && paso !== 2}><Tarjeta titulo="Cliente">
            {editando ? <ClienteLectura cliente={cliente} bloqueado /> : <div className="space-y-4">
              <div className="flex flex-wrap gap-2">{[['publico','Público en general'],['guardado','Cliente guardado'],['nuevo','Nuevo cliente']].map(([valor,texto]) => <Boton key={valor} variante={modo === valor ? 'primario' : 'secundario'} onClick={() => { setModo(valor); setClienteId(undefined); setCliente({ ...clienteVacio(), nombre:valor === 'publico' ? 'Público en general' : '' }); }}>{texto}</Boton>)}</div>
              {modo === 'guardado' && <>
                <Campo etiqueta="Buscar cliente guardado"><input className={claseInput} value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Nombre, empresa, WhatsApp o RFC" /></Campo>
                <div className="max-h-64 space-y-2 overflow-auto" aria-label="Clientes guardados">
                  {opciones.map(c => <button key={c.id} type="button" className={cx('block w-full rounded-xl border p-3 text-left', clienteId === c.id && 'border-acento bg-acento-claro')} onClick={() => elegir(c.id)}>
                    <Resaltado texto={[c.nombre, c.empresaEvento, c.telefono, c.rfc].filter(Boolean).join(' · ')} q={busqueda} />
                  </button>)}
                  {!opciones.length && <p>No hay clientes que coincidan.</p>}
                </div>
                {clienteId && <ClienteLectura cliente={{ ...cliente,id:clienteId }} />}
              </>}
              {modo === 'nuevo' && <>
                <DatosCliente cliente={cliente} cambiar={setCliente} errores={intentado ? fiscales : {}} />
                <label className="flex items-center gap-2"><input type="checkbox" checked={guardarCliente} onChange={e => setGuardarCliente(e.target.checked)} />Guardar cliente para futuras compras</label>
                {coincidencia && <div className="rounded-xl bg-amber-50 p-3">Este WhatsApp ya es de {coincidencia.nombre}. ¿Usar ese cliente? <Boton onClick={() => elegir(coincidencia.id)}>Usar ese cliente</Boton></div>}
              </>}
              {modo === 'publico' && <div className="space-y-3">
                <p className="text-sm text-neutral-600">Esta venta no se guarda en Clientes.</p>
                <Campo etiqueta="Nombre (opcional)"><input className={claseInput} value={cliente.nombre === 'Público en general' ? '' : cliente.nombre} onChange={e => setCliente({ ...cliente, nombre: e.target.value || 'Público en general' })} /></Campo>
                <Campo etiqueta="WhatsApp (opcional)"><input className={claseInput} type="tel" value={cliente.telefono} onChange={e => setCliente({ ...cliente, telefono: e.target.value })} /></Campo>
              </div>}
            </div>}
          </Tarjeta></div>
          <Campo etiqueta={modo === 'publico' ? 'Título de la cotización *' : 'Título de la cotización (opcional)'} ayuda="No aparece en el PDF.">
            <input className={claseInput} value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Ej. Gorras evento Coco Bongo" />
          </Campo>
          {!editando && paso === 2 && <div className="flex gap-2">
            {!desde && empresas.length > 1 && <Boton onClick={() => setPaso(1)}>Volver</Boton>}
            <Boton variante="primario" onClick={() => {
              setIntentado(true);
              if (modo === 'publico' && !titulo.trim()) return avisar('Escribe el título de la cotización.', 'error');
              if (Object.keys(fiscales).length || (modo === 'guardado' && !clienteId)) return avisar('Revisa los datos del cliente.', 'error');
              setIntentado(false); setPaso(3);
            }}>Continuar a productos</Boton>
          </div>}
          {!editando && paso === 3 && <Boton onClick={() => setPaso(2)}>Cambiar datos de esta cotización</Boton>}
          <div hidden={!editando && paso !== 3} className="space-y-5">
          <Tarjeta titulo="Productos">
            <div className="flex flex-col gap-4">
              {productos.map((p, i) => {
                const e = err.productos[i]!;
                const precio = aCentavos(p.precio) ?? 0;
                const mostrarTallas = !!e.tallas || (tallasAbiertas[p.id] ?? Object.values(p.tallas ?? {}).some(Boolean));
                return (
                  <div key={p.id} className="rounded-xl border border-neutral-200 p-3 md:p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-sm font-semibold text-neutral-600">Producto {i + 1}</span>
                      {productos.length > 1 && (
                        <button onClick={() => setProductos((ps) => ps.filter((_, n) => n !== i))} className="flex min-h-9 cursor-pointer items-center gap-1 rounded-lg px-2 text-sm text-neutral-500 hover:bg-red-50 hover:text-red-700">
                          <Trash2 className="size-4" /> Quitar
                        </button>
                      )}
                    </div>
                    <div className="grid gap-4">
                      <Campo etiqueta="Nombre del producto *" error={ver(e.nombre)}>
                        <input className={claseInput} aria-invalid={!!ver(e.nombre)} value={p.nombre} onChange={(ev) => setP(i, { nombre: ev.target.value })} placeholder="Ej. Jersey cuello V full print" />
                      </Campo>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <Campo etiqueta="Precio por pieza *" ayuda="Sin IVA" error={ver(e.precio)}>
                          <div className="relative">
                            <span className="absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400">$</span>
                            <input className={cx(claseInput, 'pl-7')} aria-invalid={!!ver(e.precio)} inputMode="decimal" value={p.precio} onChange={(ev) => setP(i, { precio: ev.target.value })} placeholder="0.00" />
                          </div>
                        </Campo>
                        <Campo etiqueta="Piezas *" error={ver(e.cantidad)}>
                          <input className={claseInput} aria-invalid={!!ver(e.cantidad)} inputMode="numeric" value={p.cantidad} onChange={(ev) => setP(i, { cantidad: ev.target.value.replace(/\D/g, '') })} placeholder="0" />
                        </Campo>
                        <div className="col-span-2 flex items-center justify-between rounded-xl bg-neutral-50 px-3 py-2 sm:col-span-1 sm:flex-col sm:items-start sm:justify-center">
                          <span className="text-xs text-neutral-500">Importe</span>
                          <span className="font-semibold tabular-nums">{pesos(precio * (Number(p.cantidad) || 0))}</span>
                        </div>
                      </div>
                      <div>
                        <Boton type="button" variante="fantasma" className="max-w-full px-0 text-left whitespace-normal" aria-expanded={mostrarTallas} aria-controls={`tallas-${p.id}`} onClick={() => setTallasAbiertas(prev => ({ ...prev, [p.id]: !mostrarTallas }))} icono={<ChevronDown className={cx('size-4 shrink-0 transition-transform', mostrarTallas && 'rotate-180')} />}>Desglose por tallas (opcional)</Boton>
                        <div id={`tallas-${p.id}`} hidden={!mostrarTallas} className="mt-2 space-y-2">
                          <div className="grid grid-cols-3 gap-2">{Array.from(new Set(['CH','M','G','XG',...Object.keys(p.tallas ?? {})])).map(talla => <Campo key={talla} etiqueta={`Talla ${talla}`}><input className={claseInput} type="number" min="0" step="1" value={p.tallas?.[talla] ?? ''} onChange={ev => setP(i,{ tallas:{ ...p.tallas,[talla]:Math.max(0,Math.floor(Number(ev.target.value))) } })} /></Campo>)}</div>
                          {p.tallas && sumaTallas(p) > 0 && (
                            <div className={cx('rounded-lg px-3 py-2 text-sm', e.tallas ? 'bg-red-50 text-red-800' : 'bg-neutral-50 text-neutral-600')}>
                              <span className="font-medium">Tallas:</span> {Object.entries(p.tallas).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(' · ')}
                              {e.tallas && (
                                <div className="mt-1 flex flex-wrap items-center gap-2">
                                  <span aria-invalid={!!ver(e.tallas)} tabIndex={-1} className="font-medium">{e.tallas}.</span>
                                  <button type="button" onClick={() => setP(i, { tallas: undefined })} className="cursor-pointer font-medium underline">
                                    Quitar el desglose de tallas
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      <div>
                        <span className="text-sm font-medium text-neutral-700" id={`tec-${p.id}`}>Técnicas</span>
                        <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-labelledby={`tec-${p.id}`}>
                          {TECNICAS.map((t) => {
                            const on = p.tecnicas.includes(t);
                            return (
                              <button
                                key={t}
                                type="button"
                                aria-pressed={on}
                                onClick={() => setP(i, { tecnicas: on ? p.tecnicas.filter((x) => x !== t) : [...p.tecnicas, t] })}
                                className={cx(
                                  'flex min-h-11 cursor-pointer items-center gap-1 rounded-full border px-3.5 text-sm',
                                  on ? 'border-acento bg-acento-claro font-medium text-acento-texto' : 'border-neutral-300 bg-superficie text-neutral-700 hover:border-neutral-400',
                                )}
                              >
                                {on && <Check className="size-3.5" />}
                                {t}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <Campo etiqueta="Descripción" ayuda="Tela, corte, colores, tallas y dónde va cada técnica.">
                        <textarea className={cx(claseInput, 'min-h-20')} value={p.descripcion} onChange={(ev) => setP(i, { descripcion: ev.target.value })} placeholder="Ej. Dry-fit azul marino con mangas blancas. Escudo bordado en pecho izquierdo (8 cm)…" />
                      </Campo>
                    </div>
                  </div>
                );
              })}
              <Boton onClick={() => setProductos((ps) => [...ps, prodVacio()])} icono={<Plus className="size-4" />} className="w-full border-dashed">
                Agregar otro producto
              </Boton>
            </div>
          </Tarjeta>

          <Tarjeta titulo="Cargos por pedido">
            <p className="-mt-1 mb-3 text-sm text-neutral-500">Se cobran una sola vez (no por pieza) y no llevan descuento. Ej. ponchado del bordado.</p>
            <div className="mb-3 flex flex-wrap gap-2">
              {CARGOS_RAPIDOS.filter((n) => !cargos.some((x) => x.nombre === n)).map((n) => (
                <button key={n} onClick={() => setCargos((cs) => [...cs, { id: nuevoId(), nombre: n, monto: '' }])} className="flex min-h-10 cursor-pointer items-center gap-1 rounded-full border border-dashed border-neutral-300 px-3 text-sm text-neutral-700 hover:border-acento hover:text-acento-texto">
                  <Plus className="size-3.5" /> {n}
                </button>
              ))}
              <button onClick={() => setCargos((cs) => [...cs, { id: nuevoId(), nombre: '', monto: '' }])} className="flex min-h-10 cursor-pointer items-center gap-1 rounded-full border border-dashed border-neutral-300 px-3 text-sm text-neutral-700 hover:border-acento hover:text-acento-texto">
                <Plus className="size-3.5" /> Otro
              </button>
            </div>
            {cargos.length > 0 && (
              <div className="flex flex-col gap-3">
                {cargos.map((x, i) => {
                  const e = err.cargos[i]!;
                  return (
                    <div key={x.id} className="flex items-start gap-2">
                      <Campo etiqueta="Concepto" error={ver(e.nombre)} className="flex-1">
                        <input className={claseInput} aria-invalid={!!ver(e.nombre)} value={x.nombre} onChange={(ev) => setC(i, { nombre: ev.target.value })} placeholder="Ej. Ponchado" />
                      </Campo>
                      <Campo etiqueta="Monto" error={ver(e.monto)} className="w-36">
                        <div className="relative">
                          <span className="absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400">$</span>
                          <input className={cx(claseInput, 'pl-7')} aria-invalid={!!ver(e.monto)} inputMode="decimal" value={x.monto} onChange={(ev) => setC(i, { monto: ev.target.value })} placeholder="0.00" />
                        </div>
                      </Campo>
                      <button onClick={() => setCargos((cs) => cs.filter((_, n) => n !== i))} className="mt-6 grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-neutral-500 hover:bg-red-50 hover:text-red-700" aria-label={`Quitar ${x.nombre || 'cargo'}`}>
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </Tarjeta>

          <Tarjeta titulo="Condiciones">
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo etiqueta="Descuento (%)" ayuda="Solo aplica a los productos." error={ver(err.descuento)}>
                <input className={claseInput} aria-invalid={!!ver(err.descuento)} inputMode="decimal" value={descuento} onChange={(e) => setDescuento(e.target.value)} placeholder="0" />
              </Campo>
              <Campo etiqueta="Anticipo (%)" ayuda="Lo que se paga para iniciar." error={ver(err.anticipo)}>
                <input className={claseInput} aria-invalid={!!ver(err.anticipo)} inputMode="decimal" value={anticipo} onChange={(e) => setAnticipo(e.target.value)} placeholder="50" />
              </Campo>
              <Campo etiqueta="Tiempo de entrega">
                <input className={claseInput} value={entrega} onChange={(e) => setEntrega(e.target.value)} />
              </Campo>
              <p>Atiende: {atiende}</p>
              <Campo etiqueta="Notas para el cliente" ayuda="Salen en la hoja de cotización." className="sm:col-span-2">
                <textarea className={cx(claseInput, 'min-h-20')} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej. Incluye diseño del escudo y 1 mockup sin costo." />
              </Campo>
            </div>
          </Tarjeta>
          </div>
        </div>

        <div hidden={!editando && paso !== 3} className="hidden lg:sticky lg:top-6 lg:block lg:self-start">
          <Tarjeta titulo="Total">
            <dl className="flex flex-col gap-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-neutral-500">Piezas</dt><dd className="tabular-nums">{tot.piezas}</dd></div>
              <div className="flex justify-between"><dt className="text-neutral-500">Productos</dt><dd className="tabular-nums">{pesos(tot.subtotalProductos)}</dd></div>
              {tot.descuento > 0 && <div className="flex justify-between text-emerald-800"><dt>Descuento {contenido.descuentoPct}%</dt><dd className="tabular-nums">−{pesos(tot.descuento)}</dd></div>}
              {tot.totalCargos > 0 && <div className="flex justify-between"><dt className="text-neutral-500">Cargos por pedido</dt><dd className="tabular-nums">{pesos(tot.totalCargos)}</dd></div>}
              <div className="flex justify-between"><dt className="text-neutral-500">IVA 16%</dt><dd className="tabular-nums">{pesos(tot.iva)}</dd></div>
            </dl>
            <div className="mt-3 flex items-baseline justify-between rounded-xl bg-tinta px-4 py-3 text-white">
              <span className="text-sm">Total</span>
              <span className="font-display text-2xl font-bold tabular-nums">{pesos(tot.total)}</span>
            </div>
            <div className="mt-2 flex justify-between px-1 text-sm text-neutral-600">
              <span>Anticipo {contenido.anticipoPct}%</span>
              <span className="tabular-nums">{pesos(tot.anticipo)}</span>
            </div>
            <Boton variante="primario" grande className="mt-4 w-full" icono={<Save className="size-4" />} cargando={guardando} onClick={guardar}>
              {textoBoton}
            </Boton>
            {!editando && <p className="mt-2 text-center text-xs text-neutral-500">Las cotizaciones que crea el Asistente de IA necesitan el visto bueno del dueño antes de enviarse.</p>}
          </Tarjeta>
        </div>
      </div>

      {/* Celular: total y guardar siempre a la mano */}
      <div hidden={!editando && paso !== 3} className="fixed inset-x-0 bottom-[calc(var(--alto-barra)+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 border-t border-neutral-200 bg-superficie/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-neutral-500">Total con IVA · {tot.piezas} piezas</div>
          <div className="font-display text-xl leading-tight font-bold tabular-nums">{pesos(tot.total)}</div>
        </div>
        <Boton variante="primario" grande icono={<Save className="size-4" />} cargando={guardando} onClick={guardar}>
          {editando ? 'Guardar' : 'Crear'}
        </Boton>
      </div>
    </div>
  );
}
