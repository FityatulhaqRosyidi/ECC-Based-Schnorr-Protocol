# Reproducible screenshot checklist

Use a disposable browser profile and the local database. Never enable Playwright traces, HAR recording, storage-state export, network screenshots or cookie inspection: these can capture credentials or session cookies. The automated suite explicitly disables trace/video/screenshot capture.

1. Run `npm ci`, `npm run browser:install`, `npm run certs`, `npm run migrate`, `npm run build`, then `npm start`.
2. Open `https://localhost:3443` and handle trust for this local certificate only. Use a 1440 × 1000 viewport, 100% zoom, English locale, and no browser extensions.
3. Capture the initial **Get started** screen. This is the Table III enrollment entry view.
4. Click **Run local demo**. Wait for **Dashboard** and **Accepted**. Capture the complete public transcript showing X, R, c, s and the reconstructed point. R and the reconstructed point must match. Label the image “Real local HTTPS login; disposable account; single-run timings.”
5. Capture the dashboard, then click **Log out**. Capture the signed-out status to document the session lifecycle.
6. Enter a fresh unregistered name and click **Log in**. Capture the actionable **No local credential** message.
7. For a reload example, register a new disposable name, reload, enter that name again and log in. Capture the dashboard. Clearing storage is a key-loss experiment; do it only in the disposable profile.
8. Record viewport, browser version, timestamp, commit and `git status --short` beside the images. Keep images under ignored `artifacts/screenshots/`. Do not capture developer tools, local storage internals, cookies, private scalars or secret nonces.

The numbered exchange in the UI is a schematic sequence. It is not an execution animation and its steps do not assert measured network durations. Timing values in the transcript are real measurements; aggregate benchmark results are separate.
