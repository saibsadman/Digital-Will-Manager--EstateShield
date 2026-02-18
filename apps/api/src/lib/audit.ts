import { createHash } from "node:crypto";

export function safeJson(obj: unknown): string {
  try {
    return JSON.stringify(obj ?? {});
  } catch {
    return "{}";
  }
}

export function computeAuditHash(input: {
  prevHash: string;
  userId: string;
  action: string;
  metaJson: string;
  ip: string;
  userAgent: string;
  createdAtIso: string;
}): string {
  const payload =
    `${input.prevHash}|${input.userId}|${input.createdAtIso}|` +
    `${input.action}|${input.ip}|${input.userAgent}|${input.metaJson}`;

  return createHash("sha256").update(payload).digest("hex");
}