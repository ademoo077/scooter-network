import React from 'react';
import { LucideIcon, Plus, ShieldCheck, X } from 'lucide-react';
import { cx } from './ui';

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  badge?: string;
}

export interface SidebarNavGroup {
  title: string;
  items: SidebarNavItem[];
}

interface PlatformSidebarProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  groups: SidebarNavGroup[];
  activeId: string;
  onNavigate: (id: string) => void;
  quickAction?: {
    label: string;
    icon?: LucideIcon;
    onClick: () => void;
  };
  footer?: React.ReactNode;
}

export const PlatformSidebar: React.FC<PlatformSidebarProps> = ({
  open,
  onClose,
  title,
  subtitle,
  groups,
  activeId,
  onNavigate,
  quickAction,
  footer,
}) => {
  const QuickIcon = quickAction?.icon ?? Plus;

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Fermer la navigation"
          onClick={onClose}
          className="no-print fixed inset-0 z-40 bg-ink/45 backdrop-blur-sm xl:hidden cursor-pointer"
        />
      )}

      <aside
        aria-label="Navigation de la plateforme"
        className={cx(
          'no-print fixed inset-y-0 left-0 z-50 flex w-[17rem] flex-col border-e border-line bg-surface shadow-4 transition-transform duration-200 ease-[var(--ease-command)]',
          'xl:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex items-center gap-2 border-b border-line px-4 py-3.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-gradient-to-br from-primary-solid to-primary-solid-bright text-white shadow-sm">
            <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-xs font-extrabold text-ink">
              {title}
            </div>
            {subtitle && (
              <div className="truncate text-[10px] text-muted">{subtitle}</div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-canvas-soft hover:text-ink xl:hidden cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {quickAction && (
          <div className="border-b border-line p-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                quickAction.onClick();
              }}
              className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-gradient-to-br from-primary-solid to-primary-solid-bright px-3 text-xs font-bold text-white shadow-sm hover:brightness-110 cursor-pointer"
            >
              <QuickIcon className="h-4 w-4" strokeWidth={1.75} />
              <span>{quickAction.label}</span>
            </button>
          </div>
        )}

        <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-4">
          {groups.map((group) => (
            <div key={group.title}>
              <div className="mb-1.5 px-2 text-[10px] font-extrabold uppercase tracking-[.12em] text-muted/70">
                {group.title}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => {
                        onClose();
                        onNavigate(item.id);
                      }}
                      className={cx(
                        'relative flex min-h-10 w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 text-start text-xs font-semibold transition-colors cursor-pointer',
                        active
                          ? 'bg-primary/10 text-primary'
                          : 'text-muted hover:bg-canvas-soft hover:text-ink'
                      )}
                    >
                      {active && (
                        <span className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-gradient-to-b from-primary to-primary-bright" />
                      )}
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge && (
                        <span className="rounded-[var(--radius-pill)] border border-primary/20 bg-surface px-1.5 py-0.5 text-[9px] font-bold text-primary">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {footer && (
          <div className="border-t border-line p-3 text-[11px] text-muted">
            {footer}
          </div>
        )}
      </aside>
    </>
  );
};
