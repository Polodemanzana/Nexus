import fs from 'node:fs';
import crypto from 'node:crypto';
import { paths, ensureDirs } from '../paths';

/**
 * API keys are sealed with AES-256-GCM before they touch the database. The key
 * material lives in <dataDir>/keys/secret.key with 0600 permissions and is
 * created on first use. It is never logged and never sent to the frontend.
 */
function loadKey(): Buffer {
  ensureDirs();
  if (fs.existsSync(paths.secretKey)) {
    const existing = fs.readFileSync(paths.secretKey);
    if (existing.length === 32) return existing;
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(paths.secretKey, key, { mode: 0o600 });
  return key;
}

let cachedKey: Buffer | null = null;

function key(): Buffer {
  if (!cachedKey) cachedKey = loadKey();
  return cachedKey;
}

export function sealSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from('nexus-ai-key'));
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function openSecret(sealed: string): string | null {
  try {
    const [ivPart, tagPart, dataPart] = sealed.split('.');
    if (!ivPart || !tagPart || !dataPart) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(ivPart, 'base64'));
    decipher.setAAD(Buffer.from('nexus-ai-key'));
    decipher.setAuthTag(Buffer.from(tagPart, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataPart, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function maskSecret(value: string | null | undefined): string | null {
  if (!value) return null;
  return value.length <= 4 ? '••••' : `••••${value.slice(-4)}`;
}
