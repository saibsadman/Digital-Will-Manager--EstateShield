import { useEffect, useMemo, useState } from "react";

type AuditEvent = {
  id: string;
  createdAt: string;
  action: string;
  metaJson: string;
  ip: string | null;
  userAgent: string | null;
  prevHash: string;
  hash: string;
};

type VerifyResp =
  | { ok: true; count: number }
  | { ok: false; brokenAt: string; expectedPrevHash: string; gotPrevHash: string };

function prettyJson(s: string) {
  try {
    return JSON.stringify(JSON.parse(s || "{}"), null, 2);
  } catch {
    return s || "{}";
  }
}

function categoryOf(action: string) {
  const a = (action || "").toLowerCase();
  if (a.startsWith("auth")) return "auth";
  if (a.startsWith("vault")) return "vault";
  if (a.startsWith("trustee")) return "trustee";
  if (a.startsWith("release")) return "release";
  return "other";
}

export default function Audit() {
  const token = localStorage.getItem("token") || "";

  const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
  const apiUrl = (p: string) => `${API_BASE}${p.startsWith("/") ? p : `/${p}`}`;

  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(false);

  const [filter, setFilter] = useState<string>("all");
  const [q, setQ] = useState("");

  const [verify, setVerify] = useState<VerifyResp | null>(null);
  const [verifyLoading, setVerifyLoading] = useState(false);

  const [openId, setOpenId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch(apiUrl("/api/audit/recent"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error ?? "Failed to load audit events");
      setEvents((j?.events ?? []) as AuditEvent[]);
    } catch (e: any) {
      setErr(e?.message ?? "Failed to load");
      setEvents([]);
    } finally {
      setLoading(false);
    }
  }

  async function runVerify() {
    setVerifyLoading(true);
    setErr(null);
    setVerify(null);
    try {
      const r = await fetch(apiUrl("/api/audit/verify"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const j = (await r.json().catch(() => ({}))) as VerifyResp;
      if (!r.ok) throw new Error((j as any)?.error ?? "Verify failed");
      setVerify(j);
    } catch (e: any) {
      setErr(e?.message ?? "Verify failed");
    } finally {
      setVerifyLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return events.filter((e) => {
      const cat = categoryOf(e.action);
      const okCat = filter === "all" || cat === filter;
      const okQ =
        !qq ||
        e.action.toLowerCase().includes(qq) ||
        (e.metaJson || "").toLowerCase().includes(qq);
      return okCat && okQ;
    });
  }, [events, filter, q]);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Audit Log</h1>
          <div className="text-sm text-zinc-400">
            View recent events and verify the hash chain integrity.
          </div>
        </div>

        <div className="flex gap-2">
          <button
            className="rounded-xl border border-zinc-700 px-4 py-2 text-sm hover:bg-zinc-900"
            onClick={load}
          >
            {loading ? "Loading..." : "Refresh"}
          </button>
          <button
            className="rounded-xl bg-white text-black px-4 py-2 text-sm font-medium"
            onClick={runVerify}
            disabled={verifyLoading}
          >
            {verifyLoading ? "Verifying..." : "Verify integrity"}
          </button>
        </div>
      </div>

      {verify && (
        <div
          className={`rounded-2xl border p-4 ${
            verify.ok
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/30 bg-rose-500/10 text-rose-200"
          }`}
        >
          {verify.ok ? (
            <div>✅ Chain OK • {verify.count} events verified</div>
          ) : (
            <div>
              ❌ Chain broken at <span className="font-semibold">{verify.brokenAt}</span>
              <div className="text-xs opacity-80 mt-1">
                expected prevHash {verify.expectedPrevHash} • got {verify.gotPrevHash}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4 space-y-3">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div className="text-sm text-zinc-400">{filtered.length} / {events.length} events</div>

          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <input
              className="rounded-xl bg-zinc-950 border border-zinc-800 px-4 py-2 outline-none text-sm"
              placeholder="Search action/meta..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select
              className="rounded-xl bg-zinc-950 border border-zinc-800 px-4 py-2 outline-none text-sm"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">all</option>
              <option value="auth">auth</option>
              <option value="vault">vault</option>
              <option value="trustee">trustee</option>
              <option value="release">release</option>
              <option value="other">other</option>
            </select>
            <button
              className="rounded-xl border border-zinc-700 px-4 py-2 text-sm hover:bg-zinc-900"
              onClick={() => {
                setQ("");
                setFilter("all");
              }}
            >
              Clear
            </button>
          </div>
        </div>

        {err && <div className="text-sm text-rose-300">{err}</div>}

        <div className="overflow-x-auto rounded-2xl border border-zinc-800">
          <table className="min-w-[900px] w-full text-sm">
            <thead className="bg-zinc-950/50 text-zinc-300">
              <tr>
                <th className="text-left px-4 py-3">Time</th>
                <th className="text-left px-4 py-3">Action</th>
                <th className="text-left px-4 py-3">Category</th>
                <th className="text-left px-4 py-3">Meta</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => {
                const open = openId === e.id;
                return (
                  <tr key={e.id} className="border-t border-zinc-800 align-top">
                    <td className="px-4 py-3 text-zinc-300 whitespace-nowrap">
                      {new Date(e.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-zinc-100">{e.action}</div>
                      <div className="text-xs text-zinc-500 break-all">hash: {e.hash}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-full border border-zinc-700 px-2 py-1 text-xs text-zinc-300">
                        {categoryOf(e.action)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        className="rounded-xl border border-zinc-700 px-3 py-2 text-xs hover:bg-zinc-900"
                        onClick={() => setOpenId(open ? null : e.id)}
                      >
                        {open ? "Hide" : "View"}
                      </button>

                      {open && (
                        <pre className="mt-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs whitespace-pre-wrap">
                          {prettyJson(e.metaJson)}
                        </pre>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr className="border-t border-zinc-800">
                  <td className="px-4 py-6 text-zinc-500" colSpan={4}>
                    No events.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}