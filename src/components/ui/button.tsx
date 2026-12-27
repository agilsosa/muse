import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-[var(--radius-control)] font-semibold transition-colors duration-150 select-none disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-accent text-accent-fg hover:bg-accent-hover",
  secondary: "border border-strong bg-surface text-primary hover:bg-hover",
  ghost: "bg-transparent text-secondary hover:bg-hover hover:text-primary",
  danger:
    "bg-danger text-danger-fg hover:brightness-95 focus-visible:outline-danger",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-[var(--control-h-sm)] px-2.5 text-[12px]",
  md: "h-[var(--control-h-md)] px-3.5 text-[13px]",
  lg: "h-10 px-4 text-sm",
};

export function buttonClassName({
  variant = "secondary",
  size = "md",
  className = "",
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}) {
  return `${base} ${variants[variant]} ${sizes[size]} ${className}`.trim();
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

export function Button({
  variant = "secondary",
  size = "md",
  type = "button",
  className = "",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClassName({ variant, size, className })}
      {...props}
    />
  );
}

export type IconButtonVariant = "ghost" | "secondary" | "accent";
export type IconButtonSize = "sm" | "md" | "lg";

const iconVariants: Record<IconButtonVariant, string> = {
  ghost: "bg-transparent text-secondary hover:bg-hover hover:text-primary",
  secondary: "border border-strong bg-surface text-secondary hover:bg-hover hover:text-primary",
  accent: "bg-accent text-accent-fg hover:bg-accent-hover",
};

const iconSizes: Record<IconButtonSize, string> = {
  sm: "size-7",
  md: "size-8",
  lg: "size-9",
};

export type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: IconButtonVariant;
  size?: IconButtonSize;
};

export function IconButton({
  variant = "ghost",
  size = "md",
  type = "button",
  className = "",
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      className={`grid shrink-0 place-items-center rounded-[var(--radius-control)] transition-colors duration-150 disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${iconVariants[variant]} ${iconSizes[size]} ${className}`.trim()}
      {...props}
    />
  );
}
