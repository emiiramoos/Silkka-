import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Users } from 'lucide-react';
import { api } from '../api.ts';
import { pesos } from '../../../src/shared/calculo.ts';
import type { ClienteEntrada } from '../../../src/shared/tipos.ts';
import { DatosCliente, ClienteLectura, erroresCliente, clienteVacio } from '../components/DatosCliente.tsx';
import { Boton, Campo, Cargando, ErrorCarga, EstadoEtiqueta, Tarjeta, TituloPagina, Vacio, claseInput, claseEnlace, haceCuanto, fechaLarga, useAviso, useCarga } from '../components/ui.tsx';
import type { FilaCot } from './Inicio.tsx';
interface FilaCliente extends ClienteEntrada { id:number; pedidos:number; comprado:number; ultimoPedido:string|null }
export function Clientes() {
  const [q,setQ] = useState('');
  const [factura,setFactura] = useState('');
  const { datos:lista,error,reintentar,recargar } = useCarga<FilaCliente[]>(`/clientes?q=${encodeURIComponent(q)}&factura=${factura}`);
  const [nuevo,setNuevo] = useState<ClienteEntrada|null>(null);
  const [errores,setErrores] = useState<Record<string,string>>({});
  const [ocupado,setOcupado] = useState(false);
  const avisar=useAviso();
  return <div className="space-y-5"><TituloPagina sub="Clientes guardados para futuras compras." accion={<Boton onClick={() => setNuevo({...clienteVacio(),nombre:''})}>Nuevo cliente</Boton>}>Clientes</TituloPagina>
    {nuevo && <Tarjeta titulo="Nuevo cliente"><DatosCliente cliente={nuevo} cambiar={setNuevo} errores={errores} /><div className="mt-3 flex gap-2"><Boton onClick={() => setNuevo(null)}>Cancelar</Boton><Boton variante="primario" cargando={ocupado} onClick={async () => { const e=erroresCliente(nuevo); setErrores(e); if(Object.keys(e).length) return; setOcupado(true); try { await api('/clientes',{body:nuevo}); setNuevo(null); recargar(); } catch(e) { avisar((e as Error).message,'error'); } finally { setOcupado(false); } }}>Guardar cliente</Boton></div></Tarjeta>}
    <Campo etiqueta="Buscar clientes"><input className={claseInput} placeholder="Nombre, empresa, teléfono o RFC" value={q} onChange={e => setQ(e.target.value)} /></Campo>
    <div className="flex gap-2">{[['','Todos'],['si','Facturan'],['no','No facturan']].map(([v,t]) => <Boton key={v} variante={factura === v ? 'primario':'secundario'} onClick={() => setFactura(v)}>{t}</Boton>)}</div>
    {error ? <ErrorCarga texto={error} reintentar={reintentar} /> : !lista ? <Cargando /> : !lista.length ? <Vacio icono={<Users />} titulo="No hay clientes con este filtro" texto="Puedes guardar un cliente desde una cotización o crear su ficha aquí." /> : <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{lista.map(c => <li key={c.id}><Link to={`/clientes/${c.id}`} className="block h-full rounded-xl border border-neutral-200 bg-white p-4 hover:border-acento"><strong>{c.nombre}</strong><p className="text-sm">{c.empresaEvento}</p><p className="text-sm text-neutral-500">{c.telefono}</p>{!!c.requiereFactura && <p className="mt-2 text-sm text-acento-texto">Factura · {c.rfc}</p>}<p className="mt-2 text-sm">{c.pedidos} pedidos · Comprado {pesos(c.comprado)}</p></Link></li>)}</ul>}
  </div>;
}
export function DetalleCliente() {
  const { id } = useParams();
  const { datos:c,error,reintentar,recargar } = useCarga<ClienteEntrada & { id:number; notas:string; cotizaciones:FilaCot[] }>(`/clientes/${id}`);
  const [ficha,setFicha] = useState<ClienteEntrada|null>(null);
  const [errores,setErrores] = useState<Record<string,string>>({});
  const [ocupado,setOcupado] = useState(false);
  const [notas,setNotas] = useState<string|null>(null);
  const avisar = useAviso();
  if(error) return <ErrorCarga texto={error} reintentar={reintentar} />;
  if(!c) return <Cargando />;
  const pedidos = c.cotizaciones.filter(x => x.estado === 'aprobada');
  const ultimo = pedidos.reduce<string|null>((a,x) => !a || x.actualizado>a ? x.actualizado : a,null);
  return <div className="space-y-5"><Link className={claseEnlace} to="/clientes">Volver a clientes</Link><TituloPagina sub="Historial del cliente">{c.nombre}</TituloPagina>
    <Link className="inline-block" to={`/cotizaciones/nueva?cliente=${c.id}`}><Boton variante="primario" grande>Nueva cotización para este cliente</Boton></Link>
    <div className="grid gap-3 sm:grid-cols-3"><Tarjeta titulo="Comprado">{pesos(pedidos.reduce((s,x) => s+x.total,0))}</Tarjeta><Tarjeta titulo="Pedidos">{pedidos.length}</Tarjeta><Tarjeta titulo="Último pedido">{ultimo ? haceCuanto(ultimo) : 'Sin pedidos'}</Tarjeta></div>
    <Tarjeta titulo="Ficha del cliente" accion={!ficha && <Boton onClick={() => setFicha(c)}>Editar datos del cliente</Boton>}>
      {ficha ? <><DatosCliente cliente={ficha} cambiar={setFicha} errores={errores} /><p className="mt-3 text-sm text-neutral-500">Estos cambios aplican a futuras cotizaciones. Las anteriores conservan su copia.</p><div className="mt-3 flex gap-2"><Boton onClick={() => setFicha(null)}>Cancelar</Boton><Boton variante="primario" cargando={ocupado} onClick={async () => { const e=erroresCliente(ficha); setErrores(e); if(Object.keys(e).length) return; setOcupado(true); try { await api(`/clientes/${id}`,{metodo:'PUT',body:ficha}); setFicha(null); recargar(); avisar('Ficha actualizada.'); } catch(e) { avisar((e as Error).message,'error'); } finally { setOcupado(false); } }}>Guardar cambios</Boton></div></> : <ClienteLectura cliente={{...c,id:undefined}} />}
    </Tarjeta>
    {['Pedidos','Otras cotizaciones'].map((titulo,i) => <Tarjeta key={titulo} titulo={titulo}><ul className="divide-y divide-neutral-100">{c.cotizaciones.filter(x => (x.estado === 'aprobada') === (i === 0)).map(x => <li key={x.id} className="space-y-2 py-3"><div className="flex flex-wrap justify-between gap-2"><Link className={claseEnlace} to={`/cotizaciones/${x.id}`}>{x.folio} · {x.productos}</Link><EstadoEtiqueta estado={x.estado} /></div><p className="text-sm">{fechaLarga(x.creado)} · Total {pesos(x.total)} · Pagado {pesos(x.pagado)}</p>{i === 0 && <Link to={`/cotizaciones/nueva?repetir=${x.id}`}><Boton>Repetir pedido</Boton></Link>}</li>)}</ul>{!c.cotizaciones.some(x => (x.estado === 'aprobada') === (i === 0)) && <p className="text-sm text-neutral-500">Todavía no hay registros aquí.</p>}</Tarjeta>)}
    <Tarjeta titulo="Notas internas"><textarea aria-label="Notas internas" className={claseInput} value={notas ?? c.notas} onChange={e => setNotas(e.target.value)} /><Boton className="mt-3" disabled={notas === null} onClick={async () => { try { await api(`/clientes/${id}/notas`,{metodo:'PUT',body:{notas:notas ?? c.notas}}); recargar(); setNotas(null); } catch(e) { avisar((e as Error).message,'error'); } }}>Guardar notas</Boton></Tarjeta>
  </div>;
}
