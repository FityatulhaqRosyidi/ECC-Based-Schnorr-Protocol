# Local measurement report

Run: 2026-12-20T14-24-30-596Z. This is a prototype measurement, not evidence of production readiness.

## Table III: demonstration

The app's disposable-account demo displays a real accepted public transcript, reconstructed point and single-run timings. Follow docs/screenshots.md; this benchmark exports no keys, nonces, cookies, tokens or transcript values.

## Table IV: correctness checks

See artifacts/validation.md and the test reports for actual case counts. Benchmark failures: 0 (including warm-ups). This run leaves 0 unrevoked sessions.

## Table V: measured milliseconds

Each operation has 100 warm-ups followed by 1,000 attempted samples. Failed samples are excluded from timing summaries and recorded in raw.csv. SD uses n-1; P95 uses nearest rank. Browser key generation includes scalar sampling and public-point multiplication; commitment includes nonce sampling and multiplication; response includes challenge decoding and nonce retirement. Server verification includes strict point/scalar decoding. Full login includes IndexedDB retrieval/decryption, commitment, both HTTPS round trips, body reading/parsing and response handling; rendering, enrollment, pacing and logout are excluded. Browser timings have the browser's clock resolution and are not cycle-accurate.

| Operation | Successful samples | Failures | Mean | Median | P95 | Sample SD |
|---|---:|---:|---:|---:|---:|---:|
| browser_key_generation | 1000 | 0 | 0.3870 | 0.4000 | 0.6000 | 0.1299 |
| browser_commitment | 1000 | 0 | 0.3875 | 0.4000 | 0.6000 | 0.1263 |
| browser_response | 1000 | 0 | 0.0236 | 0.0000 | 0.1000 | 0.0524 |
| server_challenge | 1000 | 0 | 0.0218 | 0.0156 | 0.0394 | 0.0419 |
| server_verification | 1000 | 0 | 6.2838 | 5.7409 | 8.7868 | 2.0748 |
| https_full_login | 1000 | 0 | 35.8206 | 32.2500 | 51.4000 | 20.3142 |

## Table VI: communication

The analytical transcript is 81 bytes compressed or 113 bytes uncompressed. Encoding R, c and s separately gives 109 Base64URL characters. Observed UTF-8 JSON bodies below include names, transaction identifiers, field names and server diagnostic timings. They exclude headers, cookies, TLS and TCP overhead. Both request and response texts are counted before parsing.

| Endpoint | Samples | Request body bytes (min-max) | Response body bytes (min-max) |
|---|---:|---:|---:|
| /api/auth/start | 1000 | 84-84 | 92-92 |
| /api/auth/verify | 1000 | 113-113 | 130-145 |

## Environment and reproduction

Intel(R) Core(TM) i5-10300H CPU @ 2.50GHz; 8 logical CPUs; 15.8 GiB RAM; win32 10.0.26300 x64; Node v24.18.0; Chromium 141.0.7390.37; @noble/curves 1.9.7. Headless browser on the same machine as the server. Commit ea367aaf06aaaa0b2ce959e08ab37b32ede53a27; working tree is recorded verbatim in summary.json. Machine load was not controlled.

Run npm run benchmark after npm ci, npm run certs and npm run browser:install. Normal controls remain enabled; the complete run takes approximately 16 minutes. See summary.json for all exact dependency pins and raw.csv / traffic.csv for sanitized observations.
