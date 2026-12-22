import { Lock } from 'lucide-react';
import { Link } from '../empresa.tsx';
import { clienteSchema, type ClienteEntrada } from '../../../src/shared/tipos.ts';
import { REGIMENES, USOS_CFDI } from '../../../src/shared/sat.ts';
import { telefonoBonito } from '../../../src/shared/importar.ts';
import { Campo, claseInput, claseEnlace } from './ui.tsx';
export const clienteVacio = () => clienteSchema.parse({ nombre: 'Público en general' });
export function DatosCliente({ cliente: c, cambiar, errores = {}, extra = false }: { cliente: ClienteEntrada; cambiar: (c: ClienteEntrada) => void; errores?: Record<string,string>; extra?: boolean }) {
  const campo = (clave: keyof ClienteEntrada, etiqueta: string, tipo = 'text') => <Campo key={clave} etiqueta={etiqueta} error={errores[clave]}><input className={claseInput} type={tipo} aria-invalid={!!errores[clave]} value={String(c[clave] ?? '')} onChange={e => cambiar({ ...c, [clave]: clave === 'rfc' ? e.target.value.toUpperCase() : e.target.value })} /></Campo>;
  return <div className="grid gap-4 sm:grid-cols-2">
    {campo('nombre','Nombre *')}{campo('empresaEvento','Empresa o evento')}{campo('telefono','WhatsApp','tel')}{campo('correo','Correo','email')}
    {extra && <>{campo('clave','Clave (sistema anterior)')}{campo('condiciones','Condiciones de pago')}{campo('vendedor','Vendedor')}</>}
    {!c.requiereFactura && (extra || !!c.rfc) && <>{campo('rfc','RFC')}{campo('razonSocial','Razón social')}</>}
    <label className="sm:col-span-2 flex items-center gap-2"><input type="checkbox" checked={c.requiereFactura} onChange={e => cambiar({ ...c, requiereFactura:e.target.checked })} /> Requiere factura</label>
    {c.requiereFactura && <>
      {campo('rfc','RFC *')}{campo('razonSocial','Razón social *')}
      <Campo etiqueta="Régimen fiscal *" error={errores.regimenFiscal}><select className={claseInput} value={c.regimenFiscal} onChange={e => cambiar({ ...c, regimenFiscal:e.target.value })}><option value="">Elige un régimen</option>{Object.entries(REGIMENES).map(([k,v]) => <option key={k} value={k}>{k} · {v}</option>)}</select></Campo>
      {campo('cpFiscal','Código postal fiscal *')}
      <Campo etiqueta="Uso de CFDI *" error={errores.usoCfdi}><select className={claseInput} value={c.usoCfdi} onChange={e => cambiar({ ...c, usoCfdi:e.target.value })}><option value="">Elige un uso</option>{Object.entries(USOS_CFDI).map(([k,v]) => <option key={k} value={k}>{k} · {v}</option>)}</select></Campo>
      {campo('correoFacturacion','Correo para facturas *','email')}
    </>}
  </div>;
}
export function ClienteLectura({ cliente: c, bloqueado = false }: { cliente: ClienteEntrada & { id?: number }; bloqueado?: boolean }) {
  return <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
    <p className="font-semibold">{c.nombre}</p><p>{c.empresaEvento}</p><p>{telefonoBonito(c.telefono)} {c.correo}</p>
    {!c.requiereFactura && c.rfc && <p>RFC: {c.rfc}{c.razonSocial ? ` · ${c.razonSocial}` : ''} <span className="text-neutral-500">(sin datos completos para facturar)</span></p>}
    {(c.clave || c.condiciones || c.vendedor) && <p className="text-neutral-600">{[c.clave && `Clave: ${c.clave}`, c.condiciones && `Condiciones: ${c.condiciones}`, c.vendedor && `Vendedor: ${c.vendedor}`].filter(Boolean).join(' · ')}</p>}
    {c.requiereFactura && <div className="rounded-lg bg-acento-claro p-3"><div className="mb-2 flex flex-wrap items-center gap-2"><span className="rounded-full bg-superficie px-2 py-0.5 text-xs font-semibold text-acento-texto">Factura</span><b>{c.rfc}</b></div><p>Razón social: {c.razonSocial}</p><p>Régimen: {c.regimenFiscal} · {REGIMENES[c.regimenFiscal]}</p><p>Código postal fiscal: {c.cpFiscal}</p><p>Uso de CFDI: {c.usoCfdi} · {USOS_CFDI[c.usoCfdi]}</p><p>{c.correoFacturacion}</p></div>}
    {bloqueado && <p className="rounded-lg bg-neutral-100 p-3"><Lock className="mr-1 inline size-4" />Los datos del cliente no se pueden cambiar. Si hay un error, marca esta cotización como Error y crea una nueva.</p>}
    {!bloqueado && c.id && <Link className={claseEnlace} to={`/clientes/${c.id}`}>Editar datos del cliente</Link>}
  </div>;
}
export function erroresCliente(c: ClienteEntrada) {
  const r = clienteSchema.safeParse(c);
  return r.success ? {} : Object.fromEntries(r.error.issues.map(i => [String(i.path[0]),i.message]));
}
