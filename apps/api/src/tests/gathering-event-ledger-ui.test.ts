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
    expect(eventDetailSource).toContain('EVENT_SPONSORSHIP_NOTICE');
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
