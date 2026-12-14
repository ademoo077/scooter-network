import React, { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
export { AuthImg, clearAuthorizedImageCache } from './AuthImg';
export type { AuthImgProps } from './AuthImg';

export function cx(...values: (string | false | null | undefined)[]): string {
  return values.filter(Boolean).join(' ');
}

type Tone = 'primary' | 'emerald' | 'amber' | 'ruby' | 'neutral';

const TONE_CLASSES: Record<Tone, string> = {
  primary: 'bg-primary/10 text-primary border-primary/20',
  emerald: 'bg-emerald/10 text-emerald border-emerald/20',
  amber: 'bg-amber/10 text-amber border-amber/20',
  ruby: 'bg-ruby/10 text-ruby border-ruby/20',
  neutral: 'bg-canvas-soft text-muted border-line',
};

export const Card = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(function Card({ className = '', ...props }, ref) {
  return <div ref={ref} className={cx('ui-card p-4', className)} {...props} />;
});

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  ...props
}: ButtonProps) {
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-gradient-to-br from-primary-solid to-primary-solid-bright text-white border-transparent shadow-sm hover:brightness-110',
    secondary: 'bg-surface text-ink border-line hover:bg-canvas-soft',
    ghost: 'bg-transparent text-muted border-transparent hover:bg-canvas-soft hover:text-ink',
    danger: 'bg-ruby text-white border-transparent hover:brightness-110',
  };
  return (
    <button
      type="button"
      className={cx(
        'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[var(--radius-control)] border px-3.5 text-xs font-semibold transition-[transform,background-color,box-shadow] duration-150 ease-[var(--ease-command)] active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
        variants[variant],
        size === 'sm' && 'min-h-9 px-2.5',
        className
      )}
      {...props}
    />
  );
}

export function Badge({
  tone = 'neutral',
  children,
  className = '',
}: {
  tone?: Tone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-[var(--radius-pill)] border px-2 py-0.5 text-[10px] font-bold leading-4',
        TONE_CLASSES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function Chip({
  children,
  onRemove,
  tone = 'primary',
}: {
  children: React.ReactNode;
  onRemove?: () => void;
  tone?: Tone;
}) {
  return (
    <span
      className={cx(
        'inline-flex min-h-7 items-center gap-1 rounded-[var(--radius-pill)] border px-2.5 text-[11px] font-semibold',
        TONE_CLASSES[tone]
      )}
    >
      {children}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label="Retirer ce filtre"
          className="ms-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full hover:bg-current/10 cursor-pointer"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </span>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx('animate-pulse rounded-[var(--radius-control)] bg-line/70', className)}
    />
  );
}

export interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ReactNode;
  tone?: Tone;
  trend?: string;
  progress?: number;
  delay?: number;
  onClick?: () => void;
  active?: boolean;
  actionHint?: string;
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'primary',
  trend,
  progress,
  delay = 0,
  onClick,
  active = false,
  actionHint,
}: StatCardProps) {
  const reduce = useReducedMotion();
  const numeric = typeof value === 'number' ? value : null;
  const [display, setDisplay] = React.useState(numeric ?? 0);

  useEffect(() => {
    if (numeric === null || reduce) {
      setDisplay(numeric ?? 0);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const duration = 650;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(numeric * eased));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [numeric, reduce]);

  const cardBody = (
    <>
      <span
        className={cx(
          'absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r',
          active
            ? 'from-emerald to-primary-bright'
            : 'from-primary to-primary-bright'
        )}
      />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted truncate">
            {label}
          </p>
          <p className="font-mono-tabular font-display mt-1.5 text-2xl font-extrabold leading-none text-ink tabular-nums">
            {numeric === null ? value : display}
          </p>
          {hint && <p className="mt-1.5 text-[11px] text-muted truncate">{hint}</p>}
        </div>
        {icon && (
          <span
            className={cx(
              'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] border',
              TONE_CLASSES[tone]
            )}
          >
            {icon}
          </span>
        )}
      </div>
      {typeof progress === 'number' && (
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-line">
          <motion.div
            initial={reduce ? false : { width: 0 }}
            animate={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
            transition={{ duration: 0.7, delay: delay + 0.1, ease: [0.2, 0.8, 0.2, 1] }}
            className="h-full rounded-full bg-gradient-to-r from-emerald to-primary-bright"
          />
        </div>
      )}
      {trend && (
        <p className="font-mono-tabular mt-2 text-[10px] font-semibold text-emerald">
          {trend}
        </p>
      )}
      {actionHint && (
        <p className="mt-1.5 text-[10px] font-semibold text-primary opacity-80 group-hover:opacity-100">
          {actionHint}
        </p>
      )}
    </>
  );

  if (onClick) {
    return (
      <motion.button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        initial={reduce ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, delay, ease: [0.2, 0.8, 0.2, 1] }}
        className={cx(
          'ui-card group relative w-full overflow-hidden p-4 text-start transition-all cursor-pointer hover:border-primary/45 hover:shadow-2',
          active && 'ring-2 ring-primary/45 border-primary bg-primary/[0.03]'
        )}
      >
        {cardBody}
      </motion.button>
    );
  }

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay, ease: [0.2, 0.8, 0.2, 1] }}
      className="ui-card relative overflow-hidden p-4"
    >
      {cardBody}
    </motion.div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusables = panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const timer = window.setTimeout(() => {
      panelRef.current?.querySelector<HTMLElement>('button, input, select')?.focus();
    }, 40);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.clearTimeout(timer);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <motion.div
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-ink/45 p-4 backdrop-blur-sm"
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={reduce ? false : { opacity: 0, y: 8, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8 }}
        transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
        className={cx('ui-card flex max-h-[92dvh] w-full flex-col overflow-hidden shadow-4', maxWidth)}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5 sm:py-3.5">
          <h2 className="font-display text-sm font-extrabold text-ink truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-3.5 sm:px-5 sm:py-4">{children}</div>
        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line bg-canvas-soft px-4 py-3 sm:px-5">
            {footer}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
