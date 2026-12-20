import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { N, challenge, encode, fixed, publicPoint, response } from '@prototype/protocol';
import { createApp } from '../server/app.ts';
import { openDatabase } from '../server/db.ts';

const origin = 'https://localhost:3443';
async function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'schnorr-test-'));
  const db = openDatabase(join(dir, 'test.sqlite'));
  const server = createServer(createApp(db, origin));
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const port = (server.address() as { port: number }).port;
  let cookies: Record<string, string> = {};
  async function call(path: string, body?: unknown, options: { cookie?: string; origin?: string; method?: string } = {}) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Origin: options.origin ?? origin, Cookie: options.cookie ?? Object.values(cookies).join('; ') };
    const res = await fetch(`http://127.0.0.1:${port}/api/${path}`, { method: options.method ?? (body === undefined ? 'GET' : 'POST'), headers, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const line of res.headers.getSetCookie()) { const pair = line.split(';')[0]; cookies[pair.split('=')[0]] = pair; }
    return { status: res.status, body: await res.json(), headers: res.headers };
  }
  async function start(purpose: 'register' | 'auth' = 'auth', r = 8n, username = 'alice') {
    return call(`${purpose}/start`, { username, R: publicPoint(r), ...(purpose === 'register' ? { X: publicPoint(7n) } : {}) });
  }
  async function finish(started: Awaited<ReturnType<typeof start>>, purpose = 'auth', r = 8n, x = 7n) {
    return call(`${purpose}/verify`, { transactionId: started.body.transactionId, s: response(r, x, challenge(started.body.c)) });
  }
  async function enroll() { const started = await start('register'); assert.equal(started.status, 200); assert.equal((await finish(started, 'register')).status, 200); }
  return { db, databasePath: join(dir, 'test.sqlite'), call, start, finish, enroll, cookies: () => Object.values(cookies).join('; '), resetCookies: () => { cookies = {}; }, close: async () => { server.close(); server.closeAllConnections(); await once(server, 'close'); db.close(); rmSync(dir, { recursive: true, force: true }); } };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
function integration(name: string, fn: (f: Fixture) => Promise<void>) {
  test(name, async () => { const f = await fixture(); try { await fn(f); } finally { await f.close(); } });
}
integration('successful enrollment, login, protected route and logout revocation', async f => {
  assert.equal((await f.call('auth/me')).status, 401);
  const started = await f.start('register');
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM users').get()?.n, 0);
  await f.finish(started, 'register');
  const result = await f.finish(await f.start()); assert.equal(result.status, 200);
  const flags = result.headers.get('set-cookie') ?? '';
  // Assert booleans so a failure report cannot print a live session cookie.
  assert.ok(flags.includes('Secure')); assert.ok(flags.includes('HttpOnly')); assert.ok(flags.includes('SameSite=Strict'));
  const oldCookies = f.cookies();
  assert.equal((await f.call('auth/me')).body.username, 'alice');
  assert.equal((await f.call('auth/logout', {})).status, 200);
  assert.equal((await f.call('auth/me', undefined, { cookie: oldCookies })).status, 401);
  assert.equal(f.db.prepare('SELECT revoked FROM sessions').get()?.revoked, 1);
});
integration('empty, duplicate canonical names, unknown accounts and strict schemas', async f => {
  assert.equal((await f.start('register', 8n, '')).status, 400);
  assert.equal((await f.start()).status, 401);
  await f.enroll();
  assert.equal((await f.start('register', 8n, ' ALICE ')).status, 409);
  assert.equal((await f.call('auth/start', { username: 'alice', R: publicPoint(8n), extra: true })).status, 400);
});
integration('wrong purpose and browser context do not consume', async f => {
  await f.enroll(); const started = await f.start(); const body = { transactionId: started.body.transactionId, s: response(8n, 7n, challenge(started.body.c)) };
  assert.equal((await f.call('register/verify', body)).status, 401);
  assert.equal((await f.call('auth/verify', body, { cookie: '' })).status, 401);
  assert.equal(f.db.prepare('SELECT used FROM transactions WHERE id=?').get(started.body.transactionId)?.used, 0);
  assert.equal((await f.call('auth/verify', body)).status, 200);
});
integration('expired transaction cannot create a session', async f => {
  await f.enroll(); const started = await f.start();
  f.db.prepare('UPDATE transactions SET expires_at=? WHERE id=?').run(Date.now() - 1, started.body.transactionId);
  assert.equal((await f.finish(started)).status, 401);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM sessions').get()?.n, 0);
});
for (const [label, responseValue] of [
  ['missing response', undefined], ['wrong type', 1], ['short response', 'abc'], ['out of range', encode(fixed(N, 32))], ['padded response', encode(fixed(1n, 32)) + '='],
]) integration(`${label} consumes transaction even after reopening database connection`, async f => {
  await f.enroll(); const started = await f.start();
  assert.equal((await f.call('auth/verify', { transactionId: started.body.transactionId, s: responseValue })).status, 400);
  const independentConnection = openDatabase(f.databasePath);
  try { assert.equal(independentConnection.prepare('SELECT used FROM transactions WHERE id=?').get(started.body.transactionId)?.used, 1); }
  finally { independentConnection.close(); }
  assert.equal((await f.finish(started)).status, 401);
});
integration('unknown response field consumes a matching transaction', async f => {
  await f.enroll(); const started = await f.start();
  assert.equal((await f.call('auth/verify', { transactionId: started.body.transactionId, s: response(8n, 7n, challenge(started.body.c)), extra: true })).status, 400);
  assert.equal((await f.finish(started)).status, 401);
});
integration('wrong key and altered response fail; a fresh retry succeeds', async f => {
  await f.enroll(); const wrong = await f.start(); assert.equal((await f.finish(wrong, 'auth', 8n, 9n)).status, 401);
  assert.equal((await f.finish(wrong)).status, 401);
  const altered = await f.start(); assert.equal((await f.call('auth/verify', { transactionId: altered.body.transactionId, s: encode(fixed(1n, 32)) })).status, 401);
  assert.equal((await f.finish(await f.start('auth', 10n), 'auth', 10n)).status, 200);
});
integration('altered commitment rejected', async f => {
  await f.enroll(); const started = await f.start('auth', 9n);
  assert.equal((await f.finish(started, 'auth', 8n)).status, 401);
});
integration('invalid points rejected before transaction creation', async f => {
  assert.equal((await f.call('register/start', { username: 'alice', X: 'AA', R: publicPoint(8n) })).status, 400);
  assert.equal((await f.call('register/start', { username: 'alice', X: publicPoint(7n), R: encode(new Uint8Array(33)) })).status, 400);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM transactions').get()?.n, 0);
});
integration('old response does not verify under a distinct challenge', async f => {
  await f.enroll(); const first = await f.start(), second = await f.start();
  assert.notEqual(first.body.c, second.body.c);
  const old = response(8n, 7n, challenge(first.body.c));
  assert.equal((await f.call('auth/verify', { transactionId: second.body.transactionId, s: old })).status, 401);
});
integration('two concurrent valid verifications give exactly one success and one persisted session', async f => {
  await f.enroll(); const started = await f.start();
  const results = await Promise.all([f.finish(started), f.finish(started)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 401]);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM sessions WHERE transaction_id=?').get(started.body.transactionId)?.n, 1);
  assert.equal((await f.finish(started)).status, 401);
});
integration('concurrent enrollment enforces unique usernames in SQLite', async f => {
  const a = await f.start('register'), b = await f.start('register', 9n);
  const results = await Promise.all([f.finish(a, 'register'), f.finish(b, 'register', 9n)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM users').get()?.n, 1);
});
integration('expired session and absent session denied', async f => {
  await f.enroll(); await f.finish(await f.start());
  f.db.prepare('UPDATE sessions SET expires_at=?').run(Date.now() - 1);
  assert.equal((await f.call('auth/me')).status, 401);
  f.resetCookies(); assert.equal((await f.call('auth/me')).status, 401);
});
integration('Origin validation and input size limit', async f => {
  assert.equal((await f.call('auth/logout', {}, { origin: 'https://other.example' })).status, 403);
  assert.equal((await f.call('auth/logout', { large: 'x'.repeat(5000) })).status, 413);
});
integration('rate limit remains active', async f => {
  let final = 0;
  for (let i = 0; i < 241; i++) final = (await f.call('auth/me')).status;
  assert.equal(final, 429);
});
