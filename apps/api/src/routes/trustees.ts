import express from "express";
import crypto from "node:crypto";
import argon2 from "argon2";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { prisma } from "../lib/db";

const router = express.Router();

// Owner: list trustees
router.get("/", requireAuth, async (req: AuthRequest, res) => {
  const trustees = await prisma.trustee.findMany({
    where: { userId: req.userId! },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      inviteToken: true,
      createdAt: true,
      codeHash: true,
    },
  });

  res.json(trustees);
});

// Owner: create trustee
router.post("/", requireAuth, async (req: AuthRequest, res) => {
  const { email, name } = req.body || {};
  if (!email) return res.status(400).json({ error: "email required" });

  const inviteToken = crypto.randomBytes(24).toString("hex");

  const t = await prisma.trustee.create({
    data: {
      userId: req.userId!,
      email,
      name: name || null,
      inviteToken,
    },
    select: { id: true, name: true, email: true, role: true, inviteToken: true, createdAt: true },
  });

  res.json(t);
});

// Owner: attach recovery package for a trustee (hash code server registration-side)
router.put("/:id/package", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id || "");
  if (!id) return res.status(400).json({ error: "Missing trustee id" });

  const {
    code,
    shareKdfSaltB64,
    shareKdfIterations,
    shareEncB64,
    shareIvB64,
    shareTagB64,
  } = req.body || {};

  if (!code) return res.status(400).json({ error: "code required" });

  const trustee = await prisma.trustee.findFirst({
    where: { id, userId: req.userId! },
  });

  if (!trustee) return res.status(404).json({ error: "Trustee not found" });

  const codeHash = await argon2.hash(String(code));

  await prisma.trustee.update({
    where: { id },
    data: {
      codeHash,
      shareKdfSaltB64: shareKdfSaltB64 ?? null,
      shareKdfIterations: typeof shareKdfIterations === "number" ? shareKdfIterations : null,
      shareEncB64: shareEncB64 ?? null,
      shareIvB64: shareIvB64 ?? null,
      shareTagB64: shareTagB64 ?? null,
    },
  });

  res.json({ ok: true });
});

export default router;