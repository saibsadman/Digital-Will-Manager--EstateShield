import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { decryptWithVaultKey } from "../lib/crypto";
import { combine2ofN } from "../lib/shamir2";

import { PageShell } from "../components/layout/PageShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import { Badge } from "../components/ui/badge";
import { Progress } from "../components/ui/progress";

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
}

function b64ToBytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function decryptShareWithCode(
  code: string,
  pkg: {
    shareKdfSaltB64: string;
    shareKdfIterations: number;
    shareEncB64: string;
    shareIvB64: string;
    shareTagB64: string;
  }
) {
  const te = new TextEncoder();

  const baseKey = await crypto.subtle.importKey("raw", toArrayBuffer(te.encode(code)), "PBKDF2", false, ["deriveKey"]);

  const aesKey = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: toArrayBuffer(b64ToBytes(pkg.shareKdfSaltB64)),
      iterations: pkg.shareKdfIterations,
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );

  const iv = b64ToBytes(pkg.shareIvB64);
  const ct = b64ToBytes(pkg.shareEncB64);
  const tag = b64ToBytes(pkg.shareTagB64);

  const combined = new Uint8Array(ct.length + tag.length);
  combined.set(ct, 0);
  combined.set(tag, ct.length);

  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: toArrayBuffer(iv) }, aesKey, toArrayBuffer(combined));
  return new TextDecoder().decode(new Uint8Array(plain));
}

export default function TrusteePortal() {
  const { token } = useParams();

  const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
  const apiUrl = (p: string) => `${API_BASE}${p.startsWith("/") ? p : `/${p}`}`;

  const [state, setState] = useState<any>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const [code, setCode] = useState("");
  const [accessData, setAccessData] = useState<any>(null);

  const [myShare, setMyShare] = useState<string>("");
  const [otherShares, setOtherShares] = useState<string>("");
  const [decrypted, setDecrypted] = useState<any[]>([]);
  const [toast, setToast] = useState<string | null>(null);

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

  async function load() {
    if (!token) return;
    const r = await fetch(apiUrl(`/api/trustee/${token}`));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setMsg(j?.error ?? "Failed");
    else setState(j);
  }

  async function approve() {
    setMsg(null);
    const r = await fetch(apiUrl(`/api/trustee/${token}/approve`), { method: "POST" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setMsg(j?.error ?? "Approve failed");
    else {
      setMsg("Approved ✅");
      await load();
    }
  }

  async function access(e: FormEvent) {
    e.preventDefault();
    setMsg(null);

    const r = await fetch(apiUrl(`/api/trustee/${token}/access`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const j = await r.json().catch(() => ({}));

    if (!r.ok) {
      setMsg(j?.error ?? "Access failed");
      return;
    }

    setAccessData(j);

    try {
      const share = await decryptShareWithCode(code, {
        shareKdfSaltB64: j.sharePackage.shareKdfSaltB64,
        shareKdfIterations: j.sharePackage.shareKdfIterations,
        shareEncB64: j.sharePackage.shareEncB64,
        shareIvB64: j.sharePackage.shareIvB64,
        shareTagB64: j.sharePackage.shareTagB64,
      });
      setMyShare(share);
      setMsg("Access granted ✅ Share decrypted locally.");
    } catch (err) {
      console.error(err);
      setMsg("Code accepted but share decrypt failed.");
    }
  }

  async function tryDecryptVault() {
    setMsg(null);
    if (!accessData?.items?.length) return;

    const other = otherShares
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    const shares = [myShare, ...other];
    const required = accessData.approvalsRequired || 2;

    if (shares.length < required) {
      setMsg(`Not enough shares yet. Need ${required}.`);
      return;
    }

    try {
      const vaultKeyBytes = combine2ofN(shares);

      const out: any[] = [];
      for (const it of accessData.items) {
        const plainBytes = await decryptWithVaultKey(vaultKeyBytes, {
          ivB64: it.ivB64,
          encB64: it.encB64,
          tagB64: it.tagB64,
        });
        const text = new TextDecoder().decode(plainBytes);
        out.push({ title: it.title, category: it.category, data: JSON.parse(text) });
      }

      setDecrypted(out);
      setMsg("Vault decrypted ✅ (client-side)");
    } catch (err) {
      console.error(err);
      setMsg("Decrypt failed — wrong/insufficient shares.");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const release = state?.release;

  const approvalPct = useMemo(() => {
    if (!release) return 0;
    const req = Math.max(1, Number(release.approvalsRequired || 1));
    const got = Math.max(0, Number(release.approvalsCount || 0));
    return Math.min(100, Math.round((got / req) * 100));
  }, [release]);

  const sharesInfo = useMemo(() => {
    const other = otherShares
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const required = accessData?.approvalsRequired || (release?.approvalsRequired ?? 2);
    const have = (myShare ? 1 : 0) + other.length;
    return { have, required, otherCount: other.length };
  }, [otherShares, myShare, accessData, release]);

  const statusVariant = useMemo(() => {
    if (!release?.status) return "neutral" as const;
    if (release.status === "ACTIVE") return "warn" as const;
    if (release.status === "RELEASED") return "good" as const;
    return "neutral" as const;
  }, [release]);

  return (
    <PageShell
      align="center"
      eyebrow="EstateShield • Trustee Portal"
      title="Trustee Portal"
      subtitle="Approve the release, unlock your recovery share with your code, then combine shares to decrypt the vault locally in your browser."
    >
      {/* IMPORTANT: container for /t/... route so it doesn't go full-width */}
      <div className="mx-auto max-w-6xl px-4 py-10 space-y-6">
        {/* Status + Help */}
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <CardTitle className="truncate">
                    {state?.trustee?.name || state?.trustee?.email || "…"}
                  </CardTitle>
                  <CardDescription className="truncate">{state?.trustee?.email || ""}</CardDescription>
                </div>
                <Badge variant={statusVariant} className="shrink-0">
                  {release?.status ?? "NONE"}
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="text-sm text-white/70">
                Release status: <span className="font-semibold text-white">{release ? release.status : "NONE"}</span>{" "}
                {release ? <span className="text-white/60">• approvals: {release.approvalsCount}/{release.approvalsRequired}</span> : null}
              </div>

              {release && (
                <div className="space-y-2">
                  <Progress value={approvalPct} />
                  <div className="text-xs text-white/55">
                    {approvalPct}% • approvals required: {release.approvalsRequired}
                  </div>
                </div>
              )}

              {release?.status === "ACTIVE" && (
                <Button onClick={approve} className="w-full" size="lg">
                  Approve release
                </Button>
              )}

              {release?.status !== "ACTIVE" && (
                <div className="text-sm text-white/60">
                  {release?.status === "RELEASED"
                    ? "Release is approved. You can access your recovery package."
                    : "No active release yet."}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Clean help card (fixes messy upper-right text) */}
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div>
                <CardTitle>Other trustees’ shares</CardTitle>
                <CardDescription>Paste shares you receive (one per line).</CardDescription>
              </div>
              <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[11px] text-white/70">
                Help
              </span>
            </CardHeader>
            <CardContent className="space-y-4">
              <ul className="space-y-2 text-sm text-white/70 list-disc pl-5">
                <li>Your vault key is split into multiple <b>shares</b>.</li>
                <li>Step 1 decrypts <b>your</b> share using your recovery code.</li>
                <li>Step 2 combines your share + <b>other trustees’ shares</b> to reconstruct the key.</li>
                <li>Everything happens <b>locally</b> in your browser (nothing is sent to the server).</li>
              </ul>

              <details className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <summary className="cursor-pointer select-none text-sm font-medium text-white/80">
                  Example format
                </summary>
                <pre className="mt-3 overflow-auto rounded-lg border border-white/10 bg-black/20 p-3 text-xs text-white/70">
2.8/rjDc...
1.GjOh...
                </pre>
              </details>
            </CardContent>
          </Card>
        </div>

        {/* Steps */}
        {release?.status === "RELEASED" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Step 1 — Access your recovery package</CardTitle>
                <CardDescription>Enter your recovery code to decrypt your share locally</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={access} className="space-y-3">
                  <Input
                    placeholder="Enter your recovery code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    required
                  />
                  <Button className="w-full" size="lg">
                    Access
                  </Button>
                </form>

                {myShare && (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                    <div className="text-xs text-white/55">Your decrypted share (copy and send to others)</div>

                    <Textarea
                      readOnly
                      value={myShare}
                      className="min-h-[96px] text-xs text-white/80 bg-black/20 border-white/10"
                    />

                    <div className="flex gap-2">
                      <Button variant="outline" className="flex-1" onClick={() => copy(myShare)}>
                        Copy share
                      </Button>
                      <Button
                        variant="outline"
                        className="flex-1"
                        onClick={() => {
                          setOtherShares("");
                          setDecrypted([]);
                          showToast("Reset ✅");
                        }}
                      >
                        Reset
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <CardTitle>Step 2 — Combine shares + decrypt</CardTitle>
                    <CardDescription>Paste other shares (one per line) and decrypt client-side</CardDescription>
                  </div>
                  <Badge variant={sharesInfo.have >= sharesInfo.required ? "good" : "warn"} className="shrink-0">
                    {sharesInfo.have}/{sharesInfo.required}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="text-sm text-white/70">
                  Paste the <span className="text-white font-medium">share strings</span> from other trustees.
                  Nothing is sent to the server — decryption happens in your browser.
                </div>

                <Textarea
                  className="min-h-[160px] text-sm bg-black/20 border-white/10 text-white/80"
                  placeholder={`Paste other shares here (one per line)\nExample:\n2.8/rjDc...\n1.GjOh...`}
                  value={otherShares}
                  onChange={(e) => setOtherShares(e.target.value)}
                />

                <Button variant="outline" className="w-full" size="lg" onClick={tryDecryptVault} disabled={!myShare}>
                  Combine shares + decrypt vault
                </Button>

                {!myShare && (
                  <div className="text-xs text-white/55">First access your package to decrypt your own share.</div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* Decrypted items */}
        {decrypted.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Decrypted vault items</CardTitle>
              <CardDescription>Displayed after successful client-side reconstruction + decryption</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {decrypted.map((x, i) => (
                <details key={i} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <summary className="cursor-pointer select-none flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{x.title}</div>
                      <div className="text-xs text-white/55 truncate">{x.category}</div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.preventDefault();
                        copy(JSON.stringify(x.data, null, 2));
                      }}
                    >
                      Copy JSON
                    </Button>
                  </summary>

                  <pre className="mt-3 text-sm whitespace-pre-wrap text-white/80 rounded-xl border border-white/10 bg-black/20 p-4 overflow-auto">
                    {JSON.stringify(x.data, null, 2)}
                  </pre>
                </details>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Message banner */}
        {msg && (
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80">
            {msg}
          </div>
        )}

        {/* Toast */}
        {toast && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 rounded-xl border border-white/10 bg-black/40 backdrop-blur px-4 py-2 text-sm text-white shadow-lg">
            {toast}
          </div>
        )}
      </div>
    </PageShell>
  );
}