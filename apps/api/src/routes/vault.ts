import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/db";
import { auth, AuthReq } from "../middleware/auth";

export const vaultRouter = Router();

// --------------------
// Vault Items
// --------------------
vaultRouter.get("/items", auth, async (req: AuthReq, res) => {
  const items = await prisma.vaultItem.findMany({
    where: { userId: req.userId! },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      title: true,
      category: true,
      encB64: true,
      ivB64: true,
      tagB64: true,
      createdAt: true,
      updatedAt: true,
      version: true,
    },
  });
  res.json(items);
});

const CreateItemSchema = z
  .object({
    title: z.string().min(1),
    category: z.string().min(1),
    encB64: z.string().min(1),
    ivB64: z.string().min(1),
    tagB64: z.string().min(1),
    version: z.number().int().optional(),
  })
  .strict();

vaultRouter.post("/items", auth, async (req: AuthReq, res) => {
  const parsed = CreateItemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const item = await prisma.vaultItem.create({
    data: { userId: req.userId!, ...parsed.data, version: parsed.data.version ?? 1 },
    select: {
      id: true,
      title: true,
      category: true,
      encB64: true,
      ivB64: true,
      tagB64: true,
      createdAt: true,
      updatedAt: true,
      version: true,
    },
  });

  res.json(item);
});

const UpdateItemSchema = z
  .object({
    title: z.string().min(1),
    category: z.string().min(1),
    encB64: z.string().min(1),
    ivB64: z.string().min(1),
    tagB64: z.string().min(1),
  })
  .strict();

vaultRouter.put("/items/:id", auth, async (req: AuthReq, res) => {
  const userId = req.userId!;
  const id = String(req.params.id || "");

  const parsed = UpdateItemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const existing = await prisma.vaultItem.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!existing) return res.status(404).json({ error: "Item not found" });

  const item = await prisma.vaultItem.update({
    where: { id },
    data: {
      title: parsed.data.title,
      category: parsed.data.category,
      encB64: parsed.data.encB64,
      ivB64: parsed.data.ivB64,
      tagB64: parsed.data.tagB64,
      version: { increment: 1 },
    },
    select: {
      id: true,
      title: true,
      category: true,
      encB64: true,
      ivB64: true,
      tagB64: true,
      createdAt: true,
      updatedAt: true,
      version: true,
    },
  });

  res.json(item);
});

vaultRouter.delete("/items/:id", auth, async (req: AuthReq, res) => {
  const userId = req.userId!;
  const id = String(req.params.id || "");

  const existing = await prisma.vaultItem.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!existing) return res.status(404).json({ error: "Item not found" });

  await prisma.vaultItem.delete({ where: { id } });
  res.json({ ok: true });
});

// --------------------
// Vault Attachments (Encrypted blobs)
// --------------------
vaultRouter.get("/attachments", auth, async (req: AuthReq, res) => {
  const rows = await prisma.vaultAttachment.findMany({
    where: { userId: req.userId! },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      filename: true,
      mimeType: true,
      size: true,
      createdAt: true,
    },
  });

  res.json({ ok: true, attachments: rows });
});

const CreateAttachmentSchema = z
  .object({
    filename: z.string().min(1).max(200),
    mimeType: z.string().min(1).max(120),
    size: z.number().int().min(1).max(25 * 1024 * 1024), // 25MB
    encB64: z.string().min(1),
    ivB64: z.string().min(1),
    tagB64: z.string().min(1),
  })
  .strict();

vaultRouter.post("/attachments", auth, async (req: AuthReq, res) => {
  const parsed = CreateAttachmentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const row = await prisma.vaultAttachment.create({
    data: {
      userId: req.userId!,
      filename: parsed.data.filename,
      mimeType: parsed.data.mimeType,
      size: parsed.data.size,
      encB64: parsed.data.encB64,
      ivB64: parsed.data.ivB64,
      tagB64: parsed.data.tagB64,
    },
    select: {
      id: true,
      filename: true,
      mimeType: true,
      size: true,
      createdAt: true,
    },
  });

  res.json({ ok: true, attachment: row });
});

vaultRouter.get("/attachments/:id", auth, async (req: AuthReq, res) => {
  const userId = req.userId!;
  const id = String(req.params.id || "");

  const row = await prisma.vaultAttachment.findFirst({
    where: { id, userId },
    select: {
      id: true,
      filename: true,
      mimeType: true,
      size: true,
      createdAt: true,
      encB64: true,
      ivB64: true,
      tagB64: true,
    },
  });

  if (!row) return res.status(404).json({ error: "Attachment not found" });
  res.json({ ok: true, attachment: row });
});

vaultRouter.delete("/attachments/:id", auth, async (req: AuthReq, res) => {
  const userId = req.userId!;
  const id = String(req.params.id || "");

  const row = await prisma.vaultAttachment.findFirst({
    where: { id, userId },
    select: { id: true },
  });

  if (!row) return res.status(404).json({ error: "Attachment not found" });

  await prisma.vaultAttachment.delete({ where: { id } });
  res.json({ ok: true });
});