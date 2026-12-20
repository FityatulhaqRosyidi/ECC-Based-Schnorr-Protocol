import selfsigned from 'selfsigned';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
mkdirSync('.local', { recursive: true });
if (existsSync('.local/localhost-key.pem') || existsSync('.local/localhost-cert.pem')) {
  console.log('Certificate files already exist. Keeping them unchanged.');
} else {
  const pair = selfsigned.generate([{ name: 'commonName', value: 'localhost' }], { days: 30, keySize: 2048, algorithm: 'sha256', extensions: [
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
    { name: 'extKeyUsage', serverAuth: true },
    { name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }, { type: 7, ip: '127.0.0.1' }] },
  ] });
  writeFileSync('.local/localhost-key.pem', pair.private, { mode: 0o600 });
  writeFileSync('.local/localhost-cert.pem', pair.cert);
  console.log('Created a 30-day local self-signed certificate. Trust only this local certificate or use mkcert.');
}
