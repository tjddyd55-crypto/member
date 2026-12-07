import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  formatPositionAuditHistoryLine,
  isPresidentPosition,
  parseTermNumberInput,
  positionAdminErrorMessage,
  resolveEditAssignmentTermNumber,
  shouldShowTermNumberField,
  shouldShowTermNumberFieldForPositionId,
} from '../../../gathering-mobile/src/features/local/admin-positions';
import { isLocalAdminRole } from '../../../gathering-mobile/src/features/local/admin-member-form';

describe('admin-positions · 순수 로직', () => {
  it('대수 파싱 — 빈 값은 null', () => {
    expect(parseTermNumberInput('')).toEqual({ ok: true, value: null });
    expect(parseTermNumberInput('   ')).toEqual({ ok: true, value: null });
  });

  it('대수 파싱 — 1~999 허용', () => {
    expect(parseTermNumberInput('1')).toEqual({ ok: true, value: 1 });
    expect(parseTermNumberInput('999')).toEqual({ ok: true, value: 999 });
  });

  it('대수 파싱 — 0·1000·소수·문자 거부', () => {
    expect(parseTermNumberInput('0').ok).toBe(false);
    expect(parseTermNumberInput('1000').ok).toBe(false);
    expect(parseTermNumberInput('12.5').ok).toBe(false);
    expect(parseTermNumberInput('12a').ok).toBe(false);
  });

  it('회장 판별 — 이름 또는 PRESIDIUM·sortOrder 10', () => {
    expect(isPresidentPosition({ name: '회장', category: 'OFFICER', sortOrder: 0 })).toBe(true);
    expect(isPresidentPosition({ name: '의장', category: 'PRESIDIUM', sortOrder: 10 })).toBe(true);
    expect(isPresidentPosition({ name: '부회장', category: 'PRESIDIUM', sortOrder: 20 })).toBe(false);
    expect(shouldShowTermNumberField({ name: '회장', category: 'SECRETARIAT', sortOrder: 0 })).toBe(true);
    expect(shouldShowTermNumberField({ name: '사무국장', category: 'SECRETARIAT', sortOrder: 30 })).toBe(
      false,
    );
  });

  it('대수 필드 — positionId·마스터 기준(연도 슬롯 sortOrder 무시)', () => {
    const masters = [
      { id: 'pres-master', name: '회장', category: 'PRESIDIUM' as const, sortOrder: 10 },
      { id: 'sec-master', name: '사무국장', category: 'SECRETARIAT' as const, sortOrder: 30 },
    ];
    expect(shouldShowTermNumberFieldForPositionId('pres-master', masters)).toBe(true);
    expect(shouldShowTermNumberFieldForPositionId('sec-master', masters)).toBe(false);
    expect(shouldShowTermNumberFieldForPositionId('unknown', masters)).toBe(false);
  });

  it('배정 수정 대수 — 회원 교체 시 빈 입력이면 termNumber 생략', () => {
    const omit = resolveEditAssignmentTermNumber({
      showTermField: true,
      memberChanged: true,
      parsed: { ok: true, value: null },
    });
    expect(omit).toEqual({ action: 'omit' });
    const set = resolveEditAssignmentTermNumber({
      showTermField: true,
      memberChanged: true,
      parsed: { ok: true, value: 42 },
    });
    expect(set).toEqual({ action: 'set', value: 42 });
  });

  it('배정 수정 대수 — 동일 회원이면 빈 입력도 null 전송', () => {
    expect(
      resolveEditAssignmentTermNumber({
        showTermField: true,
        memberChanged: false,
        parsed: { ok: true, value: null },
      }),
    ).toEqual({ action: 'set', value: null });
    expect(
      resolveEditAssignmentTermNumber({
        showTermField: true,
        memberChanged: false,
        parsed: { ok: true, value: 7 },
      }),
    ).toEqual({ action: 'set', value: 7 });
  });

  it('오류 코드 — 한국어 메시지', () => {
    expect(positionAdminErrorMessage('POSITION_TERM_NUMBER_NOT_ALLOWED', 'x')).toContain('회장');
    expect(positionAdminErrorMessage('POSITION_CAPACITY_FULL', 'x')).toContain('정원');
    expect(positionAdminErrorMessage(undefined, '기본')).toBe('기본');
  });

  it('이력 한 줄 — 시각·연도·직책·이름만', () => {
    const line = formatPositionAuditHistoryLine({
      action: 'LOCAL_POSITION_ASSIGNED',
      createdAt: '2026-03-01T09:30:00.000Z',
      year: 2026,
      positionName: '회장',
      memberName: '가상일호',
    });
    expect(line).toContain('2026년');
    expect(line).toContain('회장');
    expect(line).toContain('가상일호');
    expect(line).not.toContain('actor');
  });
});

describe('admin-positions · 관리자 가드·라우트·소스', () => {
  const mobile = new URL('../../../gathering-mobile/', import.meta.url);

  it('isLocalAdminRole — LOCAL_OWNER·LOCAL_ADMIN', () => {
    expect(isLocalAdminRole('LOCAL_OWNER')).toBe(true);
    expect(isLocalAdminRole('LOCAL_ADMIN')).toBe(true);
    expect(isLocalAdminRole('MEMBER')).toBe(false);
  });

  it('허브 메뉴·라우트·가드', () => {
    const hub = readFileSync(new URL('app/(app)/local/admin/index.tsx', mobile), 'utf8');
    expect(hub).toContain('직책·역대회장 관리');
    expect(hub).toContain('연도별 직책 배정·대수 입력');
    expect(hub).toContain('/(app)/local/admin/positions');

    const route = readFileSync(new URL('app/(app)/local/admin/positions.tsx', mobile), 'utf8');
    expect(route).toContain('AdminPositionsPane');
    expect(route).toContain('isLocalAdminRole');
    expect(route).toContain('로컬 관리자만 직책');
  });

  it('대수 필드는 마스터 기준 shouldShowTermNumberFieldForPositionId 로 노출', () => {
    const pane = readFileSync(new URL('src/features/local/AdminPositionsPane.tsx', mobile), 'utf8');
    expect(pane).toContain('shouldShowTermNumberFieldForPositionId');
    expect(pane).toContain('showTermField');
    expect(pane).toContain('회장 대수');
    expect(pane).toContain('resolveEditAssignmentTermNumber');
    expect(pane).toContain('assignmentRowsLocked');
    const helpers = readFileSync(new URL('src/features/local/admin-positions.ts', mobile), 'utf8');
    expect(helpers).toContain('isPresidentPosition');
    expect(helpers).toContain('findPositionMasterById');
    expect(pane).not.toMatch(/termNumber[\s\S]{0,80}사무국장/);
  });

  it('API 클라이언트 — 직책 관리 메서드', () => {
    const client = readFileSync(new URL('src/api/client.ts', mobile), 'utf8');
    expect(client).toContain('localListPositions');
    expect(client).toContain('localEnsurePositionDefaults');
    expect(client).toContain('localListPositionYearAssignments');
    expect(client).toContain('localCreatePositionAssignment');
    expect(client).toContain('localPatchPositionAssignment');
    expect(client).toContain('localDeletePositionAssignment');
    expect(client).toContain('localCopyPositionYear');
    expect(client).toContain('localListPositionHistory');
    expect(client).toContain('localPreviousPresidentSuggestion');
  });

  it('직전회장 제안은 표시만·자동 배정 없음', () => {
    const pane = readFileSync(new URL('src/features/local/AdminPositionsPane.tsx', mobile), 'utf8');
    expect(pane).toContain('직전회장 후보 제안');
    expect(pane).toContain('자동 배정하지 않습니다');
    expect(pane).not.toMatch(/suggestion\.candidates[\s\S]{0,400}localCreatePositionAssignment/);
    const createCalls = pane.match(/localCreatePositionAssignment/g) ?? [];
    expect(createCalls.length).toBe(1);
  });

  it('Pane — 새로 고침·MEMBER_BOOK_COLORS.navy', () => {
    const pane = readFileSync(new URL('src/features/local/AdminPositionsPane.tsx', mobile), 'utf8');
    expect(pane).toContain('accessibilityLabel="새로 고침"');
    expect(pane).toContain('MEMBER_BOOK_COLORS.navy');
    expect(pane).not.toContain('actorUserId');
    expect(pane).not.toContain('결혼기념일');
  });
});