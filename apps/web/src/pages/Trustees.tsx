import { useEffect, useMemo, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { b64ToBytes, type VaultBundle } from "../lib/crypto";
import { split2ofN } from "../lib/shamir2";

import { PageShell } from "../components/layout/PageShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Badge } from "../components/ui/badge";
import { Progress } from "../components/ui/progress";

type Trustee = {
  id: string;
  name: string | null;
  email: string;
  role: string;
  inviteToken: string;
  codeHash?: string | null;
};

type ReleaseEvent = {
  id: string;
  status: "ACTIVE" | "RELEASED" | "CANCELED";
  approvalsRequired: number;
  approvalsCount: number;
  triggeredAt: string;
  releasedAt: string | null;
};

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
}

function bytesToB64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function randomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const buf = crypto.getRandomValues(new Uint8Array(16));
  let s = "";
  for (const b of buf) s += alphabet[b % alphabet.length];
  return s;
}

async function encryptShareWithCode(code: string, shareText: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iterations = 210000;

  const te = new TextEncoder();
  const baseKey = await crypto.subtle.importKey("raw", toArrayBuffer(te.encode(code)), "PBKDF2", false, [
    "deriveKey",
  ]);

  const aesKey = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: toArrayBuffer(salt), iterations },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = te.encode(shareText);

  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv: toArrayBuffer(iv) }, aesKey, toArrayBuffer(plaintext));
  const enc = new Uint8Array(encrypted);

  const tagLen = 16;
  const ct = enc.slice(0, enc.length - tagLen);
  const tag = enc.slice(enc.length - tagLen);

  return {
    code,
    shareKdfSaltB64: bytesToB64(salt),
    shareKdfIterations: iterations,
    shareEncB64: bytesToB64(ct),
    shareIvB64: bytesToB64(iv),
    shareTagB64: bytesToB64(tag),
  };
}

export default function Trustees() {
  const token = localStorage.getItem("token") || "";

  const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
  const apiUrl = (p: string) => `${API_BASE}${p.startsWith("/") ? p : `/${p}`}`;

  const [trustees, setTrustees] = useState<Trustee[]>([]);
  const [release, setRelease] = useState<ReleaseEvent | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");

  const [msg, setMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [codes, setCodes] = useState<Record<string, string>>({});

  const [qrModal, setQrModal] = useState<{ label: string; link: string; dataUrl: string } | null>(null);

  const vaultBundle: VaultBundle | null = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("vaultBundle") || "null");
    } catch {
      return null;
    }
  }, []);

  function showToast(text: string) {
    setToast(text);
    window.setTimeout(() => setToast(null), 1200);
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast("Copied ✅");
    } catch {
      showToast("Copy failed");
    }
  }

  function getVaultKeyBytes(): Uint8Array | null {
    const b64 = sessionStorage.getItem("vaultKeyB64");
    return b64 ? b64ToBytes(b64) : null;
  }

  async function loadTrustees() {
    const r = await fetch(apiUrl("/api/trustees"), { headers: { Authorization: `Bearer ${token}` } });
    const j = await r.json().catch(() => []);
    if (!r.ok) setMsg((j as any)?.error ?? "Failed to load trustees");
    else setTrustees(j as Trustee[]);
  }

  async function loadRelease() {
    const r = await fetch(apiUrl("/api/release/status"), { headers: { Authorization: `Bearer ${token}` } });
    const j = await r.json().catch(() => null);
    if (r.ok) setRelease(j as any);
  }

  async function loadAll() {
    await Promise.all([loadTrustees(), loadRelease()]);
  }

  async function addTrustee(e: FormEvent) {
    e.preventDefault();
    setMsg(null);

    const r = await fetch(apiUrl("/api/trustees"), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email, name }),
    });

    const j = await r.json().catch(() => ({}));
    if (!r.ok) setMsg((j as any)?.error ?? "Failed to add trustee");
    else {
      setEmail("");
      setName("");
      await loadTrustees();
      showToast("Trustee added ✅");
    }
  }

  async function generatePackages() {
    setMsg(null);
    setCodes({});

    if (!vaultBundle) {
      setMsg("Missing vault bundle. Please login again.");
      return;
    }

    const vaultKey = getVaultKeyBytes();
    if (!vaultKey) {
      setMsg("Unlock the vault first (Dashboard → Unlock).");
      return;
    }
    if (trustees.length < 2) {
      setMsg("Add at least 2 trustees first.");
      return;
    }

    const n = trustees.length;
    const shares = split2ofN(vaultKey, n);

    const newCodes: Record<string, string> = {};

    for (let i = 0; i < trustees.length; i++) {
      const t = trustees[i];
      const code = randomCode();
      newCodes[t.id] = code;

      const pkg = await encryptShareWithCode(code, shares[i]);

      const r = await fetch(apiUrl(`/api/trustees/${t.id}/package`), {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(pkg),
      });

      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setMsg((j as any)?.error ?? `Failed to set package for ${t.email}`);
        return;
      }
    }

    setCodes(newCodes);
    setMsg("Recovery packages generated ✅ (copy the codes now — they won’t be shown again).");
    await loadTrustees();
    showToast("Packages generated ✅");
  }

  async function triggerRelease() {
    setMsg(null);
    const r = await fetch(apiUrl("/api/release/trigger"), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setMsg((j as any)?.error ?? "Trigger failed");
    else setMsg("Release event triggered ✅ Now trustees can approve.");
    await loadRelease();
  }

  async function openQrFor(t: Trustee) {
    const link = `${window.location.origin}/t/${t.inviteToken}`;
    try {
      const dataUrl = await QRCode.toDataURL(link, { margin: 1, width: 240 });
      setQrModal({ label: t.name || t.email, link, dataUrl });
    } catch {
      setMsg("Failed to generate QR (install qrcode package?)");
    }
  }

  function downloadInviteSheet() {
    const lines: string[] = [];
    lines.push("EstateShield — Trustee Invite Sheet");
    lines.push("==================================");
    lines.push("");
    lines.push("Instructions:");
    lines.push("1) Send each trustee their Invite Link.");
    lines.push("2) Send the Recovery Code separately (different channel).");
    lines.push("3) Codes are shown once after generation.");
    lines.push("");

    for (const t of trustees) {
      const link = `${window.location.origin}/t/${t.inviteToken}`;
      const code =
        codes[t.id] ? codes[t.id] : t.codeHash ? "(already set — not shown again)" : "(not generated yet)";
      lines.push(`- ${t.name || t.email}`);
      lines.push(`  Email: ${t.email}`);
      lines.push(`  Invite: ${link}`);
      lines.push(`  Code:  ${code}`);
      lines.push("");
    }

    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "estateshield-trustee-invites.txt";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    showToast("Downloaded ✅");
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const progress = useMemo(() => {
    if (!release) return null;
    const req = Math.max(1, release.approvalsRequired || 1);
    const got = Math.min(req, release.approvalsCount || 0);
    const pct = Math.round((got / req) * 100);
    return { req, got, pct };
  }, [release]);

  const packagesReady = useMemo(() => trustees.filter((t) => Boolean(t.codeHash)).length, [trustees]);

  return (
    <PageShell
      title="Trustees"
      subtitle="Add trustees → generate recovery packages → share invite links. This is the 2-of-N recovery flow."
      actions={
        <>
          <Button variant="outline" onClick={loadAll}>
            Refresh
          </Button>
          <Button variant="outline" onClick={downloadInviteSheet} disabled={trustees.length === 0}>
            Download invite sheet
          </Button>
          <Button variant="outline" onClick={generatePackages}>
            Generate packages
          </Button>
          <Button onClick={triggerRelease}>Trigger release (demo)</Button>
        </>
      }
    >
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Trustees</CardTitle>
              <Badge variant="neutral">{trustees.length}</Badge>
            </div>
            <CardDescription>People who can approve the release</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-zinc-400">
            Tip: Use at least <span className="text-zinc-200 font-medium">2 trustees</span> to enable recovery.
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Packages</CardTitle>
              <Badge variant={packagesReady > 0 ? "good" : "neutral"}>
                {packagesReady}/{trustees.length}
              </Badge>
            </div>
            <CardDescription>Encrypted shares stored on server</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-zinc-400">
            Recovery codes show only once after generation. Share codes in a separate channel.
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Release</CardTitle>
              <Badge variant={release?.status === "ACTIVE" ? "warn" : release?.status === "RELEASED" ? "good" : "neutral"}>
                {release?.status ?? "NONE"}
              </Badge>
            </div>
            <CardDescription>Approval threshold tracking</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {release && progress ? (
              <>
                <div className="flex items-center justify-between text-sm text-zinc-300">
                  <span>Approvals</span>
                  <span className="text-zinc-200 font-medium">
                    {progress.got}/{progress.req}
                  </span>
                </div>
                <Progress value={progress.pct} />
                <div className="text-xs text-zinc-500">
                  Triggered {new Date(release.triggeredAt).toLocaleString()}
                </div>
              </>
            ) : (
              <div className="text-sm text-zinc-500">No active release event.</div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Add trustee</CardTitle>
          <CardDescription>Invite link is generated automatically. Packages must be generated after unlocking vault.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={addTrustee} className="grid gap-3 md:grid-cols-2">
            <Input placeholder="Trustee name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
            <Input placeholder="Trustee email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <Button className="md:col-span-2" variant="outline" size="lg">
              Add trustee
            </Button>
          </form>
          {msg && <div className="mt-3 text-sm text-zinc-200">{msg}</div>}
        </CardContent>
      </Card>

      <div className="grid gap-4">
        {trustees.map((t) => {
          const link = `${window.location.origin}/t/${t.inviteToken}`;
          const codeLabel = codes[t.id]
            ? codes[t.id]
            : t.codeHash
            ? "(already set — not shown again)"
            : "(not generated yet)";

          return (
            <Card key={t.id} className="overflow-hidden">
              <CardContent className="space-y-3">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div>
                    <div className="text-lg font-semibold">{t.name || t.email}</div>
                    <div className="text-sm text-zinc-400">{t.email}</div>
                    <div className="mt-2 flex gap-2">
                      <Badge variant="neutral">{t.role}</Badge>
                      <Badge variant={t.codeHash ? "good" : "neutral"}>{t.codeHash ? "PACKAGE SET" : "NO PACKAGE"}</Badge>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => openQrFor(t)}>
                      QR invite
                    </Button>
                    <Button variant="outline" onClick={() => copy(link)}>
                      Copy invite link
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        if (!codes[t.id]) return showToast("Code not visible (generate packages first).");
                        copy(codes[t.id]);
                      }}
                    >
                      Copy recovery code
                    </Button>
                  </div>
                </div>

                <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-4 text-sm">
                  <div className="text-xs text-zinc-500">Invite link</div>
                  <div className="mt-1 break-all text-zinc-200 select-all">{link}</div>
                </div>

                <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-4 text-sm">
                  <div className="text-xs text-zinc-500">Recovery code</div>
                  <div className="mt-1 break-all text-zinc-200 select-all">{codeLabel}</div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {qrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800/70 bg-zinc-950 p-5">
            <div className="text-lg font-semibold">Invite QR</div>
            <div className="text-sm text-zinc-400">{qrModal.label}</div>

            <div className="mt-4 flex justify-center">
              <img src={qrModal.dataUrl} alt="QR" className="rounded-2xl border border-zinc-800/70" />
            </div>

            <div className="mt-4 text-xs text-zinc-500">Invite link</div>
            <div className="mt-1 rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-3 text-sm select-all break-all">
              {qrModal.link}
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <Button variant="outline" onClick={() => copy(qrModal.link)}>
                Copy link
              </Button>
              <Button onClick={() => setQrModal(null)}>Close</Button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 rounded-xl border border-zinc-700/70 bg-zinc-950/90 px-4 py-2 text-sm text-zinc-100 shadow-lg">
          {toast}
        </div>
      )}
    </PageShell>
  );
}