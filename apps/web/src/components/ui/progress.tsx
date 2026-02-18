
import { cn } from "../../lib/cn";

export function Progress({
  value,
  className,
}: {
  value: number; // 0..100
  className?: string;
}) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={cn("h-2 w-full rounded-full bg-zinc-800/70 overflow-hidden", className)}>
      <div className="h-full bg-white/90" style={{ width: `${v}%` }} />
    </div>
  );
}