import { useMemo, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { AuthShell } from "../components/auth/AuthShell";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";

export default function Register() {
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const canSubmit = useMemo(
    () => email.trim().length > 3 && password.length >= 8,
    [email, password]
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setLoading(true);

    try {
      const r = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const j = await r.json();
      if (!r.ok) throw new Error(j?.error ?? "Register failed");

      setMsg("Account created ✅ Redirecting to login...");
      setTimeout(() => nav("/login"), 800);
    } catch (err: any) {
      setMsg(err?.message || "Error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Set your password key — it protects the vault key bundle."
      sideTitle="Built like a security product."
      bullets={[
        "Password-derived key decrypts your vault key locally.",
        "Trustees never see plaintext — only encrypted shares.",
        "If someone steals the DB, they get ciphertext.",
      ]}
      footer={
        <div className="text-xs text-zinc-400">
          Already have an account?{" "}
          <Link className="text-zinc-200 hover:text-white underline underline-offset-4" to="/login">
            Login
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
              placeholder="Minimum 8 characters"
              type={showPw ? "text" : "password"}
              autoComplete="new-password"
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
          {loading ? "Creating..." : "Register"}
        </Button>

        {msg && (
          <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-200">
            {msg}
          </div>
        )}

        <div className="pt-1 text-xs text-zinc-500">
          Tip: Use a strong password — it protects access to your vault key bundle.
        </div>
      </form>
    </AuthShell>
  );
}