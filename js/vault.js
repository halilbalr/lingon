// Krypterade konton ("valv") i IndexedDB. Varje valv är en post:
//   { id: sha256(användarnamn), v, kdf: { iterations, salt }, iv, ct }
// Allt annat – användarnamnet i klartext, loggar, inställningar – ligger inuti `ct`.

import { KDF_ITERATIONS, deriveKey, decryptJSON, encryptJSON, fromB64, randomBytes, toB64, vaultIdFor } from './crypto.js';

const DB_NAME = 'lingon';
const STORE = 'vaults';
const BACKUP_AAD = 'lingon-backup-v1';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => {
      db.close();
      resolve(req?.result);
    };
    tx.onerror = tx.onabort = () => {
      db.close();
      reject(tx.error);
    };
  });
}

const getRecord = (id) => run('readonly', (s) => s.get(id));
const putRecord = (rec) => run('readwrite', (s) => s.put(rec));
const deleteRecord = (id) => run('readwrite', (s) => s.delete(id));

export class InvalidLogin extends Error {}
export class AccountExists extends Error {}

/** Ett upplåst valv. Nyckeln lämnar aldrig det här objektet och glöms vid låsning. */
class Session {
  #key;
  constructor(id, key, kdf, data) {
    this.id = id;
    this.#key = key;
    this.kdf = kdf;
    this.data = data;
  }

  async save() {
    const box = await encryptJSON(this.#key, this.data, this.id);
    await putRecord({ id: this.id, v: 1, kdf: this.kdf, ...box });
  }

  async changePassword(newPassword) {
    const salt = randomBytes(16);
    this.#key = await deriveKey(newPassword, salt);
    this.kdf = { iterations: KDF_ITERATIONS, salt: toB64(salt) };
    await this.save();
  }

  /** Säkerhetskopian krypteras med samma lösenord och kan bara öppnas med det. */
  async exportBackup() {
    const box = await encryptJSON(this.#key, this.data, BACKUP_AAD);
    return { app: 'lingon', type: 'backup', v: 1, kdf: this.kdf, ...box };
  }

  async destroy() {
    await deleteRecord(this.id);
    this.lock();
  }

  lock() {
    this.#key = null;
    this.data = null;
  }
}

export async function createAccount(username, password, data) {
  const id = await vaultIdFor(username);
  if (await getRecord(id)) throw new AccountExists();
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);
  const session = new Session(id, key, { iterations: KDF_ITERATIONS, salt: toB64(salt) }, data);
  await session.save();
  return session;
}

export async function unlock(username, password) {
  const id = await vaultIdFor(username);
  const rec = await getRecord(id);
  // Samma fel för okänt konto och fel lösenord, så att appen inte avslöjar vilka konton som finns.
  if (!rec) {
    await deriveKey(password, randomBytes(16)); // jämn svarstid
    throw new InvalidLogin();
  }
  const key = await deriveKey(password, fromB64(rec.kdf.salt), rec.kdf.iterations);
  try {
    const data = await decryptJSON(key, rec, id);
    return new Session(id, key, rec.kdf, data);
  } catch {
    throw new InvalidLogin();
  }
}

export async function readBackup(backup, password) {
  if (backup?.app !== 'lingon' || backup.type !== 'backup') throw new Error('not-a-backup');
  const key = await deriveKey(password, fromB64(backup.kdf.salt), backup.kdf.iterations);
  try {
    return await decryptJSON(key, backup, BACKUP_AAD);
  } catch {
    throw new InvalidLogin();
  }
}

export async function deleteAccount(username) {
  await deleteRecord(await vaultIdFor(username));
}
