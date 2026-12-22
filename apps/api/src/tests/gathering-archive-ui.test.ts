import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const archiveScreen = readFileSync(
  new URL('../../../gathering-mobile/app/(app)/groups/[groupId]/finance/archive.tsx', import.meta.url),
  'utf8',
);
const archiveView = readFileSync(
  new URL('../../../gathering-mobile/src/features/finance/archive-view.ts', import.meta.url),
  'utf8',
);
const mainSource = readFileSync(
  new URL('../../../gathering-mobile/src/features/finance/AccountingMainPane.tsx', import.meta.url),
  'utf8',
);
const pane = mainSource.slice(
  mainSource.indexOf('export function GroupFinancePane'),
  mainSource.indexOf('function SummaryHalf'),
);
const eventRoute = readFileSync(
  new URL(
    '../../../gathering-mobile/app/(app)/groups/[groupId]/finance/events/[eventId].tsx',
    import.meta.url,
  ),
  'utf8',
);
const eventDetail = readFileSync(
  new URL('../../../gathering-mobile/src/features/finance/EventLedgerDetailPane.tsx', import.meta.url),
  'utf8',
);
const yearScreen = readFileSync(
  new URL('../../../gathering-mobile/app/(app)/groups/[groupId]/finance/years/[year].tsx', import.meta.url),
  'utf8',
);

describe('지난 기록 UI (HA-12)', () => {
  it('목록 배너·연도별 기록·인계 완료 배지', () => {
    expect(archiveView).toContain('지난 연도는 수정할 수 없습니다.');
    expect(archiveView).toContain('최종 잔액은 다음 연도 이월금으로 넘어갑니다.');
    expect(archiveScreen).toContain('ARCHIVE_SECTION_TITLE');
    expect(archiveScreen).toContain('ARCHIVE_HANDOVER_BADGE');
    expect(archiveScreen).toContain('archiveYearLedgerHref');
  });

  it('카드 탭 시 지난 연도 장부로 이동하고 가짜 연도를 만들지 않는다', () => {
    expect(archiveScreen).toContain('financeArchive(groupId)');
    expect(archiveScreen).not.toMatch(/yearId:\s*\d{4}/);
    expect(archiveScreen).not.toMatch(/items\.push/);
    expect(archiveScreen).toContain('router.push(archiveYearLedgerHref');
  });

  it('readOnly 장부: 추가 버튼 없음·안내 문구·year API', () => {
    expect(pane).toContain('readOnly');
    expect(pane).toContain('yearOverride');
    expect(pane).toContain('READ_ONLY_CLOSED_NOTICE');
    expect(pane).toContain('READ_ONLY_INCOME_HINT');
    expect(yearScreen).toContain('readOnly');
    expect(yearScreen).toContain('yearOverride={year}');
    const allTab = mainSource.slice(
      mainSource.indexOf('function AllLedgerTab'),
      mainSource.indexOf('function EventsTab'),
    );
    expect(allTab).toContain('readOnly');
    expect(allTab).toMatch(/readOnly && !writable[\s\S]*READ_ONLY_CLOSED_NOTICE/);
  });

  it('올해 GroupFinancePane은 추가 버튼을 유지한다', () => {
    expect(mainSource).toContain('+ 내역 추가');
    expect(mainSource).not.toContain('+ 찬조·협찬 추가');
  });

  it('지난 연도 행사 장부에 year를 넘긴다', () => {
    expect(mainSource).toContain('archiveEventLedgerHref');
    expect(mainSource).toContain('ledgerYear');
    expect(eventRoute).toContain('yearOverride');
    expect(eventDetail).toContain('yearOverride');
    expect(eventDetail).toMatch(/eventYearLedger\(groupId,\s*ledgerYear/);
  });
});