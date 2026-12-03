import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { api } from '../api.ts';
import { useYo } from '../main.tsx';
import { pesos, aCentavos } from '../../../src/shared/calculo.ts';
import type { Contenido, Estado, Envio, ClienteEntrada, Totales, PagoEntrada } from '../../../src/shared/tipos.ts';
import { Boton, Campo, Cargando, ErrorCarga, EstadoEtiqueta, Tarjeta, claseEnlace, claseInput, cx, fechaLarga, haceCuanto, useAviso, useCarga } from '../components/ui.tsx';
import { ClienteLectura } from '../components/DatosCliente.tsx';
import { Progreso } from '../components/Progreso.tsx';
export interface Cot {
  id: number;
  folio: string;
  titulo: string;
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
  const pdf = (v:number) => `/api/cotizaciones/${id}/pdf?v=${v}&descargar=1`;
  const enviar = <div className="flex flex-wrap gap-2"><a href={pdf(c.version)}><Boton variante="primario">Descargar PDF</Boton></a>{tel && <a href={`https://wa.me/${tel.length === 10 ? '52'+tel : tel}?text=${encodeURIComponent(`Hola ${c.cliente.nombre}, te comparto tu cotización ${c.folio} de SILKKA.`)}`} target="_blank" rel="noreferrer"><Boton>Abrir WhatsApp</Boton></a>}{c.envio === 'lista' && <Boton cargando={ocupado} onClick={() => accion('enviar')}>Marcar como enviada</Boton>}</div>;
  return <div className="flex flex-col gap-5">
    <Link className={claseEnlace} to="/cotizaciones">Volver a cotizaciones</Link>
    <div className="flex flex-wrap justify-between gap-3"><div><h1 className="font-display text-3xl font-bold">{c.cliente.empresaEvento || c.cliente.nombre}</h1><p>{c.folio} · versión {c.version}</p><p>Creó: {c.creadoNombre}</p><p>Atiende: {c.atiende}</p><EstadoEtiqueta estado={c.estado} /></div><strong className="text-2xl">{pesos(c.totales.total)}</strong></div>
    <Tarjeta><Progreso estado={c.estado} envio={c.envio} /></Tarjeta>
    {c.clienteTieneOtraVersion && <Tarjeta titulo="El cliente tiene otra versión" className="border-amber-200 bg-amber-50"><p>El cliente tiene la versión {c.clienteTieneOtraVersion.version} por {pesos(c.clienteTieneOtraVersion.total)}. Si pagó, se restaurará esa versión.</p><a className={claseEnlace} href={pdf(c.clienteTieneOtraVersion.version)}>Descargar la que tiene el cliente</a></Tarjeta>}
    <Tarjeta titulo="Siguiente paso">
      <div className="flex flex-col gap-3">
        {c.estado === 'espera' && <>
          {c.envio === 'revision' && <><p><Lock className="inline size-4" /> Falta visto bueno del dueño para descargar o enviar esta versión.</p>{yo.rol === 'dueno' && <Boton variante="primario" cargando={ocupado} onClick={() => accion('visto_bueno')}>Dar visto bueno · versión {c.version}</Boton>}</>}
          {visto && enviar}
          {(visto || c.versionEnviada) && <Boton variante="exito" onClick={() => abrir('aprobar')}>El cliente pagó (Aprobar)</Boton>}
          <div className="flex flex-wrap gap-2"><Link to={`/cotizaciones/${id}/editar`}><Boton>Editar prendas y condiciones</Boton></Link><Boton onClick={() => abrir('no_aprobada')}>No aprobada</Boton><Boton variante="peligro" onClick={() => abrir('error')}>Marcar Error</Boton></div>
        </>}
        {c.estado === 'no_aprobada' && <><p>{c.motivo || 'El cliente no compró.'}</p><div className="flex gap-2"><Boton cargando={ocupado} onClick={() => accion('reabrir')}>Reabrir</Boton><Boton onClick={() => abrir('error')}>Marcar Error</Boton></div></>}
        {c.estado === 'error' && <><p>Motivo: {c.motivo}</p><Link to={`/cotizaciones/nueva?desde=${id}`}><Boton variante="primario">Crear cotización corregida</Boton></Link></>}
        {c.estado === 'aprobada' && <><p>Pedido confirmado. {saldo === 0 ? 'Pagada completa' : `Saldo pendiente: ${pesos(saldo)}`}</p>{saldo > 0 && <Boton variante="primario" onClick={() => abrir('pago')}>Registrar otro pago</Boton>}{visto && <a className={claseEnlace} href={pdf(c.version)}>Descargar PDF</a>}</>}
      </div>
    </Tarjeta>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4"><ResumenProductos c={c} /><Tarjeta titulo={visto ? 'Hoja para el cliente' : 'Vista previa interna'}><VistaHoja src={`/api/cotizaciones/${id}/hoja?v=${c.version}`} /></Tarjeta></div>
      <div className="space-y-5">
        <Tarjeta titulo="Cliente"><ClienteLectura cliente={c.cliente} bloqueado /><div className="mt-3">{c.cliente.guardado ? <Link className={claseEnlace} to={`/clientes/${c.cliente.id}`}>Ver historial del cliente</Link> : <Boton cargando={ocupado} onClick={() => ejecutar(`/clientes/${c.cliente.id}/guardar`,{})}>Guardar cliente</Boton>}</div></Tarjeta>
        {c.estado === 'aprobada' && <Tarjeta titulo="Pagos"><p>Total: {pesos(c.totales.total)}</p><p>Pagado: {pesos(c.pagado)}</p><p>Saldo pendiente: {pesos(saldo)}</p>{saldo === 0 && <strong className="text-emerald-800">Pagada completa</strong>}<ul className="mt-3 space-y-3">{c.pagos.map(p => <li key={p.id} className="border-t pt-2 text-sm"><strong>{pesos(p.monto)}</strong> · {p.tipo} · {p.metodo}<p>{p.fecha} · {p.usuario}</p><p>{p.nota}</p></li>)}</ul></Tarjeta>}
        <Tarjeta titulo="Historial y notas"><Campo etiqueta="Nota interna"><textarea className={claseInput} value={nota} onChange={e => setNota(e.target.value)} /></Campo><Boton className="my-3" disabled={!nota.trim()} cargando={ocupado} onClick={async () => { await ejecutar(`/cotizaciones/${id}/notas`,{texto:nota}); setNota(''); }}>Guardar nota</Boton><ol className="space-y-3">{c.eventos.map(e => <li key={e.id} className="border-l-2 border-acento pl-3 text-sm"><p>{e.mensaje}</p><p className="text-xs text-neutral-500" title={fechaLarga(e.creado)}>{e.usuario} · {haceCuanto(e.creado)}</p></li>)}</ol></Tarjeta>
      </div>
    </div>
    {dialogo && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onKeyDown={e => { if(e.key === 'Escape' && !ocupado) setDialogo(null); }}><section role="dialog" aria-modal="true" aria-labelledby="titulo-dialogo" className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-xl bg-white p-5"><h2 id="titulo-dialogo" className="mb-4 text-xl font-semibold">{dialogo === 'aprobar' ? 'Registrar pago y aprobar' : dialogo === 'pago' ? 'Registrar otro pago' : dialogo === 'error' ? 'Marcar como Error' : 'No aprobada'}</h2>
      {(dialogo === 'pago' || dialogo === 'aprobar') ? <div className="grid gap-3">
        <p>Disponible por pagar: {pesos(dialogo === 'aprobar' ? c.clienteTieneOtraVersion?.total ?? c.totales.total : saldo)}</p>
        <Campo etiqueta="Monto en pesos *" error={errorDialogo}><input autoFocus className={claseInput} inputMode="decimal" value={monto} onChange={e => setMonto(e.target.value)} /></Campo>
        <Campo etiqueta="Tipo de pago"><select className={claseInput} value={tipo} onChange={e => setTipo(e.target.value as PagoEntrada['tipo'])}><option value="anticipo">Anticipo</option><option value="total">Total / saldo</option></select></Campo>
        <Campo etiqueta="Método de pago"><select className={claseInput} value={metodo} onChange={e => setMetodo(e.target.value as PagoEntrada['metodo'])}>{['transferencia','efectivo','tarjeta','deposito','otro'].map(m => <option key={m} value={m}>{m === 'deposito' ? 'Depósito' : m[0].toUpperCase()+m.slice(1)}</option>)}</select></Campo>
        <Campo etiqueta="Fecha"><input className={claseInput} type="date" value={fecha} onChange={e => setFecha(e.target.value)} /></Campo><Campo etiqueta="Nota del pago"><textarea className={claseInput} value={notaPago} onChange={e => setNotaPago(e.target.value)} /></Campo>
      </div> : <Campo etiqueta={dialogo === 'error' ? 'Motivo obligatorio. Esta acción es definitiva.' : 'Motivo (opcional)'} error={errorDialogo}><textarea autoFocus className={claseInput} value={motivo} onChange={e => setMotivo(e.target.value)} /></Campo>}
      <div className="mt-4 flex gap-2"><Boton disabled={ocupado} onClick={() => setDialogo(null)}>Cancelar</Boton><Boton variante="primario" cargando={ocupado} onClick={() => {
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
    <div ref={caja} className="overflow-hidden rounded-xl border border-neutral-200 bg-white" style={{ height: alto * escala }}>
      <iframe
        title="Vista de la cotización"
        src={src}
        onLoad={(e) => setAlto(Math.max(1056, e.currentTarget.contentDocument?.documentElement.scrollHeight ?? 1056))}
        style={{ width: 816, height: alto, transform: `scale(${escala})`, transformOrigin: 'top left', border: 0 }}
      />
    </div>
  );
}
