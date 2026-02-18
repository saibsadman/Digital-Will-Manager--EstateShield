import { Router } from "express";
import { z } from "zod";
import argon2 from "argon2";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { prisma } from "../lib/db";
import { KDF_ITERATIONS, aesGcmEncrypt, b64, getRecoveryKey, pbkdf2Key } from "../lib/crypto";

export const authRouter = Router();

const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

authRouter.post("/register", async (req, res) => {
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { email, password } = parsed.data;

  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) return res.status(409).json({ error: "Email already exists" });

  const passHash = await argon2.hash(password);

  // Random per-user vault key (used to encrypt vault items)
  const vaultKey = crypto.randomBytes(32);

  // Wrap vaultKey with password-derived key
  const salt = crypto.randomBytes(16);
  const pwKey = pbkdf2Key(password, salt, KDF_ITERATIONS);
  const u = aesGcmEncrypt(pwKey, vaultKey);

  // Wrap vaultKey with server recovery key (for emergency release flow later)
  const recKey = getRecoveryKey();
  const r = aesGcmEncrypt(recKey, vaultKey);

  const user = await prisma.user.create({
    data: {
      email,
      passHash,
      kdfSaltB64: b64(salt),
      kdfIterations: KDF_ITERATIONS,
      vaultEncB64: b64(u.ciphertext),
      vaultEncIvB64: b64(u.iv),
      vaultEncTagB64: b64(u.tag),
      vaultRecB64: b64(r.ciphertext),
      vaultRecIvB64: b64(r.iv),
      vaultRecTagB64: b64(r.tag),
      deadman: { create: {} },
    },
    select: { id: true, email: true },
  });

  res.json({ ok: true, user });
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

authRouter.post("/login", async (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { email, password } = parsed.data;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return res.status(401).json({ error: "Invalid credentials" });

  const ok = await argon2.verify(user.passHash, password);
  if (!ok) return res.status(401).json({ error: "Invalid credentials" });

  const token = jwt.sign({ sub: user.id }, process.env.JWT_SECRET!, { expiresIn: "7d" });

  res.json({
    token,
    vaultBundle: {
      kdfSaltB64: user.kdfSaltB64,
      kdfIterations: user.kdfIterations,
      vaultEncB64: user.vaultEncB64,
      vaultEncIvB64: user.vaultEncIvB64,
      vaultEncTagB64: user.vaultEncTagB64,
    },
    user: { id: user.id, email: user.email },
  });
});