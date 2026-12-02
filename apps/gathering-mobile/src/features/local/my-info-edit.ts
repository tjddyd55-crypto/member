import type { LocalMemberAddress, LocalMemberCompany, LocalMemberProfileDetail } from '../../api/client';
import { familyRelationshipLabel } from './member-book';
import { LOCAL_PHOTO_SIZES } from './local-tokens';

export const MY_INFO_ADDRESS_KINDS = ['HOME', 'WORK', 'MAIL', 'GIFT'] as const;
export type MyInfoAddressKind = (typeof MY_INFO_ADDRESS_KINDS)[number];

export const MY_INFO_FAMILY_RELATIONSHIPS = ['SPOUSE', 'CHILD', 'PARENT', 'OTHER'] as const;
export type MyInfoFamilyRelationship = (typeof MY_INFO_FAMILY_RELATIONSHIPS)[number];

export const MY_INFO_PRIVACY_VISIBILITIES = ['MEMBERS', 'ADMINS', 'PRIVATE'] as const;
export type MyInfoPrivacyVisibility = (typeof MY_INFO_PRIVACY_VISIBILITIES)[number];

export const MY_INFO_PRIVACY_FIELD_KEYS = [
  'phone',
  'email',
  'birthDate',
  'homeAddress',
  'workAddress',
  'homePhone',
  'homeFax',
  'spouseName',
  'family',
  'companyName',
  'companyPosition',
  'companyContact',
  'photo',
] as const;
export type MyInfoPrivacyFieldKey = (typeof MY_INFO_PRIVACY_FIELD_KEYS)[number];

export const MY_INFO_PRIVACY_LABELS: Record<MyInfoPrivacyFieldKey, string> = {
  phone: '휴대폰',
  email: '이메일',
  birthDate: '생년월일',
  homeAddress: '자택 주소',
  workAddress: '직장 주소',
  homePhone: '자택 전화',
  homeFax: '자택 팩스',
  spouseName: '배우자 이름',
  family: '가족 정보',
  companyName: '회사명',
  companyPosition: '직위·업종',
  companyContact: '회사 연락처',
  photo: '증명사진',
};

export const MY_INFO_PRIVACY_VISIBILITY_LABEL: Record<MyInfoPrivacyVisibility, string> = {
  MEMBERS: '회원 공개',
  ADMINS: '관리자만',
  PRIVATE: '비공개',
};

export const FAMILY_CONSENT_TEXT =
  '가족 정보(관계·이름·생년월일)를 로컬 회원수첩에 등록하는 것에 동의합니다.';

export const MAX_MY_INFO_COMPANIES = 10;

export const PROFILE_TEXT_LIMITS = {
  hanjaName: 80,
  englishName: 120,
  email: 200,
  homePhone: 30,
  homeFax: 30,
  hobby: 500,
  specialty: 500,
  introduction: 4000,
  helpOffer: 2000,
  helpWanted: 2000,
  familyName: 100,
  companyName: 200,
  companyPosition: 120,
  companyIndustry: 120,
  companyBusinessField: 200,
  companyDescription: 4000,
  companyServices: 4000,
  companyAddress: 500,
  companyPhone: 30,
  companyFax: 30,
  companyEmail: 200,
  companyWebsite: 300,
  detailAddress: 300,
  roadAddress: 500,
} as const;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const POSTAL_FIVE = /^\d{5}$/;
const EMAIL =
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type MyInfoBasicForm = {
  hanjaName: string;
  englishName: string;
  email: string;
  birthDate: string;
  birthCalendarType: 'SOLAR' | 'LUNAR';
  homePhone: string;
  homeFax: string;
  hobby: string;
  specialty: string;
  introduction: string;
  helpOffer: string;
  helpWanted: string;
};

export type MyInfoAddressForm = {
  mode: 'empty' | 'same' | 'manual';
  sameAsKind: 'HOME' | 'WORK' | null;
  postalCode: string;
  roadAddress: string;
  detailAddress: string;
};

export type MyInfoFamilyForm = {
  id?: string;
  relationship: MyInfoFamilyRelationship;
  name: string;
  birthDate: string;
  consent: boolean;
};

export type MyInfoCompanyForm = {
  id?: string;
  companyName: string;
  position: string;
  industry: string;
  businessField: string;
  description: string;
  services: string;
  address: string;
  phone: string;
  fax: string;
  email: string;
  website: string;
  isPrimary: boolean;
};

export type MyInfoPrivacyForm = Record<MyInfoPrivacyFieldKey, MyInfoPrivacyVisibility>;

export function emptyBasicForm(): MyInfoBasicForm {
  return {
    hanjaName: '',
    englishName: '',
    email: '',
    birthDate: '',
    birthCalendarType: 'SOLAR',
    homePhone: '',
    homeFax: '',
    hobby: '',
    specialty: '',
    introduction: '',
    helpOffer: '',
    helpWanted: '',
  };
}

export function basicFormFromProfile(profile: LocalMemberProfileDetail): MyInfoBasicForm {
  return {
    hanjaName: profile.hanjaName ?? '',
    englishName: profile.englishName ?? '',
    email: profile.email ?? '',
    birthDate: profile.birthDate ?? '',
    birthCalendarType: profile.birthCalendarType === 'LUNAR' ? 'LUNAR' : 'SOLAR',
    homePhone: profile.homePhone ?? '',
    homeFax: profile.homeFax ?? '',
    hobby: profile.hobby ?? '',
    specialty: profile.specialty ?? '',
    introduction: profile.introduction ?? '',
    helpOffer: profile.helpOffer ?? '',
    helpWanted: profile.helpWanted ?? '',
  };
}

export function emptyAddressForm(): MyInfoAddressForm {
  return {
    mode: 'empty',
    sameAsKind: null,
    postalCode: '',
    roadAddress: '',
    detailAddress: '',
  };
}

export function addressFormFromRow(row: LocalMemberAddress | undefined): MyInfoAddressForm {
  if (!row) return emptyAddressForm();
  if (row.sameAsKind === 'HOME' || row.sameAsKind === 'WORK') {
    return { mode: 'same', sameAsKind: row.sameAsKind, postalCode: '', roadAddress: '', detailAddress: '' };
  }
  const hasStructured = !!(row.postalCode || row.roadAddress || row.detailAddress);
  if (!hasStructured && !row.legacyText?.trim()) return emptyAddressForm();
  return {
    mode: 'manual',
    sameAsKind: null,
    postalCode: row.postalCode ?? '',
    roadAddress: row.roadAddress ?? (row.legacyText?.trim() ? row.legacyText : ''),
    detailAddress: row.detailAddress ?? '',
  };
}

export function addressKindLabel(kind: MyInfoAddressKind): string {
  const map: Record<MyInfoAddressKind, string> = {
    HOME: '자택',
    WORK: '직장',
    MAIL: '우편물 수신지',
    GIFT: '선물 수신지',
  };
  return map[kind];
}

export function addressSameAsOptions(kind: MyInfoAddressKind): Array<'HOME' | 'WORK'> {
  if (kind === 'WORK') return ['HOME'];
  if (kind === 'HOME') return ['WORK'];
  return [];
}

export function canAddressUseSameAs(kind: MyInfoAddressKind): boolean {
  return addressSameAsOptions(kind).length > 0;
}

export function sameAsKindLabel(ref: 'HOME' | 'WORK'): string {
  return ref === 'HOME' ? '집과 동일' : '직장과 동일';
}

export function normalizeOptionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

export function validateIsoDate(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!ISO_DATE.test(trimmed)) return '생년월일은 YYYY-MM-DD 형식이어야 합니다.';
  const d = new Date(`${trimmed}T12:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== trimmed) {
    return '유효하지 않은 날짜입니다.';
  }
  return null;
}

export function validateEmailField(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > PROFILE_TEXT_LIMITS.email) return `이메일은 ${PROFILE_TEXT_LIMITS.email}자 이하여야 합니다.`;
  if (!EMAIL.test(trimmed)) return '이메일 형식이 올바르지 않습니다.';
  return null;
}

export function validateMaxLength(value: string, max: number, label: string): string | null {
  if (value.length > max) return `${label}은(는) ${max}자 이하여야 합니다.`;
  return null;
}

export function validateBasicForm(form: MyInfoBasicForm): string | null {
  const checks: Array<string | null> = [
    validateMaxLength(form.hanjaName, PROFILE_TEXT_LIMITS.hanjaName, '한자명'),
    validateMaxLength(form.englishName, PROFILE_TEXT_LIMITS.englishName, '영문명'),
    validateEmailField(form.email),
    validateIsoDate(form.birthDate),
    validateMaxLength(form.homePhone, PROFILE_TEXT_LIMITS.homePhone, '집전화'),
    validateMaxLength(form.homeFax, PROFILE_TEXT_LIMITS.homeFax, '팩스'),
    validateMaxLength(form.hobby, PROFILE_TEXT_LIMITS.hobby, '취미'),
    validateMaxLength(form.specialty, PROFILE_TEXT_LIMITS.specialty, '특기'),
    validateMaxLength(form.introduction, PROFILE_TEXT_LIMITS.introduction, '소개'),
    validateMaxLength(form.helpOffer, PROFILE_TEXT_LIMITS.helpOffer, '도움 줄 수 있는 것'),
    validateMaxLength(form.helpWanted, PROFILE_TEXT_LIMITS.helpWanted, '도움이 필요한 것'),
  ];
  return checks.find((message) => message != null) ?? null;
}

export function buildProfilePatchPayload(
  baseline: MyInfoBasicForm,
  current: MyInfoBasicForm,
): Record<string, string | null | 'SOLAR' | 'LUNAR'> | null {
  const patch: Record<string, string | null | 'SOLAR' | 'LUNAR'> = {};
  const keys = Object.keys(baseline) as Array<keyof MyInfoBasicForm>;
  for (const key of keys) {
    if (baseline[key] !== current[key]) {
      if (key === 'birthCalendarType') {
        patch.birthCalendarType = current.birthCalendarType;
      } else if (key === 'birthDate') {
        patch.birthDate = normalizeOptionalText(current.birthDate);
      } else {
        patch[key] = normalizeOptionalText(current[key]);
      }
    }
  }
  return Object.keys(patch).length ? patch : null;
}

export function isBasicFormDirty(a: MyInfoBasicForm, b: MyInfoBasicForm): boolean {
  return (Object.keys(a) as Array<keyof MyInfoBasicForm>).some((key) => a[key] !== b[key]);
}

export function validateAddressForm(kind: MyInfoAddressKind, form: MyInfoAddressForm): string | null {
  if (form.mode === 'empty') return '저장할 주소가 없습니다. 주소를 입력하거나 삭제를 이용하세요.';
  if (form.mode === 'same') {
    if (!form.sameAsKind) return '동일 주소 기준을 선택하세요.';
    if (!canAddressUseSameAs(kind)) return '이 주소 종류에는 동일 주소 지정을 사용할 수 없습니다.';
    return null;
  }
  const postal = form.postalCode.trim();
  if (!POSTAL_FIVE.test(postal)) return '우편번호는 숫자 5자리여야 합니다.';
  const road = form.roadAddress.trim();
  if (!road) return '도로명 주소를 입력하세요.';
  return (
    validateMaxLength(road, PROFILE_TEXT_LIMITS.roadAddress, '도로명 주소') ??
    validateMaxLength(form.detailAddress, PROFILE_TEXT_LIMITS.detailAddress, '상세 주소')
  );
}

export function buildAddressPutBody(form: MyInfoAddressForm): Record<string, unknown> | null {
  if (form.mode === 'same' && form.sameAsKind) {
    return { sameAsKind: form.sameAsKind };
  }
  if (form.mode === 'manual') {
    return {
      postalCode: form.postalCode.trim(),
      roadAddress: form.roadAddress.trim(),
      detailAddress: normalizeOptionalText(form.detailAddress),
    };
  }
  return null;
}

export function isAddressFormDirty(a: MyInfoAddressForm, b: MyInfoAddressForm): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

export function emptyFamilyForm(): MyInfoFamilyForm {
  return { relationship: 'CHILD', name: '', birthDate: '', consent: false };
}

export function familyFormFromRow(row: {
  id: string;
  relationship: string;
  name: string;
  birthDate: string | null;
}): MyInfoFamilyForm {
  const relationship = MY_INFO_FAMILY_RELATIONSHIPS.includes(row.relationship as MyInfoFamilyRelationship)
    ? (row.relationship as MyInfoFamilyRelationship)
    : 'OTHER';
  return {
    id: row.id,
    relationship,
    name: row.name,
    birthDate: row.birthDate ?? '',
    consent: true,
  };
}

export function validateFamilyForm(form: MyInfoFamilyForm, creating: boolean): string | null {
  const name = form.name.trim();
  if (!name) return '이름을 입력하세요.';
  const nameErr = validateMaxLength(name, PROFILE_TEXT_LIMITS.familyName, '이름');
  if (nameErr) return nameErr;
  const birthErr = validateIsoDate(form.birthDate);
  if (birthErr) return birthErr;
  if (creating && !form.consent) return '가족 정보 등록에 동의해 주세요.';
  return null;
}

export function buildFamilyCreateBody(form: MyInfoFamilyForm): Record<string, unknown> {
  return {
    relationship: form.relationship,
    name: form.name.trim(),
    ...(form.birthDate.trim() ? { birthDate: form.birthDate.trim() } : {}),
    consent: true as const,
  };
}

export function buildFamilyPatchBody(
  baseline: MyInfoFamilyForm,
  current: MyInfoFamilyForm,
): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  if (baseline.relationship !== current.relationship) patch.relationship = current.relationship;
  if (baseline.name.trim() !== current.name.trim()) patch.name = current.name.trim();
  const baseBirth = baseline.birthDate.trim();
  const curBirth = current.birthDate.trim();
  if (baseBirth !== curBirth) {
    patch.birthDate = curBirth ? curBirth : null;
  }
  return Object.keys(patch).length ? patch : null;
}

export function emptyCompanyForm(): MyInfoCompanyForm {
  return {
    companyName: '',
    position: '',
    industry: '',
    businessField: '',
    description: '',
    services: '',
    address: '',
    phone: '',
    fax: '',
    email: '',
    website: '',
    isPrimary: false,
  };
}

export function companyFormFromRow(row: LocalMemberCompany): MyInfoCompanyForm {
  return {
    id: row.id,
    companyName: row.companyName ?? '',
    position: row.position ?? '',
    industry: row.industry ?? '',
    businessField: row.businessField ?? '',
    description: row.description ?? '',
    services: row.services ?? '',
    address: row.address ?? '',
    phone: row.phone ?? '',
    fax: row.fax ?? '',
    email: row.email ?? '',
    website: row.website ?? '',
    isPrimary: row.isPrimary,
  };
}

export function validateCompanyForm(form: MyInfoCompanyForm): string | null {
  const name = form.companyName.trim();
  if (!name) return '회사명을 입력하세요.';
  return (
    validateMaxLength(name, PROFILE_TEXT_LIMITS.companyName, '회사명') ??
    validateMaxLength(form.position, PROFILE_TEXT_LIMITS.companyPosition, '직위') ??
    validateMaxLength(form.industry, PROFILE_TEXT_LIMITS.companyIndustry, '업종') ??
    validateMaxLength(form.businessField, PROFILE_TEXT_LIMITS.companyBusinessField, '사업분야') ??
    validateMaxLength(form.description, PROFILE_TEXT_LIMITS.companyDescription, '소개') ??
    validateMaxLength(form.services, PROFILE_TEXT_LIMITS.companyServices, '제공 서비스') ??
    validateMaxLength(form.address, PROFILE_TEXT_LIMITS.companyAddress, '주소') ??
    validateMaxLength(form.phone, PROFILE_TEXT_LIMITS.companyPhone, '전화') ??
    validateMaxLength(form.fax, PROFILE_TEXT_LIMITS.companyFax, '팩스') ??
    validateEmailField(form.email) ??
    validateMaxLength(form.website, PROFILE_TEXT_LIMITS.companyWebsite, '홈페이지')
  );
}

export function buildCompanyCreateBody(form: MyInfoCompanyForm): Record<string, unknown> {
  return {
    companyName: form.companyName.trim(),
    position: normalizeOptionalText(form.position),
    industry: normalizeOptionalText(form.industry),
    businessField: normalizeOptionalText(form.businessField),
    description: normalizeOptionalText(form.description),
    services: normalizeOptionalText(form.services),
    address: normalizeOptionalText(form.address),
    phone: normalizeOptionalText(form.phone),
    fax: normalizeOptionalText(form.fax),
    email: normalizeOptionalText(form.email),
    website: normalizeOptionalText(form.website),
    ...(form.isPrimary ? { isPrimary: true } : {}),
  };
}

export function buildCompanyPatchBody(
  baseline: MyInfoCompanyForm,
  current: MyInfoCompanyForm,
): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  const stringKeys = [
    'companyName',
    'position',
    'industry',
    'businessField',
    'description',
    'services',
    'address',
    'phone',
    'fax',
    'email',
    'website',
  ] as const satisfies ReadonlyArray<keyof MyInfoCompanyForm>;
  for (const key of stringKeys) {
    const a = baseline[key].trim();
    const b = current[key].trim();
    if (a !== b) {
      if (key === 'companyName') patch.companyName = b;
      else if (key === 'email') patch.email = normalizeOptionalText(current[key]);
      else patch[key] = normalizeOptionalText(current[key]);
    }
  }
  if (baseline.isPrimary !== current.isPrimary) patch.isPrimary = current.isPrimary;
  return Object.keys(patch).length ? patch : null;
}

export function reorderCompanyIds(ids: string[], targetId: string, direction: 'up' | 'down'): string[] {
  const index = ids.indexOf(targetId);
  if (index < 0) return ids;
  const next = [...ids];
  const swapWith = direction === 'up' ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= next.length) return ids;
  [next[index], next[swapWith]] = [next[swapWith], next[index]];
  return next;
}

export function defaultPrivacyForm(
  settings: Array<{ fieldKey: string; visibility: string }>,
): MyInfoPrivacyForm {
  const map = Object.fromEntries(
    MY_INFO_PRIVACY_FIELD_KEYS.map((key) => [key, 'MEMBERS' as MyInfoPrivacyVisibility]),
  ) as MyInfoPrivacyForm;
  for (const row of settings) {
    if (MY_INFO_PRIVACY_FIELD_KEYS.includes(row.fieldKey as MyInfoPrivacyFieldKey)) {
      const v = row.visibility as MyInfoPrivacyVisibility;
      if (MY_INFO_PRIVACY_VISIBILITIES.includes(v)) {
        map[row.fieldKey as MyInfoPrivacyFieldKey] = v;
      }
    }
  }
  return map;
}

export function buildPrivacyPatch(
  baseline: MyInfoPrivacyForm,
  current: MyInfoPrivacyForm,
): Record<string, MyInfoPrivacyVisibility> | null {
  const fields: Record<string, MyInfoPrivacyVisibility> = {};
  for (const key of MY_INFO_PRIVACY_FIELD_KEYS) {
    if (baseline[key] !== current[key]) fields[key] = current[key];
  }
  return Object.keys(fields).length ? fields : null;
}

export function isPrivacyFormDirty(a: MyInfoPrivacyForm, b: MyInfoPrivacyForm): boolean {
  return MY_INFO_PRIVACY_FIELD_KEYS.some((key) => a[key] !== b[key]);
}

export function cyclePrivacyVisibility(current: MyInfoPrivacyVisibility): MyInfoPrivacyVisibility {
  if (current === 'MEMBERS') return 'ADMINS';
  if (current === 'ADMINS') return 'PRIVATE';
  return 'MEMBERS';
}

export function formatProfileHistoryAction(action: string): string {
  const map: Record<string, string> = {
    MEMBER_PROFILE_UPDATED: '기본 정보 수정',
    MEMBER_ADDRESS_UPDATED: '주소 수정',
    MEMBER_FAMILY_CREATED: '가족 등록',
    MEMBER_FAMILY_UPDATED: '가족 수정',
    MEMBER_FAMILY_DELETED: '가족 삭제',
    MEMBER_COMPANY_CREATED: '사업체 등록',
    MEMBER_COMPANY_UPDATED: '사업체 수정',
    MEMBER_COMPANY_DELETED: '사업체 삭제',
    MEMBER_COMPANY_ORDER_UPDATED: '사업체 순서 변경',
    LOCAL_PRIVACY_UPDATED: '공개 설정 변경',
  };
  return map[action] ?? action;
}

export function formatProfileHistoryFields(fields: string[]): string {
  if (!fields.length) return '';
  return fields.join(', ');
}

export function myInfoScreenDirty(flags: {
  basic: boolean;
  addresses: boolean;
  privacy: boolean;
  familyDraft: boolean;
  companyDraft: boolean;
}): boolean {
  return flags.basic || flags.addresses || flags.privacy || flags.familyDraft || flags.companyDraft;
}

export type MyInfoProfileBundle = {
  profile: LocalMemberProfileDetail;
  privacySettings: Array<{ fieldKey: string; visibility: string }>;
};

export type MyInfoEditableSectionsSnapshot = {
  basicBaseline: MyInfoBasicForm;
  basicForm: MyInfoBasicForm;
  addressBaselines: Record<MyInfoAddressKind, MyInfoAddressForm>;
  addressForms: Record<MyInfoAddressKind, MyInfoAddressForm>;
  privacyBaseline: MyInfoPrivacyForm;
  privacyForm: MyInfoPrivacyForm;
};

export function addressFormsFromProfile(profile: LocalMemberProfileDetail): Record<MyInfoAddressKind, MyInfoAddressForm> {
  return Object.fromEntries(
    MY_INFO_ADDRESS_KINDS.map((kind) => {
      const row = profile.addresses.find((address) => address.kind === kind);
      return [kind, addressFormFromRow(row)];
    }),
  ) as Record<MyInfoAddressKind, MyInfoAddressForm>;
}

export function editableSectionsFromBundle(bundle: MyInfoProfileBundle): MyInfoEditableSectionsSnapshot {
  const basic = basicFormFromProfile(bundle.profile);
  const addresses = addressFormsFromProfile(bundle.profile);
  const privacy = defaultPrivacyForm(bundle.privacySettings);
  return {
    basicBaseline: basic,
    basicForm: basic,
    addressBaselines: addresses,
    addressForms: { ...addresses },
    privacyBaseline: privacy,
    privacyForm: privacy,
  };
}

export type MyInfoSectionRefresh =
  | { kind: 'full' }
  | { kind: 'basic' }
  | { kind: 'address'; addressKind: MyInfoAddressKind }
  | { kind: 'lists' };

function syncBasicSection(
  current: MyInfoEditableSectionsSnapshot,
  fromServer: MyInfoEditableSectionsSnapshot,
  force: boolean,
): Pick<MyInfoEditableSectionsSnapshot, 'basicBaseline' | 'basicForm'> {
  if (force || !isBasicFormDirty(current.basicBaseline, current.basicForm)) {
    return { basicBaseline: fromServer.basicBaseline, basicForm: fromServer.basicForm };
  }
  return { basicBaseline: current.basicBaseline, basicForm: current.basicForm };
}

function syncAddressSections(
  current: MyInfoEditableSectionsSnapshot,
  fromServer: MyInfoEditableSectionsSnapshot,
  touchedKind: MyInfoAddressKind | null,
): Pick<MyInfoEditableSectionsSnapshot, 'addressBaselines' | 'addressForms'> {
  const addressBaselines = { ...current.addressBaselines };
  const addressForms = { ...current.addressForms };
  for (const kind of MY_INFO_ADDRESS_KINDS) {
    const force = touchedKind === kind;
    if (force || !isAddressFormDirty(current.addressBaselines[kind], current.addressForms[kind])) {
      addressBaselines[kind] = fromServer.addressBaselines[kind];
      addressForms[kind] = fromServer.addressForms[kind];
    }
  }
  return { addressBaselines, addressForms };
}

function syncPrivacySection(
  current: MyInfoEditableSectionsSnapshot,
  fromServer: MyInfoEditableSectionsSnapshot,
  force: boolean,
): Pick<MyInfoEditableSectionsSnapshot, 'privacyBaseline' | 'privacyForm'> {
  if (force || !isPrivacyFormDirty(current.privacyBaseline, current.privacyForm)) {
    return { privacyBaseline: fromServer.privacyBaseline, privacyForm: fromServer.privacyForm };
  }
  return { privacyBaseline: current.privacyBaseline, privacyForm: current.privacyForm };
}

/** 섹션 저장·목록 갱신 후 서버 bundle을 반영하되, 다른 섹션의 미저장 편집은 유지한다. */
export function mergeEditableSectionsAfterBundle(
  bundle: MyInfoProfileBundle,
  current: MyInfoEditableSectionsSnapshot,
  refresh: MyInfoSectionRefresh,
): MyInfoEditableSectionsSnapshot {
  const fromServer = editableSectionsFromBundle(bundle);
  if (refresh.kind === 'full') return fromServer;

  const forceBasic = refresh.kind === 'basic';
  const touchedAddress = refresh.kind === 'address' ? refresh.addressKind : null;

  return {
    ...current,
    ...syncBasicSection(current, fromServer, forceBasic),
    ...syncAddressSections(current, fromServer, touchedAddress),
    ...syncPrivacySection(current, fromServer, false),
  };
}

/** 레이아웃 테스트용: 콘텐츠 폭 = 화면 폭 − 좌우 gutter 2회 */
export function myInfoContentWidth(screenWidth: number, gutter = 12): number {
  return screenWidth - gutter * 2;
}

/** 내 정보 편집 상단 증명사진 — Figma 02 상세와 동일 3:4 크기 */
export function myInfoEditPhotoDimensions(): Readonly<{ width: number; height: number }> {
  return LOCAL_PHOTO_SIZES.detail;
}

/** 상세 화면과 같이 좌측 정렬 블록(회원수첩 상세 hero 패턴) */
export function myInfoEditPhotoBlockStyle(): {
  alignSelf: 'flex-start';
  width: number;
  maxWidth: '100%';
} {
  const { width } = LOCAL_PHOTO_SIZES.detail;
  return { alignSelf: 'flex-start', width, maxWidth: '100%' };
}

export function familyRelationshipOptions() {
  return MY_INFO_FAMILY_RELATIONSHIPS.map((id) => ({
    id,
    label: familyRelationshipLabel(id),
  }));
}