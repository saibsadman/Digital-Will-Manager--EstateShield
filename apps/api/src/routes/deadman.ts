import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/db";
import { auth, AuthReq } from "../middleware/auth";

export const deadmanRouter = Router();

deadmanRouter.get("/config", auth, async (req: AuthReq, res) => {
  const cfg = await prisma.deadmanConfig.findUnique({ where: { userId: req.userId! } });
  res.json(cfg);
});

const UpdateSchema = z.object({
  checkInDays: z.number().int().min(1).max(365),
  graceDays: z.number().int().min(0).max(90),
  approvalsRequired: z.number().int().min(0).max(10),
  active: z.boolean(),
});

deadmanRouter.post("/config", auth, async (req: AuthReq, res) => {
  const parsed = UpdateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const cfg = await prisma.deadmanConfig.upsert({
    where: { userId: req.userId! },
    create: { userId: req.userId!, ...parsed.data },
    update: parsed.data,
  });

  res.json(cfg);
});

deadmanRouter.post("/check-in", auth, async (req: AuthReq, res) => {
  const cfg = await prisma.deadmanConfig.update({
    where: { userId: req.userId! },
    data: { lastCheckIn: new Date() },
  });

  res.json(cfg);
});