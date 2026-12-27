import type { ReactNode } from "react";

export function PageHeader({
  title,
  subtitle,
  actions,
  className = "",
}: {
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
        <h1 className="truncate text-[24px] font-semibold leading-tight tracking-[-0.025em] text-primary sm:text-[28px]">
          {title}
        </h1>
        {subtitle && <p className="mt-1 max-w-2xl text-[13px] text-secondary">{subtitle}</p>}
      </div>

      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
