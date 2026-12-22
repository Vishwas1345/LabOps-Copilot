import { scrypt } from 'node:crypto';
import type * as Crypto from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { hashPassword, verifyPassword } from '../../../../src/platform/auth/password.js';

// Pass-through spy, so a test can see whether any hashing ran.
vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof Crypto>();
  return { ...actual, scrypt: vi.fn(actual.scrypt) };
});

describe('password hashing', () => {
  it('verifies the right password', async () => {
    const stored = await hashPassword('correct horse battery staple');

    expect(await verifyPassword('correct horse battery staple', stored)).toBe(true);
  });

  // Negative: a near miss must fail, not just an unrelated string.
  it('rejects a wrong password', async () => {
    const stored = await hashPassword('correct horse battery staple');

    expect(await verifyPassword('correct horse battery stapl', stored)).toBe(false);
  });

  it('salts every hash, so equal passwords hash differently', async () => {
    const [first, second] = await Promise.all([hashPassword('same'), hashPassword('same')]);

    expect(first).not.toBe(second);
    expect(first).not.toContain('same');
  });

  // Negative: a corrupt or foreign hash fails closed instead of throwing.
  it.each([
    ['empty', ''],
    ['other scheme', 'bcrypt$2b$10$abc'],
    ['missing parts', 'scrypt$32768$8$1$c2FsdA'],
    ['short hash', 'scrypt$32768$8$1$c2FsdA$c2hvcnQ'],
    ['bad cost', 'scrypt$abc$8$1$c2FsdA$c2hvcnQ'],
    // Well-formed, but costs scrypt itself refuses: N not a power of two, and
    // N past the memory cap.
    ['cost scrypt rejects', 'scrypt$3$8$1$c2FsdA$eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eA'],
    ['cost over the memory cap', 'scrypt$1073741824$8$1$c2FsdA$eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eA'],
  ])('rejects a malformed stored hash (%s)', async (_label, stored) => {
    expect(await verifyPassword('anything', stored)).toBe(false);
  });

  // Negative: a parallelism scrypt accepts but that takes seconds per check
  // must fail closed before any work, not tie up the crypto thread pool.
  it('rejects a stored hash whose parallelism is past the cap without hashing', async () => {
    vi.mocked(scrypt).mockClear();
    const stored = `scrypt$32768$8$17$c2FsdA$${'x'.repeat(86)}`;

    expect(await verifyPassword('anything', stored)).toBe(false);
    expect(scrypt).not.toHaveBeenCalled();
  });
});
