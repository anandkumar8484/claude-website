import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import clsx from 'clsx';
import { Loader2, Star, X, Medal, Award, Crown, Gem } from 'lucide-react';
import { avatarColor, initials, type Tone } from '../lib/format';
import type { TierId } from '../lib/types';

type Variant = 'primary' | 'haldi' | 'outline' | 'ghost' | 'danger' | 'success';
type Size = 'sm' | 'md' | 'lg';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-neel-600 text-white hover:bg-neel-700 active:bg-neel-800 disabled:bg-neel-300',
  haldi: 'bg-haldi-400 text-ink hover:bg-haldi-300 active:bg-haldi-500 disabled:opacity-50',
  outline: 'border border-line bg-white text-ink hover:border-neel-300 hover:bg-neel-50 disabled:opacity-50',
  ghost: 'text-slate-700 hover:bg-slate-100 disabled:opacity-50',
  danger: 'bg-sindoor-500 text-white hover:bg-sindoor-600 disabled:opacity-50',
  success: 'bg-mehendi-500 text-white hover:bg-mehendi-600 disabled:opacity-50',
};
const SIZES: Record<Size, string> = {
  sm: 'h-8 px-3 text-sm gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-[15px] gap-2 rounded-xl',
  lg: 'h-12 px-5 text-base gap-2 rounded-xl',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={clsx('inline-flex select-none items-center justify-center font-semibold transition disabled:cursor-not-allowed', VARIANTS[variant], SIZES[size], className)}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

const TONES: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700',
  neel: 'bg-neel-50 text-neel-700',
  green: 'bg-mehendi-50 text-mehendi-600',
  red: 'bg-sindoor-50 text-sindoor-600',
  amber: 'bg-haldi-50 text-haldi-600',
};

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={clsx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold', TONES[tone], className)}>{children}</span>;
}

export function Stars({ value, size = 14, className }: { value: number; size?: number; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-0.5', className)} aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - (i - 1)));
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
            <Star className="absolute inset-0 text-slate-300" style={{ width: size, height: size }} aria-hidden />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star className="fill-haldi-400 text-haldi-400" style={{ width: size, height: size }} aria-hidden />
            </span>
          </span>
        );
      })}
    </span>
  );
}

export function StarInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={`${i} star${i > 1 ? 's' : ''}`} onClick={() => onChange(i)} className="rounded-md p-1 transition hover:scale-110">
          <Star className={clsx('h-8 w-8', i <= value ? 'fill-haldi-400 text-haldi-400' : 'text-slate-300')} aria-hidden />
        </button>
      ))}
    </div>
  );
}

export function RatingInline({ rating, className }: { rating?: { avg: number; count: number }; className?: string }) {
  if (!rating?.count) return <span className={clsx('text-xs text-slate-500', className)}>New</span>;
  return (
    <span className={clsx('inline-flex items-center gap-1 text-sm font-semibold', className)}>
      <Star className="h-3.5 w-3.5 fill-haldi-400 text-haldi-400" aria-hidden />
      {rating.avg.toFixed(1)}
      <span className="font-normal text-slate-500">({rating.count})</span>
    </span>
  );
}

export function Avatar({ name, size = 40, className, ring }: { name: string; size?: number; className?: string; ring?: boolean }) {
  return (
    <span
      className={clsx('inline-grid shrink-0 place-items-center rounded-full font-semibold text-white', ring && 'ring-2 ring-white', className)}
      style={{ width: size, height: size, background: avatarColor(name), fontSize: size * 0.36 }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('h-5 w-5 animate-spin text-neel-500', className)} aria-label="Loading" />;
}

export function PageLoader() {
  return (
    <div className="grid min-h-[40vh] place-items-center">
      <Spinner className="h-7 w-7" />
    </div>
  );
}

export function Empty({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center sheet rounded-2xl border border-dashed border-line bg-white/60 px-6 py-10 text-center">
      {icon && <div className="mb-3 text-neel-400">{icon}</div>}
      <h3 className="text-lg font-semibold">{title}</h3>
      {body && <p className="mt-1 max-w-sm text-sm text-slate-600">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** The title and the footer stay put. Only the middle scrolls, with a soft fade when there is more below. */
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const body = useRef<HTMLDivElement>(null);
  const [below, setBelow] = useState(false);
  const look = () => body.current && setBelow(body.current.scrollHeight - body.current.scrollTop - body.current.clientHeight > 4);
  useEffect(() => {
    if (!open || !body.current) return;
    const seen = new ResizeObserver(look);
    seen.observe(body.current);
    seen.observe(body.current.firstElementChild!);
    return () => seen.disconnect();
  }, [open]);
  // the page behind stays still and hides its own scroll bar; the padding stops it jumping sideways
  useEffect(() => {
    if (!open) return;
    const page = document.documentElement;
    const { overflow, paddingRight } = page.style;
    const bar = window.innerWidth - page.clientWidth;
    page.style.overflow = 'hidden';
    if (bar > 0) page.style.paddingRight = `${bar}px`;
    return () => {
      page.style.overflow = overflow;
      page.style.paddingRight = paddingRight;
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const fn = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1200] !m-0 flex items-end justify-center bg-ink/50 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={clsx('flex max-h-[92vh] w-full animate-pop flex-col overflow-hidden rounded-t-3xl bg-white shadow-lift sm:rounded-3xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}
      >
        {title && (
          <div className="flex shrink-0 items-start justify-between gap-4 px-5 pb-3 pt-5">
            <h2 className="text-xl font-bold">{title}</h2>
            <button onClick={onClose} className="-m-1 rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
              <X className="h-5 w-5" />
            </button>
          </div>
        )}
        <div className="relative flex min-h-0 flex-col">
          <div ref={body} onScroll={look} className="scrollbar-none overflow-y-auto overscroll-contain">
            <div className={clsx('px-5', title ? 'pt-1' : 'pt-5', footer ? 'pb-1' : 'pb-5')}>{children}</div>
          </div>
          {below && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white to-transparent" aria-hidden />}
        </div>
        {footer && <div className="shrink-0 px-5 pb-5 pt-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx('relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50', checked ? 'bg-mehendi-500' : 'bg-slate-300')}
    >
      <span className={clsx('absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all', checked ? 'left-6' : 'left-1')} />
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <div className={clsx('inline-flex rounded-xl bg-slate-100 p-1', className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx('inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition', value === o.value ? 'bg-white text-ink shadow-sm' : 'text-slate-600 hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const TIER_STYLE: Record<TierId, { cls: string; Icon: typeof Medal }> = {
  Bronze: { cls: 'bg-[#F6E9DF] text-[#8A4B22]', Icon: Medal },
  Silver: { cls: 'bg-[#ECEEF3] text-[#4A5263]', Icon: Award },
  Gold: { cls: 'bg-haldi-100 text-haldi-600', Icon: Crown },
  Platinum: { cls: 'bg-neel-100 text-neel-700', Icon: Gem },
};

export function TierBadge({ tier, className }: { tier?: TierId; className?: string }) {
  if (!tier) return null;
  const { cls, Icon } = TIER_STYLE[tier];
  return (
    <span className={clsx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold', cls, className)}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {tier}
    </span>
  );
}

export function ReliabilityMeter({ value, compact }: { value: number; compact?: boolean }) {
  const color = value >= 85 ? 'bg-mehendi-500' : value >= 65 ? 'bg-haldi-400' : 'bg-sindoor-500';
  return (
    <div className={compact ? 'w-20' : 'w-full'}>
      {!compact && (
        <div className="mb-1 flex justify-between text-xs text-slate-500">
          <span>Reliability</span>
          <span className="num font-semibold text-ink">{value}/100</span>
        </div>
      )}
      <div className="h-2 overflow-hidden rounded-full bg-slate-200" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label="Reliability score">
        <div className={clsx('h-full rounded-full transition-all', color)} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

export function Logo({ light, className }: { light?: boolean; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-2', className)}>
      <svg viewBox="0 0 64 64" className="h-8 w-8" aria-hidden>
        <rect x="4" y="12" width="56" height="40" rx="8" fill={light ? '#fff' : '#2E2A7A'} />
        <rect x="40" y="12" width="20" height="40" rx="8" fill="#F2B705" />
        <rect x="40" y="12" width="6" height="40" fill="#F2B705" />
        <circle cx="40" cy="12" r="4" fill={light ? '#2E2A7A' : '#F3F4F8'} />
        <circle cx="40" cy="52" r="4" fill={light ? '#2E2A7A' : '#F3F4F8'} />
        <path d="M14 26h18M14 33h14M14 40h10" stroke={light ? '#2E2A7A' : '#fff'} strokeWidth="4" strokeLinecap="round" />
      </svg>
      <span className={clsx('font-display text-xl font-extrabold tracking-tight', light ? 'text-white' : 'text-ink')}>ShiftSathi</span>
    </span>
  );
}

/** Phone and tablet: keeps the page's one main action in reach, above the tab bar */
export function ActionBar({ children, top }: { children: ReactNode; top?: ReactNode }) {
  return (
    <>
      <div className={clsx('lg:hidden', top ? 'h-36' : 'h-20')} aria-hidden />
      <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-white px-4 py-3 md:bottom-0 md:left-[248px] lg:hidden">
        {top && <div className="mx-auto mb-3 max-w-[1200px]">{top}</div>}
        <div className="mx-auto flex max-w-[1200px] items-center gap-4">{children}</div>
      </div>
    </>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'red' | 'green' }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="text-sm text-slate-500">{label}</div>
      <div className={clsx('num mt-1 font-display text-2xl font-bold', tone === 'red' && 'text-sindoor-500', tone === 'green' && 'text-mehendi-500')}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-lg font-bold">{children}</h2>
      {action}
    </div>
  );
}
