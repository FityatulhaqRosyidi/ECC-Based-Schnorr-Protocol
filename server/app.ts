import express, { type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { authSchema, registerSchema, verifySchema, idSchema, verify, encode } from '@prototype/protocol';

export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const CONTEXT = '__Host-preauth', SESSION = '__Host-session';
const cookieOptions = { secure: true, httpOnly: true, sameSite: 'strict' as const, path: '/' };
function cookie(req: Request, name: string): string | undefined {
  const value = req.headers.cookie?.split(';').map(v => v.trim()).find(v => v.startsWith(name + '='))?.slice(name.length + 1);
  return value && idSchema.safeParse(value).success ? value : undefined;
}
export function serverChallenge() {
  for (;;) {
    const bytes = randomBytes(16);
    if (bytes.some(v => v !== 0)) return encode(bytes);
  }
}
type Transaction = { id: string; username: string; public_key: string; commitment: string; challenge: string; challenge_ms: number };
export function createApp(db: DatabaseSync, origin: string, dev = false) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'", ...(dev ? ["'unsafe-inline'"] : [])], styleSrc: ["'self'", ...(dev ? ["'unsafe-inline'"] : [])], connectSrc: ["'self'", ...(dev ? ['wss://localhost:*'] : [])], objectSrc: ["'none'"], frameAncestors: ["'none'"] } } }));
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.use('/api', (req, res, next) => {
    if (req.method !== 'GET' && req.headers.origin !== origin) { res.status(403).json({ error: 'Request origin rejected.' }); return; }
    next();
  });
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests. Wait one minute and retry.' } }));
  app.use('/api', express.json({ limit: '4kb', strict: true }));
  app.use('/api', (req, res, next) => {
    if (req.method === 'POST' && !req.is('application/json')) { res.status(415).json({ error: 'Use application/json.' }); return; }
    next();
  });
  function context(req: Request, res: Response) {
    let v = cookie(req, CONTEXT);
    if (!v) { v = token(); res.cookie(CONTEXT, v, { ...cookieOptions, maxAge: 3600_000 }); }
    return digest(v);
  }
  function start(purpose: 'register' | 'auth') {
    return (req: Request, res: Response) => {
      const parsed = (purpose === 'register' ? registerSchema : authSchema).safeParse(req.body);
      if (!parsed.success) { res.status(400).json({ error: 'Check the username and public commitment.' }); return; }
      const { username, R } = parsed.data;
      const user = db.prepare('SELECT public_key FROM users WHERE username=?').get(username) as { public_key: string } | undefined;
      if ((purpose === 'register' && user) || (purpose === 'auth' && !user)) { res.status(purpose === 'register' ? 409 : 401).json({ error: 'Cannot start this account operation. Check the name and enrollment status.' }); return; }
      const X = purpose === 'register' ? (parsed.data as z.infer<typeof registerSchema>).X : user!.public_key;
      const begin = performance.now();
      const c = serverChallenge();
      const elapsed = performance.now() - begin;
      const id = token();
      db.prepare('INSERT INTO transactions (id,purpose,username,public_key,commitment,challenge,context_digest,expires_at,challenge_ms) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(id, purpose, username, X, R, c, context(req, res), Date.now() + 60_000, elapsed);
      res.json({ transactionId: id, c });
    };
  }
  function finish(purpose: 'register' | 'auth') {
    return (req: Request, res: Response) => {
      // Identify and durably consume before inspecting s, extra fields, or proof encoding.
      const id = idSchema.safeParse(req.body?.transactionId);
      const ctx = cookie(req, CONTEXT);
      if (!id.success || !ctx) { res.status(401).json({ error: 'Attempt unavailable. Start a fresh attempt.' }); return; }
      // Standalone SQLite statement commits independently; never wrap proof checking in its transaction.
      const tx = db.prepare('UPDATE transactions SET used=1 WHERE id=? AND purpose=? AND context_digest=? AND used=0 AND expires_at>? RETURNING *')
        .get(id.data, purpose, digest(ctx), Date.now()) as Transaction | undefined;
      if (!tx) { res.status(401).json({ error: 'Attempt unavailable. Start a fresh attempt.' }); return; }
      const body = verifySchema.safeParse(req.body);
      if (!body.success) { res.status(400).json({ error: 'Invalid response. Start a fresh attempt.' }); return; }
      const began = performance.now();
      let result;
      try { result = verify(tx.public_key, tx.commitment, tx.challenge, body.data.s); }
      catch { res.status(400).json({ error: 'Invalid response. Start a fresh attempt.' }); return; }
      const verificationMs = performance.now() - began;
      if (!result.accepted) { res.status(401).json({ error: 'Proof rejected. Start a fresh attempt.' }); return; }
      if (purpose === 'register') {
        const inserted = db.prepare('INSERT INTO users (username,public_key,created_at) VALUES (?,?,?) ON CONFLICT(username) DO NOTHING').run(tx.username, tx.public_key, Date.now());
        if (inserted.changes !== 1) { res.status(409).json({ error: 'Name already enrolled. Try login with your saved credential.' }); return; }
      } else {
        const session = token();
        db.prepare('INSERT INTO sessions (digest,username,transaction_id,expires_at) VALUES (?,?,?,?)').run(digest(session), tx.username, tx.id, Date.now() + 3600_000);
        res.cookie(SESSION, session, { ...cookieOptions, maxAge: 3600_000 });
      }
      res.json({ ok: true, reconstructed: result.reconstructed, challengeMs: tx.challenge_ms, verificationMs });
    };
  }
  app.post('/api/register/start', start('register'));
  app.post('/api/register/verify', finish('register'));
  app.post('/api/auth/start', start('auth'));
  app.post('/api/auth/verify', finish('auth'));
  app.get('/api/auth/me', (req, res) => {
    const session = cookie(req, SESSION);
    const row = session ? db.prepare('SELECT username FROM sessions WHERE digest=? AND revoked=0 AND expires_at>?').get(digest(session), Date.now()) : undefined;
    if (!row) { res.status(401).json({ error: 'Sign in to access your dashboard.' }); return; }
    res.json({ username: row.username });
  });
  app.post('/api/auth/logout', (req, res) => {
    if (!z.object({}).strict().safeParse(req.body).success) { res.status(400).json({ error: 'Expected an empty object.' }); return; }
    const session = cookie(req, SESSION);
    if (session) db.prepare('UPDATE sessions SET revoked=1 WHERE digest=?').run(digest(session));
    res.clearCookie(SESSION, cookieOptions);
    res.json({ ok: true });
  });
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'Unknown API endpoint.' }); });
  app.use((error: { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    res.status(error.status === 413 ? 413 : error.status === 400 ? 400 : 500).json({ error: 'Request could not be processed.' });
  });
  return app;
}
