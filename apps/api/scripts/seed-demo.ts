import crypto from "node:crypto";
import argon2 from "argon2";
import { prisma } from "../src/lib/db";

// Import the SAME 2-of-N split used by the web app so shares are compatible.
// Path: apps/api/scripts -> apps -> web/src/lib/shamir2
import { split2ofN } from "../../web/src/lib/shamir2";

function b64(buf: Uint8Array | Buffer) {
  return Buffer.from(buf).toString("base64");
}

function randomHex(bytes: number) {
  return crypto.randomBytes(bytes).toString("hex");
}

function randomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const buf = crypto.randomBytes(16);
  let s = "";
  for (const b of buf) s += alphabet[b % alphabet.length];
  return s;
}

function pbkdf2Key(password: string, salt: Buffer, iterations: number): Buffer {
  return crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256");
}

function aesGcmEncrypt(key: Buffer, plaintext: Buffer) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag(); // 16 bytes
  return { iv, ct, tag };
}

function encryptWithVaultKeyNode(vaultKey: Buffer, plaintextBytes: Uint8Array) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", vaultKey, iv);
  const ct = Buffer.concat([cipher.update(Buffer.from(plaintextBytes)), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { ivB64: b64(iv), encB64: b64(ct), tagB64: b64(tag) };
}

function parseArgs(argv: string[]) {
  const out: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--reset") out.reset = true;
    else if (a === "--email") out.email = argv[++i];
    else if (a === "--password") out.password = argv[++i];
    else if (a.startsWith("--email=")) out.email = a.split("=", 2)[1];
    else if (a.startsWith("--password=")) out.password = a.split("=", 2)[1];
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const email = String(args.email || "demo@dwm.local");
  const password = String(args.password || "demo1234");
  const reset = Boolean(args.reset);

  if (reset) {
    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      await prisma.user.delete({ where: { email } }); // cascades to items/trustees/etc
      console.log(`🧹 Reset: deleted existing demo user ${email}`);
    }
  }

  const already = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (already) {
    console.log(`✅ Demo user already exists: ${email}`);
    console.log(`   Use --reset to recreate it.`);
    await prisma.$disconnect();
    return;
  }

  // --- Create demo user with a valid vault bundle ---
  const passHash = await argon2.hash(password);

  const kdfSalt = crypto.randomBytes(16);
  const kdfIterations = 210_000;

  const pwKey = pbkdf2Key(password, kdfSalt, kdfIterations);

  const vaultKey = crypto.randomBytes(32);
  const vaultEnc = aesGcmEncrypt(pwKey, vaultKey);

  // Legacy fields (required in schema) — keep valid base64 values (empty is OK if your code never uses it)
  const vaultRecB64 = "";
  const vaultRecIvB64 = "";
  const vaultRecTagB64 = "";

  const user = await prisma.user.create({
    data: {
      email,
      passHash,

      kdfSaltB64: b64(kdfSalt),
      kdfIterations,

      vaultEncB64: b64(vaultEnc.ct),
      vaultEncIvB64: b64(vaultEnc.iv),
      vaultEncTagB64: b64(vaultEnc.tag),

      vaultRecB64,
      vaultRecIvB64,
      vaultRecTagB64,
    },
    select: { id: true },
  });

  // Deadman config (so approvalsRequired is predictable in demo)
  await prisma.deadmanConfig.create({
    data: {
      userId: user.id,
      checkInDays: 30,
      graceDays: 7,
      approvalsRequired: 2,
      active: true,
    },
  });

  // Release event (so trustee UI shows progress immediately)
  await prisma.releaseEvent.create({
    data: {
      userId: user.id,
      approvalsRequired: 2,
      approvalsCount: 0,
      status: "ACTIVE",
    },
  });

  // --- Seed vault items (ciphertext only stored on server) ---
  const items = [
    {
      title: "Gmail",
      category: "credentials",
      data: { username: "demo.user@gmail.com", password: "CorrectHorseBatteryStaple", url: "https://mail.google.com", notes: "Demo item" },
    },
    {
      title: "Binance",
      category: "crypto",
      data: { username: "demo@binance", password: "2FA-enabled", url: "https://binance.com", notes: "Use hardware key in real life." },
    },
    {
      title: "Emergency Note",
      category: "note",
      data: { notes: "If something happens, contact trustees and follow the release flow." },
    },
  ];

  for (const it of items) {
    const plain = Buffer.from(JSON.stringify(it.data), "utf8");
    const enc = encryptWithVaultKeyNode(vaultKey, plain);
    await prisma.vaultItem.create({
      data: {
        userId: user.id,
        title: it.title,
        category: it.category,
        encB64: enc.encB64,
        ivB64: enc.ivB64,
        tagB64: enc.tagB64,
        version: 1,
      },
    });
  }

  // --- Seed 2 trustees + recovery packages ---
  const trustees = [
    { name: "Trustee One", email: "trustee1@demo.local" },
    { name: "Trustee Two", email: "trustee2@demo.local" },
  ];

  // 2-of-N shares (compatible with web combine)
  const shares = split2ofN(new Uint8Array(vaultKey), trustees.length);

  const createdTrustees: { email: string; inviteToken: string; code: string }[] = [];

  for (let i = 0; i < trustees.length; i++) {
    const t = trustees[i];

    const inviteToken = randomHex(24);
    const code = randomCode();
    const codeHash = await argon2.hash(code);

    // Encrypt share with trustee code (PBKDF2 + AES-GCM)
    const shareSalt = crypto.randomBytes(16);
    const shareIterations = 210_000;
    const shareKey = pbkdf2Key(code, shareSalt, shareIterations);
    const shareEnc = aesGcmEncrypt(shareKey, Buffer.from(shares[i], "utf8"));

    await prisma.trustee.create({
      data: {
        userId: user.id,
        name: t.name,
        email: t.email,
        inviteToken,

        codeHash,
        shareKdfSaltB64: b64(shareSalt),
        shareKdfIterations: shareIterations,
        shareEncB64: b64(shareEnc.ct),
        shareIvB64: b64(shareEnc.iv),
        shareTagB64: b64(shareEnc.tag),
      },
      select: { id: true },
    });

    createdTrustees.push({ email: t.email, inviteToken, code });
  }

  console.log("");
  console.log("✅ Demo seeded successfully!");
  console.log("--------------------------------------------------");
  console.log(`Login (web):`);
  console.log(`  Email:    ${email}`);
  console.log(`  Password: ${password}`);
  console.log("");
  console.log(`Trustee portals (default web dev URL is usually http://localhost:5173):`);
  for (const t of createdTrustees) {
    console.log(`  ${t.email}`);
    console.log(`    Portal: http://localhost:5173/t/${t.inviteToken}`);
    console.log(`    Code:   ${t.code}`);
  }
  console.log("--------------------------------------------------");
  console.log("Demo flow: login -> unlock vault -> open Trustees -> trigger release -> open trustee portals.");
  console.log("");

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});