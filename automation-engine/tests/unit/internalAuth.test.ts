import { describe, it, expect, vi } from 'vitest';

vi.mock('../../src/config/index.js', () => ({
  prisma: {},
  env: { INTERNAL_API_SECRET: 'super-secret', NODE_ENV: 'test' },
}));

vi.mock('../../src/repositories/userRepository.js', () => ({
  UserRepository: vi.fn().mockImplementation(() => ({
    findById: vi.fn(),
  })),
}));

import { signInternalUserId } from '../../src/api/middleware/auth.js';

describe('Internal HMAC Request Signing', () => {
  it('produces deterministic SHA-256 HMAC signatures for userId and timestamp', () => {
    const sig1 = signInternalUserId('user-123', '1700000000000', 'super-secret');
    const sig2 = signInternalUserId('user-123', '1700000000000', 'super-secret');
    const sigDifferentUser = signInternalUserId('user-999', '1700000000000', 'super-secret');

    expect(sig1).toBe(sig2);
    expect(sig1).toHaveLength(64);
    expect(sig1).not.toBe(sigDifferentUser);
  });
});
