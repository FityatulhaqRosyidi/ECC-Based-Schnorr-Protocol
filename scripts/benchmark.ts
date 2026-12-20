import { createServer } from 'node:https';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cpus, totalmem, platform, release, arch } from 'node:os';
import { execFileSync } from 'node:child_process';
import { build } from 'vite';
import express from 'express';
import { challenge, commitment, publicPoint, scalar, verify } from '@prototype/protocol';
import { createApp, serverChallenge } from '../server/app.ts';
import { openDatabase } from '../server/db.ts';
import { summarize } from './statistics.ts';
import type { Sample, WireSample } from '../client/benchmark.ts';

const WARMUPS = 100, SAMPLES = 1000, port = 3445;
process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.local/browsers');
const { chromium } = await import('@playwright/test');
const output = resolve('artifacts/benchmark');
mkdirSync(output, { recursive: true });
const run = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
const databasePath = `.local/benchmark-${run}.sqlite`;
const rows: Sample[] = [], wire: WireSample[] = [];
const rowHeader = 'operation,phase,iteration,ms,ok,error\n';
writeFileSync(`${output}/raw.csv`, rowHeader);
writeFileSync(`${output}/traffic.csv`, 'phase,iteration,path,request_bytes,response_bytes\n');
function record(samples: Sample[]) {
  rows.push(...samples);
  appendFileSync(`${output}/raw.csv`, samples.map(r => `${r.operation},${r.phase},${r.iteration},${r.ms},${r.ok},${r.error}\n`).join(''));
}
console.log('Building a standalone browser measurement module.');
await build({ configFile: false, build: { outDir: '.local/benchmark-client', emptyOutDir: true, lib: { entry: resolve('client/benchmark.ts'), formats: ['es'], fileName: 'benchmark' }, minify: true } });
const db = openDatabase(databasePath);
const app = createApp(db, `https://localhost:${port}`);
app.use('/measurement', express.static(resolve('.local/benchmark-client')));
app.get('/', (_req, res) => res.type('html').send('<!doctype html><html lang="en"><title>Local benchmark</title><body>Isolated HTTPS measurement runner</body></html>'));
const server = createServer({ key: readFileSync('.local/localhost-key.pem'), cert: readFileSync('.local/localhost-cert.pem') }, app);
server.listen(port, '127.0.0.1'); await once(server, 'listening');
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await context.newPage(); await page.goto(`https://localhost:${port}`);
  record(await page.evaluate(async modulePath => { const module = await import(modulePath); return module.browserOperations(); }, '/measurement/benchmark.js'));
  for (let i = 0; i < WARMUPS + SAMPLES; i++) {
    const phase = i < WARMUPS ? 'warmup' : 'measured';
    const x = scalar(), X = publicPoint(x), attempt = commitment();
    let began = performance.now(); const c = serverChallenge();
    record([{ operation: 'server_challenge', phase, iteration: i, ms: performance.now() - began, ok: true, error: '' }]);
    challenge(c);
    const s = attempt.answer(x, c);
    began = performance.now(); const result = verify(X, attempt.R, c, s);
    record([{ operation: 'server_verification', phase, iteration: i, ms: performance.now() - began, ok: result.accepted, error: result.accepted ? '' : 'proof_rejected' }]);
  }
  const username: string = await page.evaluate(async modulePath => (await import(modulePath)).prepare(), '/measurement/benchmark.js');
  console.log('100 warm-ups + 1,000 full HTTPS logins; pacing at 850 ms keeps the normal 240/minute limit enabled.');
  for (let i = 0; i < WARMUPS + SAMPLES; i++) {
    const began = performance.now();
    const result: { sample: Sample; wire: WireSample[] } = await page.evaluate(async ({ username, iteration }) => { const path = '/measurement/benchmark.js'; return (await import(path)).fullLogin(username, iteration); }, { username, iteration: i });
    record([result.sample]); wire.push(...result.wire);
    appendFileSync(`${output}/traffic.csv`, result.wire.map(w => `${w.phase},${w.iteration},${w.path},${w.requestBytes},${w.responseBytes}\n`).join(''));
    if ((i + 1) % 50 === 0) console.log(`HTTPS attempts: ${i + 1}/${WARMUPS + SAMPLES}; failures: ${rows.filter(r => !r.ok).length}`);
    await new Promise(resolve => setTimeout(resolve, Math.max(0, 850 - (performance.now() - began))));
  }
  const operations = [...new Set(rows.map(r => r.operation))];
  const summary = Object.fromEntries(operations.map(op => {
    const measured = rows.filter(r => r.operation === op && r.phase === 'measured');
    return [op, { attempts: measured.length, failures: measured.filter(r => !r.ok).length, warmups: rows.filter(r => r.operation === op && r.phase === 'warmup').length, warmupFailures: rows.filter(r => r.operation === op && r.phase === 'warmup' && !r.ok).length, ...summarize(measured.filter(r => r.ok).map(r => r.ms)) }];
  }));
  const git = (...args: string[]) => execFileSync('git', ['-c', `safe.directory=${process.cwd().replaceAll('\\', '/')}`, ...args], { encoding: 'utf8' }).trim();
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  const versions = { ...pkg.dependencies, ...pkg.devDependencies, '@noble/curves': JSON.parse(readFileSync('node_modules/@noble/curves/package.json', 'utf8')).version };
  const environment = { run, cpu: cpus()[0]?.model, logicalCPUs: cpus().length, ramBytes: totalmem(), os: `${platform()} ${release()} ${arch()}`, node: process.version, browser: browser.version(), browserMode: 'headless Chromium, fresh context', tls: 'self-signed local TLS; Playwright ignores certificate trust errors only in this context', versions, commit: git('rev-parse', 'HEAD'), workingTree: git('status', '--short'), database: databasePath, rateLimit: 'unchanged 240 requests/minute; 850ms between attempts', clock: 'performance.now() in executing browser or server process', storage: db.prepare('SELECT count(*) AS n FROM sessions WHERE revoked=0').get()?.n };
  writeFileSync(`${output}/summary.json`, JSON.stringify({ environment, operations: summary }, null, 2) + '\n');
  const table = operations.map(op => { const s = summary[op]; return `| ${op} | ${s.count} | ${s.failures} | ${s.mean?.toFixed(4)} | ${s.median?.toFixed(4)} | ${s.p95?.toFixed(4)} | ${s.sampleSD?.toFixed(4)} |`; }).join('\n');
  const traffic = ['/api/auth/start', '/api/auth/verify'].map(path => {
    const values = wire.filter(w => w.phase === 'measured' && w.path === path);
    const range = (nums: number[]) => `${Math.min(...nums)}-${Math.max(...nums)}`;
    return `| ${path} | ${values.length} | ${range(values.map(v => v.requestBytes))} | ${range(values.map(v => v.responseBytes))} |`;
  }).join('\n');
  writeFileSync(`${output}/report.md`, `# Local measurement report\n\nRun: ${run}. This is a prototype measurement, not evidence of production readiness.\n\n## Table III: demonstration\n\nThe app's disposable-account demo displays a real accepted public transcript, reconstructed point and single-run timings. Follow docs/screenshots.md; this benchmark exports no keys, nonces, cookies, tokens or transcript values.\n\n## Table IV: correctness checks\n\nSee artifacts/validation.md and the test reports for actual case counts. Benchmark failures: ${rows.filter(r => !r.ok).length} (including warm-ups). This run leaves ${environment.storage} unrevoked sessions.\n\n## Table V: measured milliseconds\n\nEach operation has 100 warm-ups followed by 1,000 attempted samples. Failed samples are excluded from timing summaries and recorded in raw.csv. SD uses n-1; P95 uses nearest rank. Browser key generation includes scalar sampling and public-point multiplication; commitment includes nonce sampling and multiplication; response includes challenge decoding and nonce retirement. Server verification includes strict point/scalar decoding. Full login includes IndexedDB retrieval/decryption, commitment, both HTTPS round trips, body reading/parsing and response handling; rendering, enrollment, pacing and logout are excluded. Browser timings have the browser's clock resolution and are not cycle-accurate.\n\n| Operation | Successful samples | Failures | Mean | Median | P95 | Sample SD |\n|---|---:|---:|---:|---:|---:|---:|\n${table}\n\n## Table VI: communication\n\nThe analytical transcript is 81 bytes compressed or 113 bytes uncompressed. Encoding R, c and s separately gives 109 Base64URL characters. Observed UTF-8 JSON bodies below include names, transaction identifiers, field names and server diagnostic timings. They exclude headers, cookies, TLS and TCP overhead. Both request and response texts are counted before parsing.\n\n| Endpoint | Samples | Request body bytes (min-max) | Response body bytes (min-max) |\n|---|---:|---:|---:|\n${traffic}\n\n## Environment and reproduction\n\n${environment.cpu}; ${environment.logicalCPUs} logical CPUs; ${(environment.ramBytes / 2 ** 30).toFixed(1)} GiB RAM; ${environment.os}; Node ${environment.node}; Chromium ${environment.browser}; @noble/curves ${versions['@noble/curves']}. Headless browser on the same machine as the server. Commit ${environment.commit}; working tree is recorded verbatim in summary.json. Machine load was not controlled.\n\nRun npm run benchmark after npm ci, npm run certs and npm run browser:install. Normal controls remain enabled; the complete run takes approximately 16 minutes. See summary.json for all exact dependency pins and raw.csv / traffic.csv for sanitized observations.\n`);
  console.log(`Finished. Reports: ${output}`);
} finally { await browser.close(); server.close(); server.closeAllConnections(); await once(server, 'close'); db.close(); }
