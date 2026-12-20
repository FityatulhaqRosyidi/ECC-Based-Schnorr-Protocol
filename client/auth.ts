import { commitment, startResultSchema, proofResultSchema, usernameSchema } from '@prototype/protocol';
import { activate, createPending, saved, unlock } from './vault.ts';

export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
function canonicalName(name: string) {
  const parsed = usernameSchema.safeParse(name);
  if (!parsed.success) throw new Error('Enter a username using 3–32 letters, digits, underscores or hyphens.');
  return parsed.data;
}
export type Traffic = { path: string; requestBytes: number; responseBytes: number };
export type Transcript = { username: string; X: string; R: string; c: string; s: string; reconstructed: string; decision: string; timings: { commitmentMs: number; responseMs: number; challengeMs: number; verificationMs: number }; traffic: Traffic[] };
export async function post(path: string, body: unknown, signal?: AbortSignal, traffic?: Traffic[]) {
  const text = JSON.stringify(body);
  const result = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: text, signal });
  const received = await result.text();
  traffic?.push({ path, requestBytes: new TextEncoder().encode(text).byteLength, responseBytes: new TextEncoder().encode(received).byteLength });
  const data = JSON.parse(received);
  if (!result.ok) throw new ApiError(result.status, data.error ?? 'Request failed. Start a fresh attempt.');
  return data;
}
export async function prove(username: string, purpose: 'register' | 'auth', signal?: AbortSignal): Promise<Transcript> {
  const { credential, x } = await unlock(username);
  signal?.throwIfAborted();
  const t = performance.now(), attempt = commitment(), commitmentMs = performance.now() - t;
  const traffic: Traffic[] = [];
  try {
    const start = startResultSchema.parse(await post(`/api/${purpose}/start`, { username, R: attempt.R, ...(purpose === 'register' ? { X: credential.X } : {}) }, signal, traffic));
    signal?.throwIfAborted();
    const began = performance.now();
    const s = attempt.answer(x, start.c);
    const responseMs = performance.now() - began;
    // answer() has already retired the nonce before this asynchronous request.
    const result = proofResultSchema.parse(await post(`/api/${purpose}/verify`, { transactionId: start.transactionId, s }, signal, traffic));
    return { username, X: credential.X, R: attempt.R, c: start.c, s, reconstructed: result.reconstructed, decision: 'Accepted', timings: { commitmentMs, responseMs, challengeMs: result.challengeMs, verificationMs: result.verificationMs }, traffic };
  } finally { attempt.cancel(); }
}
export async function login(name: string, signal?: AbortSignal) {
  const username = canonicalName(name);
  const result = await prove(username, 'auth', signal);
  await activate(username, result.X);
  return result;
}
export async function enroll(name: string, signal?: AbortSignal) {
  const username = canonicalName(name);
  // Coordinate tabs, with IDB add() as the final no-overwrite invariant.
  return navigator.locks.request(`enroll:${username}`, { signal }, async () => {
    const existing = await saved(username);
    if (existing?.state === 'active') throw new Error('This profile already has a credential. Choose Log in.');
    if (existing) {
      // A previous verification may have succeeded even if its response was lost.
      try { return await login(username, signal); }
      catch (error) { if (!(error instanceof ApiError && error.status === 401)) throw error; }
    } else { await createPending(username); }
    signal?.throwIfAborted();
    const result = await prove(username, 'register', signal);
    await activate(username, result.X);
    return result;
  });
}
