import { useState } from 'react';
import { api } from '../api.ts';
import { useEmpresa, type Empresa } from '../empresa.tsx';
import { useYo } from '../main.tsx';
import { Boton, Campo, ErrorCarga, Tarjeta, TituloPagina, claseInput, useAviso } from '../components/ui.tsx';
import { VistaHoja } from './DetalleCotizacion.tsx';
import { Respaldos } from '../components/Respaldos.tsx';

const CAMPOS = {
  razon_social: 'Razón social bancaria', etiqueta_atiende: 'Etiqueta de quien atiende', entrega_defecto: 'Entrega por defecto',
  nombre: 'Nombre', color: 'Color de marca', tel: 'Teléfono', mail: 'Correo', web: 'Sitio web', dir: 'Dirección',
  fb: 'Facebook', ig: 'Instagram', tt: 'TikTok', titular: 'Titular', banco: 'Banco', cuenta: 'Cuenta', clabe: 'CLABE',
  tarjeta: 'Tarjeta', metodos: 'Métodos de pago', vigencia_dias: 'Vigencia en días', siguiente_folio: 'Siguiente folio',
} as const;
export function Empresas() {
  const { empresas, recargar } = useEmpresa();
  const yo = useYo();
  const [clave, setClave] = useState(empresas[0]!.clave);
  if (yo.rol !== 'dueno') return <ErrorCarga texto="Solo el dueño puede editar empresas." />;
  return <div className="space-y-5">
    <TituloPagina sub="Datos de contacto y pago que aparecen en las hojas nuevas.">Empresas</TituloPagina>
    <div className="flex flex-wrap gap-2">{empresas.map(e => <Boton key={e.clave} variante={clave === e.clave ? 'primario' : 'secundario'} onClick={() => setClave(e.clave)}>{e.nombre}</Boton>)}</div>
    <EditarEmpresa key={clave} empresa={empresas.find(e => e.clave === clave)!} recargar={recargar} />
    <Respaldos />
  </div>;
}
function EditarEmpresa({ empresa, recargar }: { empresa: Empresa; recargar: () => Promise<void> }) {
  const [datos, setDatos] = useState(empresa);
  const [ocupado, setOcupado] = useState(false);
  const [version, setVersion] = useState(0);
  const avisar = useAviso();
  const guardar = async () => {
    setOcupado(true);
    try {
      const body = Object.fromEntries(Object.keys(CAMPOS).map(k => [k, datos[k as keyof typeof CAMPOS]]));
      await api(`/empresas/${empresa.clave}`, { metodo: 'PUT', body: { ...body, terminos: datos.terminos, plantilla_hoja: datos.plantilla_hoja, logo: datos.logo } });
      await recargar(); setVersion(v => v + 1); avisar('Datos guardados. La vista previa está actualizada.');
    } catch (e) { avisar((e as Error).message, 'error'); }
    finally { setOcupado(false); }
  };
  return <div className="grid gap-5 xl:grid-cols-2">
    <Tarjeta titulo={empresa.nombre}>
      <div className="grid gap-4 sm:grid-cols-2">
        {Object.entries(CAMPOS).map(([k, etiqueta]) => {
          const clave = k as keyof typeof CAMPOS;
          const numero = clave === 'vigencia_dias' || clave === 'siguiente_folio';
          const folio = clave === 'siguiente_folio';
          return <Campo key={clave} etiqueta={etiqueta} ayuda={folio ? `La próxima cotización nueva será ${empresa.prefijo_folio ? `${empresa.prefijo_folio}-${String(datos.siguiente_folio).padStart(4, '0')}` : datos.siguiente_folio}. Solo puede subir, nunca bajar.` : undefined}>
            <input className={claseInput} type={clave === 'color' ? 'color' : numero ? 'number' : 'text'}
            value={datos[clave]} min={folio ? empresa.siguiente_folio : 1} max={folio ? undefined : 365} onChange={e => setDatos({ ...datos, [clave]: numero ? Number(e.target.value) : e.target.value })} /></Campo>;
        })}
        <Campo etiqueta="Plantilla de hoja"><select className={claseInput} value={datos.plantilla_hoja} onChange={e => setDatos({ ...datos, plantilla_hoja: e.target.value as Empresa['plantilla_hoja'] })}>
          <option value="silkka">SILKKA</option><option value="pre">Uniformes PRE</option><option value="generica">Genérica</option>
        </select></Campo>
        <Campo etiqueta="Términos" ayuda="Una línea por viñeta; inicia con - para una subviñeta. {vig} y {ant} toman la vigencia y el anticipo.">
          <textarea className={claseInput} rows={12} value={datos.terminos} onChange={e => setDatos({ ...datos, terminos: e.target.value })} />
        </Campo>
        <Campo etiqueta="Logo PNG o JPG" ayuda="Máximo 1 MB. Se conserva en la carpeta de datos.">
          <input type="file" accept="image/png,image/jpeg" onChange={async e => {
            const archivo = e.target.files?.[0];
            if (!archivo) return;
            if (archivo.size > 1024 * 1024 || !['image/png', 'image/jpeg'].includes(archivo.type)) return avisar('Elige una imagen PNG o JPG de máximo 1 MB.', 'error');
            const lector = new FileReader();
            lector.onload = () => setDatos(d => ({ ...d, logo: String(lector.result) }));
            lector.onerror = () => avisar('No pudimos leer la imagen.', 'error');
            lector.readAsDataURL(archivo);
          }} />
        </Campo>
        <Boton onClick={() => setDatos({ ...datos, logo: '' })}>Usar nombre sin logo</Boton>
      </div>
      <Boton variante="primario" className="mt-4" cargando={ocupado} onClick={guardar}>Guardar y actualizar vista previa</Boton>
      <p className="mt-3 text-sm text-neutral-500">Las versiones ya guardadas conservan sus datos originales.</p>
    </Tarjeta>
    <div><p className="mb-2 text-sm">Vista previa de los datos guardados</p><VistaHoja src={`/api/empresas/${empresa.clave}/hoja?v=${version}`} /></div>
  </div>;
}
