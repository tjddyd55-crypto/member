import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { prisma } from '../lib/prisma.js';

const MIGRATION_ROOT = resolve(import.meta.dirname, '../../../../prisma/migrations');

function sqlForMigration(folder: string) {
  return readFileSync(resolve(MIGRATION_ROOT, folder, 'migration.sql'), 'utf8');
}

function stripSqlComments(sql: string) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--.*$/gm, '');
}

function assertAdditiveMigration(sql: string) {
  const body = stripSqlComments(sql);
  expect(body).not.toMatch(/\bDROP\s/i);
  expect(body).not.toMatch(/\bRENAME\b/i);
  expect(body).not.toMatch(/\bSET\s+NOT\s+NULL\b/i);
  for (const line of body.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    expect(trimmed).not.toMatch(/^UPDATE\b/i);
    expect(trimmed).not.toMatch(/^DELETE\b/i);
    expect(trimmed).not.toMatch(/^INSERT\b/i);
    expect(trimmed).not.toMatch(/^TRUNCATE\b/i);
  }
}

describe('STEP09 PHASE2 로컬 회원 프로필 추가형 마이그레이션', () => {
  const folder = readdirSync(MIGRATION_ROOT).find((name) =>
    name.includes('local_member_profile_phase2'),
  );
  if (!folder) throw new Error('local_member_profile_phase2 migration folder not found');

  it('추가형으로 MemberAddress·PHASE2 컬럼만 도입한다', () => {
    const sql = sqlForMigration(folder);
    assertAdditiveMigration(sql);
    expect(sql).toMatch(/MemberAddressKind/);
    expect(sql).toMatch(/"MemberAddress"/);
    expect(sql).toMatch(/"homeFax"/);
    expect(sql).toMatch(/"consentAt"/);
    expect(sql).toMatch(/"businessField"/);
  });
});

describe('STEP07b 회비 장부 연동 추가형 마이그레이션', () => {
  const dueFolder = readdirSync(MIGRATION_ROOT).find((name) =>
    name.includes('gathering_due_ledger_payments'),
  );
  if (!dueFolder) throw new Error('gathering_due_ledger_payments migration folder not found');

  it('추가형으로 due 결제 테이블과 manualPayerName만 도입한다', () => {
    const sql = sqlForMigration(dueFolder);
    assertAdditiveMigration(sql);
    expect(sql).toMatch(/gathering_member_due_payments/);
    expect(sql).toMatch(/manualPayerName/);
  });
});

describe('P4-01 로컬 직책 구조 추가형 마이그레이션', () => {
  const folder = readdirSync(MIGRATION_ROOT).find((name) => name.includes('local_position_structure'));
  if (!folder) throw new Error('local_position_structure migration folder not found');

  it('추가형으로 PositionOrganization·PositionYearSlot만 도입한다', () => {
    const sql = sqlForMigration(folder);
    assertAdditiveMigration(sql);
    expect(sql).toMatch(/PositionOrganization/);
    expect(sql).toMatch(/PositionCategory/);
    expect(sql).toMatch(/"PositionYearSlot"/);
    expect(sql).toMatch(/"defaultCapacity"/);
    expect(sql).toMatch(/"organization"/);
  });
});

describe('HA-04 찬조·이월 추가형 마이그레이션', () => {
  const folder = readdirSync(MIGRATION_ROOT).find((name) => name.includes('gathering_sponsorship_carry_over'));
  if (!folder) {
    throw new Error('gathering_sponsorship_carry_over migration folder not found');
  }
  // 출시 격리: develop 로컬 마이그레이션(20261129*)보다 늦고, 지시된 20261203 이후여야 한다.
  if (folder.slice(0, 8) < '20261204') {
    throw new Error(`HA-04 migration timestamp must be after 20261203, got ${folder}`);
  }

  it('데이터 변경·파괴 문구 없이 추가만 한다', () => {
    const sql = sqlForMigration(folder);
    assertAdditiveMigration(sql);
    expect(sql).toMatch(/GatheringSponsorshipKind/);
    expect(sql).toMatch(/GatheringTransactionKind/);
    expect(sql).toMatch(/gathering_sponsorships/);
    expect(sql).toMatch(/gathering_sponsorship_attachments/);
    expect(sql).toMatch(/gathering_finance_transactions_carry_over_per_year_idx/);
    expect(sql).toMatch(/gathering_receipt_assets_transactionId_idx/);
    expect(sql).not.toMatch(/\blocal_/i);
    expect(sql).not.toMatch(/"Local"/);
  });

  it('수입·지출 거래 생성 시 kind 기본값은 GENERAL', async () => {
    const user = await prisma.user.create({
      data: {
        phone: '01000001234',
        passwordHash: 'x',
        status: 'ACTIVE',
        gatheringProfile: {
          create: {
            displayName: '기본거래회원',
            birthDate: new Date('1990-01-15'),
            sex: 'MALE',
            directoryConsentAt: new Date(),
          },
        },
      },
    });
    const group = await prisma.gatheringGroup.create({
      data: {
        name: 'kind 기본값 모임',
        createdByUserId: user.id,
        financeYears: {
          create: {
            year: 2026,
            startsAt: new Date('2026-01-01T00:00:00.000Z'),
            endsAt: new Date('2026-12-31T23:59:59.999Z'),
          },
        },
      },
      include: { financeYears: true },
    });

    const row = await prisma.gatheringFinanceTransaction.create({
      data: {
        groupId: group.id,
        financeYearId: group.financeYears[0]!.id,
        direction: 'INCOME',
        label: '테스트 수입',
        amountWon: 10_000,
        paidAt: new Date('2026-06-01T00:00:00.000Z'),
        createdByUserId: user.id,
      },
    });

    expect(row.kind).toBe('GENERAL');

    await prisma.gatheringFinanceTransaction.delete({ where: { id: row.id } });
    await prisma.gatheringFinanceYear.deleteMany({ where: { groupId: group.id } });
    await prisma.gatheringGroup.delete({ where: { id: group.id } });
    await prisma.gatheringProfile.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  });
});