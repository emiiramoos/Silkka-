export class ErrorApi extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function api<T = any>(ruta: string, opciones: { metodo?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch('/api' + ruta, {
    method: opciones.metodo ?? (opciones.body ? 'POST' : 'GET'),
    headers: opciones.body ? { 'content-type': 'application/json' } : {},
    body: opciones.body ? JSON.stringify(opciones.body) : undefined,
    credentials: 'same-origin',
  });
  const datos = await r.json().catch(() => ({}));
  if (r.status === 401 && !ruta.startsWith('/entrar')) {
    window.dispatchEvent(new Event('sesion-terminada'));
  }
  if (!r.ok) throw new ErrorApi(datos.error ?? 'Algo salió mal', r.status);
  return datos as T;
}
