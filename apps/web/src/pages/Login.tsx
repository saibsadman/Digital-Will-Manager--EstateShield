import { useMemo, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { AuthShell } from "../components/auth/AuthShell";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";

export default function Login() {
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const canSubmit = useMemo(() => email.trim().length > 3 && password.length > 0, [email, password]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setLoading(true);

    try {
      const r = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const j = await r.json();
      if (!r.ok) throw new Error(j?.error ?? "Login failed");

      localStorage.setItem("token", j.token);
      localStorage.setItem("vaultBundle", JSON.stringify(j.vaultBundle));
      sessionStorage.removeItem("vaultKeyB64");

      nav("/dashboard");
    } catch (err: any) {
      setMsg(err?.message || "Error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to unlock your encrypted vault session."
      sideTitle="EstateShield protects what matters."
      bullets={[
        "Vault secrets are encrypted client-side (server stores ciphertext only).",
        "Deadman + trustee approvals enable controlled release.",
        "Audit log provides tamper-evident chain verification.",
      ]}
      footer={
        <div className="text-xs text-zinc-400">
          New here?{" "}
          <Link className="text-zinc-200 hover:text-white underline underline-offset-4" to="/register">
            Create an account
          </Link>
          .
        </div>
      }
    >
      <form onSubmit={onSubmit} className="space-y-3">
        <div className="space-y-1">
          <label className="text-xs text-zinc-400">Email</label>
          <Input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            type="email"
            autoComplete="email"
            required
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs text-zinc-400">Password</label>
          <div className="relative">
            <Input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              type={showPw ? "text" : "password"}
              autoComplete="current-password"
              required
              className="pr-20"
            />
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-zinc-300 hover:text-white rounded-lg px-2 py-1 hover:bg-white/5"
              onClick={() => setShowPw((s) => !s)}
            >
              {showPw ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        <Button disabled={loading || !canSubmit} className="w-full h-11">
          {loading ? "Signing in..." : "Login"}
        </Button>

        {msg && (
          <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
            {msg}
          </div>
        )}

        <div className="pt-1 text-xs text-zinc-500">
          After login, you’ll unlock the vault on the Dashboard (client-side).
        </div>
      </form>
    </AuthShell>
  );
}