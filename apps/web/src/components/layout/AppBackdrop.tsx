
import { cn } from "../../lib/cn";

type Props = { className?: string };

export function AppBackdrop({ className }: Props) {
  return (
    <div className={cn("pointer-events-none fixed inset-0 -z-10 overflow-hidden", className)}>
      {/* Base gradient (never white) */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(900px circle at 12% 10%, rgba(45,212,191,0.22), transparent 55%)," +
            "radial-gradient(900px circle at 88% 18%, rgba(167,139,250,0.20), transparent 58%)," +
            "radial-gradient(900px circle at 55% 90%, rgba(96,165,250,0.14), transparent 55%)," +
            "linear-gradient(180deg, #050814 0%, #070A16 35%, #0B1024 100%)",
        }}
      />

      {/* Aurora blobs (uses your existing animate-es-aurora) */}
      <div className="absolute -top-64 -left-64 h-[720px] w-[720px] rounded-full bg-indigo-500/20 blur-3xl animate-es-aurora" />
      <div className="absolute -top-72 -right-72 h-[760px] w-[760px] rounded-full bg-teal-400/18 blur-3xl animate-es-aurora [animation-duration:16s]" />
      <div className="absolute -bottom-80 left-1/3 h-[820px] w-[820px] rounded-full bg-sky-400/14 blur-3xl animate-es-aurora [animation-duration:18s]" />

      {/* Soft light rays (uses your animate-es-rays) */}
      <div className="absolute -inset-x-40 top-[-18%] h-[55%] rotate-12 bg-gradient-to-r from-indigo-500/0 via-white/10 to-teal-400/0 blur-2xl animate-es-rays" />

      {/* Subtle vignette for depth */}
      <div className="absolute inset-0 bg-[radial-gradient(1200px_circle_at_50%_20%,rgba(255,255,255,0.06),transparent_55%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(900px_circle_at_50%_120%,rgba(0,0,0,0.60),transparent_60%)]" />
    </div>
  );
}

export default AppBackdrop;