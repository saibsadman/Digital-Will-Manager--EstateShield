import { webcrypto } from "node:crypto";

const g: any = globalThis as any;

// Ensure WebCrypto is available without overwriting read-only crypto
if (!g.crypto) {
  Object.defineProperty(globalThis, "crypto", {
    value: webcrypto,
    configurable: true,
  });
} else {
  // jsdom's crypto often has getRandomValues but no subtle
  if (!g.crypto.subtle) g.crypto.subtle = webcrypto.subtle;
  if (!g.crypto.getRandomValues) g.crypto.getRandomValues = webcrypto.getRandomValues.bind(webcrypto);
}

// atob/btoa polyfills (your crypto.ts uses these)
if (!g.atob) g.atob = (b64: string) => Buffer.from(b64, "base64").toString("binary");
if (!g.btoa) g.btoa = (bin: string) => Buffer.from(bin, "binary").toString("base64");

export {};