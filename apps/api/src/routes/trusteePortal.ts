import express from "express";
import argon2 from "argon2";
import { prisma } from "../lib/db";

const router = express.Router();

// Public: trustee status
router.get("/:token", async (req, res) => {
  const { token } = req.params;

  const trustee = await prisma.trustee.findUnique({
    where: { inviteToken: token },
    select: { id: true, name: true, email: true, userId: true },
  });
  if (!trustee) return res.status(404).json({ error: "Invalid token" });

  const ev = await prisma.releaseEvent.findFirst({
    where: { userId: trustee.userId, status: { in: ["ACTIVE", "RELEASED"] } },
    orderBy: { triggeredAt: "desc" },
    include: { approvals: true },
  });

  const approvedByMe = ev ? ev.approvals.some((a) => a.trusteeId === trustee.id) : false;

  res.json({
    trustee: { name: trustee.name, email: trustee.email },
    release: ev
      ? {
          id: ev.id,
          status: ev.status,
          approvalsRequired: ev.approvalsRequired,
          approvalsCount: ev.approvalsCount,
          approvedByMe,
        }
      : null,
  });
});

// Public: approve release
router.post("/:token/approve", async (req, res) => {
  const { token } = req.params;

  const trustee = await prisma.trustee.findUnique({ where: { inviteToken: token } });
  if (!trustee) return res.status(404).json({ error: "Invalid token" });

  const ev = await prisma.releaseEvent.findFirst({
    where: { userId: trustee.userId, status: "ACTIVE" },
    orderBy: { triggeredAt: "desc" },
  });
  if (!ev) return res.status(400).json({ error: "No active release event" });

  // create approval if not exists
  await prisma.approval.upsert({
    where: { releaseEventId_trusteeId: { releaseEventId: ev.id, trusteeId: trustee.id } },
    create: { releaseEventId: ev.id, trusteeId: trustee.id },
    update: {},
  });

  // recompute count
  const count = await prisma.approval.count({ where: { releaseEventId: ev.id } });

  const updated = await prisma.releaseEvent.update({
    where: { id: ev.id },
    data: {
      approvalsCount: count,
      status: count >= ev.approvalsRequired ? "RELEASED" : "ACTIVE",
      releasedAt: count >= ev.approvalsRequired ? new Date() : null,
    },
  });

  res.json(updated);
});

// Public: access package + vault ciphertext (requires recovery code, only after RELEASED)
router.post("/:token/access", async (req, res) => {
  const { token } = req.params;
  const { code } = req.body || {};

  const trustee = await prisma.trustee.findUnique({ where: { inviteToken: token } });
  if (!trustee) return res.status(404).json({ error: "Invalid token" });

  const ev = await prisma.releaseEvent.findFirst({
    where: { userId: trustee.userId, status: "RELEASED" },
    orderBy: { triggeredAt: "desc" },
  });
  if (!ev) return res.status(403).json({ error: "Release not available yet" });

  if (!trustee.codeHash) return res.status(400).json({ error: "Recovery package not set" });
  const ok = await argon2.verify(trustee.codeHash, code || "");
  if (!ok) return res.status(401).json({ error: "Invalid recovery code" });

  const items = await prisma.vaultItem.findMany({
    where: { userId: trustee.userId },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, category: true, encB64: true, ivB64: true, tagB64: true, createdAt: true, version: true },
  });

  res.json({
    sharePackage: {
      shareKdfSaltB64: trustee.shareKdfSaltB64,
      shareKdfIterations: trustee.shareKdfIterations,
      shareEncB64: trustee.shareEncB64,
      shareIvB64: trustee.shareIvB64,
      shareTagB64: trustee.shareTagB64,
    },
    items,
    approvalsRequired: ev.approvalsRequired,
  });
});

export default router;