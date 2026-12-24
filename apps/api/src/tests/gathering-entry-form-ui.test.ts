import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const entrySource = readFileSync(
  new URL('../../../gathering-mobile/src/features/finance/EntryFormScreen.tsx', import.meta.url),
  'utf8',
);
const addSource = readFileSync(
  new URL('../../../gathering-mobile/app/(app)/groups/[groupId]/finance/add.tsx', import.meta.url),
  'utf8',
);
const paneSource = readFileSync(
  new URL('../../../gathering-mobile/src/features/finance/AccountingMainPane.tsx', import.meta.url),
  'utf8',
);

describe('내역 추가 화면 (HA-09)', () => {
  it('세그먼트 라벨 3개를 노출한다', () => {
    expect(entrySource).toContain("'수입'");
    expect(entrySource).toContain("'지출'");
    expect(entrySource).toContain("'찬조·협찬'");
  });

  it('찬조 안내 배너·수량·찬조/협찬 구분·거래처/지급 대상을 두지 않는다 (JCI-23)', () => {
    expect(entrySource).not.toContain('잔액에 반영되지 않습니다');
    expect(entrySource).not.toContain('수량 (선택)');
    expect(entrySource).not.toContain("'HYEOPCHAN', '협찬'");
    expect(entrySource).not.toContain('지급 대상');
    expect(entrySource).not.toContain('거래처');
    expect(entrySource).toContain('내용 또는 금액 (선택)');
    expect(entrySource).toContain('관련 회원 (선택)');
  });

  it('제공자는 기본 직접 입력 + 오른쪽 회원 선택 버튼 하나로 둔다 (JCI-23)', () => {
    expect(entrySource).toContain('회원 선택');
    expect(entrySource).not.toContain('label="직접 입력"');
    expect(entrySource).toContain('styles.providerRow');
    expect(entrySource).toContain('accessibilityLabel="제공자"');
  });

  it('행사 안에서 연 입력 화면은 관련 행사를 숨기고 eventId는 그대로 저장한다 (JCI-23)', () => {
    expect(entrySource).not.toContain('관련 행사</Body>');
    expect(entrySource).not.toContain('readOnlyEvent');
    expect(entrySource.match(/\{lockEventContext \? null : \(/g)).toHaveLength(2);
    expect(entrySource).toContain('lockEventContext && initialEventId ? initialEventId : txnEventId');
    expect(entrySource).toContain('lockEventContext && initialEventId ? initialEventId : sponsorDraft.eventId');
  });

  it('저장 중복 방지 savingRef·saving 가드를 쓴다', () => {
    expect(entrySource).toMatch(/savingRef\.current/);
    expect(entrySource).toContain('loading={saving}');
  });

  it('add.tsx에 HA-09 스텁 문구가 없다', () => {
    expect(addSource).not.toContain('다음 단계(HA-09)');
    expect(addSource).toContain('EntryFormScreen');
  });

  it('회계 메인 추가 버튼이 finance/add로 연결된다', () => {
    expect(paneSource).toContain('finance/add');
    expect(paneSource).not.toContain('finance/add?');
  });
});