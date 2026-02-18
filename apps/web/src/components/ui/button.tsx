import * as React from "react";
import { cn } from "../../lib/cn";

type Variant = "default" | "outline" | "ghost" | "secondary" | "destructive";
type Size = "default" | "sm" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/20 " +
  "disabled:opacity-50 disabled:pointer-events-none active:scale-[0.99]";

const variants: Record<Variant, string> = {
  default: "bg-white text-black hover:bg-white/90",
  outline: "border border-white/10 bg-white/5 text-white hover:bg-white/10",
  ghost: "text-white hover:bg-white/10",
  secondary: "border border-white/10 bg-zinc-900/50 text-white hover:bg-zinc-900/80",
  destructive: "bg-rose-500 text-white hover:bg-rose-500/90",
};

const sizes: Record<Size, string> = {
  default: "h-10 px-4 text-sm",
  sm: "h-9 px-3 text-sm",
  lg: "h-12 px-5 text-base",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

export function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonProps) {
  return <button className={cn(base, variants[variant], sizes[size], className)} {...props} />;
}