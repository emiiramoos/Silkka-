import { StrictMode, createContext, useContext, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/sora/600.css';
import '@fontsource/sora/700.css';
import '@fontsource/orbitron/500.css';
import '@fontsource/orbitron/600.css';
import './index.css';
import { ProveedorTema } from './components/Tema.tsx';
import { api } from './api.ts';
import { Cargando, ErrorCarga, ProveedorAvisos } from './components/ui.tsx';
import { Marco } from './components/Marco.tsx';
import { Entrar } from './pages/Entrar.tsx';
import { ImportarClientes } from './pages/Importar.tsx';
import { Inicio } from './pages/Inicio.tsx';
import { Cotizaciones } from './pages/Cotizaciones.tsx';
import { DetalleCotizacion } from './pages/DetalleCotizacion.tsx';
import { EditorCotizacion } from './pages/EditorCotizacion.tsx';
import { Clientes, DetalleCliente } from './pages/Clientes.tsx';
import { ProveedorEmpresa, RutaAnterior, useEmpresa } from './empresa.tsx';
import { Empresas } from './pages/Empresas.tsx';
import { Equipo } from './pages/Equipo.tsx';

export interface Yo {
  id: number;
  nombre: string;
  email: string;
  rol: 'dueno' | 'equipo';
}
const CtxYo = createContext<Yo | null>(null);
export const useYo = () => useContext(CtxYo)!;

function App() {
  const [yo, setYo] = useState<Yo | null | undefined>(undefined);
  const [necesitaConfigurar, setNecesitaConfigurar] = useState(false);
  const [sinDisco, setSinDisco] = useState(false);
  const [error, setError] = useState('');

  const cargar = async () => {
    setError('');
    try {
      const e = await api<{ necesitaConfigurar: boolean; sinDiscoPermanente?: boolean }>('/estado');
      setNecesitaConfigurar(e.necesitaConfigurar);
      setSinDisco(!!e.sinDiscoPermanente);
      if (e.necesitaConfigurar) return setYo(null);
      setYo(await api<Yo>('/yo').catch(() => null));
    } catch {
      setError('No pudimos conectar con el sistema. Revisa tu internet.');
    }
  };
  useEffect(() => {
    cargar();
    const fin = () => setYo(null);
    window.addEventListener('sesion-terminada', fin);
    return () => window.removeEventListener('sesion-terminada', fin);
  }, []);

  if (error)
    return (
      <div className="grid min-h-dvh place-items-center p-4">
        <ErrorCarga texto={error} reintentar={cargar} />
      </div>
    );
  if (yo === undefined) return <Cargando />;
  if (!yo) return <Entrar configurar={necesitaConfigurar} sinDisco={sinDisco} alEntrar={cargar} />;

  return (
    <CtxYo.Provider value={yo}>
      <ProveedorEmpresa>
        <Rutas />
      </ProveedorEmpresa>
    </CtxYo.Provider>
  );
}

function Rutas() {
  const { empresa } = useEmpresa();
  const ubicacion = useLocation();
  return (
    <Marco>
      <Routes key={empresa.clave}>
        <Route path="/" element={<RutaAnterior />} />
        <Route path="/:empresa/" element={<Inicio />} />
        <Route path="/:empresa/cotizaciones" element={<Cotizaciones />} />
        <Route path="/:empresa/cotizaciones/nueva" element={<EditorCotizacion key={ubicacion.pathname + ubicacion.search} />} />
        <Route path="/:empresa/cotizaciones/:id" element={<DetalleCotizacion />} />
        <Route path="/:empresa/cotizaciones/:id/editar" element={<EditorCotizacion key={ubicacion.pathname + ubicacion.search} />} />
        <Route path="/:empresa/clientes" element={<Clientes />} />
        <Route path="/:empresa/clientes/importar" element={<ImportarClientes />} />
        <Route path="/:empresa/clientes/:id" element={<DetalleCliente />} />
        <Route path="/cotizaciones/*" element={<RutaAnterior />} />
        <Route path="/clientes/*" element={<RutaAnterior />} />
        <Route path="/empresas" element={<Empresas />} />
        <Route path="/equipo" element={<Equipo />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </Marco>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProveedorTema><BrowserRouter>
      <ProveedorAvisos>
        <App />
      </ProveedorAvisos>
    </BrowserRouter></ProveedorTema>
  </StrictMode>,
);
