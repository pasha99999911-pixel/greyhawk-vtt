import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { hashScryptPassword, verifyAndMaybeUpgradePassword } from '../lib/passwords.js';

describe('password hashing & legacy v2 compatibility', () => {
  it('verifies new scrypt passwords', async () => {
    const { hash, salt } = await hashScryptPassword('secret123');
    const res = await verifyAndMaybeUpgradePassword('secret123', {
      passwordAlgo: 'scrypt',
      passwordHash: hash,
      passwordSalt: salt
    });
    expect(res.valid).toBe(true);
    expect(res.upgraded).toBeNull();
  });

  it('verifies v2 SHA-256(salt:pass) and returns upgraded scrypt hash', async () => {
    const salt = '0123456789abcdef';
    const legacyHash = createHash('sha256').update(`${salt}:oldpass`).digest('hex');
    const res = await verifyAndMaybeUpgradePassword('oldpass', {
      passwordAlgo: 'legacy-sha256',
      passwordHash: legacyHash,
      passwordSalt: salt
    });
    expect(res.valid).toBe(true);
    expect(res.upgraded?.algo).toBe('scrypt');
    expect(res.upgraded?.hash).not.toBe(legacyHash);
  });
});
