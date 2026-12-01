import crypto from "node:crypto";

// ---- passwords: scrypt (built in, no extra packages) ----
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}
export function verifyPassword(password: string, stored: string): boolean {
  const [alg, s, k] = stored.split("$");
  if (alg !== "scrypt" || !s || !k) return false;
  const key = crypto.scryptSync(password, Buffer.from(s, "base64"), 64, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(k, "base64");
  return key.length === want.length && crypto.timingSafeEqual(key, want);
}
export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");

/** Password rule used at sign-up, invite accept and reset. */
export const passwordProblem = (p: string): string | null =>
  p.length < 8 ? "Password must be at least 8 characters" : !/[A-Za-z]/.test(p) || !/\d/.test(p) ? "Use letters and at least one number" : null;

// ---- TOTP (RFC 6238, Google Authenticator compatible) for the platform admin 2-step login ----
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const newTotpSecret = () => {
  const bytes = crypto.randomBytes(20);
  let bits = "", out = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
  return out;
};
const b32decode = (s: string) => {
  let bits = "";
  for (const c of s.replace(/=+$/, "").toUpperCase()) { const v = B32.indexOf(c); if (v < 0) throw new Error("bad base32"); bits += v.toString(2).padStart(5, "0"); }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
};
export const totp = (secret: string, atMs = Date.now(), step = 30, digits = 6) => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(atMs / 1000 / step)));
  const h = crypto.createHmac("sha1", b32decode(secret)).update(counter).digest();
  const off = h[h.length - 1] & 0xf;
  const code = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(code % 10 ** digits).padStart(digits, "0");
};
/** Accepts the current code and one step either side (clock drift). */
export const totpValid = (secret: string, code: string, atMs = Date.now()) =>
  [-1, 0, 1].some((d) => { const a = totp(secret, atMs + d * 30_000); return a.length === code.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(code)); });

export const safeEqual = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
