import { describe, expect, it, vi } from 'vitest';
import { gatheringJoinCode, sha256, stableGatheringInviteToken } from '../modules/gathering/crypto.js';
import { resolveGatheringCode } from '../modules/gathering/invite-service.js';

const findMany = vi.hoisted(() => vi.fn());
vi.mock('../lib/prisma.js', () => ({ prisma: { gatheringInvite: { findMany } } }));

describe('모임 코드', () => {
  const token = stableGatheringInviteToken('invite-1');
  const code = gatheringJoinCode(token);
  const invite = { id: 'invite-1', tokenHash: sha256(token), expiresAt: new Date(Date.now() + 60000) };
  it('resolves only the original stable invite', async () => {
    expect(code).toMatch(/^[A-F0-9]{4}(-[A-F0-9]{4}){3}$/);
    findMany.mockResolvedValueOnce([invite]);
    await expect(resolveGatheringCode(code)).resolves.toEqual({ token });
  });
  it('rejects wrong, ambiguous, revoked, expired and exhausted invites', async () => {
    for (const rows of [[], [invite, invite], [{ ...invite, revokedAt: new Date() }],
      [{ ...invite, expiresAt: new Date(0) }], [{ ...invite, maxUses: 1, useCount: 1 }]]) {
      findMany.mockResolvedValueOnce(rows);
      await expect(resolveGatheringCode(code)).rejects.toThrow();
    }
    findMany.mockResolvedValueOnce([invite]);
    await expect(resolveGatheringCode(code.slice(0, -1) + (code.endsWith('1') ? '2' : '1'))).rejects.toThrow();
  });
});
