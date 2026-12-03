import type { Estado, Envio } from '../../../src/shared/tipos.ts';
import { ESTADO_INFO } from '../../../src/shared/tipos.ts';
import { cx } from './ui.tsx';
export function Progreso({ estado, envio }: { estado:Estado; envio:Envio }) {
  if (estado === 'error' || estado === 'no_aprobada') return <p>{ESTADO_INFO[estado].nombre}</p>;
  const paso = estado === 'aprobada' ? 3 : envio === 'enviada' ? 2 : envio === 'lista' ? 1 : 0;
  return <ol className="flex flex-wrap gap-4" aria-label="Avance de la cotización">{[envio === 'revision' ? 'Falta visto bueno' : 'Lista para enviar','Enviada','Aprobada / pagada'].map((texto,i) => <li key={texto} className={cx('rounded-full px-3 py-2 text-sm',i < paso ? 'bg-acento-claro font-semibold text-acento-texto' : 'bg-neutral-100 text-neutral-600')}>{i+1}. {texto}</li>)}</ol>;
}
