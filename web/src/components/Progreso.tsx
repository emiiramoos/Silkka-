import { Check, X } from 'lucide-react';
import type { Estado, Envio } from '../../../src/shared/tipos.ts';
import { cx } from './ui.tsx';

export function Progreso({ estado, envio, agente = false }: { estado: Estado; envio: Envio; agente?: boolean }) {
  const pasos = agente ? ['Visto bueno', 'Lista', 'Enviada', 'Pagada'] : ['Lista', 'Enviada', 'Pagada'];
  const ultimo = pasos.length - 1;
  const actual = estado === 'aprobada' || estado === 'no_aprobada' ? ultimo : envio === 'enviada' ? ultimo - 1 : envio === 'lista' ? ultimo - 2 : 0;
  return <ol className="flex items-center" aria-label="Avance de la cotización">
    {pasos.map((nombre, i) => {
      const falla = i === actual && (estado === 'error' || estado === 'no_aprobada');
      const hecho = i < actual || (i === actual && estado === 'aprobada');
      const aqui = i === actual && !hecho;
      return <li key={nombre} className={cx('flex min-w-0 items-center', i < ultimo && 'flex-1')} aria-current={i === actual ? 'step' : undefined}>
        <div className="flex flex-col items-center gap-1.5">
          <span className={cx('grid size-8 place-items-center rounded-full text-sm font-bold',
            falla ? estado === 'no_aprobada' ? 'bg-red-500 text-white' : 'bg-neutral-500 text-white' :
            hecho ? i === ultimo ? 'bg-emerald-700 text-white' : 'bg-tinta text-white' :
            aqui ? 'bg-acento text-tinta ring-4 ring-acento/25' : 'bg-neutral-200 text-neutral-500')}>
            {falla ? <X className="size-4" /> : hecho ? <Check className="size-4" /> : i + 1}
          </span>
          <span className={cx('text-xs whitespace-nowrap', i === actual ? 'font-semibold text-tinta' : 'text-neutral-600')}>{falla ? estado === 'error' ? 'Error' : 'No aprobada' : nombre}</span>
        </div>
        {i < ultimo && <span className={cx('mx-1 mb-5 h-0.5 flex-1 rounded sm:mx-2', i < actual ? 'bg-tinta' : 'bg-neutral-200')} />}
      </li>;
    })}
  </ol>;
}
