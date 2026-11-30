import { expect } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { PresentYearTotalsInput } from '@member/gathering-domain';
import { prisma } from '../../lib/prisma.js';

/** 설계 §4.9·합성 픽스처 S1~S8·P — 기대값(원, 정수). */
export const ACCOUNTING_SYNTHETIC_FIXTURES = {
  S1: {
    totals: { totalIncomeWon: 190_000, totalExpenseWon: 50_000, balanceWon: 140_000 },
    eventE1: { incomeWon: 50_000, expenseWon: 20_000, balanceWon: 30_000 },
    domainInput: {
      openingBalanceWon: 0,
      duesPaidWon: 40_000,
      entries: [
        { direction: 'INCOME' as const, amountWon: 100_000, eventId: null },
        { direction: 'INCOME' as const, amountWon: 50_000, eventId: 'event-e1' },
        { direction: 'EXPENSE' as const, amountWon: 30_000, eventId: null },
        { direction: 'EXPENSE' as const, amountWon: 20_000, eventId: 'event-e1' },
      ],
    } satisfies PresentYearTotalsInput,
  },
  S2: {
    carryOverFrom2025: { incomeWon: 500_000, expenseWon: 200_000, balanceWon: 300_000 },
    year2026: { incomeWon: 100_000, expenseWon: 50_000 },
    display: { totalIncomeWon: 400_000, totalExpenseWon: 50_000, balanceWon: 350_000 },
  },
  S3: {
    openingBalanceWon: -50_000,
    display: { totalIncomeWon: 0, totalExpenseWon: 50_000, balanceWon: -50_000 },
  },
  S4: {
    carryOverIncomeWon: 500_000,
    duplicateCode: 'CARRY_OVER_DUPLICATE',
    handoverCode: 'CARRY_OVER_USE_HANDOVER',
    alreadyAppliedCode: 'CARRY_OVER_ALREADY_APPLIED',
  },
  S5: {
    sponsorship: { chanjoValueWon: 300_000, hyeopchanQuantity: '2개' },
    summary: { count: 2, valuedCount: 1, valueWon: 300_000 },
  },
  S7: {
    duesPaidWon: 40_000,
  },
  P: {
    caseCount: 200,
    seed: 0x503032026,
  },
} as const;

export const ACCOUNTING_FIXTURE_IDS = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'P'] as const;

export type AccountingFixtureId = (typeof ACCOUNTING_FIXTURE_IDS)[number];

/** §4.9 테스트 목록 1~13 → 픽스처·주요 테스트 파일 */
export const DESIGN_SECTION_4_9_ROWS = [
  { no: 1, title: '수입·지출 합산·잔액·음수·0원', fixtureIds: ['S1', 'P'] as const, testFileHints: ['gathering-ledger-present', 'ledger.test'] },
  { no: 2, title: '인계 후 다음 연도 이월 표시', fixtureIds: ['S2'] as const, testFileHints: ['gathering-ledger-present', 'ledger.test'] },
  { no: 3, title: '수동 이월 검증', fixtureIds: ['S4'] as const, testFileHints: ['gathering-ledger-present'] },
  { no: 4, title: '찬조 생성·회원 검증', fixtureIds: ['S5'] as const, testFileHints: ['gathering-sponsorships'] },
  { no: 5, title: '찬조가 합계·인계 지문 불변', fixtureIds: ['S5'] as const, testFileHints: ['gathering-sponsorships', 'ledger.test'] },
  { no: 6, title: '행사별·회원별 찬조 조회', fixtureIds: ['S5', 'S8'] as const, testFileHints: ['gathering-sponsorships'] },
  { no: 7, title: '마감 409·권한 403', fixtureIds: ['S8'] as const, testFileHints: ['gathering-sponsorships'] },
  { no: 8, title: '찬조 첨부·용량', fixtureIds: ['S8'] as const, testFileHints: ['gathering-sponsorships'] },
  { no: 9, title: '영수증 거래 연결', fixtureIds: [] as const, testFileHints: ['gathering-ledger-present', 'gathering-event-ledger'] },
  { no: 10, title: '과거 연도 격리', fixtureIds: ['S6'] as const, testFileHints: ['gathering-ledger-present', 'gathering-home-summary'] },
  { no: 11, title: '회비 1회 합산·DUES_TOTAL', fixtureIds: ['S7'] as const, testFileHints: ['gathering-ledger-present', 'ledger.test', 'gathering-finance'] },
  { no: 12, title: '홈 API', fixtureIds: ['S1', 'S6'] as const, testFileHints: ['gathering-home-summary'] },
  { no: 13, title: '회계·인계·모임 회귀', fixtureIds: [] as const, testFileHints: ['gathering-'] },
] as const;

/** §2 이중 합산 위험 1~7 → 최소 1개 테스트 파일 힌트 */
export const DOUBLE_COUNTING_RISK_COVERAGE = [
  { risk: 1, topic: '행사·일반 이중 합산', testFileHints: ['gathering-ledger-present', 'ledger.test', 'gathering-event-ledger-view'] },
  { risk: 2, topic: '회비 이중 수입', testFileHints: ['gathering-ledger-present', 'ledger.test', 'gathering-finance'] },
  { risk: 3, topic: '이월·기초잔액 이중', testFileHints: ['gathering-ledger-present', 'ledger.test'] },
  { risk: 4, topic: '찬조 수입 합산', testFileHints: ['gathering-sponsorships', 'ledger.test'] },
  { risk: 5, topic: '찬조 지출 합산', testFileHints: ['gathering-sponsorships', 'ledger.test'] },
  { risk: 6, topic: '과거 연도 혼입', testFileHints: ['gathering-ledger-present', 'gathering-home-summary'] },
  { risk: 7, topic: '인계 후 잔액 이중', testFileHints: ['gathering-handover', 'gathering-ledger-present'] },
] as const;

export type AccountingTestScope = {
  app: FastifyInstance;
  userIds: string[];
  groupIds: string[];
};

export function authHeader(token: string) {
  return { authorization: `Bearer ${token}` };
}

export function pdfBuffer(size: number) {
  const body = Buffer.alloc(size, 0x20);
  body.write('%PDF-1.4', 0);
  return body;
}

export async function registerGatheringUser(scope: AccountingTestScope, name: string) {
  const phone = `010${String(Math.floor(10_000_000 + Math.random() * 89_999_999)).padStart(8, '0')}`;
  const res = await scope.app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      name,
      phone,
      password: 'Passw0rd!',
      localJcName: '서울테스트',
      directoryConsent: true,
      birthDate: '1990-01-15',
      sex: 'MALE',
    },
  });
  expect(res.statusCode).toBe(200);
  scope.userIds.push(res.json().user.id);
  return res.json() as { tokens: { accessToken: string }; user: { id: string } };
}

export async function createGatheringGroup(scope: AccountingTestScope, token: string, name: string) {
  const res = await scope.app.inject({
    method: 'POST',
    url: '/api/gathering/groups',
    headers: authHeader(token),
    payload: { name },
  });
  expect(res.statusCode).toBe(200);
  scope.groupIds.push(res.json().id);
  return res.json() as { id: string; financeYear: { year: number } };
}

export async function joinGatheringGroup(
  scope: AccountingTestScope,
  ownerToken: string,
  memberToken: string,
  groupId: string,
) {
  const invite = await scope.app.inject({
    method: 'POST',
    url: `/api/gathering/groups/${groupId}/invites`,
    headers: authHeader(ownerToken),
    payload: { requiresApproval: false },
  });
  const accepted = await scope.app.inject({
    method: 'POST',
    url: `/api/gathering/invites/${invite.json().token}/accept`,
    headers: authHeader(memberToken),
    payload: { directoryConsent: true },
  });
  expect(accepted.statusCode).toBe(200);
}

export async function assignGatheringOfficer(
  scope: AccountingTestScope,
  ownerToken: string,
  groupId: string,
  userId: string,
  role: 'TREASURER' | 'SECRETARY' | 'EXECUTIVE',
) {
  const res = await scope.app.inject({
    method: 'POST',
    url: `/api/gathering/groups/${groupId}/officers`,
    headers: authHeader(ownerToken),
    payload: { userId, role },
  });
  expect(res.statusCode).toBe(200);
}

export async function membershipIdFor(groupId: string, userId: string) {
  const row = await prisma.gatheringMembership.findUniqueOrThrow({
    where: { groupId_userId: { groupId, userId } },
    select: { id: true },
  });
  return row.id;
}

export async function cleanupAccountingTestData(userIds: string[], groupIds: string[]) {
  if (groupIds.length === 0 && userIds.length === 0) return;
  if (groupIds.length > 0) {
    await prisma.gatheringSponsorshipAttachment.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringSponsorship.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringReceiptAsset.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringFinanceTransaction.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringMemberDue.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringMediaReport.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringMediaAsset.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringSubscriptionAudit.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringSubscription.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringNotification.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringEventAttendance.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringFinanceCloseSnapshot.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringHandover.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringFinanceYear.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringEvent.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringAuditLog.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringRoleAssignment.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringExecutiveTerm.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringInvite.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringMembership.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringGroup.deleteMany({ where: { id: { in: groupIds } } });
  }
  if (userIds.length > 0) {
    await prisma.gatheringAuditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
    await prisma.gatheringSession.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringRecoveryCode.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringLocalAffiliation.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringProfile.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
}