import express from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { prisma } from "../lib/db";

const router = express.Router();

async function getActiveOrReleased(userId: string) {
  return prisma.releaseEvent.findFirst({
    where: { userId, status: { in: ["ACTIVE", "RELEASED"] } },
    orderBy: { triggeredAt: "desc" },
    include: { approvals: true },
  });
}

// Owner: trigger a release event (demo trigger)
router.post("/trigger", requireAuth, async (req: AuthRequest, res) => {
  const userId = req.userId!;

  const existing = await prisma.releaseEvent.findFirst({
    where: { userId, status: { in: ["ACTIVE", "RELEASED"] } },
    orderBy: { triggeredAt: "desc" },
  });
  if (existing) return res.json(existing);

  // Pull approvalsRequired from your deadman config if present, else default 2
  const cfg = await prisma.deadmanConfig.findUnique({ where: { userId } }).catch(() => null as any);
  const approvalsRequired = cfg?.approvalsRequired ?? 2;

  const ev = await prisma.releaseEvent.create({
    data: {
      userId,
      approvalsRequired,
      approvalsCount: 0,
      status: "ACTIVE",
    },
  });

  res.json(ev);
});

// Owner: status (full object)
router.get("/status", requireAuth, async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const ev = await getActiveOrReleased(userId);
  if (!ev) return res.json(null);

  // keep approvalsCount consistent with real approvals
  const realCount = ev.approvals?.length ?? 0;
  if (ev.approvalsCount !== realCount) {
    const updated = await prisma.releaseEvent.update({
      where: { id: ev.id },
      data: { approvalsCount: realCount },
      include: { approvals: true },
    });
    return res.json(updated);
  }

  res.json(ev);
});

// Owner: current summary (lightweight)
router.get("/current", requireAuth, async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const ev = await getActiveOrReleased(userId);
  if (!ev) return res.json(null);

  const realCount = ev.approvals?.length ?? 0;
  if (ev.approvalsCount !== realCount) {
    await prisma.releaseEvent.update({
      where: { id: ev.id },
      data: { approvalsCount: realCount },
    });
  }

  res.json({
    id: ev.id,
    status: ev.status,
    triggeredAt: ev.triggeredAt,
    releasedAt: ev.releasedAt,
    approvalsRequired: ev.approvalsRequired,
    approvalsCount: realCount,
  });
});

export default router;