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

  it('찬조 잔액 미반영 안내와 선택 필드 문구를 쓴다', () => {
    expect(entrySource).toContain('잔액에 반영되지 않습니다');
    expect(entrySource).toContain('금액 또는 추정가액 (선택)');
    expect(entrySource).toContain('내용 (선택)');
    expect(entrySource).toContain('수량 (선택)');
  });

  it('제공자 회원 선택·직접 입력 토글을 둔다', () => {
    expect(entrySource).toContain('회원 선택');
    expect(entrySource).toContain('직접 입력');
  });

  it('저장 중복 방지 saving 가드를 쓴다', () => {
    expect(entrySource).toMatch(/if\s*\(\s*saving\s*\)\s*return/);
    expect(entrySource).toContain('loading={saving}');
  });

  it('add.tsx에 HA-09 스텁 문구가 없다', () => {
    expect(addSource).not.toContain('다음 단계(HA-09)');
    expect(addSource).toContain('EntryFormScreen');
  });

  it('회계 메인 추가 버튼이 finance/add로 연결된다', () => {
    expect(paneSource).toContain('finance/add?type=expense');
    expect(paneSource).toContain('finance/add?sponsorship=1');
  });
});