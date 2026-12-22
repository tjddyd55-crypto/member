import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  LEDGER_FILTER_CHIPS,
  duesEntryNotice,
  filterLedgerLines,
  presentLedgerRow,
} from '../../../gathering-mobile/src/features/finance/ledger-view';
import type { GatheringLedgerItem } from '@member/contracts';

const mainSource = readFileSync(
  new URL('../../../gathering-mobile/src/features/finance/AccountingMainPane.tsx', import.meta.url),
  'utf8',
);
const pane = mainSource.slice(
  mainSource.indexOf('export function GroupFinancePane'),
  mainSource.indexOf('function SummaryHalf'),
);

describe('회계 메인 화면 구조 (HA-08)', () => {
  it('연도 칩(FiscalYearTabs)을 사용하지 않는다', () => {
    expect(pane).not.toContain('FiscalYearTabs');
    expect(pane).not.toContain('<FiscalYearTabs');
  });
  it('상단에 회계 제목과 지난 기록 버튼을 둔다', () => {
    expect(pane).toContain('회계');
    expect(pane).toContain('지난 기록');
    expect(pane).toContain('finance/archive');
  });
  it('presentTotals 기반 요약과 찬조 미반영 안내를 표시한다', () => {
    expect(pane).toContain('presentTotals');
    expect(pane).toContain('올해 누적 수입 · 이월금 포함');
    expect(pane).toContain('찬조·협찬은 반영되지 않음');
    expect(pane).not.toContain('기초잔액');
  });
  it('하단 추가 버튼 1개를 노출한다', () => {
    expect(mainSource).toContain('+ 내역 추가');
    expect(mainSource).not.toContain('+ 찬조·협찬 추가');
  });
  it('빈 장부 목록을 미로드 신호로 재요청하지 않는다', () => {
    expect(mainSource).not.toMatch(
      /ledgerItems\.length\s*===\s*0[\s\S]{0,120}!ledgerLoading[\s\S]{0,120}loadLedger/,
    );
    expect(mainSource).toContain('ledgerRequestSeq');
  });
  it('장부 로드 effect는 연도·탭·필터·summaryEpoch만 의존하고 summary 객체 전체로 목록을 비우지 않는다', () => {
    expect(pane).toContain('const financeYear = summary?.year');
    expect(pane).toContain('summaryEpoch');
    expect(pane).toContain('summaryLoadedOnce');
    expect(pane).toMatch(/\[groupId,\s*financeYear\]/);
    expect(pane).toMatch(/\[\s*financeYear,\s*ledgerFilter,\s*loadLedger,\s*mainTab,\s*summaryEpoch\s*\]/);
    expect(pane).not.toMatch(
      /useEffect\([\s\S]*?loadLedger\(ledgerFilter\)[\s\S]*?\],\s*\[[^\]]*\bsummary\s*,/,
    );
    expect(pane).not.toMatch(/setLedgerItems\(\[\]\)/);
    expect(pane).not.toMatch(/const reloadLedger/);
  });
  it('요약 재로드 성공 시 summaryEpoch를 올려 같은 연도에서도 장부 목록을 다시 불러온다', () => {
    expect(pane).toMatch(/if\s*\(\s*summaryLoadedOnce\.current\s*\)\s*\{[\s\S]*setSummaryEpoch/);
    expect(pane).toMatch(/summaryLoadedOnce\.current\s*=\s*true/);
    expect(pane).not.toMatch(/onChanged=\{\(\)\s*=>\s*\{[\s\S]*loadSummary[\s\S]*reloadLedger/);
  });
  it('영수증 탭은 조회·첨부 성공 시 이전 Notice를 지운다', () => {
    const receiptsPane = mainSource.slice(
      mainSource.indexOf('function ReceiptsTab'),
      mainSource.indexOf('export function TransactionEditorModal'),
    );
    expect(receiptsPane).toMatch(/setMessage\(''\)[\s\S]*setStatus\('ready'\)/);
    expect(receiptsPane).toMatch(/uploadPending\.current = true;[\s\S]*setMessage\(''\)/);
  });
  it('거래 행 탭 시 수정 모달에 selected를 넘긴다', () => {
    expect(mainSource).toContain("entryType === 'TRANSACTION'");
    expect(mainSource).toContain('setSelectedTransaction');
    expect(mainSource).toContain('selected={selectedTransaction}');
    expect(mainSource).toContain('deleteTransaction');
  });
  it('파일 영수증 MIME은 receiptMime으로 결정한다', () => {
    expect(mainSource).toContain('receiptMime');
    expect(mainSource).not.toMatch(/mimeType:\s*'application\/pdf'/);
    expect(mainSource).not.toContain("mimeType: 'application/pdf'");
  });
  it('전체 탭 필터 칩 4개 라벨을 쓴다', () => {
    expect(LEDGER_FILTER_CHIPS.map((chip) => chip.label)).toEqual(['전체', '수입', '지출', '찬조·협찬']);
    for (const chip of LEDGER_FILTER_CHIPS) {
      expect(mainSource).toContain(chip.label);
    }
  });
});

describe('ledger-view 표시 매핑', () => {
  const eventTitles = { e1: '행사 E1' };

  it('찬조 줄은 금액 없음과 잔액 미반영 배지를 준다', () => {
    const item: GatheringLedgerItem = {
      id: 's1',
      entryType: 'SPONSORSHIP',
      affectsBalance: false,
      direction: 'INCOME',
      amountWon: 0,
      occurredAt: '2026-06-01T00:00:00.000Z',
      label: '물품 후원',
      sponsorship: {
        id: 's1',
        kind: 'HYEOPCHAN',
        title: '물품 후원',
        description: null,
        valueWon: null,
        quantity: '2개',
        note: null,
        occurredAt: '2026-06-01T00:00:00.000Z',
        eventId: 'e1',
        providerMembershipId: null,
        providerUserId: null,
        providerName: '외부 업체 가',
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
      },
    };
    const row = presentLedgerRow(item, eventTitles);
    expect(row.amountLabel).toBe('금액 없음');
    expect(row.badges).toContain('잔액 미반영');
    expect(row.kindLabel).toBe('협찬');
    expect(row.sponsorshipRow).toBe(true);
  });

  it('이월 줄에 이월 배지를 붙인다', () => {
    const item: GatheringLedgerItem = {
      id: 'co',
      entryType: 'CARRY_OVER_HANDOVER',
      affectsBalance: true,
      direction: 'INCOME',
      amountWon: 300_000,
      occurredAt: '2026-01-01T00:00:00.000Z',
      label: '잔액 이월(인계)',
    };
    const row = presentLedgerRow(item, eventTitles);
    expect(row.badges).toContain('이월');
    expect(row.readOnly).toBe(true);
  });

  it('회비 항목명 안내 문구를 반환한다', () => {
    expect(duesEntryNotice('연회비 납부')).toMatch(/회원 회비 탭/);
    expect(duesEntryNotice('행사비')).toBeNull();
  });

  it('필터는 찬조 줄만 sponsorship에서 남긴다', () => {
    const lines = [
      { entryType: 'TRANSACTION' as const, affectsBalance: true, direction: 'INCOME' as const, amountWon: 1 },
      { entryType: 'SPONSORSHIP' as const, affectsBalance: false, direction: 'INCOME' as const, amountWon: 0 },
      { entryType: 'DEFICIT_CARRY_OVER' as const, affectsBalance: true, direction: 'EXPENSE' as const, amountWon: 1 },
    ];
    expect(filterLedgerLines(lines, 'sponsorship')).toHaveLength(1);
    expect(filterLedgerLines(lines, 'income')).toHaveLength(1);
    expect(filterLedgerLines(lines, 'expense')).toHaveLength(1);
  });
});