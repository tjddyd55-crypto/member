import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { GatheringDueView, GatheringMemberView } from '@member/contracts';
import { duesPaidLine, partitionDues } from '../../../gathering-mobile/src/features/finance/dues-tab-view';

const duesTabSource = readFileSync(
  new URL('../../../gathering-mobile/src/features/finance/AccountingMainPane.tsx', import.meta.url),
  'utf8',
);
const duesTab = duesTabSource.slice(
  duesTabSource.indexOf('function DuesTab'),
  duesTabSource.indexOf('function ReceiptsTab'),
);

describe('STEP07b 회원 회비 탭 UI', () => {
  it('청구액 입력 UI가 없다', () => {
    expect(duesTab).not.toContain('청구액');
    expect(duesTab).toContain('납부금액');
    expect(duesTab).toContain('납부일');
    expect(duesTab).toContain('이름 직접 입력');
    expect(duesTab).toContain('increment: true');
  });

  it('저장 멱등 키와 in-flight 가드를 쓴다', () => {
    expect(duesTab).toContain('idempotencyKey');
    expect(duesTab).toContain('savePending.current');
    expect(duesTab).toMatch(/idempotencyKey\.current =/);
  });
});

describe('dues-tab-view 목록', () => {
  const members: GatheringMemberView[] = [
    { membershipId: 'm1', displayName: '가', userId: 'u1', isAppRegistered: true, roles: [] },
    { membershipId: 'm2', displayName: '나', userId: 'u2', isAppRegistered: true, roles: [] },
  ];
  const dues: GatheringDueView[] = [
    {
      id: 'd1',
      membershipId: 'm1',
      userId: 'u1',
      displayName: '가',
      amountWon: 0,
      paidAmountWon: 1000,
      paidAt: '2026-06-01T00:00:00.000Z',
      status: 'PAID',
    },
    {
      id: 'd2',
      manualPayerName: '외부',
      membershipId: null,
      userId: null,
      displayName: '외부',
      amountWon: 0,
      paidAmountWon: 2000,
      paidAt: '2026-06-02T00:00:00.000Z',
      status: 'PAID',
    },
  ];

  it('회원·수동·미납을 분리한다', () => {
    const parts = partitionDues(dues, members);
    expect(parts.members).toHaveLength(1);
    expect(parts.manualEntries).toHaveLength(1);
    expect(parts.unpaidMembers.map((row) => row.displayName)).toEqual(['나']);
  });

  it('납부 합계와 최근 납부일 문구를 만든다', () => {
    expect(duesPaidLine(dues[0])).toMatch(/납부 합계/);
    expect(duesPaidLine(dues[0])).toMatch(/2026/);
  });
});