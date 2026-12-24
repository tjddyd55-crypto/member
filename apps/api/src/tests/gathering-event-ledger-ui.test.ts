import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const mainSource = readFileSync(
  new URL('../../../gathering-mobile/src/features/finance/AccountingMainPane.tsx', import.meta.url),
  'utf8',
);
const eventDetailSource = readFileSync(
  new URL('../../../gathering-mobile/src/features/finance/EventLedgerDetailPane.tsx', import.meta.url),
  'utf8',
);
const addSource = readFileSync(
  new URL('../../../gathering-mobile/app/(app)/groups/[groupId]/finance/add.tsx', import.meta.url),
  'utf8',
);
const eventRouteSource = readFileSync(
  new URL(
    '../../../gathering-mobile/app/(app)/groups/[groupId]/finance/events/[eventId].tsx',
    import.meta.url,
  ),
  'utf8',
);
const memberSponsorRoute = readFileSync(
  new URL(
    '../../../gathering-mobile/app/(app)/groups/[groupId]/members/[membershipId]/sponsorships.tsx',
    import.meta.url,
  ),
  'utf8',
);
const membersTabSource = readFileSync(
  new URL('../../../gathering-mobile/app/(app)/groups/[groupId]/index.tsx', import.meta.url),
  'utf8',
);

describe('HA-10 모바일 회계 UI', () => {
  it('행사별 장부 상세 라우트가 있다', () => {
    expect(eventRouteSource).toContain('EventLedgerDetailPane');
    expect(mainSource).toContain('finance/events/${event.eventId}');
  });

  it('행사 상세 안내·버튼·eventId 쿼리', () => {
    // 찬조 안내 박스는 제거됨
    expect(eventDetailSource).not.toContain('EVENT_SPONSORSHIP_NOTICE');
    expect(eventDetailSource).not.toContain('기록용이며');
    // 행사 안 거래 행은 날짜·내용·금액·메모만 (행사명·구분 라벨 생략)
    expect(eventDetailSource.match(/variant="event"/g)).toHaveLength(4);
    expect(eventDetailSource).toContain('financeTheme');
    // 찬조·협찬 기록 버튼은 + 거래 추가와 같은 입력 화면으로 가서 제거됨 (목록 제목·빈 상태 문구는 유지)
    expect(eventDetailSource).not.toContain('label="찬조·협찬 기록"');
    expect(eventDetailSource).toContain('찬조·협찬 (잔액 미반영');
    expect(eventDetailSource).toContain('+ 거래 추가');
    expect(eventDetailSource).toContain('eventContext');
    expect(addSource).toContain('initialEventId');
    expect(addSource).toContain('eventId');
  });

  it('영수증 거래 연결·해제 UI', () => {
    expect(mainSource).toContain('거래 연결');
    expect(mainSource).toContain('연결 해제');
    expect(mainSource).toContain('linkReceiptTransaction');
  });

  it('회원 찬조 이력과 미납 표기', () => {
    expect(membersTabSource).toContain('찬조·협찬 이력');
    expect(memberSponsorRoute).toContain('memberSponsorships');
    expect(mainSource).toContain('미납 회원');
    expect(mainSource).toContain('partitionDues');
  });

  it('영수증 연결 후보는 행사 거래를 제외하지 않고, 연결 후 장부를 무효화한다', () => {
    expect(mainSource).toContain('receiptLinkCandidates');
    expect(mainSource).not.toMatch(/item\.transaction\.eventId == null/);
    const invalidation = readFileSync(
      new URL('../../../gathering-mobile/src/state/invalidation.ts', import.meta.url),
      'utf8',
    );
      expect(invalidation).toContain('^receipts\\/[^/]+$');
  });
});

describe('재무 색상 SSOT (JCI-23)', () => {
  const read = (rel: string) =>
    readFileSync(new URL(`../../../gathering-mobile/src/features/finance/${rel}`, import.meta.url), 'utf8');

  it('financeTheme가 라벨·항목명·보조·금액 색을 서로 다르게 정의한다', () => {
    const themeSource = read('financeTheme.ts');
    for (const token of [
      "sectionLabel: '#475569'",
      "itemTitle: '#0F172A'",
      "meta: '#64748B'",
      "income: '#1D4ED8'",
      "expense: '#DC2626'",
      "sponsorship: '#B45309'",
    ]) {
      expect(themeSource).toContain(token);
    }
  });

  it('행사 장부·회계 탭·거래 행이 SSOT 색상을 함께 쓴다', () => {
    expect(read('EventLedgerDetailPane.tsx')).toContain("from './financeTheme'");
    expect(read('AccountingMainPane.tsx')).toContain("from './financeTheme'");
    const row = read('AccountingLedgerRow.tsx');
    expect(row).toContain("from './financeTheme'");
    expect(row).toContain('financeColors.itemTitle');
    expect(row).toContain('financeColors.meta');
    expect(row).not.toContain('borderWidth: 1');
  });
});
