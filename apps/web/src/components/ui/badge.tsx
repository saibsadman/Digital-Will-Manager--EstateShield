import * as React from "react";
import { cn } from "../../lib/cn";

type Variant = "neutral" | "good" | "warn" | "bad";

export function Badge({
  className,
  variant = "neutral",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: Variant }) {
  const v: Record<Variant, string> = {
    neutral: "bg-zinc-800/30 text-zinc-200 border-zinc-700/70",
    good: "bg-emerald-500/15 text-emerald-200 border-emerald-500/30",
    warn: "bg-amber-500/15 text-amber-200 border-amber-500/30",
    bad: "bg-rose-500/15 text-rose-200 border-rose-500/30",
  };

  return (
    <span
      className={cn("inline-flex items-center rounded-full border px-2 py-1 text-xs", v[variant], className)}
      {...props}
    />
  );
}