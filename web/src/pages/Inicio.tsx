import { useEffect, useRef, useState } from 'react';
import { useYo } from '../main.tsx';
import { Buscador } from '../components/Buscador.tsx';
import { Link } from '../empresa.tsx';
import { FileText } from 'lucide-react';
import { pesos } from '../../../src/shared/calculo.ts';
import { ENVIO_INFO, ENVIOS, type Estado, type Envio } from '../../../src/shared/tipos.ts';
import { Cargando, ErrorCarga, EstadoEtiqueta, Tarjeta, Vacio, claseEnlace, haceCuanto, aFecha, useCarga } from '../components/ui.tsx';
export interface FilaCot {
  id: number;
  folio: string;
  titulo: string;
  estado: Estado;
  envio: Envio;
  requiereFactura: boolean;
  pagado: number;
  productos: string;
  creado: string;
  enviadaEl: string | null;
  origen: 'manual' | 'whatsapp';
  total: number;
  piezas: number;
  version: number;
  actualizado: string;
  clienteId: number;
  clienteNombre: string;
  clienteEmpresa: string;
  creadoNombre: string;
}

interface Resumen { mes:{ n:number; monto:number }; cobradoMes:{ n:number; monto:number }; atencion:FilaCot[]; actividad:{ id:number; mensaje:string; creado:string; cotizacionId:number; folio:string }[] }
function MontoAnimado({ valor }: { valor: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(valor);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) { setVisible(valor); return; }
    let frame = 0;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      observer.disconnect();
      const inicio = performance.now();
      const paso = (ahora: number) => {
        const avance = document.hidden ? 1 : Math.min((ahora - inicio) / 400, 1);
        setVisible(Math.round(valor * (1 - (1 - avance) ** 3)));
        if (avance < 1) frame = requestAnimationFrame(paso);
      };
      frame = requestAnimationFrame(paso);
    });
    if (ref.current) observer.observe(ref.current);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [valor]);
  return <span ref={ref} aria-label={pesos(valor)}><span aria-hidden>{pesos(visible)}</span></span>;
}
export function Inicio() {
  const yo = useYo();
  const { datos:r,error,reintentar } = useCarga<Resumen>('/resumen');
  if(error) return <ErrorCarga texto={error} reintentar={reintentar} />;
  if(!r) return <Cargando />;
  return <div className="min-w-0 space-y-5 [overflow-wrap:anywhere]">
    <section className="nx-hero space-y-5" aria-label="Resumen">
      <div aria-hidden className="nx-hero-lineas" />
      <div>
        <p className="font-tecnica text-[10px] tracking-[0.3em] text-white/70">MOVE SMARTER, GROW FASTER</p>
        <h1 className="mt-2 font-display text-[28px] leading-tight font-bold md:text-[36px]">Hola, {yo.nombre.split(' ')[0]}</h1>
        <p className="nx-hero-sub mt-0.5 text-sm">Revisa lo pendiente y da seguimiento a tus clientes.</p>
      </div>
      <Buscador />
      <div className="grid grid-cols-2 gap-3 md:gap-4"><Tarjeta className="nx-metrica" titulo="Cotizado este mes"><strong className="font-display tabular-nums"><MontoAnimado valor={r.mes.monto} /></strong><p>{r.mes.n} cotizaciones</p></Tarjeta><Tarjeta className="nx-metrica" titulo="Cobrado este mes"><strong className="nx-cobrado font-display tabular-nums"><MontoAnimado valor={r.cobradoMes.monto} /></strong><p>{r.cobradoMes.n} pagos registrados</p></Tarjeta></div>
    </section>
    <div className="grid gap-4 lg:grid-cols-3">{ENVIOS.map(envio => <Tarjeta key={envio} titulo={envio === 'enviada' ? 'Esperando respuesta del cliente' : envio === 'lista' ? 'Listas para enviar' : ENVIO_INFO[envio]}>
      <ul className="space-y-3">{r.atencion.filter(c => c.envio === envio).map(c => {
        const seguimiento = envio === 'enviada' && c.enviadaEl && Date.now()-aFecha(c.enviadaEl).getTime() > 3*86400000;
        return <li key={c.id} className={seguimiento ? 'rounded-xl bg-amber-50 p-3 text-amber-900' : 'border-b border-neutral-100 pb-3'}><Link className={claseEnlace} to={`/cotizaciones/${c.id}`}>{c.titulo || c.clienteEmpresa || c.clienteNombre}</Link><p className="nx-tecnica mt-2">{c.folio} · {haceCuanto(c.actualizado)}</p><p className="text-xs">Creó: {c.creadoNombre}</p><div className="mt-2 flex flex-wrap items-center justify-between gap-2"><strong className="tabular-nums">{pesos(c.total)}</strong><EstadoEtiqueta estado={c.estado} /></div>{seguimiento && <p className="text-sm font-semibold">Dar seguimiento</p>}</li>;
      })}</ul>{!r.atencion.some(c => c.envio === envio) && <p className="text-sm text-neutral-500">Nada pendiente aquí.</p>}
    </Tarjeta>)}</div>
    {!r.actividad.length && <Vacio icono={<FileText />} titulo="Crea tu primera cotización" accion={<Link className={claseEnlace} to="/cotizaciones/nueva">Nueva cotización</Link>} />}
    <Tarjeta titulo="Actividad reciente"><ul className="space-y-3">{r.actividad.map(e => <li key={e.id} className="text-sm"><p>{e.mensaje}</p><Link className={claseEnlace} to={`/cotizaciones/${e.cotizacionId}`}>{e.folio}</Link> · {haceCuanto(e.creado)}</li>)}</ul></Tarjeta>
  </div>;
}
