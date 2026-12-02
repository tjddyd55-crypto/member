import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  adminMemberContentWidth,
  adminMemberFormFromProfile,
  buildAdminMemberCreateBody,
  buildAdminMemberPatchBody,
  emptyAdminMemberForm,
  isAdminMemberFormDirty,
  isLocalAdminRole,
  validateAdminMemberForm,
} from '../../../gathering-mobile/src/features/local/admin-member-form';
import {
  MEMBER_IMPORT_MAX_BYTES,
  assertImportFileSize,
  buildDefaultImportActions,
  buildImportCommitRows,
  computeImportSummary,
  defaultImportRowAction,
  duplicateReasonLabel,
  importErrorLabel,
  maskPhoneForPreview,
  resolveImportFormat,
} from '../../../gathering-mobile/src/features/local/admin-member-import';

const profile = {
  id: 'prof-a',
  localId: 'loc-a',
  memberNumber: 'R-001',
  name: '오로라',
  hanjaName: null,
  englishName: null,
  phone: '01020003000',
  email: null,
  birthDate: '1992-03-14',
  birthCalendarType: 'SOLAR',
  currentPositionText: '회원',
  spouseName: null,
  homePhone: null,
  homeFax: null,
  hobby: null,
  specialty: null,
  introduction: null,
  helpOffer: null,
  helpWanted: null,
  memberClass: 'YB',
  hasPhoto: false,
  addresses: [
    {
      kind: 'HOME',
      postalCode: '12345',
      roadAddress: '가상로 10',
      jibunAddress: null,
      detailAddress: '101',
      sameAsKind: null,
      legacyText: null,
    },
  ],
  companies: [
    {
      id: 'co-1',
      companyName: '가상 주식회사',
      position: '대표',
      industry: 'IT',
      businessField: null,
      description: null,
      services: null,
      address: null,
      phone: null,
      fax: null,
      email: null,
      website: null,
      isPrimary: true,
      sortOrder: 0,
    },
  ],
  families: [],
};

describe('admin-member-form helpers', () => {
  it('로컬 관리자 역할 판별', () => {
    expect(isLocalAdminRole('LOCAL_OWNER')).toBe(true);
    expect(isLocalAdminRole('LOCAL_ADMIN')).toBe(true);
    expect(isLocalAdminRole('MEMBER')).toBe(false);
    expect(isLocalAdminRole(null)).toBe(false);
  });

  it('생성 본문과 PATCH는 변경 필드만', () => {
    const form = adminMemberFormFromProfile(profile);
    expect(form.joinedAt).toBe('');
    const create = buildAdminMemberCreateBody(form);
    expect(create.name).toBe('오로라');
    expect(create.memberClass).toBe('YB');
    expect(create.homeAddress).toMatchObject({ postalCode: '12345' });
    const baseline = form;
    const next = { ...form, name: '세레나', memberNumber: '' };
    expect(isAdminMemberFormDirty(baseline, next)).toBe(true);
    const patch = buildAdminMemberPatchBody(baseline, next);
    expect(patch).toMatchObject({ name: '세레나', memberNumber: null });
  });

  it('PATCH 본문에 입회일·회사·구분 null/빈값 금지', () => {
    const baseline = adminMemberFormFromProfile(profile);
    expect(baseline.joinedAt).toBe('');

    const joinedBlank = buildAdminMemberPatchBody(baseline, { ...baseline, name: '변경' });
    expect(joinedBlank).toMatchObject({ name: '변경' });
    expect(joinedBlank).not.toHaveProperty('joinedAt');

    const joinedTyped = buildAdminMemberPatchBody(baseline, {
      ...baseline,
      joinedAt: '2024-06-01',
    });
    expect(joinedTyped).toMatchObject({ joinedAt: '2024-06-01' });

    const companyCleared = buildAdminMemberPatchBody(baseline, {
      ...baseline,
      company: { companyName: '', position: '대표', industry: 'IT' },
    });
    expect(companyCleared).toBeNull();
    expect(isAdminMemberFormDirty(baseline, {
      ...baseline,
      company: { companyName: '', position: '대표', industry: 'IT' },
    })).toBe(false);

    const classDeselect = buildAdminMemberPatchBody(baseline, {
      ...baseline,
      memberClass: null,
    });
    expect(classDeselect).toBeNull();
    expect(isAdminMemberFormDirty(baseline, { ...baseline, memberClass: null })).toBe(false);
  });

  it('이름·우편번호 검증', () => {
    const bad = { ...emptyAdminMemberForm(), name: '', homeAddress: { mode: 'manual' as const, postalCode: '1234', roadAddress: '로', detailAddress: '' } };
    const errors = validateAdminMemberForm(bad);
    expect(errors?.name).toBeTruthy();
    expect(errors?.homeAddress).toContain('우편번호');
  });

  it.each([360, 390, 430])('%ipx 폭 콘텐츠 영역', (width) => {
    expect(adminMemberContentWidth(width)).toBeGreaterThan(300);
    expect(adminMemberContentWidth(width)).toBeLessThanOrEqual(width);
  });
});

describe('admin-member-import helpers', () => {
  const cleanRow = {
    index: 0,
    values: { name: '벨라', memberNumber: null, phone: null },
    errors: [] as string[],
    duplicateInFile: [] as string[],
    duplicateExisting: [] as string[],
  };

  it('기본 행 동작·마스킹·요약', () => {
    expect(defaultImportRowAction(cleanRow)).toBe('create');
    expect(
      defaultImportRowAction({ ...cleanRow, duplicateExisting: ['phone'] }),
    ).toBe('skip');
    expect(maskPhoneForPreview('01012345678')).toBe('****5678');
    const actions = buildDefaultImportActions([
      cleanRow,
      { ...cleanRow, index: 1, errors: ['NAME_REQUIRED'] },
    ]);
    expect(actions[1]).toBe('skip');
    const summary = computeImportSummary(
      [
        cleanRow,
        { ...cleanRow, index: 1, errors: ['NAME_REQUIRED'] },
        { ...cleanRow, index: 2, duplicateInFile: ['memberNumber'] },
      ],
      actions,
    );
    expect(summary.plannedCreate).toBe(1);
    expect(buildImportCommitRows([cleanRow], actions)[0]).toEqual({ index: 0, action: 'create' });
  });

  it('파일 형식·크기·라벨', () => {
    expect(resolveImportFormat('text/csv', 'members.csv')).toBe('csv');
    expect(resolveImportFormat('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'a.xlsx')).toBe(
      'xlsx',
    );
    expect(assertImportFileSize(MEMBER_IMPORT_MAX_BYTES + 1)).toContain('2MB');
    expect(importErrorLabel('PHONE_INVALID')).toBe('연락처 형식');
    expect(duplicateReasonLabel('nameBirth')).toBe('이름+생일');
  });
});

describe('관리자 회원 등록 모바일 소스', () => {
  const mobile = new URL('../../../gathering-mobile/', import.meta.url);

  it('라우트·헬퍼·관리자 진입·금지 필드 없음', () => {
    const hub = readFileSync(new URL('app/(app)/local/admin/index.tsx', mobile), 'utf8');
    expect(hub).toContain('회원 직접 등록');
    expect(hub).toContain('중복 회원·계정 연결');
    expect(hub).not.toContain("router.push('/(app)/local/admin/link'");
    const memberNew = readFileSync(new URL('app/(app)/local/admin/member-new.tsx', mobile), 'utf8');
    expect(memberNew).toContain('beforeRemove');
    expect(memberNew).toContain('AdminMemberFormPane');
    const importRoute = readFileSync(new URL('app/(app)/local/admin/import.tsx', mobile), 'utf8');
    expect(importRoute).toContain('AdminMemberImportPane');
    const editRoute = readFileSync(new URL('app/(app)/local/admin/member-edit.tsx', mobile), 'utf8');
    expect(editRoute).toContain('memberProfileId');
    const client = readFileSync(new URL('src/api/client.ts', mobile), 'utf8');
    expect(client).toContain('adminCreateMemberProfile');
    expect(client).toContain('adminPreviewMemberImport');
    const home = readFileSync(new URL('src/features/local/LocalHomePane.tsx', mobile), 'utf8');
    expect(home).toContain("router.push('/(app)/local/admin')");
    expect(home).toContain('isLocalAdminRole');
    const detail = readFileSync(new URL('src/features/local/MemberBookDetailPane.tsx', mobile), 'utf8');
    expect(detail).toContain('관리자 수정');
    const importPane = readFileSync(new URL('src/features/local/AdminMemberImportPane.tsx', mobile), 'utf8');
    expect(importPane).toContain('maskPhoneForPreview');
    expect(importPane).not.toMatch(/console\.log/);
    const formPane = readFileSync(new URL('src/features/local/AdminMemberFormPane.tsx', mobile), 'utf8');
    expect(formPane).not.toMatch(/weddingAnniversary|결혼기념일|배우자 생일/);
    expect(formPane).toContain('keyboardShouldPersistTaps');
  });
});