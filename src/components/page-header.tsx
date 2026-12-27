import type { ReactNode } from "react";

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
  className = "",
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={`flex flex-wrap items-end justify-between gap-4 border-b border-subtle pb-4 ${className}`.trim()}
    >
      <div className="min-w-0">
        {eyebrow && (
          <div className="flex items-center gap-2 text-[11px] font-semibold text-muted">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden />
            <span>{eyebrow}</span>
          </div>
        )}
        <h1 className="mt-1 truncate text-[24px] font-semibold leading-tight tracking-[-0.025em] text-primary sm:text-[28px]">
          {title}
        </h1>
        {subtitle && <p className="mt-1 max-w-2xl text-[13px] text-secondary">{subtitle}</p>}
      </div>

      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
