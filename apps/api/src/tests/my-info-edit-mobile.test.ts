import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  FAMILY_CONSENT_TEXT,
  MAX_MY_INFO_COMPANIES,
  addressFormFromRow,
  basicFormFromProfile,
  editableSectionsFromBundle,
  mergeEditableSectionsAfterBundle,
  buildAddressPutBody,
  buildProfilePatchPayload,
  buildPrivacyPatch,
  defaultPrivacyForm,
  isBasicFormDirty,
  myInfoContentWidth,
  myInfoEditPhotoBlockStyle,
  myInfoEditPhotoDimensions,
  reorderCompanyIds,
  validateAddressForm,
  validateBasicForm,
  validateFamilyForm,
} from '../../../gathering-mobile/src/features/local/my-info-edit';

const profile = {
  id: 'prof-1',
  localId: 'loc-1',
  memberNumber: 'JCI-9',
  name: '김가상',
  hanjaName: null,
  englishName: null,
  phone: '01011112222',
  email: 'member@example.com',
  birthDate: '1990-05-01',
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
  addresses: [],
  companies: [],
  families: [],
};

describe('my-info-edit helpers', () => {
  it('기본 폼은 프로필에서 채우고 PATCH는 변경 필드만 보낸다', () => {
    const baseline = basicFormFromProfile(profile);
    const current = { ...baseline, hobby: '독서', email: '' };
    expect(isBasicFormDirty(baseline, current)).toBe(true);
    const patch = buildProfilePatchPayload(baseline, current);
    expect(patch).toEqual({ hobby: '독서', email: null });
  });

  it('기본·주소·가족 검증은 서버 한도와 맞춘다', () => {
    expect(validateBasicForm({ ...basicFormFromProfile(profile), email: 'not-email' })).toContain('이메일');
    expect(validateBasicForm({ ...basicFormFromProfile(profile), birthDate: '1990-13-40' })).toMatch(
      /YYYY-MM-DD|유효하지 않은 날짜/,
    );
    const address = { mode: 'manual' as const, sameAsKind: null, postalCode: '1234', roadAddress: '가상로', detailAddress: '' };
    expect(validateAddressForm('HOME', address)).toContain('우편번호');
    expect(validateFamilyForm({ relationship: 'CHILD', name: '', birthDate: '', consent: false }, true)).toBeTruthy();
    expect(validateFamilyForm({ relationship: 'CHILD', name: '가상', birthDate: '', consent: true }, true)).toBeNull();
  });

  it('주소 sameAs·manual 본문을 만든다', () => {
    const same = buildAddressPutBody({ mode: 'same', sameAsKind: 'HOME', postalCode: '', roadAddress: '', detailAddress: '' });
    expect(same).toEqual({ sameAsKind: 'HOME' });
    const manual = buildAddressPutBody({
      mode: 'manual',
      sameAsKind: null,
      postalCode: '12345',
      roadAddress: '가상로 1',
      detailAddress: '101',
    });
    expect(manual).toMatchObject({ postalCode: '12345', roadAddress: '가상로 1', detailAddress: '101' });
    const fromLegacy = addressFormFromRow({
      kind: 'HOME',
      postalCode: null,
      roadAddress: null,
      jibunAddress: null,
      detailAddress: null,
      sameAsKind: null,
      legacyText: '가상 구 가상동',
    });
    expect(fromLegacy.mode).toBe('manual');
    expect(fromLegacy.roadAddress).toBe('가상 구 가상동');
  });

  it('공개 설정 PATCH와 사업체 순서', () => {
    const base = defaultPrivacyForm([{ fieldKey: 'phone', visibility: 'MEMBERS' }]);
    const next = { ...base, phone: 'PRIVATE' as const, email: 'ADMINS' as const };
    const patch = buildPrivacyPatch(base, next);
    expect(patch).toEqual({ phone: 'PRIVATE', email: 'ADMINS' });
    expect(reorderCompanyIds(['a', 'b', 'c'], 'b', 'up')).toEqual(['b', 'a', 'c']);
    expect(MAX_MY_INFO_COMPANIES).toBe(10);
  });

  it.each([360, 390, 430])('%ipx 폭에서 콘텐츠 영역이 gutter 안에 들어간다', (width) => {
    expect(myInfoContentWidth(width)).toBeGreaterThan(300);
    expect(myInfoContentWidth(width)).toBeLessThanOrEqual(width);
  });

  it('편집 상단 증명사진은 상세 LOCAL_PHOTO_SIZES.detail과 같다', () => {
    expect(myInfoEditPhotoDimensions()).toEqual({ width: 120, height: 160 });
    expect(myInfoEditPhotoBlockStyle()).toMatchObject({
      alignSelf: 'flex-start',
      width: 120,
      maxWidth: '100%',
    });
  });

  it('섹션 저장 후 merge는 저장한 섹션만 갱신하고 다른 미저장 편집은 유지한다', () => {
  const baseProfile = {
    ...profile,
    email: 'before@example.com',
    addresses: [
      {
        kind: 'HOME' as const,
        postalCode: '12345',
        roadAddress: '가상로 1',
        jibunAddress: null,
        detailAddress: '101',
        sameAsKind: null,
        legacyText: null,
      },
    ],
  };
  const bundleBefore = editableSectionsFromBundle({ profile: baseProfile, privacySettings: [] });
  const basicDirty = { ...bundleBefore.basicForm, email: 'draft@example.com' };
  const withDirtyBasic = { ...bundleBefore, basicForm: basicDirty };

  const nextProfile = {
    ...baseProfile,
    addresses: [
      {
        kind: 'HOME' as const,
        postalCode: '54321',
        roadAddress: '갱신로 9',
        jibunAddress: null,
        detailAddress: '202',
        sameAsKind: null,
        legacyText: null,
      },
    ],
  };
  const merged = mergeEditableSectionsAfterBundle(
    { profile: nextProfile, privacySettings: [] },
    withDirtyBasic,
    { kind: 'address', addressKind: 'HOME' },
  );
  expect(merged.basicForm.email).toBe('draft@example.com');
  expect(merged.addressForms.HOME.roadAddress).toBe('갱신로 9');
  expect(merged.addressBaselines.HOME.roadAddress).toBe('갱신로 9');

  const afterBasicSave = mergeEditableSectionsAfterBundle(
    {
      profile: { ...nextProfile, email: 'saved@example.com' },
      privacySettings: [],
    },
    withDirtyBasic,
    { kind: 'basic' },
  );
  expect(afterBasicSave.basicForm.email).toBe('saved@example.com');
  expect(afterBasicSave.basicBaseline.email).toBe('saved@example.com');
  });
});

describe('내 정보 편집 모바일 소스', () => {
  const mobile = new URL('../../../gathering-mobile/', import.meta.url);
  const hexLiteral = /#[0-9a-fA-F]{3,8}\b/;

  it('편집 화면·헬퍼·동의 문구·API 클라이언트', () => {
    const route = readFileSync(new URL('app/(app)/local/me/edit.tsx', mobile), 'utf8');
    expect(route).toContain('MyInfoEditPane');
    expect(route).toContain('beforeRemove');
    expect(route).toContain('저장하지 않은');
    expect(route).toMatch(/LOCAL_COLORS/);
    expect(route).not.toMatch(hexLiteral);
    const pane = readFileSync(new URL('src/features/local/MyInfoEditPane.tsx', mobile), 'utf8');
    expect(pane).toContain('MemberPhotoEditor');
    expect(pane).toContain('AddressSearchField');
    expect(pane).toContain('FAMILY_CONSENT_TEXT');
    expect(pane).toContain('myInfoEditPhotoBlockStyle');
    expect(pane).toMatch(/accessibilityRole="header"/);
    expect(pane).toMatch(/MEMBER_BOOK_COLORS/);
    expect(pane).not.toMatch(hexLiteral);
    const photoEditor = readFileSync(new URL('src/features/local/MemberPhotoEditor.tsx', mobile), 'utf8');
    expect(photoEditor).toMatch(/LOCAL_COLORS/);
    expect(photoEditor).toMatch(/myInfoEditPhotoDimensions/);
    expect(photoEditor).toMatch(/LOCAL_PHOTO_SIZES|myInfoEditPhotoDimensions/);
    expect(photoEditor).toMatch(/증명사진 선택/);
    expect(photoEditor).toMatch(/증명사진 삭제/);
    expect(photoEditor).not.toMatch(hexLiteral);
    const helpers = readFileSync(new URL('src/features/local/my-info-edit.ts', mobile), 'utf8');
    expect(helpers).toContain(FAMILY_CONSENT_TEXT);
    expect(helpers).toMatch(/myInfoEditPhotoDimensions/);
    expect(pane).not.toMatch(/weddingAnniversary|결혼기념일|spouseBirthday|배우자 생일/);
    expect(helpers).not.toMatch(/weddingAnniversary|결혼기념일|spouseBirthday|배우자 생일/);
    expect(pane).toContain('numberOfLines');
    expect(pane).toContain('flexShrink');
    expect(pane).toContain('keyboardShouldPersistTaps');
    const home = readFileSync(new URL('src/features/local/LocalHomePane.tsx', mobile), 'utf8');
    expect(home).toContain('LOCAL_MY_INFO_EDIT_ROUTE');
    expect(home).toContain('내 정보 편집');
    const tiles = readFileSync(new URL('src/features/local/local-home-tiles.ts', mobile), 'utf8');
    expect(tiles).toContain("LOCAL_MY_INFO_EDIT_ROUTE = '/(app)/local/me/edit'");
    const detail = readFileSync(new URL('src/features/local/MemberBookDetailPane.tsx', mobile), 'utf8');
    expect(detail).toContain("router.push('/(app)/local/me/edit')");
    const client = readFileSync(new URL('src/api/client.ts', mobile), 'utf8');
    expect(client).toContain('patchLocalMyProfile');
    expect(client).toContain('getLocalMyProfileHistory');
    expect(client).toContain('putLocalMyPrivacy');
  });
});