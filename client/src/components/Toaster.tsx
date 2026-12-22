import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { X } from 'lucide-react';
import { useUI } from '../store/ui';

const BAR = { neutral: 'bg-slate-400', neel: 'bg-neel-500', green: 'bg-mehendi-500', red: 'bg-sindoor-500', amber: 'bg-haldi-400' };

export function Toaster() {
  const toasts = useUI((s) => s.toasts);
  const dismiss = useUI((s) => s.dismiss);
  const nav = useNavigate();
  // phones show the newest two, so the page under them stays usable
  return (
    <div className="pointer-events-none fixed inset-x-3 top-16 z-[1500] flex flex-col items-end gap-2 md:left-auto md:right-6 md:top-6 md:w-[360px]" aria-live="polite">
      {toasts.map((t, i) => (
        <div
          key={t.id}
          className={clsx('pointer-events-auto flex w-full animate-pop overflow-hidden rounded-2xl border border-line bg-white shadow-lift', t.link && 'cursor-pointer', i < toasts.length - 2 && 'max-md:hidden')}
          onClick={() => {
            if (t.link) {
              nav(t.link);
              dismiss(t.id);
            }
          }}
        >
          <span className={clsx('w-1.5 shrink-0', BAR[t.tone || 'neel'])} />
          <div className="min-w-0 flex-1 px-3.5 py-3">
            <div className="text-sm font-bold">{t.title}</div>
            {t.body && <div className="mt-0.5 line-clamp-2 text-sm text-slate-600">{t.body}</div>}
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              dismiss(t.id);
            }}
            className="self-start p-2.5 text-slate-400 hover:text-ink"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
