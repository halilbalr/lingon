import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptJSON,
  deriveKey,
  encryptJSON,
  fromB64,
  passwordStrength,
  randomBytes,
  toB64,
  vaultIdFor,
} from '../js/crypto.js';

test('kryptera och dekryptera med rätt lösenord', async () => {
  const salt = randomBytes(16);
  const key = await deriveKey('korrekt häst batteri häftklammer', salt);
  const box = await encryptJSON(key, { days: { '2026-12-01': { flow: 3, notes: 'hemligt' } } }, 'vault-a');
  assert.ok(!box.ct.includes('hemligt'));
  assert.equal(atob(box.ct).includes('hemligt'), false);
  const back = await decryptJSON(key, box, 'vault-a');
  assert.equal(back.days['2026-12-01'].notes, 'hemligt');
});

test('fel lösenord, fel konto eller ändrad data avvisas', async () => {
  const salt = randomBytes(16);
  const key = await deriveKey('rätt lösenord', salt);
  const wrong = await deriveKey('fel lösenord', salt);
  const box = await encryptJSON(key, { a: 1 }, 'vault-a');
  await assert.rejects(decryptJSON(wrong, box, 'vault-a'));
  await assert.rejects(decryptJSON(key, box, 'vault-b'));
  const bytes = fromB64(box.ct);
  bytes[0] ^= 1;
  await assert.rejects(decryptJSON(key, { ...box, ct: toB64(bytes) }, 'vault-a'));
});

test('varje sparning får nytt IV', async () => {
  const key = await deriveKey('x'.repeat(12), randomBytes(16));
  const a = await encryptJSON(key, { a: 1 }, 'v');
  const b = await encryptJSON(key, { a: 1 }, 'v');
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.ct, b.ct);
});

test('nyckeln går inte att exportera', async () => {
  const key = await deriveKey('lösenord123', randomBytes(16));
  assert.equal(key.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('raw', key));
});

test('kontots id är en hash som inte innehåller namnet och ignorerar versaler', async () => {
  const a = await vaultIdFor('Anna ');
  assert.equal(a, await vaultIdFor('anna'));
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, await vaultIdFor('anna2'));
});

test('base64 klarar stora buffertar', () => {
  const big = new Uint8Array(200000).map((_, i) => (i * 31 + 7) % 256);
  assert.deepEqual(fromB64(toB64(big)), big);
});

test('lösenordsstyrka', () => {
  assert.equal(passwordStrength(''), 0);
  assert.ok(passwordStrength('123456789') <= 1);
  assert.ok(passwordStrength('blåbär tåg regn fönster') >= 3);
  assert.ok(passwordStrength('Sommar!2026xyz') >= 3);
});
