// Kryptering med webbläsarens inbyggda Web Crypto API. Inga externa bibliotek.
//
// Lösenord → PBKDF2-SHA256 (600 000 iterationer, slumpat 16-byte salt) → AES-GCM 256-nyckel.
// Nyckeln skapas som icke-exporterbar och finns bara i minnet medan appen är upplåst.
// Varje sparning får ett nytt slumpat IV; GCM-taggen gör att fel lösenord eller
// ändrad data upptäcks i stället för att ge skräp.

const enc = new TextEncoder();
const dec = new TextDecoder();

export const KDF_ITERATIONS = 600000; // OWASP:s rekommendation för PBKDF2-SHA256

export function toB64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}
export function fromB64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

export async function deriveKey(password, salt, iterations = KDF_ITERATIONS) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/** `aad` binder chiffertexten till sitt sammanhang (kontot eller en säkerhetskopia). */
export async function encryptJSON(key, value, aad) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: enc.encode(aad) },
    key,
    enc.encode(JSON.stringify(value))
  );
  return { iv: toB64(iv), ct: toB64(ct) };
}

export async function decryptJSON(key, { iv, ct }, aad) {
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(iv), additionalData: enc.encode(aad) },
    key,
    fromB64(ct)
  );
  return JSON.parse(dec.decode(pt));
}

export const normalizeUsername = (u) => u.normalize('NFC').trim().toLowerCase();

/** Kontots id i lagringen är en hash av användarnamnet, så namnet syns inte i klartext. */
export async function vaultIdFor(username) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode('lingon-vault-v1:' + normalizeUsername(username)));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Grov styrkebedömning 0–4. Långa lösenfraser väger tyngst. */
export function passwordStrength(pw) {
  if (!pw) return 0;
  const classes = [/[a-zåäö]/, /[A-ZÅÄÖ]/, /\d/, /[^\w\såäöÅÄÖ]/].filter((r) => r.test(pw)).length;
  const words = pw.trim().split(/\s+/).length;
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (pw.length >= 16 || words >= 4) score++;
  if (classes >= 3 || words >= 3) score++;
  if (/^(.)\1+$/.test(pw) || /^(123|abc|qwe|lösen|password)/i.test(pw)) score = Math.min(score, 1);
  return score;
}
