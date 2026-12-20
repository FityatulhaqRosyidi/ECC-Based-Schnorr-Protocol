# ECC–Schnorr passwordless authentication prototype

A local TypeScript/React/Express application implementing interactive P-256 Schnorr identification, encrypted browser credentials and single-use SQLite transactions. Research prototype only. 

## Run locally

Use Node **24.15 or later in the 24.x line** and npm. On Windows PowerShell, use `npm.cmd` / `npx.cmd` if script execution policy blocks the `.ps1` wrappers.

```sh
npm ci
npm run certs
npm run migrate
npm run build
npm start
```

Open **https://localhost:3443**. The certificate helper makes an ignored, 30-day self-signed localhost certificate; it does not change OS trust. Accept/trust only this local certificate for testing, or use mkcert with the paths from `.env.example`. Optional: copy `.env.example` to `.env` to customize local paths/port. The origin must match `https://localhost:PORT`. Never serve the development server publicly.

For live editing, use `npm run dev` instead of build/start. Vite and the API share the same local HTTPS origin. Register a username, then log in. Return to the same browser profile and exact origin. **Register / resume** reconciles interrupted enrollment using the saved pending credential. **Run local demo** creates a disposable account and displays a real public transcript and timings. Demo accounts remain in the local database.

## Validate and measure

```sh
npm run browser:install
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
npm run benchmark
```

Browser binaries, keys, certificates and databases stay under ignored `.local/`. The browser suite uses port 3444 and a fresh database; benchmarks use port 3445 and their own timestamped database. The benchmark takes about **16 minutes** because it preserves the real rate limit and revokes each session outside the timed interval. It runs 100 warm-ups then 1,000 measured attempts for each of six operations. Do not run other workloads concurrently when collecting publication measurements.

Outputs are `artifacts/benchmark/raw.csv`, `traffic.csv`, `summary.json` and `report.md`. These contain sanitized timings/counts/byte lengths and environment metadata. They contain no secret scalars, nonces, session tokens, cookies or stored credentials. Rerunning replaces the current report files. Reports separate theoretical 81/113-byte proof sizes from actual HTTPS JSON body sizes. Test outcomes are recorded in `artifacts/validation.md` and `artifacts/e2e-results.json`.

If a corporate HTTPS proxy supplies a trusted Windows CA, Node may need `NODE_OPTIONS=--use-system-ca` for package/browser downloads. Do not disable certificate validation globally. If a sandbox cannot launch Chromium or tsx (`uv_os_get_passwd`), rerun in a normal local terminal with the same commands.

## Files and limitations

- `packages/protocol/`: shared encoding, P-256 operations and strict schemas; pinned @noble/curves 1.9.7.
- `server/`: Express API, HTTPS entry point, SQLite migrations and transaction/session invariants.
- `client/`: React UI, IndexedDB AES-GCM storage and enrollment/login lifecycle.
- `tests/`: unit, SQLite integration and real Chromium tests.
- `scripts/`: setup, migration and sanitized measurements.
- [Design and limitations](docs/design.md), [screenshot checklist](docs/screenshots.md), [measurement report](artifacts/benchmark/report.md).

One browser profile per account; no recovery or synchronization. Key loss locks out the account. Same-origin scripts can use credentials. The exchange does not establish phishing or relay resistance. JavaScript cannot guarantee key erasure or constant-time execution. 

