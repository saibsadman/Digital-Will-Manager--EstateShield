// Browser crypto helpers:
// - PBKDF2(password, salt, iterations) -> AES-GCM key
// - decrypt wrapped vaultKey from server (vaultBundle)
// - encrypt/decrypt vault items using vaultKey (AES-GCM)

export type VaultBundle = {
  kdfSaltB64: string;
  kdfIterations: number;
  vaultEncB64: string;
  vaultEncIvB64: string;
  vaultEncTagB64: string;
};

const te = new TextEncoder();

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  // Make a real ArrayBuffer (not ArrayBufferLike / SharedArrayBuffer)
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
}

export function bytesToB64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

export function b64ToBytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveAesKeyFromPassword(password: string, salt: Uint8Array, iterations: number) {
  const pwBytes = te.encode(password);

  const baseKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(pwBytes),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: toArrayBuffer(salt),
      iterations,
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function decryptVaultKey(password: string, bundle: VaultBundle): Promise<Uint8Array> {
  const salt = b64ToBytes(bundle.kdfSaltB64);
  const pwKey = await deriveAesKeyFromPassword(password, salt, bundle.kdfIterations);

  const iv = b64ToBytes(bundle.vaultEncIvB64);
  const ct = b64ToBytes(bundle.vaultEncB64);
  const tag = b64ToBytes(bundle.vaultEncTagB64);

  // WebCrypto expects ciphertext+tag concatenated
  const combined = new Uint8Array(ct.length + tag.length);
  combined.set(ct, 0);
  combined.set(tag, ct.length);

  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    pwKey,
    toArrayBuffer(combined)
  );

  return new Uint8Array(plain); // 32-byte vaultKey
}

async function importVaultKey(vaultKeyBytes: Uint8Array) {
  return crypto.subtle.importKey(
    "raw",
    toArrayBuffer(vaultKeyBytes),
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptWithVaultKey(vaultKeyBytes: Uint8Array, plaintext: Uint8Array) {
  const key = await importVaultKey(vaultKeyBytes);
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plaintext)
  );

  const enc = new Uint8Array(encrypted);

  // split tag (last 16 bytes)
  const tagLen = 16;
  const ct = enc.slice(0, enc.length - tagLen);
  const tag = enc.slice(enc.length - tagLen);

  return {
    ivB64: bytesToB64(iv),
    encB64: bytesToB64(ct),
    tagB64: bytesToB64(tag),
  };
}

export async function decryptWithVaultKey(
  vaultKeyBytes: Uint8Array,
  payload: { ivB64: string; encB64: string; tagB64: string }
) {
  const key = await importVaultKey(vaultKeyBytes);

  const iv = b64ToBytes(payload.ivB64);
  const ct = b64ToBytes(payload.encB64);
  const tag = b64ToBytes(payload.tagB64);

  const combined = new Uint8Array(ct.length + tag.length);
  combined.set(ct, 0);
  combined.set(tag, ct.length);

  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(combined)
  );

  return new Uint8Array(plain);
}