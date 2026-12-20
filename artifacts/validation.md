# Validation record

Final validation: 2026-12-20 (Asia/Jakarta). The paper `ECC-Schnorr.html` and the pre-existing implementation prompt were left unchanged.

| Check | Executed | Passed | Failed |
|---|---:|---:|---:|
| Protocol unit tests | 19 | 19 | 0 |
| SQLite/API integration tests | 19 | 19 | 0 |
| Real Chromium browser tests | 9 | 9 | 0 |
| **Total final cases** | **47** | **47** | **0** |

The integration concurrency case ran one trial with two identical valid requests in the same browser context. Exactly one returned 200, the other returned 401, and exactly one session was persisted for the originating transaction. A separate concurrent enrollment case created exactly one account. These are functional consistency checks, not a load-test claim.

The protocol fixture uses x=7, r=8, c=3 only in isolated tests; s equals n−13. X and R match both Appendix A and independent Node/OpenSSL `prime256v1` point multiplication. Unit tests cover canonical encodings, invalid/infinite/uncompressed points, scalar range, zero response, zero challenge, rejection sampling and nonce retirement. Integration tests cover failed responses that remain consumed through an independent database connection, retries, expiration, purpose/context mismatch, session revocation, origin validation, request caps and the active rate limit.

Browser tests exercise the built app over real local HTTPS in fresh contexts. They cover enrollment, reload, login, protected state, logout, missing/lost credentials, the real public demo, duplicate enrollment, interrupted enrollment both before verification and after a lost verification response, AES-GCM key nonextractability and associated-data integrity, and fresh commitments after cancellation. Traces, HAR, videos and automatic screenshots are disabled.

## Commands and outcomes

Commands ran from the repository root. Windows execution used `npm.cmd` where appropriate.

- `npm install --cache .local/npm-cache --fetch-retries=0 --fetch-timeout=30000` with `NODE_OPTIONS=--use-system-ca`: installed pinned dependencies and generated `package-lock.json`.
- `npm audit --json`: initial pins had 11 advisories. Pinned updates to Vite 7.3.8, express-rate-limit 8.7.6, typescript-eslint 8.76.0 and Zod 4.6.7 resolved them; the subsequent install audit reported **0 vulnerabilities**.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm test`: **38 passed, 0 failed**, approximately 4.8 seconds in the final recorded run; see `unit-results.txt`.
- `npm run certs`: generated ignored 30-day localhost certificate files.
- `npm run migrate`: applied SQLite schema version 1 successfully. Integration tests also reopen migrated databases successfully.
- `npm run build`: passed; Vite built the React client. Rollup emitted harmless warnings about two upstream Zod `@__PURE__` comments and removed those comments.
- `node node_modules/playwright/cli.js install chromium` with `PLAYWRIGHT_BROWSERS_PATH=.local/browsers`: installed Chromium 141.0.7390.37 and helpers. The reproducible wrapper is `npm run browser:install`.
- `npm run test:e2e`: **9 passed, 0 failed**, 20.5 seconds in the final run; see `e2e-results.json`.
- `npm start`: launched the normal app at `https://localhost:3443`, using `.local/app.sqlite`.
- `npm run benchmark`: completed the final separate run with **6,000 measured samples plus 600 warm-ups, zero failures**. See `benchmark/report.md`, `summary.json`, `raw.csv` and `traffic.csv`.

The initial raw-data consistency check confirmed 6,600 observation rows, 2,200 request/response-pair traffic rows, exactly 100 warm-ups and 1,000 measured samples for each of six operations, and agreement between the CSV and every reported mean, median, P95 and sample SD. Read-only database inspection confirmed one disposable user, 1,101 consumed transactions (one registration plus 1,100 logins), 1,100 sessions and 1,100 revocations. No benchmark session remained active. That initial run had full HTTPS login mean 36.4593 ms, median 33.1 ms and P95 54.4 ms; its artifacts are archived under `benchmark-history/2026-12-19T17-26-49-224Z/`.

## Benchmark rerun for Table V

At the user's request, `npm.cmd run benchmark` was run again on 20 December 2026, with run identifier `2026-12-20T14-24-30-596Z`. This was a fresh execution using a separate database and browser context. No unit or browser test suite ran concurrently or was rerun as part of this request.

The rerun completed 100 warm-ups and 1,000 measured samples per operation: 6,600 observations, 6,000 measured samples, and zero failures. Independent recomputation from the CSV matched all means, medians, nearest-rank P95 values, and sample standard deviations. Database inspection again confirmed 1,101 consumed transactions and 1,100 revoked sessions, with no active benchmark session remaining. Full login mean was 35.8206 ms, median 32.2500 ms, P95 51.4000 ms and sample SD 20.3142 ms.

The current `benchmark/` files contain this rerun. [Table V and manuscript-ready methods text](benchmark/table-v.md) use these new results. Application source and the HTML paper were unchanged by this rerun; the paper hash was checked again.

## Changed paths

- `client/{main.tsx,style.css,auth.ts,vault.ts,benchmark.ts}`: UI, browser lifecycle, encrypted credentials and browser measurements.
- `server/{app.ts,main.ts,db.ts,migrations/001.sql}`: API, local HTTPS and versioned SQLite storage.
- `packages/protocol/{package.json,src/index.ts}`: shared pinned P-256 implementation and strict schemas.
- `tests/{protocol.test.ts,server.test.ts,browser/app.spec.ts}`: protocol, integration and browser coverage.
- `scripts/{certs.ts,migrate.ts,browser-install.ts,benchmark.ts,statistics.ts}`: reproducible setup and measurement tools.
- `docs/{design.md,screenshots.md}`, `README.md`: setup, scope and reproducible screenshot instructions.
- `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `playwright.config.ts`, `eslint.config.js`, `index.html`, `.env.example`, `.gitignore`: build/runtime configuration and exclusions.
- `artifacts/{validation.md,unit-results.txt,e2e-results.json,benchmark/}`: actual validation and sanitized measurement outputs.

Local certificates, browser binaries, databases and dependency caches are ignored. No git commit was created; the baseline commit and working-tree status are recorded in the measurement metadata. The pre-existing untracked paper and prompt were preserved.

## Resolved execution issues and run history

- The first sandboxed install failed with `UNABLE_TO_VERIFY_LEAF_SIGNATURE`. Using the system certificate trust store resolved it; TLS verification was not globally disabled.
- The sandboxed tsx invocation failed with `uv_os_get_passwd returned ENOMEM`. Running authorized local checks outside the sandbox resolved it.
- The first benchmark launch reported `Executable doesn't exist at .../ms-playwright/chromium_headless_shell-1194/...`. Setting the ignored local browser path **before importing Playwright** resolved it.
- An expanded browser test initially had **8 passes and 1 failure** because it read the second credential before enrollment completed. Waiting for the operation to finish fixed the test; the UI now displays an in-progress status. The final nine-case run passed.
- A preliminary benchmark overlapped validation work and was stopped. Its partial observations were replaced by a full separate run after validation. Only the final run is reported in the benchmark artifacts.

## Remaining limits

These checks establish the tested behavior on one Windows host and headless Chromium version. The local self-signed certificate is accepted by isolated Playwright contexts; this does not test public certificate deployment. Desktop load and browser clock granularity are not controlled. There is no production deployment, account recovery, device synchronization, complete JavaScript key-erasure guarantee or constant-time guarantee. See `docs/design.md` and `docs/screenshots.md`.

Unchanged paper SHA-256: `67664CC4E723BBC30D09836BF13DD40D108FDAC9A8F4A75C18C8A9179666A664`.
