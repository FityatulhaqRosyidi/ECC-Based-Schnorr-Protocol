# Local measurement report

Run: 2026-12-19T17-26-49-224Z. This is a prototype measurement, not evidence of production readiness.

## Table III: demonstration

The app's disposable-account demo displays a real accepted public transcript, reconstructed point and single-run timings. Follow docs/screenshots.md; this benchmark exports no keys, nonces, cookies, tokens or transcript values.

## Table IV: correctness checks

The final validation has 19 protocol cases, 19 SQLite/API cases and 9 Chromium cases: **47 passed, 0 failed**. See [validation details](../validation.md) for commands and resolved earlier failures. Benchmark failures: 0 (including warm-ups). This run leaves 0 unrevoked sessions.

## Table V: measured milliseconds

Each operation has 100 warm-ups followed by 1,000 attempted samples. Failed samples are excluded from timing summaries and recorded in raw.csv. SD uses n-1; P95 uses nearest rank. Browser key generation includes scalar sampling and public-point multiplication; commitment includes nonce sampling and multiplication; response includes challenge decoding and nonce retirement. Server verification includes strict point/scalar decoding. Full login includes IndexedDB retrieval/decryption, commitment, both HTTPS round trips, body reading/parsing and response handling; rendering, enrollment, pacing and logout are excluded. Browser timings have the browser's clock resolution and are not cycle-accurate.

| Operation | Successful samples | Failures | Mean | Median | P95 | Sample SD |
|---|---:|---:|---:|---:|---:|---:|
| browser_key_generation | 1000 | 0 | 0.3521 | 0.3000 | 0.5000 | 0.0837 |
| browser_commitment | 1000 | 0 | 0.3581 | 0.3000 | 0.5000 | 0.0868 |
| browser_response | 1000 | 0 | 0.0168 | 0.0000 | 0.1000 | 0.0374 |
| server_challenge | 1000 | 0 | 0.0142 | 0.0129 | 0.0228 | 0.0054 |
| server_verification | 1000 | 0 | 5.5077 | 5.2940 | 6.9870 | 1.0257 |
| https_full_login | 1000 | 0 | 36.4593 | 33.1000 | 54.4000 | 10.4634 |

## Table VI: communication

The analytical transcript is 81 bytes compressed or 113 bytes uncompressed. Encoding R, c and s separately gives 109 Base64URL characters. Observed UTF-8 JSON bodies below include names, transaction identifiers, field names and server diagnostic timings. They exclude headers, cookies, TLS and TCP overhead. Both request and response texts are counted before parsing.

| Endpoint | Samples | Request body bytes (min-max) | Response body bytes (min-max) |
|---|---:|---:|---:|
| /api/auth/start | 1000 | 84-84 | 92-92 |
| /api/auth/verify | 1000 | 113-113 | 130-145 |

## Environment and reproduction

Intel(R) Core(TM) i5-10300H CPU @ 2.50GHz; 8 logical CPUs; 15.8 GiB RAM; win32 10.0.26300 x64; Node v24.18.0; Chromium 141.0.7390.37; @noble/curves 1.9.7. Headless browser on the same machine as the server. Commit ea367aaf06aaaa0b2ce959e08ab37b32ede53a27; working tree is recorded verbatim in summary.json. Machine load was not controlled.

Run npm run benchmark after npm ci, npm run certs and npm run browser:install. Normal controls remain enabled; the complete run takes approximately 16 minutes. See summary.json for all exact dependency pins and raw.csv / traffic.csv for sanitized observations.
