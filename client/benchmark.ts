// Loaded only by the isolated measurement runner, never by the application UI.
import { commitment, encode, integer, publicPoint, scalar } from '@prototype/protocol';
import { ApiError, enroll, post, prove, type Traffic } from './auth.ts';

export type Sample = { operation: string; phase: 'warmup' | 'measured'; iteration: number; ms: number; ok: boolean; error: string };
export type WireSample = Traffic & { phase: 'warmup' | 'measured'; iteration: number };
export const WARMUPS = 100, SAMPLES = 1000;
export function browserOperations(): Sample[] {
  const rows: Sample[] = [];
  for (let i = 0; i < WARMUPS + SAMPLES; i++) {
    const phase = i < WARMUPS ? 'warmup' : 'measured';
    let began = performance.now();
    const x = scalar(); publicPoint(x);
    rows.push({ operation: 'browser_key_generation', phase, iteration: i, ms: performance.now() - began, ok: true, error: '' });
    began = performance.now();
    const a = commitment();
    rows.push({ operation: 'browser_commitment', phase, iteration: i, ms: performance.now() - began, ok: true, error: '' });
    let cv: Uint8Array<ArrayBuffer>;
    do { cv = crypto.getRandomValues(new Uint8Array(16)); } while (integer(cv) === 0n);
    const c = encode(cv);
    began = performance.now();
    a.answer(x, c);
    rows.push({ operation: 'browser_response', phase, iteration: i, ms: performance.now() - began, ok: true, error: '' });
  }
  return rows;
}
export async function prepare() {
  const username = `bench-${crypto.randomUUID().slice(0, 12)}`;
  await enroll(username);
  return username;
}
export async function fullLogin(username: string, iteration: number) {
  const phase = iteration < WARMUPS ? 'warmup' : 'measured';
  const began = performance.now();
  let sample: Sample, wire: WireSample[] = [];
  try {
    const result = await prove(username, 'auth');
    const ms = performance.now() - began;
    sample = { operation: 'https_full_login', phase, iteration, ms, ok: true, error: '' };
    wire = result.traffic.map(t => ({ ...t, phase, iteration }));
  } catch (error) {
    sample = { operation: 'https_full_login', phase, iteration, ms: performance.now() - began, ok: false, error: error instanceof ApiError ? `http_${error.status}` : 'client_failure' };
  }
  // Cleanup is outside the timed interval, using the real revocation endpoint.
  await post('/api/auth/logout', {});
  return { sample, wire };
}
