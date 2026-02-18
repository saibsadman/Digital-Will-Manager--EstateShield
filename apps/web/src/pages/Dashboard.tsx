import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  b64ToBytes,
  bytesToB64,
  decryptVaultKey,
  decryptWithVaultKey,
  encryptWithVaultKey,
  type VaultBundle,
} from "../lib/crypto";

import { PageShell } from "../components/layout/PageShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import { Badge } from "../components/ui/badge";
import { Progress } from "../components/ui/progress";

type DeadmanConfig = {
  checkInDays: number;
  graceDays: number;
  approvalsRequired: number;
  active: boolean;
  lastCheckIn: string;
};

type ApiVaultItem = {
  id: string;
  title: string;
  category: string;
  encB64: string;
  ivB64: string;
  tagB64: string;
  createdAt: string;
  updatedAt: string;
  version: number;
};

type PlainVaultData = {
  username?: string;
  password?: string;
  url?: string;
  notes?: string;
};

type DeadmanBadge = "SAFE" | "GRACE" | "TRIGGERED";

type ApiAttachmentListRow = {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  createdAt: string;
};

function msToCountdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${d}d ${h}h ${m}m`;
}

function msToMMSS(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const mm = String(Math.floor(total / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function stringifyApiError(j: any) {
  if (!j) return "Request failed";
  if (typeof j?.error === "string") return j.error;
  if (typeof j?.message === "string") return j.message;
  try {
    return JSON.stringify(j?.error ?? j);
  } catch {
    return "Request failed";
  }
}

function genStrongPassword(len = 18) {
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*()-_=+[]{}:,.?";
  const buf = crypto.getRandomValues(new Uint8Array(len));
  let s = "";
  for (let i = 0; i < buf.length; i++) s += alphabet[buf[i] % alphabet.length];
  return s;
}

export default function Dashboard() {
  const nav = useNavigate();
  const token = localStorage.getItem("token") || "";

  const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
  const apiUrl = (p: string) => `${API_BASE}${p.startsWith("/") ? p : `/${p}`}`;

  const vaultBundle: VaultBundle | null = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("vaultBundle") || "null");
    } catch {
      return null;
    }
  }, []);

  // Deadman
  const [cfg, setCfg] = useState<DeadmanConfig | null>(null);
  const [deadmanErr, setDeadmanErr] = useState<string | null>(null);

  // Vault meta + decrypted map
  const [vaultMeta, setVaultMeta] = useState<ApiVaultItem[]>([]);
  const [decMap, setDecMap] = useState<Record<string, PlainVaultData | null>>({});
  const [loadingVault, setLoadingVault] = useState(false);

  // Unlock session state
  const [vaultKeyB64, setVaultKeyB64] = useState<string | null>(() => sessionStorage.getItem("vaultKeyB64"));
  const vaultUnlocked = Boolean(vaultKeyB64);

  // Unlock UI
  const [unlockPw, setUnlockPw] = useState("");
  const [unlockMsg, setUnlockMsg] = useState<string | null>(null);
  const unlockInputRef = useRef<HTMLInputElement | null>(null);

  // Create/Edit item UI
  const [editingId, setEditingId] = useState<string | null>(null);
  const formTopRef = useRef<HTMLDivElement | null>(null);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("credentials");
  const [username, setUsername] = useState("");
  const [pw, setPw] = useState("");
  const [url, setUrl] = useState("");
  const [notes, setNotes] = useState("");

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<ApiVaultItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // List UI
  const [search, setSearch] = useState("");
  const [filterCat, setFilterCat] = useState<string>("all");
  const [reveal, setReveal] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);

  // Item details modal (WOW)
  const [activeItemId, setActiveItemId] = useState<string | null>(null);

  // Auto-lock
  const AUTO_LOCK_MS = 10 * 60 * 1000;
  const [autoLeftMs, setAutoLeftMs] = useState<number | null>(null);
  const autoExpiryRef = useRef<number | null>(null);
  const autoTimeoutRef = useRef<number | null>(null);
  const autoIntervalRef = useRef<number | null>(null);

  // Attachments
  const [attachmentsEnabled, setAttachmentsEnabled] = useState(true);
  const [attachments, setAttachments] = useState<ApiAttachmentListRow[]>([]);
  const [attLoading, setAttLoading] = useState(false);
  const [attUploading, setAttUploading] = useState(false);
  const [attFile, setAttFile] = useState<File | null>(null);
  const [attDragging, setAttDragging] = useState(false);
  const [attDownloadingId, setAttDownloadingId] = useState<string | null>(null);
  const [attDeletingId, setAttDeletingId] = useState<string | null>(null);

  function getVaultKeyBytes(): Uint8Array | null {
    const b64 = sessionStorage.getItem("vaultKeyB64");
    if (!b64) return null;
    return b64ToBytes(b64);
  }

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

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setCategory("credentials");
    setUsername("");
    setPw("");
    setUrl("");
    setNotes("");
  }

  // ------------------------
  // Auto-lock helpers
  // ------------------------
  function clearAutoLockTimers() {
    if (autoTimeoutRef.current) {
      window.clearTimeout(autoTimeoutRef.current);
      autoTimeoutRef.current = null;
    }
    if (autoIntervalRef.current) {
      window.clearInterval(autoIntervalRef.current);
      autoIntervalRef.current = null;
    }
    autoExpiryRef.current = null;
    setAutoLeftMs(null);
  }

  function armAutoLock() {
    if (!vaultUnlocked) return;

    autoExpiryRef.current = Date.now() + AUTO_LOCK_MS;
    setAutoLeftMs(AUTO_LOCK_MS);

    if (autoTimeoutRef.current) window.clearTimeout(autoTimeoutRef.current);
    autoTimeoutRef.current = window.setTimeout(() => {
      lockVault(true);
    }, AUTO_LOCK_MS);

    if (!autoIntervalRef.current) {
      autoIntervalRef.current = window.setInterval(() => {
        if (!autoExpiryRef.current) return;
        const left = autoExpiryRef.current - Date.now();
        setAutoLeftMs(Math.max(0, left));
        if (left <= 0) {
          if (autoIntervalRef.current) {
            window.clearInterval(autoIntervalRef.current);
            autoIntervalRef.current = null;
          }
        }
      }, 1000);
    }
  }

  // ------------------------
  // Deadman
  // ------------------------
  async function ensureDeadmanConfig() {
    const r = await fetch(apiUrl("/api/deadman/config"), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!r.ok) return;

    const j = await r.json();
    if (j) {
      setCfg(j);
      return;
    }

    await fetch(apiUrl("/api/deadman/config"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        checkInDays: 30,
        graceDays: 7,
        approvalsRequired: 1,
        active: true,
      }),
    });

    const r2 = await fetch(apiUrl("/api/deadman/config"), {
      headers: { Authorization: `Bearer ${token}` },
    });
    const j2 = await r2.json().catch(() => null);
    setCfg(j2);
  }

  async function loadDeadman() {
    setDeadmanErr(null);
    const r = await fetch(apiUrl("/api/deadman/config"), {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      setDeadmanErr(j?.error ?? "Failed to load deadman config");
      setCfg(null);
      return;
    }

    const j = await r.json().catch(() => null);
    if (!j) {
      await ensureDeadmanConfig();
      return;
    }
    setCfg(j);
  }

  async function checkIn() {
    setDeadmanErr(null);

    const r = await fetch(apiUrl("/api/deadman/check-in"), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!r.ok) {
      await ensureDeadmanConfig();
      const r2 = await fetch(apiUrl("/api/deadman/check-in"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!r2.ok) {
        const j = await r2.json().catch(() => ({}));
        setDeadmanErr(j?.error ?? "Check-in failed");
        return;
      }
    }

    showToast("Checked in ✅");
    await loadDeadman();
  }

  const deadmanDerived = useMemo(() => {
    if (!cfg?.lastCheckIn) return null;

    const last = new Date(cfg.lastCheckIn);
    const due = new Date(last.getTime() + cfg.checkInDays * 24 * 60 * 60 * 1000);
    const graceEnd = new Date(due.getTime() + cfg.graceDays * 24 * 60 * 60 * 1000);

    const now = new Date();

    let badge: DeadmanBadge = "SAFE";
    if (now.getTime() > due.getTime() && now.getTime() <= graceEnd.getTime()) badge = "GRACE";
    if (now.getTime() > graceEnd.getTime()) badge = "TRIGGERED";

    const nextMs =
      badge === "SAFE"
        ? due.getTime() - now.getTime()
        : badge === "GRACE"
        ? graceEnd.getTime() - now.getTime()
        : 0;

    const totalWindowMs =
      badge === "SAFE"
        ? cfg.checkInDays * 24 * 60 * 60 * 1000
        : cfg.graceDays * 24 * 60 * 60 * 1000;

    const leftPct = totalWindowMs > 0 ? Math.round((nextMs / totalWindowMs) * 100) : 0;

    return { last, due, graceEnd, badge, nextMs, leftPct };
  }, [cfg]);

  // ------------------------
  // Vault
  // ------------------------
  async function loadVaultMeta() {
    setLoadingVault(true);
    try {
      const r = await fetch(apiUrl("/api/vault/items"), {
        headers: { Authorization: `Bearer ${token}` },
      });

      const j = await r.json().catch(() => []);
      if (!r.ok) throw new Error((j as any)?.error ?? "Failed to load vault items");

      setVaultMeta(j as ApiVaultItem[]);
    } catch (e: any) {
      showToast(e?.message ?? "Vault list load failed");
      setVaultMeta([]);
    } finally {
      setLoadingVault(false);
    }
  }

  async function decryptVisibleItems() {
    const vaultKey = getVaultKeyBytes();
    if (!vaultKey) {
      setDecMap({});
      return;
    }

    const map: Record<string, PlainVaultData | null> = {};
    for (const it of vaultMeta) {
      try {
        const plainBytes = await decryptWithVaultKey(vaultKey, {
          ivB64: it.ivB64,
          encB64: it.encB64,
          tagB64: it.tagB64,
        });
        const text = new TextDecoder().decode(plainBytes);
        map[it.id] = JSON.parse(text) as PlainVaultData;
      } catch {
        map[it.id] = { notes: "⚠️ Decrypt failed (wrong key or corrupted item)" };
      }
    }
    setDecMap(map);
  }

  async function unlockVault(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setUnlockMsg(null);

    if (!vaultBundle) {
      setUnlockMsg("Missing vault bundle. Please login again.");
      return;
    }

    try {
      const vk = await decryptVaultKey(unlockPw, vaultBundle);
      const b64 = bytesToB64(vk);
      sessionStorage.setItem("vaultKeyB64", b64);
      setVaultKeyB64(b64);
      setUnlockPw("");
      setUnlockMsg("Vault unlocked ✅");
      showToast("Vault unlocked ✅");

      armAutoLock();
      await decryptVisibleItems();
    } catch {
      setUnlockMsg("Unlock failed. Wrong password or corrupted vault bundle.");
    }
  }

  function lockVault(auto = false) {
    sessionStorage.removeItem("vaultKeyB64");
    setVaultKeyB64(null);
    setDecMap({});
    setReveal({});
    setActiveItemId(null);
    setUnlockMsg(auto ? "Auto-locked (inactive)." : "Vault locked.");
    clearAutoLockTimers();
    resetForm();
    showToast(auto ? "Auto-locked 🔒" : "Vault locked.");
  }

  function requireUnlock(reason: string) {
    showToast(reason);
    unlockInputRef.current?.focus();
  }

  function onUserActivity() {
    if (!vaultUnlocked) return;
    armAutoLock();
  }

  function toggleReveal(id: string) {
    if (!vaultUnlocked) {
      requireUnlock("Unlock vault to reveal secrets.");
      return;
    }
    armAutoLock();
    setReveal((m) => ({ ...m, [id]: !m[id] }));
  }

  async function startEdit(it: ApiVaultItem) {
    const vaultKey = getVaultKeyBytes();
    if (!vaultKey) {
      requireUnlock("Unlock vault to edit items.");
      return;
    }

    armAutoLock();

    let data = decMap[it.id];
    if (!data) {
      try {
        const plainBytes = await decryptWithVaultKey(vaultKey, {
          ivB64: it.ivB64,
          encB64: it.encB64,
          tagB64: it.tagB64,
        });
        data = JSON.parse(new TextDecoder().decode(plainBytes)) as PlainVaultData;
      } catch {
        data = {};
      }
    }

    setEditingId(it.id);
    setTitle(it.title);
    setCategory(it.category);
    setUsername(data?.username ?? "");
    setPw(data?.password ?? "");
    setUrl(data?.url ?? "");
    setNotes(data?.notes ?? "");

    formTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function submitItem(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const vaultKey = getVaultKeyBytes();
    if (!vaultKey) {
      requireUnlock("Vault is locked. Unlock it first.");
      return;
    }

    armAutoLock();

    const payload: PlainVaultData = { username, password: pw, url, notes };
    const plainBytes = new TextEncoder().encode(JSON.stringify(payload));
    const enc = await encryptWithVaultKey(vaultKey, plainBytes);

    const isEdit = Boolean(editingId);
    const endpoint = isEdit ? apiUrl(`/api/vault/items/${editingId}`) : apiUrl("/api/vault/items");
    const method = isEdit ? "PUT" : "POST";

    const r = await fetch(endpoint, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title,
        category,
        encB64: enc.encB64,
        ivB64: enc.ivB64,
        tagB64: enc.tagB64,
      }),
    });

    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      showToast(stringifyApiError(j) ?? (isEdit ? "Update failed" : "Create failed"));
      return;
    }

    showToast(isEdit ? "Updated ✅" : "Saved ✅");
    resetForm();
    await loadVaultMeta();
    await decryptVisibleItems();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;

    const vaultKey = getVaultKeyBytes();
    if (!vaultKey) {
      setDeleteTarget(null);
      requireUnlock("Unlock vault to delete items.");
      return;
    }

    armAutoLock();
    setDeleting(true);
    try {
      const r = await fetch(apiUrl(`/api/vault/items/${deleteTarget.id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(stringifyApiError(j) ?? "Delete failed");

      showToast("Deleted 🗑️");
      setDeleteTarget(null);
      if (editingId === deleteTarget.id) resetForm();

      await loadVaultMeta();
      await decryptVisibleItems();
    } catch (e: any) {
      showToast(e?.message ?? "Delete failed");
    } finally {
      setDeleting(false);
    }
  }

  // ------------------------
  // Attachments
  // ------------------------
  async function loadAttachments() {
    setAttLoading(true);
    try {
      const r = await fetch(apiUrl("/api/vault/attachments"), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (r.status === 404) {
        setAttachmentsEnabled(false);
        setAttachments([]);
        return;
      }

      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(stringifyApiError(j) ?? "Failed to load attachments");

      const list = Array.isArray(j?.attachments) ? (j.attachments as ApiAttachmentListRow[]) : [];
      setAttachments(list);
      setAttachmentsEnabled(true);
    } catch (e: any) {
      showToast(e?.message ?? "Attachments load failed");
    } finally {
      setAttLoading(false);
    }
  }

  async function uploadAttachment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const vaultKey = getVaultKeyBytes();
    if (!vaultKey) return requireUnlock("Unlock vault to upload attachments.");
    if (!attFile) return;

    if (attFile.size > 25 * 1024 * 1024) {
      showToast("Max file size is 25MB.");
      return;
    }

    armAutoLock();
    setAttUploading(true);

    try {
      const bytes = new Uint8Array(await attFile.arrayBuffer());
      const enc = await encryptWithVaultKey(vaultKey, bytes);

      const r = await fetch(apiUrl("/api/vault/attachments"), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filename: attFile.name,
          mimeType: attFile.type || "application/octet-stream",
          size: attFile.size,
          encB64: enc.encB64,
          ivB64: enc.ivB64,
          tagB64: enc.tagB64,
        }),
      });

      if (r.status === 404) {
        setAttachmentsEnabled(false);
        showToast("Attachments API not enabled yet (backend missing).");
        return;
      }

      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(stringifyApiError(j) ?? "Upload failed");

      showToast("Uploaded ✅");
      setAttFile(null);
      await loadAttachments();
    } catch (e: any) {
      showToast(e?.message ?? "Upload failed");
    } finally {
      setAttUploading(false);
    }
  }

  async function downloadAttachment(row: ApiAttachmentListRow) {
    const vaultKey = getVaultKeyBytes();
    if (!vaultKey) return requireUnlock("Unlock vault to download attachments.");

    armAutoLock();
    setAttDownloadingId(row.id);

    try {
      const r = await fetch(apiUrl(`/api/vault/attachments/${row.id}`), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (r.status === 404) {
        setAttachmentsEnabled(false);
        showToast("Attachments API not enabled yet (backend missing).");
        return;
      }

      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(stringifyApiError(j) ?? "Download failed");

      const att = j?.attachment;
      if (!att?.encB64 || !att?.ivB64 || !att?.tagB64) {
        throw new Error("Attachment payload missing enc/iv/tag");
      }

      const plain = await decryptWithVaultKey(vaultKey, {
        ivB64: att.ivB64,
        encB64: att.encB64,
        tagB64: att.tagB64,
      });

      const blob = new Blob([plain], { type: att.mimeType || "application/octet-stream" });
      const urlObj = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = urlObj;
      a.download = att.filename || "download";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(urlObj), 1000);

      showToast("Decrypted + downloaded ✅");
    } catch (e: any) {
      showToast(e?.message ?? "Decrypt/download failed");
    } finally {
      setAttDownloadingId(null);
    }
  }

  async function deleteAttachment(row: ApiAttachmentListRow) {
    const vaultKey = getVaultKeyBytes();
    if (!vaultKey) return requireUnlock("Unlock vault to delete attachments.");

    armAutoLock();
    setAttDeletingId(row.id);

    try {
      const r = await fetch(apiUrl(`/api/vault/attachments/${row.id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(stringifyApiError(j) ?? "Delete failed");

      showToast("Deleted 🗑️");
      await loadAttachments();
    } catch (e: any) {
      showToast(e?.message ?? "Delete failed");
    } finally {
      setAttDeletingId(null);
    }
  }

  // Category options from existing data
  const categoryOptions = useMemo(() => {
    const s = new Set<string>();
    for (const it of vaultMeta) s.add(it.category);
    return ["all", ...Array.from(s).sort()];
  }, [vaultMeta]);

  const filteredMeta = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vaultMeta.filter((it) => {
      const matchQ =
        !q || it.title.toLowerCase().includes(q) || it.category.toLowerCase().includes(q);
      const matchCat = filterCat === "all" || it.category === filterCat;
      return matchQ && matchCat;
    });
  }, [vaultMeta, search, filterCat]);

  const vaultMetaSig = useMemo(
    () => vaultMeta.map((it) => `${it.id}:${it.updatedAt}:${it.version}`).join("|"),
    [vaultMeta]
  );

  const stats = useMemo(() => {
    const cats = new Set(vaultMeta.map((x) => x.category));
    const attBytes = attachments.reduce((a, x) => a + (x.size || 0), 0);
    return {
      items: vaultMeta.length,
      categories: cats.size,
      attachments: attachments.length,
      attBytes,
    };
  }, [vaultMeta, attachments]);

  const autoPct = useMemo(() => {
    if (!vaultUnlocked || autoLeftMs === null) return 0;
    return Math.round((autoLeftMs / AUTO_LOCK_MS) * 100);
  }, [vaultUnlocked, autoLeftMs]);

  const deadmanBadgeVariant = useMemo(() => {
    const b = deadmanDerived?.badge;
    if (!b) return "neutral" as const;
    if (b === "SAFE") return "good" as const;
    if (b === "GRACE") return "warn" as const;
    return "bad" as const;
  }, [deadmanDerived]);

  const activeItem = useMemo(() => {
    if (!activeItemId) return null;
    const meta = vaultMeta.find((x) => x.id === activeItemId) || null;
    const data = meta ? decMap[meta.id] ?? null : null;
    return meta ? { meta, data } : null;
  }, [activeItemId, vaultMeta, decMap]);

  // ------------------------
  // Mount effects
  // ------------------------
  useEffect(() => {
    if (!token) {
      window.location.href = "/login";
      return;
    }
    loadDeadman();
    loadVaultMeta();
    loadAttachments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    decryptVisibleItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaultKeyB64, vaultMetaSig]);

  // Auto-lock listeners
  useEffect(() => {
    if (!vaultUnlocked) {
      clearAutoLockTimers();
      return;
    }

    armAutoLock();

    const events: (keyof WindowEventMap)[] = [
      "mousemove",
      "mousedown",
      "keydown",
      "scroll",
      "touchstart",
    ];
    for (const ev of events) window.addEventListener(ev, onUserActivity, { passive: true });

    const onBeforeUnload = () => {
      sessionStorage.removeItem("vaultKeyB64");
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", onBeforeUnload);

    return () => {
      for (const ev of events) window.removeEventListener(ev, onUserActivity as any);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", onBeforeUnload);
      clearAutoLockTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaultUnlocked]);

  // Keyboard shortcut: Ctrl/Cmd + K focuses search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const isMac = navigator.platform.toLowerCase().includes("mac");
      const mod = isMac ? e.metaKey : e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "Escape" && activeItemId) setActiveItemId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeItemId]);

  function onPickPassword() {
    const p = genStrongPassword();
    setPw(p);
    showToast("Generated password ✅");
  }

  function onDragOver(e: React.DragEvent) {
    e.preventDefault();
    setAttDragging(true);
  }
  function onDragLeave() {
    setAttDragging(false);
  }
  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setAttDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) setAttFile(f);
  }

  return (
    <PageShell
      title="Dashboard"
      subtitle="Client-side encrypted vault + deadman switch + encrypted attachments. Server stores ciphertext only."
      actions={
        <>
          <Button variant="outline" onClick={() => loadVaultMeta()}>
            {loadingVault ? "Refreshing..." : "Refresh"}
          </Button>
          <Button variant={vaultUnlocked ? "destructive" : "outline"} onClick={() => lockVault(false)}>
            {vaultUnlocked ? "Lock now" : "Locked"}
          </Button>
        </>
      }
    >
      {/* Top row */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="relative overflow-hidden">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle>Deadman Switch</CardTitle>
                <CardDescription>Check-in schedule + grace window</CardDescription>
              </div>
              <Badge variant={deadmanBadgeVariant}>{deadmanDerived?.badge ?? "…"}</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="text-sm text-zinc-400">
              Last check-in:{" "}
              <span className="text-zinc-200">
                {cfg?.lastCheckIn ? new Date(cfg.lastCheckIn).toLocaleString() : "Loading..."}
              </span>
            </div>

            {deadmanDerived ? (
              <>
                <div className="text-sm">
                  {deadmanDerived.badge === "SAFE" ? (
                    <>
                      Next due in{" "}
                      <span className="font-semibold">{msToCountdown(deadmanDerived.nextMs)}</span>
                    </>
                  ) : deadmanDerived.badge === "GRACE" ? (
                    <>
                      Grace ends in{" "}
                      <span className="font-semibold">{msToCountdown(deadmanDerived.nextMs)}</span>
                    </>
                  ) : (
                    <span className="text-rose-200">Triggered — trustees can proceed if approvals are met.</span>
                  )}
                </div>

                <Progress value={deadmanDerived.leftPct} />
                <div className="text-xs text-zinc-500">
                  Due {deadmanDerived.due.toLocaleString()} • Grace ends {deadmanDerived.graceEnd.toLocaleString()}
                </div>
              </>
            ) : (
              <div className="text-sm text-zinc-500">Loading schedule…</div>
            )}

            {deadmanErr && <div className="text-sm text-rose-200">{deadmanErr}</div>}

            <div className="flex gap-2">
              <Button onClick={checkIn} className="flex-1">
                Check-in now
              </Button>
              <Button variant="outline" onClick={loadDeadman}>
                Reload
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="relative overflow-hidden">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle>Vault Session</CardTitle>
                <CardDescription>Unlock happens in your browser</CardDescription>
              </div>
              <Badge variant={vaultUnlocked ? "good" : "neutral"}>{vaultUnlocked ? "UNLOCKED" : "LOCKED"}</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="text-sm text-zinc-400">
              Auto-lock:{" "}
              {vaultUnlocked && autoLeftMs !== null ? (
                <span className="text-zinc-200">
                  in <span className="font-semibold">{msToMMSS(autoLeftMs)}</span>
                </span>
              ) : (
                <span className="text-zinc-500">—</span>
              )}
            </div>

            <Progress value={vaultUnlocked ? autoPct : 0} />

            {!vaultUnlocked ? (
              <form onSubmit={unlockVault} className="space-y-3">
                <Input
                  ref={unlockInputRef}
                  placeholder="Account password to unlock vault"
                  type="password"
                  value={unlockPw}
                  onChange={(e) => setUnlockPw(e.target.value)}
                  required
                />
                <Button className="w-full" size="lg">
                  Unlock vault
                </Button>
                {unlockMsg && <div className="text-sm text-zinc-200">{unlockMsg}</div>}
              </form>
            ) : (
              <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-4">
                <div className="text-sm text-zinc-200 font-medium">Unlocked ✅</div>
                <div className="mt-1 text-xs text-zinc-500">
                  Tip: Press <span className="text-zinc-300">Ctrl/⌘ + K</span> to focus search.
                </div>
                <div className="mt-3 flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={() => setActiveItemId(null)}>
                    Close details
                  </Button>
                  <Button variant="destructive" className="flex-1" onClick={() => lockVault(false)}>
                    Lock now
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="relative overflow-hidden">
          <CardHeader>
            <CardTitle>At a glance</CardTitle>
            <CardDescription>Quick stats + shortcuts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-4">
                <div className="text-xs text-zinc-500">Vault items</div>
                <div className="mt-1 text-2xl font-semibold">{stats.items}</div>
              </div>
              <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-4">
                <div className="text-xs text-zinc-500">Categories</div>
                <div className="mt-1 text-2xl font-semibold">{stats.categories}</div>
              </div>
              <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-4">
                <div className="text-xs text-zinc-500">Attachments</div>
                <div className="mt-1 text-2xl font-semibold">{stats.attachments}</div>
              </div>
              <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-4">
                <div className="text-xs text-zinc-500">Attachment size</div>
                <div className="mt-1 text-2xl font-semibold">{formatBytes(stats.attBytes)}</div>
              </div>
            </div>

            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => nav("/trustees")}>
                Manage trustees
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => nav("/audit")}>
                View audit
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <div ref={formTopRef} />

      {/* Create / Edit */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <CardTitle>{editingId ? "Edit encrypted item" : "Create encrypted item"}</CardTitle>
              <CardDescription>
                Data is encrypted in-browser with your vault key. Server receives ciphertext + IV + tag.
              </CardDescription>
            </div>

            {editingId ? (
              <Button variant="outline" onClick={resetForm}>
                Cancel edit
              </Button>
            ) : (
              <Button variant="outline" onClick={() => setPw(genStrongPassword())}>
                Generate password
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent>
          {!vaultUnlocked && (
            <div className="mb-4 rounded-2xl border border-zinc-800/70 bg-zinc-950/40 p-4 text-sm text-zinc-300">
              <span className="font-medium">Locked:</span> unlock the vault to create/edit items.
            </div>
          )}

          <form onSubmit={submitItem} className="grid gap-3 md:grid-cols-2">
            <Input
              className="md:col-span-2"
              placeholder="Item title (e.g., Gmail, Binance)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              onFocus={() => vaultUnlocked && armAutoLock()}
            />

            <select
              className="w-full rounded-xl bg-zinc-950/40 border border-zinc-800/80 px-4 py-3 text-sm outline-none focus:border-zinc-600 focus:ring-2 focus:ring-white/10"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              onFocus={() => vaultUnlocked && armAutoLock()}
            >
              <option value="credentials">credentials</option>
              <option value="document">document</option>
              <option value="crypto">crypto</option>
              <option value="note">note</option>
            </select>

            <Input
              placeholder="Username / email"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onFocus={() => vaultUnlocked && armAutoLock()}
            />

            <div className="md:col-span-2 grid gap-3 md:grid-cols-2">
              <Input
                placeholder="Password / secret"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                onFocus={() => vaultUnlocked && armAutoLock()}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onPickPassword();
                  armAutoLock();
                }}
              >
                Generate strong password
              </Button>
            </div>

            <Input
              className="md:col-span-2"
              placeholder="URL (optional)"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onFocus={() => vaultUnlocked && armAutoLock()}
            />

            <Textarea
              className="md:col-span-2 min-h-[110px]"
              placeholder="Notes (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onFocus={() => vaultUnlocked && armAutoLock()}
            />

            <Button disabled={!vaultUnlocked} className="md:col-span-2" size="lg">
              {editingId ? "Update item" : "Save encrypted item"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Vault Items */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <CardTitle>Vault items</CardTitle>
              <CardDescription>
                {filteredMeta.length} / {vaultMeta.length} items • Search with{" "}
                <span className="text-zinc-300">Ctrl/⌘ + K</span>
              </CardDescription>
            </div>

            <div className="flex flex-col gap-2 md:flex-row md:items-center">
              <Input
                ref={searchRef}
                className="md:w-[280px]"
                placeholder="Search title/category…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                className="w-full md:w-[190px] rounded-xl bg-zinc-950/40 border border-zinc-800/80 px-4 py-3 text-sm outline-none focus:border-zinc-600 focus:ring-2 focus:ring-white/10"
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
              >
                {categoryOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setFilterCat("all");
                }}
              >
                Clear
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {vaultMeta.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-6 text-sm text-zinc-400">
              No items yet. Create your first encrypted item above.
            </div>
          ) : filteredMeta.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-6 text-sm text-zinc-400">
              No matches. Try a different search or category.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-zinc-800/70">
              <table className="min-w-[1100px] w-full text-sm">
                <thead className="bg-zinc-950/40 text-zinc-300">
                  <tr>
                    <th className="text-left px-4 py-3">Item</th>
                    <th className="text-left px-4 py-3">Category</th>
                    <th className="text-left px-4 py-3">Username</th>
                    <th className="text-left px-4 py-3">Password</th>
                    <th className="text-left px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMeta.map((it) => {
                    const data = decMap[it.id] ?? null;
                    const isRevealed = Boolean(reveal[it.id]);
                    const user = data?.username ?? "";
                    const pass = data?.password ?? "";
                    const canSeeSecrets = vaultUnlocked && Boolean(data);

                    return (
                      <tr key={it.id} className="border-t border-zinc-800/70 hover:bg-zinc-950/20">
                        <td className="px-4 py-3">
                          <div className="font-medium text-zinc-100">{it.title}</div>
                          <div className="text-xs text-zinc-500">Updated {new Date(it.updatedAt).toLocaleString()}</div>
                        </td>

                        <td className="px-4 py-3">
                          <Badge variant="neutral">{it.category}</Badge>
                        </td>

                        <td className="px-4 py-3">
                          {!canSeeSecrets ? (
                            <span className="text-zinc-500">Locked</span>
                          ) : user ? (
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate max-w-[260px]">{user}</span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  armAutoLock();
                                  copy(user);
                                }}
                              >
                                Copy
                              </Button>
                            </div>
                          ) : (
                            <span className="text-zinc-500">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3">
                          {!canSeeSecrets ? (
                            <span className="text-zinc-500">Locked</span>
                          ) : pass ? (
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate max-w-[260px]">{isRevealed ? pass : "••••••••••"}</span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  armAutoLock();
                                  if (!vaultUnlocked) return requireUnlock("Unlock to copy secrets.");
                                  if (!isRevealed) return showToast("Reveal first to copy password.");
                                  copy(pass);
                                }}
                              >
                                Copy
                              </Button>
                            </div>
                          ) : (
                            <span className="text-zinc-500">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <Button type="button" variant="outline" size="sm" onClick={() => toggleReveal(it.id)}>
                              {reveal[it.id] ? "Hide" : "Reveal"}
                            </Button>

                            <Button type="button" variant="outline" size="sm" onClick={() => setActiveItemId(it.id)}>
                              Details
                            </Button>

                            <Button type="button" variant="outline" size="sm" onClick={() => startEdit(it)}>
                              Edit
                            </Button>

                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              onClick={() => {
                                const vk = getVaultKeyBytes();
                                if (!vk) return requireUnlock("Unlock vault to delete items.");
                                armAutoLock();
                                setDeleteTarget(it);
                              }}
                            >
                              Delete
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Attachments */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <CardTitle>Encrypted attachments</CardTitle>
              <CardDescription>
                Drop a file → encrypted in your browser → stored as ciphertext → decrypted on download.
              </CardDescription>
            </div>
            <Button variant="outline" onClick={loadAttachments} disabled={!attachmentsEnabled}>
              {attLoading ? "Loading..." : "Refresh"}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {!attachmentsEnabled ? (
            <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-6 text-sm text-zinc-400">
              Attachments API not enabled yet.
            </div>
          ) : (
            <>
              <form onSubmit={uploadAttachment} className="space-y-3">
                <div
                  className={[
                    "rounded-2xl border border-dashed p-5 transition",
                    attDragging ? "border-white/40 bg-white/5" : "border-zinc-800/70 bg-zinc-950/20",
                  ].join(" ")}
                  onDragOver={onDragOver}
                  onDragLeave={onDragLeave}
                  onDrop={onDrop}
                >
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <div>
                      <div className="font-medium">Drop file here</div>
                      <div className="text-sm text-zinc-400">
                        PDF / images • max 25MB • encrypted client-side
                      </div>
                    </div>

                    <label className="inline-flex cursor-pointer">
                      <input
                        className="hidden"
                        type="file"
                        accept="application/pdf,image/*"
                        onChange={(e) => setAttFile(e.target.files?.[0] ?? null)}
                      />
                      <span className="rounded-xl border border-zinc-700/70 bg-zinc-950/20 px-4 py-2 text-sm hover:bg-zinc-900/40">
                        Choose file
                      </span>
                    </label>
                  </div>

                  {attFile && (
                    <div className="mt-4 rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-4 text-sm">
                      <div className="font-medium text-zinc-100">{attFile.name}</div>
                      <div className="text-xs text-zinc-500">
                        {attFile.type || "application/octet-stream"} • {formatBytes(attFile.size)}
                      </div>
                    </div>
                  )}
                </div>

                <Button disabled={!vaultUnlocked || !attFile || attUploading} className="w-full" size="lg">
                  {attUploading ? "Encrypting + uploading..." : "Upload encrypted file"}
                </Button>

                {!vaultUnlocked && (
                  <div className="text-xs text-zinc-400">
                    Unlock required to upload/download attachments.
                  </div>
                )}
              </form>

              {attachments.length === 0 ? (
                <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-6 text-sm text-zinc-400">
                  No attachments yet.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-zinc-800/70">
                  <table className="min-w-[980px] w-full text-sm">
                    <thead className="bg-zinc-950/40 text-zinc-300">
                      <tr>
                        <th className="text-left px-4 py-3">File</th>
                        <th className="text-left px-4 py-3">Type</th>
                        <th className="text-left px-4 py-3">Size</th>
                        <th className="text-left px-4 py-3">Uploaded</th>
                        <th className="text-left px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attachments.map((a) => (
                        <tr key={a.id} className="border-t border-zinc-800/70 hover:bg-zinc-950/20">
                          <td className="px-4 py-3">
                            <div className="font-medium text-zinc-100">{a.filename}</div>
                          </td>
                          <td className="px-4 py-3 text-zinc-300">{a.mimeType || "—"}</td>
                          <td className="px-4 py-3 text-zinc-300">{formatBytes(a.size)}</td>
                          <td className="px-4 py-3 text-zinc-400">
                            {a.createdAt ? new Date(a.createdAt).toLocaleString() : "—"}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => downloadAttachment(a)}
                                disabled={!vaultUnlocked || attDownloadingId === a.id}
                              >
                                {attDownloadingId === a.id ? "Decrypting..." : "Download"}
                              </Button>

                              <Button
                                type="button"
                                variant="destructive"
                                size="sm"
                                onClick={() => deleteAttachment(a)}
                                disabled={!vaultUnlocked || attDeletingId === a.id}
                              >
                                {attDeletingId === a.id ? "Deleting..." : "Delete"}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Item details modal */}
      {activeItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-zinc-800/70 bg-zinc-950 shadow-xl">
            <div className="p-5 border-b border-zinc-800/70 flex items-start justify-between gap-3">
              <div>
                <div className="text-lg font-semibold">{activeItem.meta.title}</div>
                <div className="text-sm text-zinc-400">
                  {activeItem.meta.category} • Updated {new Date(activeItem.meta.updatedAt).toLocaleString()}
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => startEdit(activeItem.meta)}>
                  Edit
                </Button>
                <Button variant="outline" onClick={() => setActiveItemId(null)}>
                  Close
                </Button>
              </div>
            </div>

            <div className="p-5 space-y-3">
              {!vaultUnlocked ? (
                <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-4 text-sm text-zinc-300">
                  Unlock the vault to view decrypted fields.
                </div>
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/20 p-4">
                      <div className="text-xs text-zinc-500">Username</div>
                      <div className="mt-1 text-sm text-zinc-100 break-all">
                        {activeItem.data?.username || "—"}
                      </div>
                      {activeItem.data?.username && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="mt-2"
                          onClick={() => copy(activeItem.data!.username!)}
                        >
                          Copy
                        </Button>
                      )}
                    </div>

                    <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/20 p-4">
                      <div className="text-xs text-zinc-500">Password</div>
                      <div className="mt-1 text-sm text-zinc-100 break-all">
                        {reveal[activeItem.meta.id]
                          ? activeItem.data?.password || "—"
                          : activeItem.data?.password
                          ? "••••••••••"
                          : "—"}
                      </div>
                      <div className="mt-2 flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => toggleReveal(activeItem.meta.id)}
                          disabled={!activeItem.data?.password}
                        >
                          {reveal[activeItem.meta.id] ? "Hide" : "Reveal"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (!reveal[activeItem.meta.id]) return showToast("Reveal first to copy password.");
                            if (activeItem.data?.password) copy(activeItem.data.password);
                          }}
                          disabled={!activeItem.data?.password}
                        >
                          Copy
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/20 p-4">
                    <div className="text-xs text-zinc-500">URL</div>
                    <div className="mt-1 text-sm text-zinc-100 break-all">{activeItem.data?.url || "—"}</div>
                    {activeItem.data?.url && (
                      <div className="mt-2 flex gap-2">
                        <Button variant="ghost" size="sm" onClick={() => copy(activeItem.data!.url!)}>
                          Copy
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => window.open(activeItem.data!.url!, "_blank")}
                        >
                          Open
                        </Button>
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/20 p-4">
                    <div className="text-xs text-zinc-500">Notes</div>
                    <div className="mt-1 text-sm text-zinc-100 whitespace-pre-wrap">
                      {activeItem.data?.notes || "—"}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete confirm modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800/70 bg-zinc-950 p-5">
            <div className="text-lg font-semibold">Delete item?</div>
            <div className="mt-2 text-sm text-zinc-400">
              This will permanently delete{" "}
              <span className="text-zinc-200 font-medium">{deleteTarget.title}</span>.
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={confirmDelete} disabled={deleting}>
                {deleting ? "Deleting..." : "Delete"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 rounded-xl border border-zinc-700/70 bg-zinc-950/90 px-4 py-2 text-sm text-zinc-100 shadow-lg">
          {toast}
        </div>
      )}
    </PageShell>
  );
}