import clsx from 'clsx';
import { GENDERS } from '../lib/work';
import type { Gender } from '../lib/types';

export function GenderPick({ value, onChange, label, disabled }: { value?: Gender | null; onChange: (g: Gender) => void; label: string; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {GENDERS.map(([id, name]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} disabled={disabled} onClick={() => onChange(id)} className={clsx('chip min-h-11 !px-5', value === id && 'chip-on')}>
          {name}
        </button>
      ))}
    </div>
  );
}
