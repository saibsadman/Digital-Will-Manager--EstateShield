import { Link } from "react-router-dom";
import { BrandMark } from "../brand/BrandMark";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../ui/card";

export function AuthShell({
  title,
  subtitle,
  sideTitle,
  bullets,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  sideTitle: string;
  bullets: string[];
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-48 left-1/2 h-[520px] w-[860px] -translate-x-1/2 rounded-full blur-3xl opacity-70 animate-es-aurora bg-gradient-to-r from-indigo-500/25 via-cyan-500/20 to-emerald-500/25" />
        <div className="absolute top-24 left-1/2 h-[420px] w-[820px] -translate-x-1/2 rounded-full blur-3xl opacity-60 animate-es-aurora bg-gradient-to-r from-fuchsia-500/15 via-violet-500/15 to-sky-500/15" />

        {/* moving light rays */}
        <div className="absolute -top-24 left-0 right-0 mx-auto h-[520px] w-[1200px] blur-2xl opacity-60 animate-es-rays bg-[conic-gradient(from_90deg_at_50%_50%,rgba(255,255,255,0.00),rgba(255,255,255,0.10),rgba(255,255,255,0.00),rgba(255,255,255,0.12),rgba(255,255,255,0.00))]" />

        {/* subtle grid */}
        <div
          className="absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)",
            backgroundSize: "64px 64px",
            maskImage: "radial-gradient(ellipse at center, black 35%, transparent 70%)",
            WebkitMaskImage: "radial-gradient(ellipse at center, black 35%, transparent 70%)",
          }}
        />
      </div>

      <div className="relative mx-auto flex min-h-screen max-w-6xl items-center px-4 py-12">
        <div className="grid w-full items-center gap-8 lg:grid-cols-2">
          {/* Left: marketing / wow */}
          <div className="hidden lg:block">
            <Link to="/" className="inline-flex items-center gap-2">
              <span className="grid place-items-center h-10 w-10 rounded-2xl border border-white/10 bg-white/5">
                <BrandMark className="h-5 w-5" />
              </span>
              <span className="text-lg font-semibold tracking-tight">EstateShield</span>
            </Link>

            <h1 className="mt-6 text-4xl font-semibold tracking-tight">
              {sideTitle}
            </h1>
            <p className="mt-3 text-zinc-300 max-w-md">
              A client-side encrypted vault with deadman + trustee approvals
            </p>

            <div className="mt-6 space-y-3 max-w-md">
              {bullets.map((b, i) => (
                <div key={i} className="flex gap-3 rounded-2xl border border-white/10 bg-white/5 p-4">
                  <div className="mt-1 h-2.5 w-2.5 rounded-full bg-white/70" />
                  <div className="text-sm text-zinc-200">{b}</div>
                </div>
              ))}
            </div>

            
          </div>

          {/* Right: auth card */}
          <Card className="relative border-white/10 bg-zinc-950/35 backdrop-blur-xl shadow-[0_0_0_1px_rgba(255,255,255,0.06),0_25px_80px_-35px_rgba(0,0,0,0.8)]">
            <CardHeader className="space-y-2">
              <div className="flex items-center gap-2 lg:hidden">
                <span className="grid place-items-center h-9 w-9 rounded-xl border border-white/10 bg-white/5">
                  <BrandMark className="h-5 w-5" />
                </span>
                <div className="font-semibold tracking-tight">EstateShield</div>
              </div>
              <CardTitle className="text-2xl">{title}</CardTitle>
              <CardDescription className="text-zinc-400">{subtitle}</CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {children}
              {footer && <div className="pt-2">{footer}</div>}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}