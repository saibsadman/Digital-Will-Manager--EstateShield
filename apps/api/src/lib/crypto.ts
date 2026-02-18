import crypto from "crypto";

export const KDF_ITERATIONS = 210_000;

export function b64(buf: Buffer) {
  return buf.toString("base64");
}
export function fromB64(s: string) {
  return Buffer.from(s, "base64");
}

export function pbkdf2Key(password: string, salt: Buffer, iterations: number) {
  return crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256");
}

export function aesGcmEncrypt(key: Buffer, plaintext: Buffer) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { iv, ciphertext, tag };
}

export function aesGcmDecrypt(key: Buffer, iv: Buffer, ciphertext: Buffer, tag: Buffer) {
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function getRecoveryKey(): Buffer {
  const b64key = process.env.APP_RECOVERY_KEY_BASE64;
  if (!b64key) throw new Error("APP_RECOVERY_KEY_BASE64 missing");
  const key = fromB64(b64key);
  if (key.length !== 32) throw new Error("APP_RECOVERY_KEY_BASE64 must decode to 32 bytes");
  return key;
}