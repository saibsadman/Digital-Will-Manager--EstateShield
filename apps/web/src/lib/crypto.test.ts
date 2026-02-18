import { describe, expect, it } from "vitest";
import { decryptWithVaultKey, encryptWithVaultKey } from "./crypto";

describe("crypto helpers", () => {
  it("encryptWithVaultKey/decryptWithVaultKey roundtrip", async () => {
    const vaultKey = crypto.getRandomValues(new Uint8Array(32));
    const msg = new TextEncoder().encode("hello world ✅");

    const enc = await encryptWithVaultKey(vaultKey, msg);
    const dec = await decryptWithVaultKey(vaultKey, enc);

    expect(new TextDecoder().decode(dec)).toBe("hello world ✅");
  });

  it("decrypt fails with wrong vault key", async () => {
    const vaultKey = crypto.getRandomValues(new Uint8Array(32));
    const wrongKey = crypto.getRandomValues(new Uint8Array(32));
    const msg = new TextEncoder().encode("secret");

    const enc = await encryptWithVaultKey(vaultKey, msg);

    await expect(decryptWithVaultKey(wrongKey, enc)).rejects.toBeTruthy();
  });
});