import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Link, useEmpresa } from '../empresa.tsx';
import { ArrowLeft, Download, MessageCircle, Lock } from 'lucide-react';
import { api } from '../api.ts';
import { useYo } from '../main.tsx';
import { pesos, aCentavos } from '../../../src/shared/calculo.ts';
import type { Contenido, Estado, Envio, ClienteEntrada, Totales, PagoEntrada } from '../../../src/shared/tipos.ts';
import { Boton, Campo, Cargando, ErrorCarga, EstadoEtiqueta, Tarjeta, claseEnlace, claseInput, cx, fechaCorta, fechaLarga, haceCuanto, useAviso, useCarga } from '../components/ui.tsx';
import { ClienteLectura } from '../components/DatosCliente.tsx';
import { Progreso } from '../components/Progreso.tsx';
export interface Cot {
  id: number;
  folio: string;
  titulo: string;
  publicoGeneral: boolean;
  estado: Estado;
  envio: Envio;
  motivo: string;
  pagado: number;
  pagos: { id:number; monto:number; tipo:string; metodo:string; fecha:string; nota:string; usuario:string }[];
  origen: 'manual' | 'whatsapp';
  version: number;
  versionAprobada: number | null;
  versionEnviada: number | null;
  clienteTieneOtraVersion: { version: number; total: number } | null;
  disenoUrl: string | null;
  atiende: string;
  creadoNombre: string;
  creadoPor: number;
  creado: string;
  actualizado: string;
  cliente: ClienteEntrada & { id:number; guardado:number };
  contenido: Contenido;
  totales: Totales;
  eventos: { id: number; tipo: string; mensaje: string; creado: string; usuario: string | null }[];
}

export function DetalleCotizacion() {
  const { id } = useParams();
  const yo = useYo();
  const { empresa } = useEmpresa();
  const avisar = useAviso();
  const { datos:c,error,recargar,reintentar } = useCarga<Cot>(`/cotizaciones/${id}`);
  const [ocupado,setOcupado] = useState(false);
  const [nota,setNota] = useState('');
  const [motivo,setMotivo] = useState('');
  const [dialogo,setDialogo] = useState<'aprobar'|'pago'|'error'|'no_aprobada'|null>(null);
  const [monto,setMonto] = useState('');
  const [tipo,setTipo] = useState<PagoEntrada['tipo']>('anticipo');
  const [metodo,setMetodo] = useState<PagoEntrada['metodo']>('transferencia');
  const [fecha,setFecha] = useState(new Date().toISOString().slice(0,10));
  const [notaPago,setNotaPago] = useState('');
  const [errorDialogo,setErrorDialogo] = useState('');
  if (error) return <ErrorCarga texto={error} reintentar={reintentar} />;
  if (!c) return <Cargando />;
  const ejecutar = async (ruta:string,body:unknown) => {
    setOcupado(true); setErrorDialogo('');
    try { await api(ruta,{body}); setDialogo(null); setMotivo(''); setMonto(''); setNotaPago(''); recargar(); avisar('Cambios guardados.'); }
    catch(e) { setErrorDialogo((e as Error).message); avisar((e as Error).message,'error'); }
    finally { setOcupado(false); }
  };
  const accion = (accion:string,extra = {}) => ejecutar(`/cotizaciones/${id}/accion`,{ accion,version:c.version,...extra });
  const abrir = (d:typeof dialogo) => { setErrorDialogo(''); setDialogo(d); };
  const visto = c.versionAprobada === c.version;
  const saldo = c.totales.total-c.pagado;
  const tel = c.cliente.telefono.replace(/\D/g,'');
  const pdf = (v:number) => `/api/cotizaciones/${id}/pdf?empresa=${empresa.clave}&v=${v}&descargar=1`;
  const revision = c.estado === 'espera' && c.envio === 'revision';
  const paso = c.estado === 'error'
    ? { titulo: 'Corrige la cotización', texto: 'Crea una nueva con los datos correctos.', tono: 'border-red-200 bg-red-50' }
    : c.estado === 'no_aprobada'
    ? { titulo: 'El cliente no compró', texto: 'Puedes reabrirla si cambia de opinión.', tono: 'border-neutral-200 bg-neutral-50' }
    : c.estado === 'aprobada'
    ? { titulo: 'Pedido confirmado', texto: saldo === 0 ? 'Pagada completa.' : 'Registra los pagos para completar el pedido.', tono: 'border-emerald-200 bg-emerald-50' }
    : revision
    ? { titulo: 'Falta visto bueno', texto: 'Revisa productos, cantidades y precios de esta versión.', tono: 'border-amber-200 bg-amber-50' }
    : c.envio === 'enviada'
    ? { titulo: '¿Qué respondió el cliente?', texto: 'Registra su pago o indica si no compró.', tono: 'border-violet-200 bg-violet-50' }
    : { titulo: 'Lista para enviar', texto: 'Comparte la cotización en estos tres pasos.', tono: 'border-sky-200 bg-sky-50' };
  return <div className="flex min-w-0 flex-col gap-5 [overflow-wrap:anywhere]">
    <Link className="flex w-fit items-center gap-1 text-sm text-neutral-600 hover:text-neutral-900" to="/cotizaciones"><ArrowLeft className="size-4" /> Cotizaciones</Link>
    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
      <div className="min-w-0"><h1 className="font-display text-[28px] font-bold leading-tight md:text-[32px]">{c.titulo || c.cliente.empresaEvento || c.cliente.nombre}</h1>
        {c.titulo && <p>{c.cliente.empresaEvento || c.cliente.nombre}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-neutral-500"><EstadoEtiqueta estado={c.estado} /><span>{c.folio} · versión {c.version}</span><span>Atiende: {c.atiende}</span>{c.creadoNombre !== c.atiende && <span>Creó: {c.creadoNombre}</span>}{c.origen === 'whatsapp' && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800"><MessageCircle className="size-3" /> Llegó por WhatsApp</span>}</div>
      </div>
      <div className="shrink-0 sm:text-right"><p className="text-xs text-neutral-500">Total con IVA</p><p className="font-display text-[28px] font-bold leading-tight tabular-nums">{pesos(c.totales.total)}</p></div>
    </div>
    <Tarjeta><Progreso estado={c.estado} envio={c.envio} agente={c.origen === 'whatsapp'} /></Tarjeta>
    {revision && <div className="lg:hidden"><ResumenProductos c={c} /></div>}
    {c.clienteTieneOtraVersion && <Tarjeta titulo="El cliente tiene otra versión" className="border-amber-200 bg-amber-50"><p className="text-sm">El cliente tiene la versión {c.clienteTieneOtraVersion.version} por {pesos(c.clienteTieneOtraVersion.total)}. Si pagó, se restaurará esa versión.</p><a className={claseEnlace} href={pdf(c.clienteTieneOtraVersion.version)}>Descargar la que tiene el cliente</a></Tarjeta>}
    <section className={cx('rounded-xl border p-4 md:p-5', paso.tono)} aria-label="Siguiente paso">
      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Siguiente paso</p>
      <h2 className="mt-0.5 font-sans text-lg font-semibold">{paso.titulo}</h2><p className="text-sm text-neutral-700">{paso.texto}</p>
      <div className="mt-3 flex flex-col items-start gap-3">
        {c.estado === 'espera' && <>
          {revision && (yo.rol === 'dueno' ? <Boton variante="exito" grande className="max-w-full whitespace-normal" cargando={ocupado} onClick={() => accion('visto_bueno')}>Dar visto bueno a la versión {c.version}</Boton> : <p className="flex items-center gap-2 text-sm text-neutral-600"><Lock className="size-4 shrink-0" /> Espera el visto bueno del dueño para enviar.</p>)}
          {visto && c.envio === 'lista' && <ol className="w-full max-w-md space-y-3">
            <li className="flex items-center gap-3"><Numero n={1} /><a className="flex-1" href={pdf(c.version)}><Boton className="w-full" variante="primario" grande icono={<Download className="size-4" />}>Descargar PDF</Boton></a></li>
            <li className="flex items-center gap-3"><Numero n={2} /><div className="min-w-0 flex-1">{tel ? <a href={`https://wa.me/${tel.length === 10 ? '52'+tel : tel}?text=${encodeURIComponent(`Hola ${c.cliente.nombre}, te comparto tu cotización ${c.folio} de SILKKA.`)}`} target="_blank" rel="noreferrer"><Boton className="w-full" grande icono={<MessageCircle className="size-4" />}>Abrir WhatsApp</Boton></a> : <Boton className="w-full" grande disabled>Abrir WhatsApp</Boton>}<p className="mt-1 text-xs text-neutral-600">{tel ? 'Adjunta el PDF en el chat.' : 'Este cliente no tiene WhatsApp registrado.'}</p></div></li>
            <li className="flex items-center gap-3"><Numero n={3} /><Boton className="flex-1" grande cargando={ocupado} onClick={() => accion('enviar')}>Marcar como enviada</Boton></li>
          </ol>}
          {c.envio === 'enviada' && (visto || c.versionEnviada) && <div className="flex flex-wrap gap-2"><Boton variante="exito" grande onClick={() => abrir('aprobar')}>El cliente pagó</Boton>{c.envio === 'enviada' && <Boton onClick={() => abrir('no_aprobada')}>No compró</Boton>}</div>}
          {visto && c.envio === 'enviada' && <a className={cx(claseEnlace, 'text-sm')} href={pdf(c.version)}>Reenviar PDF</a>}
        </>}
        {c.estado === 'no_aprobada' && <>{c.motivo && <p className="text-sm">{c.motivo}</p>}<Boton cargando={ocupado} onClick={() => accion('reabrir')}>Reabrir</Boton></>}
        {c.estado === 'error' && <><p className="w-full rounded-lg border border-red-200 bg-superficie/70 p-3 text-sm text-red-800">{c.motivo}</p><Link to={`/cotizaciones/nueva?desde=${id}`}><Boton variante="primario">Crear cotización corregida</Boton></Link></>}
        {c.estado === 'aprobada' && <><AvancePago pagado={c.pagado} total={c.totales.total} /><div className="flex flex-wrap gap-2">{saldo > 0 && <Boton variante="exito" onClick={() => abrir('pago')}>Registrar otro pago</Boton>}{visto && <a href={pdf(c.version)}><Boton icono={<Download className="size-4" />}>Descargar PDF</Boton></a>}</div></>}
      </div>
      {(c.estado === 'espera' || c.estado === 'no_aprobada') && <div className="mt-4 flex flex-wrap gap-2 border-t border-neutral-300/60 pt-3">
        {c.estado === 'espera' && <>{c.envio !== 'enviada' && (visto || c.versionEnviada) && <Boton onClick={() => abrir('aprobar')}>El cliente pagó</Boton>}<Link to={`/cotizaciones/${id}/editar`}><Boton variante="fantasma">Editar cotización</Boton></Link>{c.envio !== 'enviada' && <Boton variante="fantasma" onClick={() => abrir('no_aprobada')}>No compró</Boton>}</>}
        <Boton variante="fantasma" className="text-red-700 hover:bg-red-50" onClick={() => abrir('error')}>Marcar error</Boton>
      </div>}
    </section>
    {!revision && <div className="lg:hidden"><ResumenProductos c={c} /></div>}
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-4"><div className="hidden lg:block"><ResumenProductos c={c} /></div><Tarjeta titulo={visto ? 'Hoja para el cliente' : 'Vista previa interna'}><VistaHoja src={`/api/cotizaciones/${id}/hoja?empresa=${empresa.clave}&v=${c.version}`} /></Tarjeta></div>
      <div className="min-w-0 space-y-5">
        <Tarjeta titulo="Cliente"><ClienteLectura cliente={c.cliente} bloqueado /><div className="mt-3">{c.cliente.guardado ? <Link className={claseEnlace} to={`/clientes/${c.cliente.id}`}>Ver historial del cliente</Link> : <Boton cargando={ocupado} onClick={() => ejecutar(`/clientes/${c.cliente.id}/guardar`,{})}>Guardar cliente</Boton>}</div></Tarjeta>
        {c.estado === 'aprobada' && <Tarjeta titulo="Pagos">
          <dl className="space-y-2 text-sm"><Fila t="Total" v={pesos(c.totales.total)} /><Fila t="Pagado" v={pesos(c.pagado)} /><Fila t="Saldo" v={pesos(saldo)} fuerte /></dl>
          <div className="mt-3"><AvancePago pagado={c.pagado} total={c.totales.total} /></div>
          {saldo === 0 && <p className="mt-2 text-sm font-semibold text-emerald-700">Pagada completa</p>}
          <ul className="mt-3 divide-y divide-neutral-100">{c.pagos.map(p => <li key={p.id} className="py-3 text-sm"><div className="flex justify-between gap-2"><strong className="tabular-nums">{pesos(p.monto)}</strong><span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs">{p.tipo === 'anticipo' ? 'Anticipo' : p.tipo === 'total' ? 'Total' : 'Abono'}</span></div><p className="mt-1 text-neutral-600">{p.metodo === 'deposito' ? 'Depósito' : p.metodo.charAt(0).toUpperCase()+p.metodo.slice(1)} · {fechaCorta(p.fecha)}</p><p className="text-xs text-neutral-500">Registró: {p.usuario}</p>{p.nota && <p className="mt-1">{p.nota}</p>}</li>)}</ul>
        </Tarjeta>}
        <Tarjeta titulo="Historial y notas"><Campo etiqueta="Nota interna"><textarea className={claseInput} value={nota} onChange={e => setNota(e.target.value)} /></Campo><Boton className="my-3" disabled={!nota.trim()} cargando={ocupado} onClick={async () => { await ejecutar(`/cotizaciones/${id}/notas`,{texto:nota}); setNota(''); }}>Guardar nota</Boton><ol className="space-y-3">{c.eventos.map(e => <li key={e.id} className="border-l-2 border-acento pl-3 text-sm"><p>{e.mensaje}</p><p className="text-xs text-neutral-500" title={fechaLarga(e.creado)}>{e.usuario} · {haceCuanto(e.creado)}</p></li>)}</ol></Tarjeta>
      </div>
    </div>
    {dialogo && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onKeyDown={e => { if(e.key === 'Escape' && !ocupado) setDialogo(null); }}><section role="dialog" aria-modal="true" aria-labelledby="titulo-dialogo" className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-xl bg-superficie p-6 shadow-xl"><h2 id="titulo-dialogo" className="mb-4 font-sans text-lg font-semibold">{dialogo === 'aprobar' ? 'Registrar pago y aprobar' : dialogo === 'pago' ? 'Registrar otro pago' : dialogo === 'error' ? 'Marcar como Error' : 'No aprobada'}</h2>
      {(dialogo === 'pago' || dialogo === 'aprobar') ? <div className="grid gap-3">
        <p>Disponible por pagar: {pesos(dialogo === 'aprobar' ? c.clienteTieneOtraVersion?.total ?? c.totales.total : saldo)}</p>
        <Campo etiqueta="Monto en pesos *" error={errorDialogo}><input autoFocus className={claseInput} inputMode="decimal" value={monto} onChange={e => setMonto(e.target.value)} /></Campo>
        <Campo etiqueta="Tipo de pago"><select className={claseInput} value={tipo} onChange={e => setTipo(e.target.value as PagoEntrada['tipo'])}><option value="anticipo">Anticipo</option><option value="total">Total / saldo</option></select></Campo>
        <Campo etiqueta="Método de pago"><select className={claseInput} value={metodo} onChange={e => setMetodo(e.target.value as PagoEntrada['metodo'])}>{['transferencia','efectivo','tarjeta','deposito','otro'].map(m => <option key={m} value={m}>{m === 'deposito' ? 'Depósito' : m[0].toUpperCase()+m.slice(1)}</option>)}</select></Campo>
        <Campo etiqueta="Fecha"><input className={claseInput} type="date" value={fecha} onChange={e => setFecha(e.target.value)} /></Campo><Campo etiqueta="Nota del pago"><textarea className={claseInput} value={notaPago} onChange={e => setNotaPago(e.target.value)} /></Campo>
      </div> : <Campo etiqueta={dialogo === 'error' ? 'Motivo obligatorio. Esta acción es definitiva.' : 'Motivo (opcional)'} error={errorDialogo}><textarea autoFocus className={claseInput} value={motivo} onChange={e => setMotivo(e.target.value)} /></Campo>}
      <div className="mt-6 flex justify-end gap-2"><Boton disabled={ocupado} onClick={() => setDialogo(null)}>Cancelar</Boton><Boton variante="primario" cargando={ocupado} onClick={() => {
        if(dialogo === 'error' || dialogo === 'no_aprobada') return accion(dialogo,{motivo});
        const centavos = aCentavos(monto); if(centavos === null || centavos <= 0) { setErrorDialogo('Escribe un monto mayor a cero.'); return; }
        const pago = {monto:centavos,tipo,metodo,fecha,nota:notaPago};
        return dialogo === 'aprobar' ? accion('aprobar',{pago}) : ejecutar(`/cotizaciones/${id}/pagos`,pago);
      }}>Guardar</Boton></div>
    </section></div>}
  </div>;
}

/** Lo que se cotiza, legible en cualquier pantalla. */
function ResumenProductos({ c }: { c: Cot }) {
  const t = c.totales;
  return (
    <Tarjeta titulo={`Qué se cotiza · ${t.piezas} piezas`}>
      <ul className="flex flex-col divide-y divide-neutral-100">
        {c.contenido.productos.map((p) => (
          <li key={p.id} className="py-2.5 first:pt-0">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-medium">{p.nombre}</div>
                <div className="text-xs text-neutral-500 tabular-nums">
                  {p.cantidad} × {pesos(p.precioUnitario)}
                  {p.tecnicas.length > 0 && ` · ${p.tecnicas.join(', ')}`}
                </div>
                {p.tallas && Object.values(p.tallas).some(Boolean) && (
                  <div className="text-xs text-neutral-500">
                    Tallas: {Object.entries(p.tallas).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(' · ')}
                  </div>
                )}
              </div>
              <div className="font-semibold tabular-nums">{pesos(p.precioUnitario * p.cantidad)}</div>
            </div>
          </li>
        ))}
        {c.contenido.cargos.map((x) => (
          <li key={x.id} className="flex justify-between gap-3 py-2.5 text-sm">
            <span>
              {x.nombre} <span className="text-xs text-neutral-500">· por pedido</span>
            </span>
            <span className="font-semibold tabular-nums">{pesos(x.monto)}</span>
          </li>
        ))}
      </ul>
      <dl className="mt-2 flex flex-col gap-1.5 border-t border-neutral-200 pt-3 text-sm">
        <Fila t="Subtotal" v={pesos(t.subtotal)} />
        {t.descuento > 0 && <Fila t={`Descuento ${c.contenido.descuentoPct}% (productos)`} v={'−' + pesos(t.descuento)} />}
        <Fila t="IVA 16%" v={pesos(t.iva)} />
        <Fila t="Total" v={pesos(t.total)} fuerte />
        <Fila t={`Anticipo ${c.contenido.anticipoPct}%`} v={pesos(t.anticipo)} />
        <Fila t="Saldo contra entrega" v={pesos(t.saldo)} />
      </dl>
      {(c.contenido.entrega || c.contenido.notasCliente) && (
        <div className="mt-3 flex flex-col gap-1 rounded-lg bg-neutral-50 p-3 text-xs text-neutral-600">
          {c.contenido.entrega && (
            <div>
              <span className="font-semibold">Entrega:</span> {c.contenido.entrega}
            </div>
          )}
          {c.contenido.notasCliente && (
            <div className="whitespace-pre-line">
              <span className="font-semibold">Notas para el cliente:</span> {c.contenido.notasCliente}
            </div>
          )}
        </div>
      )}
    </Tarjeta>
  );
}

const Fila = ({ t, v, fuerte }: { t: string; v: string; fuerte?: boolean }) => (
  <div className={cx('flex justify-between gap-3', fuerte && 'text-base font-semibold')}>
    <dt className={fuerte ? '' : 'text-neutral-500'}>{t}</dt>
    <dd className="tabular-nums">{v}</dd>
  </div>
);

/** Muestra la hoja tamaño carta (816 px) escalada al ancho disponible. */
export function VistaHoja({ src }: { src: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);
  const [alto, setAlto] = useState(1056);
  useEffect(() => {
    const el = caja.current!;
    const ro = new ResizeObserver(() => setEscala(Math.min(1, el.clientWidth / 816)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={caja} className="overflow-hidden rounded-xl border border-neutral-200 bg-superficie" style={{ height: alto * escala }}>
      <iframe
        title="Vista de la cotización"
        src={src}
        onLoad={(e) => setAlto(Math.max(1056, e.currentTarget.contentDocument?.documentElement.scrollHeight ?? 1056))}
        style={{ width: 816, height: alto, transform: `scale(${escala})`, transformOrigin: 'top left', border: 0 }}
      />
    </div>
  );
}

function Numero({ n }: { n: number }) {
  return <span className="grid size-7 shrink-0 place-items-center rounded-full bg-superficie text-sm font-bold text-acento-texto ring-1 ring-sky-200">{n}</span>;
}
function AvancePago({ pagado, total }: { pagado: number; total: number }) {
  const porcentaje = total > 0 ? Math.min(100, Math.max(0, pagado / total * 100)) : 100;
  return <div className="w-full max-w-md"><p className="mb-1 flex flex-wrap justify-between gap-2 text-xs text-neutral-600 tabular-nums"><span>Pagado {pesos(pagado)}</span><span>de {pesos(total)}</span></p><div role="progressbar" aria-label="Pago del pedido" aria-valuemin={0} aria-valuemax={100} aria-valuenow={porcentaje} className="h-2 overflow-hidden rounded-full bg-emerald-100"><div className="h-full rounded-full bg-emerald-700" style={{ width: `${porcentaje}%` }} /></div></div>;
}
