import { normalizeKoreanMobile } from '@member/gathering-domain';
import type {
  LocalAdminMemberProfileWriteBody,
  LocalAdminStructuredAddress,
  LocalMemberProfileDetail,
} from '../../api/client';
import {
  normalizeOptionalText,
  validateIsoDate,
  validateMaxLength,
  type MyInfoAddressForm,
  emptyAddressForm,
  addressFormFromRow,
} from './my-info-edit';

export const ADMIN_MEMBER_TEXT_LIMITS = {
  name: 100,
  memberNumber: 50,
  phone: 30,
  position: 120,
  companyName: 200,
  companyPosition: 120,
  companyIndustry: 120,
} as const;

const POSTAL_FIVE = /^\d{5}$/;

export type AdminMemberClass = 'YB' | 'OB';

export type AdminMemberCompanyForm = {
  companyName: string;
  position: string;
  industry: string;
};

export type AdminMemberAddressForm = {
  mode: 'empty' | 'manual';
  postalCode: string;
  roadAddress: string;
  detailAddress: string;
};

export type AdminMemberForm = {
  name: string;
  memberNumber: string;
  phone: string;
  birthDate: string;
  joinedAt: string;
  memberClass: AdminMemberClass | null;
  position: string;
  company: AdminMemberCompanyForm;
  homeAddress: AdminMemberAddressForm;
  workAddress: AdminMemberAddressForm;
};

export function isLocalAdminRole(role: string | null | undefined): boolean {
  return role === 'LOCAL_OWNER' || role === 'LOCAL_ADMIN';
}

export function emptyAdminMemberForm(): AdminMemberForm {
  return {
    name: '',
    memberNumber: '',
    phone: '',
    birthDate: '',
    joinedAt: '',
    memberClass: null,
    position: '',
    company: { companyName: '', position: '', industry: '' },
    homeAddress: { mode: 'empty', postalCode: '', roadAddress: '', detailAddress: '' },
    workAddress: { mode: 'empty', postalCode: '', roadAddress: '', detailAddress: '' },
  };
}

function addressFromProfile(kind: 'HOME' | 'WORK', profile: LocalMemberProfileDetail): AdminMemberAddressForm {
  const row = profile.addresses.find((a) => a.kind === kind);
  if (!row) return { mode: 'empty', postalCode: '', roadAddress: '', detailAddress: '' };
  const mapped = addressFormFromRow(row);
  if (mapped.mode === 'empty') return { mode: 'empty', postalCode: '', roadAddress: '', detailAddress: '' };
  if (mapped.mode === 'same') {
    return { mode: 'empty', postalCode: '', roadAddress: '', detailAddress: '' };
  }
  return {
    mode: 'manual',
    postalCode: mapped.postalCode,
    roadAddress: mapped.roadAddress,
    detailAddress: mapped.detailAddress,
  };
}

export function adminMemberFormFromProfile(profile: LocalMemberProfileDetail): AdminMemberForm {
  const primary = profile.companies.find((c) => c.isPrimary) ?? profile.companies[0];
  const memberClass =
    profile.memberClass === 'YB' || profile.memberClass === 'OB' ? profile.memberClass : null;
  return {
    name: profile.name,
    memberNumber: profile.memberNumber ?? '',
    phone: profile.phone ?? '',
    birthDate: profile.birthDate ?? '',
    joinedAt: '',
    memberClass,
    position: profile.currentPositionText ?? '',
    company: {
      companyName: primary?.companyName ?? '',
      position: primary?.position ?? '',
      industry: primary?.industry ?? '',
    },
    homeAddress: addressFromProfile('HOME', profile),
    workAddress: addressFromProfile('WORK', profile),
  };
}

export function validateAdminPhone(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > ADMIN_MEMBER_TEXT_LIMITS.phone) {
    return `휴대폰은 ${ADMIN_MEMBER_TEXT_LIMITS.phone}자 이하여야 합니다.`;
  }
  if (!normalizeKoreanMobile(trimmed)) return '휴대폰 번호 형식이 올바르지 않습니다.';
  return null;
}

function validateOptionalAddress(label: string, form: AdminMemberAddressForm): string | null {
  if (form.mode === 'empty') return null;
  const postal = form.postalCode.trim();
  if (!POSTAL_FIVE.test(postal)) return `${label}: 우편번호는 숫자 5자리여야 합니다.`;
  const road = form.roadAddress.trim();
  if (!road) return `${label}: 도로명 주소를 입력하세요.`;
  const detailErr = validateMaxLength(form.detailAddress, 300, `${label} 상세 주소`);
  if (detailErr) return detailErr;
  return validateMaxLength(road, 500, `${label} 도로명 주소`);
}

export type AdminMemberFieldErrors = Partial<Record<keyof AdminMemberForm | 'company' | 'homeAddress' | 'workAddress', string>>;

export function validateAdminMemberForm(form: AdminMemberForm): AdminMemberFieldErrors | null {
  const errors: AdminMemberFieldErrors = {};
  const name = form.name.trim();
  if (!name) errors.name = '이름은 필수입니다.';
  else {
    const nameErr = validateMaxLength(name, ADMIN_MEMBER_TEXT_LIMITS.name, '이름');
    if (nameErr) errors.name = nameErr;
  }
  const memberNumberErr = validateMaxLength(form.memberNumber, ADMIN_MEMBER_TEXT_LIMITS.memberNumber, '회원번호');
  if (memberNumberErr) errors.memberNumber = memberNumberErr;
  const phoneErr = validateAdminPhone(form.phone);
  if (phoneErr) errors.phone = phoneErr;
  const birthErr = validateIsoDate(form.birthDate);
  if (birthErr) errors.birthDate = birthErr;
  const joinErr = validateIsoDate(form.joinedAt);
  if (joinErr) errors.joinedAt = joinErr.replace('생년월일', '입회일');
  const positionErr = validateMaxLength(form.position, ADMIN_MEMBER_TEXT_LIMITS.position, '직책');
  if (positionErr) errors.position = positionErr;
  const companyName = form.company.companyName.trim();
  if (companyName) {
    const cNameErr = validateMaxLength(companyName, ADMIN_MEMBER_TEXT_LIMITS.companyName, '회사명');
    if (cNameErr) errors.company = cNameErr;
    else {
      const posErr = validateMaxLength(form.company.position, ADMIN_MEMBER_TEXT_LIMITS.companyPosition, '직위');
      const indErr = validateMaxLength(form.company.industry, ADMIN_MEMBER_TEXT_LIMITS.companyIndustry, '업종');
      if (posErr || indErr) errors.company = posErr ?? indErr ?? undefined;
    }
  }
  const homeErr = validateOptionalAddress('자택', form.homeAddress);
  if (homeErr) errors.homeAddress = homeErr;
  const workErr = validateOptionalAddress('직장', form.workAddress);
  if (workErr) errors.workAddress = workErr;
  return Object.keys(errors).length ? errors : null;
}

function structuredAddressBody(form: AdminMemberAddressForm): LocalAdminStructuredAddress | undefined {
  if (form.mode !== 'manual') return undefined;
  return {
    postalCode: form.postalCode.trim(),
    roadAddress: form.roadAddress.trim(),
    detailAddress: normalizeOptionalText(form.detailAddress),
  };
}

function companyBody(form: AdminMemberCompanyForm): Record<string, string | null> | undefined {
  const name = form.companyName.trim();
  if (!name) return undefined;
  return {
    companyName: name,
    position: normalizeOptionalText(form.position),
    industry: normalizeOptionalText(form.industry),
  };
}

function normalizedPhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return (normalizeKoreanMobile(trimmed) ?? trimmed.replace(/\D/g, '')) || null;
}

export function buildAdminMemberCreateBody(form: AdminMemberForm): LocalAdminMemberProfileWriteBody {
  const body: LocalAdminMemberProfileWriteBody = {
    name: form.name.trim(),
    memberNumber: normalizeOptionalText(form.memberNumber),
    phone: normalizedPhone(form.phone),
    birthDate: normalizeOptionalText(form.birthDate),
    joinedAt: normalizeOptionalText(form.joinedAt),
    position: normalizeOptionalText(form.position),
  };
  if (form.memberClass) body.memberClass = form.memberClass;
  const company = companyBody(form.company);
  if (company) body.company = company;
  const home = structuredAddressBody(form.homeAddress);
  if (home) body.homeAddress = home;
  const work = structuredAddressBody(form.workAddress);
  if (work) body.workAddress = work;
  return body;
}

function addressDirty(a: AdminMemberAddressForm, b: AdminMemberAddressForm): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

function companyDirty(a: AdminMemberCompanyForm, b: AdminMemberCompanyForm): boolean {
  return (
    a.companyName.trim() !== b.companyName.trim() ||
    a.position.trim() !== b.position.trim() ||
    a.industry.trim() !== b.industry.trim()
  );
}

/** 수정 모드: 기존 회사명을 비우는 것은 변경으로 보지 않음 */
function companyDirtyForPatch(a: AdminMemberCompanyForm, b: AdminMemberCompanyForm): boolean {
  const baselineName = a.companyName.trim();
  const currentName = b.companyName.trim();
  if (baselineName && !currentName) return false;
  return companyDirty(a, b);
}

function memberClassDirty(a: AdminMemberClass | null, b: AdminMemberClass | null): boolean {
  if (a !== null && b === null) return false;
  return a !== b;
}

function joinedAtDirty(a: string, b: string): boolean {
  return a.trim() !== b.trim();
}

export function isAdminMemberFormDirty(a: AdminMemberForm, b: AdminMemberForm): boolean {
  return (
    a.name.trim() !== b.name.trim() ||
    a.memberNumber.trim() !== b.memberNumber.trim() ||
    a.phone.trim() !== b.phone.trim() ||
    a.birthDate.trim() !== b.birthDate.trim() ||
    joinedAtDirty(a.joinedAt, b.joinedAt) ||
    memberClassDirty(a.memberClass, b.memberClass) ||
    a.position.trim() !== b.position.trim() ||
    companyDirtyForPatch(a.company, b.company) ||
    addressDirty(a.homeAddress, b.homeAddress) ||
    addressDirty(a.workAddress, b.workAddress)
  );
}

export function buildAdminMemberPatchBody(
  baseline: AdminMemberForm,
  current: AdminMemberForm,
): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  if (baseline.name.trim() !== current.name.trim()) patch.name = current.name.trim();
  if (baseline.memberNumber.trim() !== current.memberNumber.trim()) {
    patch.memberNumber = normalizeOptionalText(current.memberNumber);
  }
  if (baseline.phone.trim() !== current.phone.trim()) {
    patch.phone = normalizedPhone(current.phone);
  }
  if (baseline.birthDate.trim() !== current.birthDate.trim()) {
    patch.birthDate = normalizeOptionalText(current.birthDate);
  }
  if (joinedAtDirty(baseline.joinedAt, current.joinedAt)) {
    const nextJoinedAt = current.joinedAt.trim();
    if (nextJoinedAt) patch.joinedAt = nextJoinedAt;
  }
  if (memberClassDirty(baseline.memberClass, current.memberClass) && current.memberClass !== null) {
    patch.memberClass = current.memberClass;
  }
  if (baseline.position.trim() !== current.position.trim()) {
    patch.position = normalizeOptionalText(current.position);
  }
  if (companyDirtyForPatch(baseline.company, current.company)) {
    const company = companyBody(current.company);
    if (company) patch.company = company;
  }
  if (addressDirty(baseline.homeAddress, current.homeAddress)) {
    const home = structuredAddressBody(current.homeAddress);
    if (home) patch.homeAddress = home;
  }
  if (addressDirty(baseline.workAddress, current.workAddress)) {
    const work = structuredAddressBody(current.workAddress);
    if (work) patch.workAddress = work;
  }
  return Object.keys(patch).length ? patch : null;
}

export function adminMemberContentWidth(screenWidth: number, gutter = 12): number {
  return screenWidth - gutter * 2;
}

/** 주소 검색 필드와 연동 */
export function adminAddressToSearchValue(form: AdminMemberAddressForm): {
  postalCode: string;
  roadAddress: string;
  detailAddress: string;
} {
  return {
    postalCode: form.postalCode,
    roadAddress: form.roadAddress,
    detailAddress: form.detailAddress,
  };
}

export function applySearchToAdminAddress(
  prev: AdminMemberAddressForm,
  next: { postalCode: string; roadAddress: string; detailAddress: string },
): AdminMemberAddressForm {
  const hasAny = !!(next.postalCode.trim() || next.roadAddress.trim() || next.detailAddress.trim());
  return {
    mode: hasAny ? 'manual' : 'empty',
    postalCode: next.postalCode,
    roadAddress: next.roadAddress,
    detailAddress: next.detailAddress,
  };
}

/** my-info 주소 폼과 변환(테스트·재사용 최소) */
export function adminAddressToMyInfo(form: AdminMemberAddressForm): MyInfoAddressForm {
  if (form.mode === 'empty') return emptyAddressForm();
  return {
    mode: 'manual',
    sameAsKind: null,
    postalCode: form.postalCode,
    roadAddress: form.roadAddress,
    detailAddress: form.detailAddress,
  };
}