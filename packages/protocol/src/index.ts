import { p256 } from '@noble/curves/nist.js';
import { z } from 'zod';

export const N = p256.CURVE.n;
export const Point = p256.ProjectivePoint;
export function encode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export function decode(value: string, length: number): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/.test(value) || value.length !== Math.ceil(length * 8 / 6)) throw new Error('Invalid encoding');
  const bytes = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  if (bytes.length !== length || encode(bytes) !== value) throw new Error('Noncanonical encoding');
  return bytes;
}
export function integer(bytes: Uint8Array): bigint {
  return BigInt('0x' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(''));
}
export function fixed(value: bigint, size: number): Uint8Array<ArrayBuffer> {
  if (value < 0n || value >= 1n << BigInt(size * 8)) throw new Error('Integer out of range');
  return Uint8Array.from(value.toString(16).padStart(size * 2, '0').match(/../g)!, h => parseInt(h, 16));
}
export function scalar(): bigint {
  const bytes = new Uint8Array(32);
  try {
    for (;;) {
      crypto.getRandomValues(bytes);
      const v = integer(bytes);
      if (v > 0n && v < N) return v;
    }
  } finally { bytes.fill(0); }
}
export function publicPoint(x: bigint): string { return encode(Point.BASE.multiply(x).toRawBytes(true)); }
export function point(value: string) {
  const bytes = decode(value, 33);
  if (bytes[0] !== 2 && bytes[0] !== 3) throw new Error('Compressed SEC1 required');
  const p = Point.fromHex(bytes);
  p.assertValidity();
  if (p.equals(Point.ZERO)) throw new Error('Infinity rejected');
  return p;
}
export function challenge(value: string): bigint {
  const c = integer(decode(value, 16));
  if (c === 0n) throw new Error('Zero challenge');
  return c;
}
export function response(r: bigint, x: bigint, c: bigint): string {
  if (r <= 0n || r >= N || x <= 0n || x >= N || c <= 0n || c >= 1n << 128n) throw new Error('Invalid scalar');
  return encode(fixed(((r - c * x) % N + N) % N, 32));
}
export function verify(X: string, R: string, c: string, s: string) {
  const xp = point(X), rp = point(R), cv = challenge(c), sv = integer(decode(s, 32));
  if (sv >= N) throw new Error('Response out of range');
  const reconstructed = (sv === 0n ? Point.ZERO : Point.BASE.multiply(sv)).add(xp.multiply(cv));
  return { accepted: reconstructed.equals(rp), reconstructed: reconstructed.equals(Point.ZERO) ? 'identity' : encode(reconstructed.toRawBytes(true)) };
}
// The secret nonce is retired synchronously, even if validation or later I/O fails.
export function commitment() {
  let r: bigint | undefined = scalar();
  const R = publicPoint(r);
  return {
    R,
    answer(x: bigint, c: string) {
      const once = r;
      r = undefined;
      if (once === undefined) throw new Error('Commitment already retired');
      return response(once, x, challenge(c));
    },
    cancel() { r = undefined; },
  };
}
export const usernameSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{2,31}$/, 'Use 3–32 letters, digits, underscores or hyphens.');
const pointSchema = z.string().refine(v => { try { point(v); return true; } catch { return false; } }, 'Invalid point');
export const registerSchema = z.object({ username: usernameSchema, X: pointSchema, R: pointSchema }).strict();
export const authSchema = z.object({ username: usernameSchema, R: pointSchema }).strict();
export const idSchema = z.string().refine(v => { try { decode(v, 32); return true; } catch { return false; } });
export const verifySchema = z.object({ transactionId: idSchema, s: z.string() }).strict();
export const startResultSchema = z.object({ transactionId: idSchema, c: z.string().refine(v => { try { challenge(v); return true; } catch { return false; } }) }).strict();
export const proofResultSchema = z.object({ ok: z.literal(true), reconstructed: z.string(), challengeMs: z.number().nonnegative(), verificationMs: z.number().nonnegative() }).strict();
