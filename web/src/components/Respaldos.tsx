import { useState } from 'react';
import { DatabaseBackup, Download, RotateCcw } from 'lucide-react';
import { api } from '../api.ts';
import { Boton, Campo, Tarjeta, claseInput, fechaCorta, useAviso, useCarga } from './ui.tsx';

interface Respaldo { nombre: string; bytes: number; creado: string }
const MOTIVO: Record<string, string> = { diario: 'Respaldo diario', 'antes-de-importar': 'Antes de importar clientes', 'antes-de-restaurar': 'Antes de restaurar un respaldo' };
const motivo = (n: string) => Object.entries(MOTIVO).find(([k]) => n.startsWith('nexuz-' + k))?.[1] ?? 'Respaldo';

/** Descargar un respaldo completo y regresar a uno anterior. Solo el dueño. */
export function Respaldos() {
  const lista = useCarga<Respaldo[]>('/respaldo');
  const avisar = useAviso();
  const [elegido, setElegido] = useState<string>('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [confirmacion, setConfirmacion] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const restaurar = async () => {
    if (!elegido && !archivo) return;
    setOcupado(true);
    try {
      const cuerpo: Record<string, string> = { confirmacion };
      if (archivo) {
        const datos = await new Promise<string>((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = mal; r.readAsDataURL(archivo); });
        cuerpo.archivo = datos;
      } else cuerpo.nombre = elegido;
      const r = await api<{ seguridad: string }>('/respaldo/restaurar', { body: cuerpo, empresa: null });
      alert(`Listo: la información regresó al respaldo elegido.\n\nPor si acaso, el estado anterior quedó guardado como "${r.seguridad}".`);
      location.reload();
    } catch (e) { avisar((e as Error).message, 'error'); }
    finally { setOcupado(false); }
  };
  return <Tarjeta titulo={<span className="flex items-center gap-2"><DatabaseBackup className="size-5" />Respaldos</span>}>
    <p className="mb-3 text-sm text-neutral-600">Un respaldo es una copia completa de toda la información de NEXUZ (clientes, cotizaciones, usuarios y empresas). Descárgalo y guárdalo en un lugar seguro: contiene datos personales.</p>
    <a href="/api/respaldo/descargar" download><Boton variante="primario" icono={<Download className="size-4" />}>Descargar respaldo ahora</Boton></a>

    <h3 className="mt-6 mb-2 text-sm font-semibold">Regresar a un respaldo</h3>
    <p className="mb-3 text-sm text-neutral-600">Todo vuelve a como estaba en ese momento. Antes de hacerlo, NEXUZ guarda una copia del estado actual por si necesitas volver.</p>
    {lista.datos && lista.datos.length > 0 && <ul className="mb-3 space-y-1 text-sm">{lista.datos.map(r => <li key={r.nombre} className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2"><input type="radio" name="respaldo" checked={elegido === r.nombre} onChange={() => { setElegido(r.nombre); setArchivo(null); }} />{motivo(r.nombre)} · {fechaCorta(r.creado)} {new Date(r.creado).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</label>
      <a className="text-xs text-acento-texto hover:underline" href={`/api/respaldo/automatico/${encodeURIComponent(r.nombre)}`} download>Descargar</a>
    </li>)}</ul>}
    <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
      <span>O sube un respaldo que hayas descargado:</span>
      <label className="nx-control inline-flex min-h-10 cursor-pointer items-center rounded-full border border-neutral-300 bg-superficie px-4 font-medium hover:bg-neutral-50">
        Elegir archivo .db
        <input type="file" accept=".db" className="sr-only" onChange={e => { setArchivo(e.target.files?.[0] ?? null); setElegido(''); e.target.value = ''; }} />
      </label>
      {archivo && <b>{archivo.name}</b>}
    </div>
    {(elegido || archivo) && <div className="space-y-3 rounded-2xl bg-red-50 p-3">
      <Campo etiqueta='Escribe RESTAURAR para confirmar'><input className={claseInput} value={confirmacion} onChange={e => setConfirmacion(e.target.value)} /></Campo>
      <Boton variante="peligro" icono={<RotateCcw className="size-4" />} cargando={ocupado} disabled={confirmacion !== 'RESTAURAR'} onClick={restaurar}>Regresar a este respaldo</Boton>
    </div>}
  </Tarjeta>;
}
