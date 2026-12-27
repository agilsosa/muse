import type { InputHTMLAttributes } from "react";

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export const inputClassName =
  "h-[var(--control-h-md)] w-full rounded-[var(--radius-control)] border border-strong bg-surface px-3.5 text-sm text-primary placeholder:text-muted transition-colors duration-150 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function Input({ className = "", ...props }: InputProps) {
  return <input className={`${inputClassName} ${className}`.trim()} {...props} />;
}
