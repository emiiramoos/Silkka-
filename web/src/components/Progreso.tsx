import { Check, X } from 'lucide-react';
import type { Estado } from '../../../src/shared/tipos.ts';
import { cx } from './ui.tsx';

const PASOS: { estado: Estado; nombre: string }[] = [
  { estado: 'borrador', nombre: 'Por revisar' },
  { estado: 'aprobada', nombre: 'Aprobada' },
  { estado: 'enviada', nombre: 'Enviada' },
  { estado: 'ganada', nombre: 'Ganada' },
];

/** Barra de pasos: muestra en qué punto va la cotización, sin tener que leer nada. */
export function Progreso({ estado }: { estado: Estado }) {
  const cerradaSinVenta = estado === 'perdida' || estado === 'rechazada';
  const actual = cerradaSinVenta ? (estado === 'rechazada' ? 0 : 3) : PASOS.findIndex((p) => p.estado === estado);
  return (
    <ol className="flex items-center" aria-label="Avance de la cotización">
      {PASOS.map((p, i) => {
        const hecho = i < actual || (i === actual && estado === 'ganada');
        const aqui = i === actual && estado !== 'ganada';
        const falla = cerradaSinVenta && i === actual;
        const nombre = falla ? (estado === 'rechazada' ? 'Rechazada' : 'Sin venta') : p.nombre;
        return (
          <li key={p.estado} className={cx('flex items-center', i < PASOS.length - 1 && 'flex-1')} aria-current={aqui ? 'step' : undefined}>
            <div className="flex flex-col items-center gap-1.5">
              <span
                className={cx(
                  'grid size-8 place-items-center rounded-full text-sm font-bold transition-colors',
                  falla && 'bg-red-500 text-white',
                  !falla && hecho && (estado === 'ganada' && i === actual ? 'bg-emerald-700 text-white' : 'bg-tinta text-white'),
                  !falla && aqui && 'bg-acento text-tinta ring-4 ring-acento/25',
                  !falla && !hecho && !aqui && 'bg-neutral-200 text-neutral-500',
                )}
              >
                {falla ? <X className="size-4" /> : hecho ? <Check className="size-4" /> : i + 1}
              </span>
              <span className={cx('text-xs whitespace-nowrap', aqui || falla ? 'font-semibold text-neutral-900' : 'text-neutral-600')}>{nombre}</span>
            </div>
            {i < PASOS.length - 1 && (
              <span className={cx('mx-1 mb-5 h-0.5 flex-1 rounded sm:mx-2', i < actual ? 'bg-tinta' : 'bg-neutral-200')} />
            )}
          </li>
        );
      })}
    </ol>
  );
}
