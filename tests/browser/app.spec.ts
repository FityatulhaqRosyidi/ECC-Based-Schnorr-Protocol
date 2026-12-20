import { test, expect } from '@playwright/test';

const name = () => `test-${crypto.randomUUID().slice(0, 12)}`;
test('enroll, reload, login, protected dashboard, logout and revoked access', async ({ page }) => {
  await page.goto('/'); await expect(page.getByRole('heading', { name: 'Get started' })).toBeVisible();
  await page.getByLabel('Username').fill(name()); await page.getByRole('button', { name: 'Register / resume' }).click();
  await expect(page.getByRole('status')).toContainText('Enrollment complete');
  await page.reload(); await page.getByLabel('Username').fill(await page.evaluate(async () => {
    return new Promise<string>((resolve) => { const r = indexedDB.open('schnorr-vault-v1'); r.onsuccess = () => { const q = r.result.transaction('credentials').objectStore('credentials').getAllKeys(); q.onsuccess = () => { resolve(String(q.result[0])); r.result.close(); }; }; });
  }));
  await page.getByRole('button', { name: 'Log in', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.reload(); await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.getByRole('button', { name: 'Log out' }).click(); await expect(page.getByRole('heading', { name: 'Get started' })).toBeVisible();
  expect(await page.evaluate(async () => (await fetch('/api/auth/me')).status)).toBe(401);
});
test('empty name and lost local credential are actionable', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Register / resume' }).click(); await expect(page.getByRole('status')).toContainText('3–32');
  await page.getByLabel('Username').fill('missing-account'); await page.getByRole('button', { name: 'Log in', exact: true }).click(); await expect(page.getByRole('status')).toContainText('No local credential');
});
test('real local demo displays only public fields', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Run local demo' }).click();
  await expect(page.getByRole('heading', { name: 'Accepted', exact: true })).toBeVisible();
  await expect(page.locator('dt')).toHaveText(['username', 'X', 'R', 'c', 's', 'reconstructed']);
  await expect(page.locator('dd').nth(2)).toHaveText(await page.locator('dd').nth(5).innerText());
});
test('pending enrollment resumes after verification response is lost', async ({ page }) => {
  await page.goto('/'); const username = name(); await page.getByLabel('Username').fill(username);
  await page.route('**/api/register/verify', async route => { await route.fetch(); await route.abort(); });
  await page.getByRole('button', { name: 'Register / resume' }).click(); await expect(page.getByRole('button', { name: 'Register / resume' })).toBeEnabled();
  await page.unroute('**/api/register/verify'); await page.reload(); await page.getByLabel('Username').fill(username);
  await page.getByRole('button', { name: 'Register / resume' }).click(); await expect(page.getByRole('status')).toContainText('Enrollment complete');
  await page.reload(); await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
});
test('pending enrollment resumes before verification, preserving the public key', async ({ page }) => {
  await page.goto('/'); const username = name(); await page.getByLabel('Username').fill(username);
  let firstX: string | undefined;
  page.on('request', req => { if (req.url().endsWith('/api/register/start')) { const X = req.postDataJSON().X; if (!firstX) firstX = X; else expect(X).toBe(firstX); } });
  await page.route('**/api/register/verify', route => route.abort());
  await page.getByRole('button', { name: 'Register / resume' }).click(); await expect(page.getByRole('button', { name: 'Register / resume' })).toBeEnabled();
  await page.unroute('**/api/register/verify'); await page.getByRole('button', { name: 'Register / resume' }).click();
  await expect(page.getByRole('status')).toContainText('Enrollment complete'); expect(firstX).toBeTruthy();
});
test('duplicate enrollment preserves existing local credential', async ({ page }) => {
  await page.goto('/'); await page.getByLabel('Username').fill(name()); await page.getByRole('button', { name: 'Register / resume' }).click();
  await expect(page.getByRole('status')).toContainText('Enrollment complete'); await page.getByRole('button', { name: 'Register / resume' }).click();
  await expect(page.getByRole('status')).toContainText('already has a credential');
});

test('vault uses nonextractable AES-GCM keys and rejects altered associated metadata', async ({ page }) => {
  await page.goto('/'); const first = name(), second = name();
  for (const username of [first, second]) {
    await page.getByLabel('Username').fill(username); await page.getByRole('button', { name: 'Register / resume' }).click();
    await expect(page.getByRole('button', { name: 'Register / resume' })).toBeEnabled();
    await expect(page.getByRole('status')).toContainText('Enrollment complete');
  }
  const checked = await page.evaluate(async ({ first, second }) => {
    const db = await new Promise<IDBDatabase>(resolve => { const req = indexedDB.open('schnorr-vault-v1'); req.onsuccess = () => resolve(req.result); });
    const get = <T,>(store: string, key: string) => new Promise<T>(resolve => { const req = db.transaction(store).objectStore(store).get(key); req.onsuccess = () => resolve(req.result); });
    const key = await get<CryptoKey>('keys', first);
    const a = await get<{ username: string; X: string; iv: Uint8Array; ciphertext: ArrayBuffer }>('credentials', first);
    const b = await get<typeof a>('credentials', second);
    let exportRejected = false;
    try { await crypto.subtle.exportKey('raw', key); } catch { exportRejected = true; }
    const summary = { extractable: key.extractable, algorithm: key.algorithm.name, keyBits: (key.algorithm as AesKeyAlgorithm).length, exportRejected, ivBytes: a.iv.length, ciphertextBytes: a.ciphertext.byteLength, distinctIVs: a.iv.some((v, i) => v !== b.iv[i]) };
    await new Promise<void>((resolve, reject) => { const tx = db.transaction('credentials', 'readwrite'); tx.objectStore('credentials').put({ ...a, X: b.X }); tx.oncomplete = () => resolve(); tx.onerror = () => reject(new Error('fixture update failed')); });
    db.close(); return summary;
  }, { first, second });
  expect(checked).toEqual({ extractable: false, algorithm: 'AES-GCM', keyBits: 256, exportRejected: true, ivBytes: 12, ciphertextBytes: 48, distinctIVs: true });
  await page.getByLabel('Username').fill(first); await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Local credential cannot be opened');
});

test('clearing browser credentials makes an enrolled account inaccessible locally', async ({ page }) => {
  await page.goto('/'); const username = name(); await page.getByLabel('Username').fill(username);
  await page.getByRole('button', { name: 'Register / resume' }).click(); await expect(page.getByRole('status')).toContainText('Enrollment complete');
  await page.evaluate(() => new Promise<void>((resolve, reject) => { const req = indexedDB.deleteDatabase('schnorr-vault-v1'); req.onsuccess = () => resolve(); req.onerror = () => reject(new Error('fixture cleanup failed')); }));
  await page.getByRole('button', { name: 'Log in', exact: true }).click(); await expect(page.getByRole('status')).toContainText('No local credential');
});

test('cancelled enrollment retries with a fresh commitment', async ({ page }) => {
  await page.goto('/'); await page.getByLabel('Username').fill(name());
  const commitments: string[] = [];
  page.on('request', req => { if (req.url().endsWith('/api/register/start')) commitments.push(req.postDataJSON().R); });
  await page.route('**/api/register/start', () => { /* Hold the request until cancellation. */ });
  const started = page.waitForRequest('**/api/register/start');
  await page.getByRole('button', { name: 'Register / resume' }).click(); await started;
  await page.getByRole('button', { name: 'Cancel attempt' }).click(); await expect(page.getByRole('status')).toContainText('Attempt cancelled');
  await page.unroute('**/api/register/start');
  await page.getByRole('button', { name: 'Register / resume' }).click(); await expect(page.getByRole('status')).toContainText('Enrollment complete');
  expect(commitments).toHaveLength(2); expect(commitments[0]).not.toBe(commitments[1]);
});
