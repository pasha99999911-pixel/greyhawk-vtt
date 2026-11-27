import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

export async function hashScryptPassword(password: string): Promise<{ hash: string; salt: string }> {
  const salt = randomBytes(16).toString('hex');
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return { hash: buf.toString('hex'), salt };
}

export async function verifyAndMaybeUpgradePassword(
  password: string,
  acc: { passwordAlgo: 'scrypt' | 'legacy-sha256'; passwordHash: string; passwordSalt: string }
): Promise<{ valid: boolean; upgraded: { algo: 'scrypt'; hash: string; salt: string } | null }> {
  if (acc.passwordAlgo === 'legacy-sha256') {
    const candidateHex = createHash('sha256').update(`${acc.passwordSalt}:${password}`).digest('hex');
    const a = Buffer.from(candidateHex, 'hex');
    const b = Buffer.from(acc.passwordHash, 'hex');
    const valid = a.length === b.length && timingSafeEqual(a, b);
    if (!valid) return { valid: false, upgraded: null };
    const next = await hashScryptPassword(password);
    return { valid: true, upgraded: { algo: 'scrypt', ...next } };
  }
  const buf = (await scryptAsync(password, acc.passwordSalt, 64)) as Buffer;
  const expected = Buffer.from(acc.passwordHash, 'hex');
  return { valid: buf.length === expected.length && timingSafeEqual(buf, expected), upgraded: null };
}
