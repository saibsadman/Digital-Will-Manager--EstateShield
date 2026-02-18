import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/db";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { computeAuditHash, safeJson } from "../lib/audit";

const router = Router();

const testSchema = z.object({
  action: z.string().min(1).max(80),
  meta: z.unknown().optional(),
});

// POST /api/audit/test  (manual audit event - testing)
router.post("/test", requireAuth, async (req: AuthRequest, res) => {
  const parsed = testSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
  }

  const userId = req.userId!;
  const action = parsed.data.action;
  const metaJson = safeJson(parsed.data.meta);

  const ip =
    (req.headers["x-forwarded-for"]?.toString().split(",")[0]?.trim() ||
      req.ip ||
      "") ?? "";
  const userAgent = req.headers["user-agent"]?.toString() || "";

  const createdAt = new Date();

  const last = await prisma.auditEvent.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { hash: true },
  });

  const prevHash = last?.hash ?? "GENESIS";

  const hash = computeAuditHash({
    prevHash,
    userId,
    action,
    metaJson,
    ip,
    userAgent,
    createdAtIso: createdAt.toISOString(),
  });

  const event = await prisma.auditEvent.create({
    data: {
      userId,
      action,
      metaJson,
      ip,
      userAgent,
      prevHash,
      hash,
      createdAt,
    },
    select: {
      id: true,
      createdAt: true,
      action: true,
      metaJson: true,
      ip: true,
      userAgent: true,
      prevHash: true,
      hash: true,
    },
  });

  return res.json({ ok: true, event });
});

// GET /api/audit/recent  (latest 50)
router.get("/recent", requireAuth, async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const events = await prisma.auditEvent.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      createdAt: true,
      action: true,
      metaJson: true,
      ip: true,
      userAgent: true,
      prevHash: true,
      hash: true,
    },
  });
  res.json({ ok: true, events });
});

// GET /api/audit/verify  (verify hash chain)
router.get("/verify", requireAuth, async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const events = await prisma.auditEvent.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      createdAt: true,
      action: true,
      metaJson: true,
      ip: true,
      userAgent: true,
      prevHash: true,
      hash: true,
    },
  });

  let prev = "GENESIS";

  for (const e of events) {
    const expected = computeAuditHash({
      prevHash: prev,
      userId,
      action: e.action,
      metaJson: e.metaJson ?? "{}",
      ip: e.ip ?? "",
      userAgent: e.userAgent ?? "",
      createdAtIso: e.createdAt.toISOString(),
    });

    if (e.prevHash !== prev || e.hash !== expected) {
      return res.json({
        ok: false,
        brokenAt: e.id,
        expectedPrevHash: prev,
        gotPrevHash: e.prevHash,
      });
    }

    prev = e.hash;
  }

  res.json({ ok: true, count: events.length });
});

export default router;