import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Link } from '../empresa.tsx';
import { ArrowLeft, CheckCircle2, FileSpreadsheet, MessageCircle, Users } from 'lucide-react';
import { useYo } from '../main.tsx';
import { telefonoBonito } from '../../../src/shared/importar.ts';
import { api } from '../api.ts';
import { pesos } from '../../../src/shared/calculo.ts';
import type { ClienteEntrada } from '../../../src/shared/tipos.ts';
import { DatosCliente, ClienteLectura, erroresCliente, clienteVacio } from '../components/DatosCliente.tsx';
import { Boton, Campo, Cargando, ErrorCarga, EstadoEtiqueta, Tarjeta, TituloPagina, Vacio, claseInput, claseEnlace, fechaCorta, useAviso, useCarga } from '../components/ui.tsx';
import type { FilaCot } from './Inicio.tsx';
const iniciales = (n: string) => n.trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase()).join('');
interface FilaCliente extends ClienteEntrada { id:number; pedidos:number; comprado:number; ultimoPedido:string|null; revisar:number }
export function Clientes() {
  const [q,setQ] = useState('');
  const [factura,setFactura] = useState('');
  const [parametros,setParametros] = useSearchParams();
  const revisar = parametros.get('revisar') === 'si';
  const yo = useYo();
  const { datos:lista,error,reintentar,recargar } = useCarga<FilaCliente[]>(`/clientes?q=${encodeURIComponent(q)}&factura=${factura}${revisar ? '&revisar=si' : ''}`);
  const [nuevo,setNuevo] = useState<ClienteEntrada|null>(null);
  const [errores,setErrores] = useState<Record<string,string>>({});
  const [ocupado,setOcupado] = useState(false);
  const avisar=useAviso();
  return <div className="min-w-0 space-y-5 [overflow-wrap:anywhere]"><TituloPagina sub="Clientes guardados para futuras compras." accion={<div className="flex flex-wrap gap-2">{yo.rol === 'dueno' && <Link to="/clientes/importar"><Boton icono={<FileSpreadsheet className="size-4" />}>Importar Excel o CSV</Boton></Link>}<Boton onClick={() => setNuevo({...clienteVacio(),nombre:''})}>Nuevo cliente</Boton></div>}>Clientes</TituloPagina>
    {nuevo && <Tarjeta titulo="Nuevo cliente"><DatosCliente cliente={nuevo} cambiar={setNuevo} errores={errores} /><div className="mt-3 flex gap-2"><Boton onClick={() => setNuevo(null)}>Cancelar</Boton><Boton variante="primario" cargando={ocupado} onClick={async () => { const e=erroresCliente(nuevo); setErrores(e); if(Object.keys(e).length) return; setOcupado(true); try { await api('/clientes',{body:nuevo}); setNuevo(null); recargar(); } catch(e) { avisar((e as Error).message,'error'); } finally { setOcupado(false); } }}>Guardar cliente</Boton></div></Tarjeta>}
    <Campo etiqueta="Buscar clientes"><input className={claseInput} placeholder="Nombre, teléfono, correo, RFC o clave" value={q} onChange={e => setQ(e.target.value)} /></Campo>
    <div className="flex flex-wrap gap-2">{[['','Todos'],['si','Facturan'],['no','No facturan']].map(([v,t]) => <Boton key={v} variante={factura === v && !revisar ? 'primario':'secundario'} onClick={() => { setFactura(v); setParametros({}); }}>{t}</Boton>)}<Boton variante={revisar ? 'primario' : 'secundario'} onClick={() => { setFactura(''); setParametros(revisar ? {} : { revisar: 'si' }); }}>Por revisar</Boton></div>
    {lista && <p className="text-sm text-neutral-500">{lista.length} {lista.length === 1 ? 'cliente' : 'clientes'}</p>}
    {error ? <ErrorCarga texto={error} reintentar={reintentar} /> : !lista ? <Cargando /> : !lista.length ? <Vacio icono={<Users />} titulo="No hay clientes con este filtro" texto="Puedes guardar un cliente desde una cotización o crear su ficha aquí." /> : <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{lista.map(c => <li key={c.id}><Link to={`/clientes/${c.id}`} className="nx-tarjeta block h-full rounded-3xl border border-neutral-200 bg-superficie p-4 hover:border-acento"><div className="mb-3 flex items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-tinta font-display font-bold text-white">{iniciales(c.nombre)}</span><strong>{c.nombre}</strong></div>{!!c.revisar && <p className="mb-1"><span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Por revisar</span></p>}<p className="text-sm">{c.empresaEvento}</p><p className="text-sm text-neutral-500">{telefonoBonito(c.telefono)}</p>{!!c.requiereFactura && <p className="mt-2 text-xs text-acento-texto"><span className="mr-2 rounded-full bg-acento-claro px-2 py-0.5 font-medium">Factura</span>{c.rfc}</p>}<p className="mt-2 text-sm tabular-nums">{c.pedidos} pedidos · Comprado {pesos(c.comprado)}</p></Link></li>)}</ul>}
  </div>;
}
export function DetalleCliente() {
  const { id } = useParams();
  const { datos:c,error,reintentar,recargar } = useCarga<ClienteEntrada & { id:number; notas:string; revisar:boolean; cotizaciones:FilaCot[] }>(`/clientes/${id}`);
  const [ficha,setFicha] = useState<ClienteEntrada|null>(null);
  const [errores,setErrores] = useState<Record<string,string>>({});
  const [ocupado,setOcupado] = useState(false);
  const [notas,setNotas] = useState<string|null>(null);
  const avisar = useAviso();
  if(error) return <ErrorCarga texto={error} reintentar={reintentar} />;
  if(!c) return <Cargando />;
  const pedidos = c.cotizaciones.filter(x => x.estado === 'aprobada');
  const ultimo = pedidos.reduce<string|null>((a,x) => !a || x.actualizado>a ? x.actualizado : a,null);
  const tel = c.telefono.replace(/\D/g, '');
  return <div className="min-w-0 space-y-5 [overflow-wrap:anywhere]">
    <Link className="flex w-fit items-center gap-1 text-sm text-neutral-600 hover:text-neutral-900" to="/clientes"><ArrowLeft className="size-4" /> Clientes</Link>
    <div className="flex flex-wrap items-center gap-3"><span className="grid size-14 shrink-0 place-items-center rounded-full bg-tinta font-display text-xl font-bold text-white">{iniciales(c.nombre)}</span><div className="min-w-0 flex-1"><TituloPagina sub={c.empresaEvento || 'Historial del cliente'}>{c.nombre}</TituloPagina></div>{tel && <a href={`https://wa.me/${tel.length === 10 ? '52' + tel : tel}`} target="_blank" rel="noreferrer"><Boton variante="exito" icono={<MessageCircle className="size-4" />}>WhatsApp</Boton></a>}</div>
    {c.revisar && <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900"><span><b>Por revisar.</b> Este cliente vino de una importación con datos incompletos o raros. El detalle está en las notas internas, abajo.</span><Boton icono={<CheckCircle2 className="size-4" />} onClick={async () => { try { await api(`/clientes/${id}/revisado`,{body:{revisar:false}}); recargar(); avisar('Marcado como revisado.'); } catch(e) { avisar((e as Error).message,'error'); } }}>Ya lo revisé</Boton></div>}
    <Link className="inline-block max-w-full" to={`/cotizaciones/nueva?cliente=${c.id}`}><Boton variante="primario" grande className="max-w-full whitespace-normal">Nueva cotización para este cliente</Boton></Link>
    <div className="grid gap-3 sm:grid-cols-3"><Tarjeta titulo="Comprado"><p className="font-display text-[22px] font-bold tabular-nums">{pesos(pedidos.reduce((s,x) => s+x.total,0))}</p></Tarjeta><Tarjeta titulo="Pedidos"><p className="font-display text-[22px] font-bold tabular-nums">{pedidos.length}</p></Tarjeta><Tarjeta titulo="Último pedido"><p className="font-display text-[22px] font-bold tabular-nums">{ultimo ? fechaCorta(ultimo) : 'Sin pedidos'}</p></Tarjeta></div>
    <Tarjeta titulo="Ficha del cliente" accion={!ficha && <Boton onClick={() => setFicha(c)}>Editar datos del cliente</Boton>}>
      {ficha ? <><DatosCliente cliente={ficha} cambiar={setFicha} errores={errores} extra /><p className="mt-3 text-sm text-neutral-500">Estos cambios aplican a futuras cotizaciones. Las anteriores conservan su copia.</p><div className="mt-3 flex gap-2"><Boton onClick={() => setFicha(null)}>Cancelar</Boton><Boton variante="primario" cargando={ocupado} onClick={async () => { const e=erroresCliente(ficha); setErrores(e); if(Object.keys(e).length) return; setOcupado(true); try { await api(`/clientes/${id}`,{metodo:'PUT',body:ficha}); setFicha(null); recargar(); avisar('Ficha actualizada.'); } catch(e) { avisar((e as Error).message,'error'); } finally { setOcupado(false); } }}>Guardar cambios</Boton></div></> : <ClienteLectura cliente={{...c,id:undefined}} />}
    </Tarjeta>
    {['Pedidos','Otras cotizaciones'].map((titulo,i) => <Tarjeta key={titulo} titulo={titulo}><ul className="divide-y divide-neutral-100">{c.cotizaciones.filter(x => (x.estado === 'aprobada') === (i === 0)).map(x => <li key={x.id} className="space-y-2 py-3"><div className="flex flex-wrap justify-between gap-2"><Link className={claseEnlace} to={`/cotizaciones/${x.id}`}>{x.folio} · {x.productos}</Link><EstadoEtiqueta estado={x.estado} /></div><p className="text-sm tabular-nums">{fechaCorta(x.creado)} · Total {pesos(x.total)} · Pagado {pesos(x.pagado)}</p>{i === 0 && <Link to={`/cotizaciones/nueva?repetir=${x.id}`}><Boton>Repetir pedido</Boton></Link>}</li>)}</ul>{!c.cotizaciones.some(x => (x.estado === 'aprobada') === (i === 0)) && <p className="text-sm text-neutral-500">Todavía no hay registros aquí.</p>}</Tarjeta>)}
    <Tarjeta titulo="Notas internas"><textarea aria-label="Notas internas" className={claseInput + ' min-h-40'} rows={Math.min(18, Math.max(4, (notas ?? c.notas).split('\n').length + 1))} value={notas ?? c.notas} onChange={e => setNotas(e.target.value)} /><Boton className="mt-3" disabled={notas === null} onClick={async () => { try { await api(`/clientes/${id}/notas`,{metodo:'PUT',body:{notas:notas ?? c.notas}}); recargar(); setNotas(null); } catch(e) { avisar((e as Error).message,'error'); } }}>Guardar notas</Boton></Tarjeta>
  </div>;
}
