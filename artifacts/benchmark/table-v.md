# C. Benchmark Method and Results

After 100 warm-up iterations, 1,000 observations per operation were collected on a fixed host. The client measured key generation, commitment generation, and response computation, while the server measured challenge generation and verification. Each duration used the monotonic `performance.now()` clock in the process performing the operation.

End-to-end login latency was measured in the browser from immediately before local key retrieval until the verification response had been received, read, and parsed over local HTTPS. This interval included IndexedDB access, credential decryption, client computation, transport, and server processing. Rendering, human input, enrollment, inter-attempt pacing, and session revocation were excluded. Each login used a fresh transaction; the resulting session was revoked outside the timed interval. The normal request rate limit remained enabled.

**TABLE V. Measured execution times in milliseconds**

| Operation | Mean | Median | P95 | SD |
|---|---:|---:|---:|---:|
| Key generation | 0.3870 | 0.4000 | 0.6000 | 0.1299 |
| Commitment | 0.3875 | 0.4000 | 0.6000 | 0.1263 |
| Challenge | 0.0218 | 0.0156 | 0.0394 | 0.0419 |
| Response | 0.0236 | 0.0000 | 0.1000 | 0.0524 |
| Verification | 6.2838 | 5.7409 | 8.7868 | 2.0748 |
| Full login | 35.8206 | 32.2500 | 51.4000 | 20.3142 |

Each row contains 1,000 successful measured samples, with zero failures. All 600 warm-up samples also succeeded and were excluded from the statistics. SD is the sample standard deviation with denominator n−1. P95 is the nearest-rank 95th percentile, corresponding to the 950th sorted observation for n=1,000. No outlier removal was applied. The statistics were independently checked against the raw CSV.

The zero median for response computation reflects browser timer quantization; it does not indicate zero computational cost. Four decimal places describe the reported statistics, not the resolution of each clock reading. Key generation includes scalar sampling and public-point multiplication. Commitment includes nonce sampling and point multiplication. Response timing includes challenge decoding and response encoding, while verification includes point/scalar decoding and validation.

The experiment ran on an Intel Core i5-10300H CPU at 2.50 GHz with 8 logical CPUs and 15.8 GiB RAM, Windows build 10.0.26300 x64, Node.js v24.18.0, headless Chromium 141.0.7390.37, and @noble/curves 1.9.7. Client and server ran on the same host. No other validation suite ran concurrently, but general desktop/background load was not controlled. These results characterize this local prototype and environment.

Run identifier: `2026-12-20T14-24-30-596Z` (started 20 December 2026 at 21:24:30 WIB). Command: `npm.cmd run benchmark`.

Sources: [raw observations](raw.csv), [unrounded statistics and environment metadata](summary.json), and [complete measurement report](report.md). The metadata records base commit `ea367aaf06aaaa0b2ce959e08ab37b32ede53a27` and the uncommitted working-tree state. The original HTML paper was not modified.
