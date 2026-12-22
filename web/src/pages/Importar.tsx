import { useState } from 'react';
import { ArrowLeft, Download, FileSpreadsheet, Undo2 } from 'lucide-react';
import { api } from '../api.ts';
import { Link, useEmpresa } from '../empresa.tsx';
import { useYo } from '../main.tsx';
import { leerHojaCalculo, type Hoja } from '../lib/hojaCalculo.ts';
import { Boton, Cargando, ErrorCarga, Tarjeta, TituloPagina, claseEnlace, claseInput, cx, fechaCorta, useAviso, useCarga } from '../components/ui.tsx';

interface Miembro { fila: number; nombre: string; clave: string; telefono: string; correo: string; rfc: string; condiciones: string; vendedor: string; inactivo: boolean }
interface Grupo { llave: string; principal: number; juntar: number[]; sugerencia: { principal: number; juntar: number[] }; miembros: Miembro[] }
interface ClientePrevia {
  filas: number[]; nombre: string; clave: string; telefono: string; correo: string; rfc: string; condiciones: string; vendedor: string;
  revisar: string[]; notasTexto: string; estado: 'nuevo' | 'existe'; existente: { id: number; nombre: string } | null; completar: { campo: string; valor: string }[];
}
interface Previa {
  columnas: { encabezado: string; destino: string; etiqueta: string; llenos: number }[];
  conteos: { filas: number; vacias: number; errores: number; juntados: number; nuevos: number; existentes: number; completables: number; porRevisar: number };
  grupos: Grupo[]; errores: { fila: number; motivo: string }[]; clientes: ClientePrevia[];
}
interface Resultado { id: number; nuevos: number; completados: number; juntados: number; porRevisar: number; errores: number; respaldo: string }
interface Importacion { id: number; archivo: string; nuevos: number; completados: number; creado: string; deshecha: string | null; usuario: string | null; respaldo: string }
type Decisiones = Record<string, { principal: number; juntar: number[] }>;
const CAMPO: Record<string, string> = { telefono: 'WhatsApp', correo: 'Correo', rfc: 'RFC', razonSocial: 'Razón social', clave: 'Clave', condiciones: 'Condiciones', vendedor: 'Vendedor', empresaEvento: 'Empresa o evento', notas: 'Notas' };

export function ImportarClientes() {
  const yo = useYo();
  const { empresa } = useEmpresa();
  const avisar = useAviso();
  const [hoja, setHoja] = useState<(Hoja & { archivo: string }) | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [decisiones, setDecisiones] = useState<Decisiones>({});
  const [completar, setCompletar] = useState(false);
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const historial = useCarga<Importacion[]>(yo.rol === 'dueno' ? '/importar' : null);
  if (yo.rol !== 'dueno') return <ErrorCarga texto="Solo el dueño puede importar clientes." />;

  const cuerpo = (h = hoja!, d = decisiones, c = completar) => ({ archivo: h.archivo, encabezados: h.encabezados, filas: h.filas, decisiones: d, completarExistentes: c });
  const calcular = async (h: Hoja & { archivo: string }, d: Decisiones) => {
    setOcupado('previa'); setError('');
    try { setPrevia(await api<Previa>('/importar/vista-previa', { body: cuerpo(h, d) })); }
    catch (e) { setError((e as Error).message); setPrevia(null); }
    finally { setOcupado(''); }
  };
  const elegir = async (archivo: File | undefined) => {
    if (!archivo) return;
    setResultado(null); setPrevia(null); setDecisiones({}); setCompletar(false); setError(''); setOcupado('leer');
    try {
      const h = { ...(await leerHojaCalculo(archivo)), archivo: archivo.name };
      setHoja(h);
      await calcular(h, {});
    } catch (e) { setError((e as Error).message); setHoja(null); }
    finally { setOcupado(''); }
  };
  const decidir = (g: Grupo, cambio: { principal?: number; alternar?: number }) => {
    const actual = decisiones[g.llave] ?? { principal: g.principal, juntar: g.juntar };
    let { principal, juntar } = actual;
    if (cambio.principal !== undefined && cambio.principal !== principal) {
      // El que quedaba pasa a juntarse con el nuevo principal
      juntar = [...juntar.filter(f => f !== cambio.principal), principal];
      principal = cambio.principal;
    }
    if (cambio.alternar !== undefined) juntar = juntar.includes(cambio.alternar) ? juntar.filter(f => f !== cambio.alternar) : [...juntar, cambio.alternar];
    const d = { ...decisiones, [g.llave]: { principal, juntar } };
    setDecisiones(d);
    void calcular(hoja!, d);
  };
  const importar = async () => {
    if (!previa) return;
    const texto = `Se van a agregar ${previa.conteos.nuevos} clientes nuevos a ${empresa.nombre}` + (completar && previa.conteos.completables ? ` y se completarán campos vacíos de ${previa.conteos.completables} que ya estaban` : '') + '.\n\nAntes de guardar, NEXUZ hace un respaldo automático. ¿Continuar?';
    if (!confirm(texto)) return;
    setOcupado('importar');
    try {
      const r = await api<Resultado>('/importar', { body: cuerpo(hoja!, decisiones, completar) });
      setResultado(r); setPrevia(null); setHoja(null); historial.recargar();
    } catch (e) { avisar((e as Error).message, 'error'); }
    finally { setOcupado(''); }
  };
  const deshacer = async (id: number) => {
    if (!confirm('Se quitarán los clientes que agregó esta importación (los que ya tengan cotizaciones se conservan) y se vaciarán los campos que completó. ¿Deshacer?')) return;
    try {
      const r = await api<{ borrados: number; conservados: number; revertidos: number }>(`/importar/${id}/deshacer`, { body: {} });
      avisar(`Listo: se quitaron ${r.borrados} clientes${r.conservados ? `; ${r.conservados} se conservaron porque ya tienen cotizaciones` : ''}.`);
      setResultado(null); historial.recargar();
    } catch (e) { avisar((e as Error).message, 'error'); }
  };

  return <div className="min-w-0 space-y-5 [overflow-wrap:anywhere]">
    <Link className="flex w-fit items-center gap-1 text-sm text-neutral-600 hover:text-neutral-900" to="/clientes"><ArrowLeft className="size-4" /> Clientes</Link>
    <TituloPagina sub={`Sube un Excel (.xlsx) o CSV con clientes de ${empresa.nombre}. Primero verás una prueba: no se guarda nada hasta que lo confirmes.`}>Importar clientes</TituloPagina>

    <Tarjeta titulo="1. Respaldo y archivo">
      <p className="mb-3 text-sm text-neutral-600">Te recomendamos descargar un respaldo antes de importar. NEXUZ también guarda uno automático justo antes de guardar.</p>
      <div className="flex flex-wrap gap-2">
        <a href="/api/respaldo/descargar" download><Boton icono={<Download className="size-4" />}>Descargar respaldo</Boton></a>
        <label className={cx('nx-control inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-acento bg-acento px-4 text-sm font-semibold text-white hover:bg-acento-oscuro', ocupado && 'pointer-events-none opacity-50')}>
          <FileSpreadsheet className="size-4" />{hoja ? 'Elegir otro archivo' : 'Elegir archivo'}
          <input type="file" className="sr-only" accept=".xlsx,.csv,.txt" onChange={e => { void elegir(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      <p className="mt-3 text-xs text-neutral-500">El archivo se lee en tu navegador; a NEXUZ solo llegan los datos de las filas. No se guarda una copia del archivo.</p>
      {hoja && <p className="mt-2 text-sm">Archivo: <b>{hoja.archivo}</b> · hoja "{hoja.hoja}" · {hoja.filas.length} filas</p>}
    </Tarjeta>

    {ocupado === 'leer' && <Cargando texto="Leyendo el archivo…" />}
    {error && <ErrorCarga texto={error} />}
    {resultado && <Tarjeta titulo="Importación terminada">
      <ul className="space-y-1 text-sm">
        <li><b>{resultado.nuevos}</b> clientes nuevos agregados</li>
        {resultado.juntados > 0 && <li><b>{resultado.juntados}</b> registros duplicados se juntaron (sus datos quedaron en las notas)</li>}
        {resultado.completados > 0 && <li><b>{resultado.completados}</b> clientes que ya estaban se completaron</li>}
        {resultado.porRevisar > 0 && <li><b>{resultado.porRevisar}</b> quedaron marcados "Por revisar"</li>}
        {resultado.errores > 0 && <li><b>{resultado.errores}</b> filas no se importaron por no traer nombre</li>}
        <li className="text-neutral-500">Respaldo automático: {resultado.respaldo}</li>
      </ul>
      <div className="mt-4 flex flex-wrap gap-2"><Link to="/clientes"><Boton variante="primario">Ver clientes</Boton></Link>{resultado.porRevisar > 0 && <Link to="/clientes?revisar=si"><Boton>Ver los que hay que revisar</Boton></Link>}<Boton variante="peligro" icono={<Undo2 className="size-4" />} onClick={() => deshacer(resultado.id)}>Deshacer esta importación</Boton></div>
    </Tarjeta>}

    {previa && hoja && <>
      <Tarjeta titulo="2. Prueba sin guardar">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {([['Filas con datos', previa.conteos.filas], ['Nuevos', previa.conteos.nuevos], ['Ya estaban', previa.conteos.existentes], ['Se juntan', previa.conteos.juntados], ['Por revisar', previa.conteos.porRevisar], ['Con error', previa.conteos.errores]] as const)
            .map(([t, n]) => <div key={t} className="rounded-2xl bg-neutral-100 p-3"><div className="text-xs text-neutral-500">{t}</div><div className="font-display text-2xl font-bold tabular-nums">{n}</div></div>)}
        </div>
        {ocupado === 'previa' && <p className="mt-3 text-sm text-neutral-500">Recalculando…</p>}
        <details className="mt-4"><summary className={cx(claseEnlace, 'cursor-pointer')}>Ver a dónde va cada columna</summary>
          <table className="mt-2 w-full text-left text-sm"><thead><tr className="text-neutral-500"><th className="py-1 font-medium">Columna del archivo</th><th className="font-medium">Va a</th><th className="text-right font-medium">Con datos</th></tr></thead>
            <tbody>{previa.columnas.map((c, i) => <tr key={i} className="border-t border-neutral-100"><td className="py-1">{c.encabezado || `Columna ${i + 1}`}</td><td>{c.llenos ? c.etiqueta : <span className="text-neutral-400">Vacía</span>}</td><td className="text-right tabular-nums">{c.llenos}</td></tr>)}</tbody></table>
          <p className="mt-2 text-xs text-neutral-500">Nada se tira: lo que no tiene un campo propio se guarda en las notas internas del cliente, igual que los problemas encontrados.</p>
        </details>
      </Tarjeta>

      {previa.grupos.length > 0 && <Tarjeta titulo={`Duplicados en el archivo (${previa.grupos.length} grupos)`}>
        <p className="mb-3 text-sm text-neutral-600">Mismo RFC o mismo nombre. Elige cuál queda y cuáles se juntan con él. Los datos del que se junta pasan completos a las notas.</p>
        <ol className="space-y-3">{previa.grupos.map((g, n) => <li key={g.llave} className="rounded-2xl border border-neutral-200 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><b className="text-sm">Grupo {n + 1}</b>{(g.principal !== g.sugerencia.principal || [...g.juntar].sort().join() !== [...g.sugerencia.juntar].sort().join()) && <button className={cx(claseEnlace, 'text-sm')} onClick={() => { const d = { ...decisiones }; delete d[g.llave]; setDecisiones(d); void calcular(hoja, d); }}>Volver a la sugerencia</button>}</div>
          <ul className="space-y-2">{g.miembros.map(m => {
            // Se muestra al instante lo elegido, aunque la prueba se esté recalculando.
            const d = decisiones[g.llave] ?? g;
            const queda = d.principal === m.fila, junta = d.juntar.includes(m.fila);
            return <li key={m.fila} className={cx('rounded-xl p-2 text-sm', queda ? 'bg-acento-claro' : 'bg-neutral-50')}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <label className="flex items-center gap-1.5"><input type="radio" name={'g' + g.llave} checked={queda} onChange={() => decidir(g, { principal: m.fila })} /> Queda este</label>
                {!queda && <label className="flex items-center gap-1.5"><input type="checkbox" checked={junta} onChange={() => decidir(g, { alternar: m.fila })} /> Juntar con el que queda</label>}
                {!queda && !junta && <span className="text-xs text-neutral-500">Se importa por separado</span>}
              </div>
              <p className="mt-1"><b>{m.nombre}</b> <span className="text-neutral-500">· fila {m.fila}{m.inactivo ? ' · inactivo en el sistema anterior' : ''}</span></p>
              <p className="text-neutral-600">{[m.clave && 'Clave ' + m.clave, m.rfc, m.telefono, m.correo, m.condiciones, m.vendedor && 'Vendedor ' + m.vendedor].filter(Boolean).join(' · ') || 'Sin más datos'}</p>
            </li>;
          })}</ul>
        </li>)}</ol>
      </Tarjeta>}

      {previa.conteos.existentes > 0 && <Tarjeta titulo={`Ya estaban en NEXUZ (${previa.conteos.existentes})`}>
        <p className="mb-3 text-sm text-neutral-600">Estos clientes no se borran ni se cambian. Solo si lo marcas, se llenan los campos que tienen vacíos.</p>
        {previa.conteos.completables > 0 && <label className="mb-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm"><input type="checkbox" className="mt-1" checked={completar} onChange={e => setCompletar(e.target.checked)} /> <span>Sí, completar los campos vacíos de <b>{previa.conteos.completables}</b> clientes. Lo que ya tienen escrito no se toca.</span></label>}
        <ul className="max-h-80 divide-y divide-neutral-100 overflow-auto text-sm">{previa.clientes.filter(c => c.estado === 'existe').map(c => <li key={c.filas.join()} className="py-2">
          <Link className={claseEnlace} to={`/clientes/${c.existente!.id}`}>{c.existente!.nombre}</Link> <span className="text-neutral-500">· fila {c.filas.join(', ')}</span>
          {c.completar.length ? <p className="text-neutral-600">Se puede completar: {c.completar.map(x => x.campo === 'notas' ? 'Notas' : `${CAMPO[x.campo] ?? x.campo} (${x.valor})`).join(', ')}</p> : <p className="text-neutral-500">No le falta nada que traiga el archivo.</p>}
        </li>)}</ul>
      </Tarjeta>}

      {previa.conteos.porRevisar > 0 && <Tarjeta titulo={`Por revisar (${previa.conteos.porRevisar})`}>
        <p className="mb-3 text-sm text-neutral-600">Se importan igual, marcados "Por revisar", con el detalle en sus notas.</p>
        <ListaClientes clientes={previa.clientes.filter(c => c.estado === 'nuevo' && c.revisar.length)} />
      </Tarjeta>}

      {previa.errores.length > 0 && <Tarjeta titulo={`Filas que no se pueden importar (${previa.errores.length})`}>
        <ul className="text-sm">{previa.errores.map(e => <li key={e.fila}>Fila {e.fila}: {e.motivo}</li>)}</ul>
      </Tarjeta>}

      <Tarjeta titulo="3. Importar">
        <details className="mb-4"><summary className={cx(claseEnlace, 'cursor-pointer')}>Ver los {previa.conteos.nuevos} clientes nuevos y sus notas</summary><div className="mt-2"><ListaClientes clientes={previa.clientes.filter(c => c.estado === 'nuevo')} /></div></details>
        <Boton variante="primario" grande cargando={ocupado === 'importar'} disabled={!!ocupado || (!previa.conteos.nuevos && !(completar && previa.conteos.completables))} onClick={importar}>
          {previa.conteos.nuevos ? `Importar ${previa.conteos.nuevos} clientes nuevos` : 'Completar clientes'}{completar && previa.conteos.completables ? ` y completar ${previa.conteos.completables}` : ''}
        </Boton>
        <p className="mt-2 text-xs text-neutral-500">Puedes subir el mismo archivo otra vez sin duplicar: los clientes que ya estén se reconocen por clave, RFC y nombre.</p>
      </Tarjeta>
    </>}

    {!!historial.datos?.length && <Tarjeta titulo="Importaciones anteriores">
      <ul className="divide-y divide-neutral-100 text-sm">{historial.datos.map(i => <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <span>{fechaCorta(i.creado)} · <b>{i.archivo}</b> · {i.nuevos} nuevos{i.completados ? ` · ${i.completados} completados` : ''}{i.usuario ? ` · ${i.usuario}` : ''}{i.deshecha && <span className="ml-2 rounded-full bg-neutral-200 px-2 py-0.5 text-xs">Deshecha</span>}</span>
        {!i.deshecha && <Boton variante="peligro" icono={<Undo2 className="size-4" />} onClick={() => deshacer(i.id)}>Deshacer</Boton>}
      </li>)}</ul>
    </Tarjeta>}
  </div>;
}

function ListaClientes({ clientes }: { clientes: ClientePrevia[] }) {
  const [q, setQ] = useState('');
  const [abierto, setAbierto] = useState<string | null>(null);
  const lista = clientes.filter(c => !q || (c.nombre + ' ' + c.clave + ' ' + c.telefono + ' ' + c.correo).toLowerCase().includes(q.toLowerCase()));
  return <div>
    {clientes.length > 8 && <input className={cx(claseInput, 'mb-2')} placeholder="Buscar en la lista" value={q} onChange={e => setQ(e.target.value)} />}
    <ul className="max-h-96 divide-y divide-neutral-100 overflow-auto text-sm">{lista.slice(0, 300).map(c => {
      const k = c.filas.join();
      return <li key={k} className="py-2">
        <button className="text-left" onClick={() => setAbierto(abierto === k ? null : k)}><b>{c.nombre}</b> <span className="text-neutral-500">· fila {c.filas.join(', ')}{c.telefono ? ' · ' + c.telefono : ''}{c.correo ? ' · ' + c.correo : ''}</span></button>
        {c.revisar.length > 0 && <p className="text-amber-700">{c.revisar.join(' · ')}</p>}
        {abierto === k && <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-neutral-50 p-3 font-sans text-xs">{c.notasTexto}</pre>}
      </li>;
    })}</ul>
    {lista.length > 300 && <p className="mt-2 text-xs text-neutral-500">Se muestran 300 de {lista.length}. Usa la búsqueda para encontrar uno.</p>}
  </div>;
}
