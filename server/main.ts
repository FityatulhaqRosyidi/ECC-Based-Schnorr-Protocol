import { createServer } from 'node:https';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { openDatabase } from './db.ts';
import { createApp } from './app.ts';

if (existsSync('.env')) process.loadEnvFile('.env');
const port = Number(process.env.PORT ?? 3443);
const origin = process.env.APP_ORIGIN ?? `https://localhost:${port}`;
if (origin !== `https://localhost:${port}`) throw new Error('APP_ORIGIN must equal https://localhost:PORT for this local prototype.');
const db = openDatabase(process.env.DATABASE_PATH ?? '.local/app.sqlite');
const dev = process.argv.includes('--dev');
const app = createApp(db, origin, dev);
const server = createServer({ key: readFileSync(process.env.TLS_KEY ?? '.local/localhost-key.pem'), cert: readFileSync(process.env.TLS_CERT ?? '.local/localhost-cert.pem') }, app);
if (dev) {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' });
  app.use(vite.middlewares);
} else {
  app.use(express.static(resolve('dist'), { index: false }));
  app.get('/{*path}', (_req, res) => res.sendFile(resolve('dist/index.html')));
}
server.listen(port, '127.0.0.1', () => { console.log(`Local prototype: ${origin}`); });
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.close(() => { db.close(); process.exit(0); }));
