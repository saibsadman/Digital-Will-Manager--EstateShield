import { useEffect, useMemo, useState } from "react";

type AuditEvent = {
  id?: string;
  createdAt?: string;
  action?: string;
  metaJson?: string;
  ip?: string | null;
  userAgent?: string | null;
  prevHash?: string;
  hash?: string;
};

type VerifyResult =
  | { ok: boolean; message?: string; details?: any }
  | { valid: boolean; message?: string; details?: any };

function pickTimestamp(ev: AuditEvent) {
  return ev.createdAt ? new Date(ev.createdAt).toLocaleString() : "—";
}

function pickCategory(ev: AuditEvent) {
  // action examples: "auth.login", "vault.item.create", etc.
  const a = (ev.action || "unknown").toLowerCase();
  if (a.startsWith("auth")) return "auth";
  if (a.startsWith("vault")) return "vault";
  if (a.startsWith("trustee")) return "trustee";
  if (a.startsWith("release")) return "release";
  return "other";
}

function prettyMeta(metaJson?: string) {
  if (!metaJson) return "—";
  try {
    const obj = JSON.parse(metaJson);
    return JSON.stringify(obj, null, 2);
  } catch {
    return metaJson;
  }
}

async function tryFetchJson(
  apiUrl: (p: string) => string,
  paths: string[],
  init?: RequestInit
): Promise<{ ok: boolean; status: number; data: any }> {
  let last: any = null;

  for (const p of paths) {
    try {
      const r = await fetch(apiUrl(p), init);
      const data = await r.json().catch(() => null);
      if (r.ok) return { ok: true, status: r.status, data };
      last = { status: r.status, data };
    } catch {
      last = { status: 0, data: { error: "Request failed" } };
    }
  }

  return { ok: false, status: last?.status ?? 0, data: last?.data ?? { error: "Request failed" } };
}

export default function Audit() {
  const token = localStorage.getItem("token") || "";

  const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
  const apiUrl = (p: string) => `${API_BASE}${p.startsWith("/") ? p : `/${p}`}`;

  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(false);

  const [filter, setFilter] = useState<string>("all");
  const [err, setErr] = useState<string | null>(null);

  const [verifyState, setVerifyState] = useState<{
    status: "idle" | "running" | "ok" | "bad";
    text?: string;
  }>({ status: "idle" });

  async function load() {
    setErr(null);
    setLoading(true);

    const r = await tryFetchJson(apiUrl, ["/api/audit/recent"], {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!r.ok) {
      setEvents([]);
      setErr(r.data?.error ?? "Failed to load audit events");
      setLoading(false);
      return;
    }

    const data = r.data;
    const list = Array.isArray(data) ? data : Array.isArray(data?.events) ? data.events : [];
    setEvents(list);
    setLoading(false);
  }

  async function verify() {
    setErr(null);
    setVerifyState({ status: "running", text: "Verifying…" });

    const r = await tryFetchJson(apiUrl, ["/api/audit/verify"], {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!r.ok) {
      setVerifyState({ status: "bad", text: r.data?.error ?? "Verify failed" });
      return;
    }

    const data = r.data as VerifyResult;

    const ok =
      (typeof (data as any).ok === "boolean" && (data as any).ok) ||
      (typeof (data as any).valid === "boolean" && (data as any).valid);

    setVerifyState({
      status: ok ? "ok" : "bad",
      text: ok ? "Integrity OK ✅" : "Integrity FAILED ❌",
    });
  }

  useEffect(() => {
    if (!token) window.location.href = "/login";
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    if (filter === "all") return events;
    const f = filter.toLowerCase();
    return events.filter((e) => pickCategory(e).toLowerCase() === f);
  }, [events, filter]);

  const verifyCls =
    verifyState.status === "ok"
      ? "bg-emerald-500/15 text-emerald-200 border-emerald-500/30"
      : verifyState.status === "bad"
      ? "bg-rose-500/15 text-rose-200 border-rose-500/30"
      : "bg-zinc-900/40 text-zinc-300 border-zinc-800";

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Audit Log</h1>
          <div className="text-sm text-zinc-400">Shows recent events and verifies hash-chain integrity.</div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={load}
            className="rounded-xl border border-zinc-700 px-4 py-2 text-sm hover:bg-zinc-900"
          >
            {loading ? "Loading..." : "Refresh"}
          </button>

          <button
            onClick={verify}
            className="rounded-xl bg-white text-black px-4 py-2 text-sm font-medium"
            disabled={verifyState.status === "running"}
          >
            {verifyState.status === "running" ? "Verifying..." : "Verify integrity"}
          </button>
        </div>
      </div>

      <div className={`rounded-2xl border p-4 ${verifyCls}`}>
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm">
            {verifyState.status === "idle" ? "Integrity status: not checked yet." : verifyState.text}
          </div>
          <select
            className="rounded-xl bg-zinc-950 border border-zinc-800 px-4 py-2 outline-none text-sm text-zinc-200"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">all</option>
            <option value="auth">auth</option>
            <option value="vault">vault</option>
            <option value="trustee">trustee</option>
            <option value="release">release</option>
          </select>
        </div>
      </div>

      {err && <div className="text-sm text-rose-300">{err}</div>}

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
        {filtered.length === 0 ? (
          <div className="text-sm text-zinc-400">{loading ? "Loading…" : "No audit events found."}</div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-zinc-800">
            <table className="min-w-[1050px] w-full text-sm">
              <thead className="bg-zinc-950/50 text-zinc-300">
                <tr>
                  <th className="text-left px-4 py-3">Time</th>
                  <th className="text-left px-4 py-3">Category</th>
                  <th className="text-left px-4 py-3">Action</th>
                  <th className="text-left px-4 py-3">Meta</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e, idx) => {
                  const cat = pickCategory(e);
                  const metaText = prettyMeta(e.metaJson);

                  return (
                    <tr key={e.id ?? `${idx}`} className="border-t border-zinc-800">
                      <td className="px-4 py-3 text-zinc-200">{pickTimestamp(e)}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center rounded-full border border-zinc-700 px-2 py-1 text-xs text-zinc-300">
                          {cat}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-zinc-200">{e.action ?? "—"}</td>
                      <td className="px-4 py-3">
                        <pre className="whitespace-pre-wrap text-xs text-zinc-300 max-w-[650px]">
                          {metaText}
                        </pre>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}