import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH } from 'node:crypto';
import { N, Point, challenge, commitment, decode, encode, fixed, integer, point, publicPoint, response, scalar, verify, usernameSchema } from '@prototype/protocol';

const c = encode(fixed(3n, 16));
test('P-256 Appendix A fixture and independent OpenSSL points', () => {
  const X = publicPoint(7n), R = publicPoint(8n), s = response(8n, 7n, 3n);
  assert.equal(Buffer.from(decode(X, 33)).toString('hex').toUpperCase(), '028E533B6FA0BF7B4625BB30667C01FB607EF9F8B8A80FEF5B300628703187B2A3');
  assert.equal(Buffer.from(decode(R, 33)).toString('hex').toUpperCase(), '0262D9779DBEE9B0534042742D3AB54CADC1D238980FCE97DBB4DD9DC1DB6FB393');
  for (const v of [7n, 8n]) {
    const independent = createECDH('prime256v1'); independent.setPrivateKey(fixed(v, 32));
    assert.equal(publicPoint(v), independent.getPublicKey(undefined, 'compressed').toString('base64url'));
  }
  assert.equal(integer(decode(s, 32)), N - 13n);
  assert.deepEqual(verify(X, R, c, s), { accepted: true, reconstructed: R });
});
test('zero response uses the identity term', () => {
  const result = verify(publicPoint(7n), publicPoint(21n), c, encode(fixed(0n, 32)));
  assert.equal(result.accepted, true);
});
test('maximum legal response accepted by parser', () => {
  const X = publicPoint(7n), R = publicPoint(20n);
  assert.equal(verify(X, R, c, encode(fixed(N - 1n, 32))).accepted, true);
});
for (const [label, value] of [
  ['padding', c + '=='], ['invalid alphabet', '*' + c.slice(1)], ['noncanonical trailing bits', c.slice(0, -1) + 'B'], ['short', c.slice(1)], ['long', c + 'A'], ['empty', ''],
]) test(`reject ${label} Base64URL`, () => assert.throws(() => decode(value, 16)));
for (const [label, value] of [
  ['infinity', encode(new Uint8Array([0]))], ['uncompressed', encode(Point.BASE.toRawBytes(false))],
  ['bad prefix', encode(new Uint8Array(33).fill(4))], ['invalid coordinates', encode(Uint8Array.from([2, ...new Uint8Array(32).fill(255)]))],
]) test(`reject ${label} point`, () => assert.throws(() => point(value)));
test('reject zero challenge', () => assert.throws(() => challenge(encode(fixed(0n, 16)))));
test('reject out of range response', () => assert.throws(() => verify(publicPoint(7n), publicPoint(8n), c, encode(fixed(N, 32)))));
test('retire nonce after answer and after cancellation', () => {
  const attempt = commitment(); attempt.answer(7n, c); assert.throws(() => attempt.answer(7n, c));
  const cancelled = commitment(); cancelled.cancel(); assert.throws(() => cancelled.answer(7n, c));
  const malformed = commitment(); assert.throws(() => malformed.answer(7n, 'bad')); assert.throws(() => malformed.answer(7n, c));
});
test('CSPRNG scalar boundaries', () => { for (let i = 0; i < 32; i++) { const x = scalar(); assert.ok(x > 0n && x < N); } });
test('rejection sampling rejects zero, n and oversized candidates', t => {
  const candidates = [0n, N, (1n << 256n) - 1n, 1n];
  const source = t.mock.method(crypto, 'getRandomValues', (bytes: Uint8Array) => { bytes.set(fixed(candidates.shift()!, 32)); return bytes; });
  assert.equal(scalar(), 1n);
  assert.equal(source.mock.callCount(), 4);
  source.mock.restore();
});
test('canonical username and empty input', () => { assert.equal(usernameSchema.parse(' ALICE '), 'alice'); assert.equal(usernameSchema.safeParse('').success, false); });
