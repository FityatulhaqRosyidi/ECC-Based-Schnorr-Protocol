import { fixed, integer, publicPoint, scalar, usernameSchema } from '@prototype/protocol';

export type Credential = { username: string; X: string; state: 'pending' | 'active'; iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer };
function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(new Error('Browser credential storage failed. Check storage permissions.')); });
}
function completed(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = () => reject(new Error('Credential storage was not committed. Retry without clearing browser data.')); tx.onerror = () => reject(new Error('Credential storage failed.')); });
}
async function database() {
  const req = indexedDB.open('schnorr-vault-v1', 1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore('credentials', { keyPath: 'username' });
    req.result.createObjectStore('keys');
  };
  return request(req);
}
const aad = (username: string, X: string) => new TextEncoder().encode(JSON.stringify(['schnorr-vault', 1, location.origin, username, X]));
export async function saved(username: string): Promise<Credential | undefined> {
  const db = await database();
  try { return await request(db.transaction('credentials').objectStore('credentials').get(username)); }
  finally { db.close(); }
}
export async function createPending(name: string) {
  const username = usernameSchema.parse(name);
  if (await saved(username)) throw new Error('A credential is already saved. Use login or resume enrollment.');
  const x = scalar(), X = publicPoint(x);
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = fixed(x, 32);
  let ciphertext: ArrayBuffer;
  try { ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(username, X) }, key, bytes); }
  finally { bytes.fill(0); }
  const credential: Credential = { username, X, state: 'pending', iv, ciphertext };
  const db = await database();
  try {
    const tx = db.transaction(['credentials', 'keys'], 'readwrite');
    const done = completed(tx);
    tx.objectStore('credentials').add(credential);
    tx.objectStore('keys').add(key, username);
    await done;
  } finally { db.close(); }
  return credential;
}
export async function unlock(username: string) {
  const db = await database();
  let credential: Credential | undefined, key: CryptoKey | undefined;
  try {
    const tx = db.transaction(['credentials', 'keys']);
    [credential, key] = await Promise.all([
      request<Credential | undefined>(tx.objectStore('credentials').get(username)),
      request<CryptoKey | undefined>(tx.objectStore('keys').get(username)),
    ]);
  } finally { db.close(); }
  if (!credential || !key) throw new Error('No local credential. Use the browser profile that enrolled this account, or register a new username. Recovery is unavailable.');
  try {
    const bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: credential.iv, additionalData: aad(username, credential.X) }, key, credential.ciphertext));
    try {
      const x = integer(bytes);
      if (publicPoint(x) !== credential.X) throw new Error('Invalid credential');
      return { credential, x };
    } finally { bytes.fill(0); }
  } catch { throw new Error('Local credential cannot be opened. Restore the original browser profile or register a new username.'); }
}
export async function activate(username: string, X: string) {
  const db = await database();
  try {
    const tx = db.transaction('credentials', 'readwrite');
    const done = completed(tx);
    const store = tx.objectStore('credentials');
    const req = store.get(username);
    req.onsuccess = () => {
      const value = req.result as Credential | undefined;
      if (!value || value.X !== X) { tx.abort(); return; }
      store.put({ ...value, state: 'active' });
    };
    await done;
  } finally { db.close(); }
}
