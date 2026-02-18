import * as React from "react";
import { cn } from "../../lib/cn";

export function PageShell({
  eyebrow = "EstateShield",
  title,
  subtitle,
  actions,
  align = "left",
  children,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  align?: "left" | "center";
  children: React.ReactNode;
}) {
  const isCenter = align === "center";

  return (
    <div className="relative space-y-6">
      <div
        className={cn(
          "flex flex-col gap-3 pt-8",
          isCenter ? "items-center text-center" : "md:flex-row md:items-end md:justify-between"
        )}
      >
        <div className={cn(isCenter ? "max-w-3xl" : "")}>
          <div className="text-[11px] uppercase tracking-[0.22em] text-white/55">{eyebrow}</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 max-w-3xl text-sm text-white/60">{subtitle}</p>}
        </div>

        {actions ? (
          <div className={cn("flex flex-wrap items-center gap-2", isCenter ? "justify-center" : "")}>{actions}</div>
        ) : null}
      </div>

      {children}
    </div>
  );
}