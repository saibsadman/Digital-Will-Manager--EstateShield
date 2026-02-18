// Browser-safe 2-of-N Shamir split/combine over GF(256)
// Share format: "x.base64(yBytes)" where x = 1..255
// Any 2 shares reconstruct the secret.

function gfMul(a: number, b: number) {
  let p = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    const hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi) a ^= 0x1b; // AES polynomial
    b >>= 1;
  }
  return p;
}

function gfPow(a: number, power: number) {
  let res = 1;
  while (power > 0) {
    if (power & 1) res = gfMul(res, a);
    a = gfMul(a, a);
    power >>= 1;
  }
  return res;
}

function gfInv(a: number) {
  if (a === 0) throw new Error("Cannot invert 0 in GF(256)");
  return gfPow(a, 254);
}

function bytesToB64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function b64ToBytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function split2ofN(secret: Uint8Array, n: number): string[] {
  if (n < 2) throw new Error("n must be >= 2");
  if (n > 255) throw new Error("n must be <= 255");

  // random slope per byte
  const slope = crypto.getRandomValues(new Uint8Array(secret.length));

  const shares: string[] = [];
  for (let xi = 1; xi <= n; xi++) {
    const x = xi & 0xff;
    const y = new Uint8Array(secret.length);
    for (let i = 0; i < secret.length; i++) {
      y[i] = secret[i] ^ gfMul(slope[i], x);
    }
    shares.push(`${x}.${bytesToB64(y)}`);
  }
  return shares;
}

export function combine2ofN(shares: string[]): Uint8Array {
  if (shares.length < 2) throw new Error("Need at least 2 shares");

  const parse = (s: string) => {
    const [xStr, b64] = s.split(".");
    if (!xStr || !b64) throw new Error("Bad share format");
    const x = Number(xStr);
    if (!Number.isInteger(x) || x <= 0 || x > 255) throw new Error("Bad share x");
    const y = b64ToBytes(b64);
    return { x, y };
  };

  const a = parse(shares[0]);
  const b = parse(shares[1]);

  if (a.y.length !== b.y.length) throw new Error("Share lengths differ");

  const denom = (a.x ^ b.x) & 0xff;
  const invDen = gfInv(denom);

  const secret = new Uint8Array(a.y.length);
  for (let i = 0; i < secret.length; i++) {
    const slopeByte = gfMul((a.y[i] ^ b.y[i]) & 0xff, invDen);
    secret[i] = a.y[i] ^ gfMul(slopeByte, a.x);
  }
  return secret;
}