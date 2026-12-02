import type { MembershipRole, PrivacyVisibility } from '@prisma/client';
import { isAdminRole } from '@member/shared';

export const PRIVACY_FIELD_KEYS = [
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

export type PrivacyFieldKey = (typeof PRIVACY_FIELD_KEYS)[number];

const PRIVACY_FIELD_SET = new Set<string>(PRIVACY_FIELD_KEYS);

export const DEFAULT_PRIVACY_VISIBILITY: Record<PrivacyFieldKey, PrivacyVisibility> = {
  phone: 'MEMBERS',
  email: 'MEMBERS',
  birthDate: 'MEMBERS',
  homeAddress: 'MEMBERS',
  workAddress: 'MEMBERS',
  homePhone: 'MEMBERS',
  homeFax: 'MEMBERS',
  spouseName: 'MEMBERS',
  family: 'PRIVATE',
  companyName: 'MEMBERS',
  companyPosition: 'MEMBERS',
  companyContact: 'MEMBERS',
  photo: 'MEMBERS',
};

/** @deprecated 내부 평탄 필드용 — 상세 응답은 applyMemberProfilePrivacy 사용 */
const SENSITIVE_FIELDS = [
  'phone',
  'email',
  'birthDate',
  'homeAddress',
  'spouseName',
  'companyName',
  'companyPosition',
] as const;

export type SensitiveField = (typeof SENSITIVE_FIELDS)[number];

export function isPrivacyFieldKey(key: string): key is PrivacyFieldKey {
  return PRIVACY_FIELD_SET.has(key);
}

export function resolvePrivacyMap(
  rows: Array<{ fieldKey: string; visibility: PrivacyVisibility }>,
): Record<string, PrivacyVisibility> {
  const map: Record<string, PrivacyVisibility> = { ...DEFAULT_PRIVACY_VISIBILITY };
  for (const row of rows) {
    if (isPrivacyFieldKey(row.fieldKey)) {
      map[row.fieldKey] = row.visibility;
    }
  }
  return map;
}

export function canViewField(
  visibility: PrivacyVisibility | undefined,
  viewerRole: MembershipRole,
  isSelf: boolean,
): boolean {
  if (isSelf) return true;
  const v = visibility ?? 'MEMBERS';
  if (v === 'PRIVATE') return false;
  if (v === 'ADMINS') return isAdminRole(viewerRole);
  return true;
}

export function canViewPrivacyKey(
  key: PrivacyFieldKey,
  privacyMap: Record<string, PrivacyVisibility | undefined>,
  viewerRole: MembershipRole,
  isSelf: boolean,
): boolean {
  const visibility = privacyMap[key] ?? DEFAULT_PRIVACY_VISIBILITY[key];
  return canViewField(visibility, viewerRole, isSelf);
}

export function applyPrivacy<T extends Record<string, unknown>>(
  data: T,
  privacyMap: Record<string, PrivacyVisibility>,
  viewerRole: MembershipRole,
  isSelf: boolean,
): T {
  const next = { ...data };
  for (const field of SENSITIVE_FIELDS) {
    if (!(field in next)) continue;
    const visibility = privacyMap[field];
    if (!canViewField(visibility, viewerRole, isSelf)) {
      (next as Record<string, unknown>)[field] = null;
    }
  }
  return next;
}

export type MemberAddressView = {
  kind: string;
  postalCode: string | null;
  roadAddress: string | null;
  jibunAddress: string | null;
  detailAddress: string | null;
  sameAsKind: string | null;
  legacyText: string | null;
};

export type MemberFamilyView = {
  id: string;
  relationship: string;
  name: string;
  birthDate: string | null;
  phone: string | null;
  sortOrder: number;
};

export type MemberCompanyView = {
  id: string;
  companyName: string | null;
  position: string | null;
  industry: string | null;
  businessField: string | null;
  description: string | null;
  services: string | null;
  address: string | null;
  phone: string | null;
  fax: string | null;
  email: string | null;
  website: string | null;
  isPrimary: boolean;
  sortOrder: number;
};

export type MemberProfileDetailView = {
  id: string;
  localId: string;
  memberNumber: string | null;
  name: string;
  hanjaName: string | null;
  englishName: string | null;
  phone: string | null;
  email: string | null;
  birthDate: string | null;
  birthCalendarType: string;
  currentPositionText: string | null;
  spouseName: string | null;
  homePhone: string | null;
  homeFax: string | null;
  hobby: string | null;
  specialty: string | null;
  introduction: string | null;
  helpOffer: string | null;
  helpWanted: string | null;
  memberClass: string | null;
  hasPhoto: boolean;
  addresses: MemberAddressView[];
  companies: MemberCompanyView[];
  families: MemberFamilyView[];
};

export function applyMemberProfilePrivacy(
  view: MemberProfileDetailView,
  privacyMap: Record<string, PrivacyVisibility>,
  viewerRole: MembershipRole,
  isSelf: boolean,
): MemberProfileDetailView {
  const next: MemberProfileDetailView = {
    ...view,
    addresses: view.addresses.map((a) => ({ ...a })),
    companies: view.companies.map((c) => ({ ...c })),
    families: view.families.map((f) => ({ ...f })),
  };

  if (!canViewPrivacyKey('phone', privacyMap, viewerRole, isSelf)) next.phone = null;
  if (!canViewPrivacyKey('email', privacyMap, viewerRole, isSelf)) next.email = null;
  if (!canViewPrivacyKey('birthDate', privacyMap, viewerRole, isSelf)) next.birthDate = null;
  if (!canViewPrivacyKey('homePhone', privacyMap, viewerRole, isSelf)) next.homePhone = null;
  if (!canViewPrivacyKey('homeFax', privacyMap, viewerRole, isSelf)) next.homeFax = null;
  if (!canViewPrivacyKey('spouseName', privacyMap, viewerRole, isSelf)) next.spouseName = null;
  if (!canViewPrivacyKey('photo', privacyMap, viewerRole, isSelf)) next.hasPhoto = false;

  if (!canViewPrivacyKey('homeAddress', privacyMap, viewerRole, isSelf)) {
    for (const addr of next.addresses) {
      if (addr.kind === 'HOME') {
        addr.postalCode = null;
        addr.roadAddress = null;
        addr.jibunAddress = null;
        addr.detailAddress = null;
        addr.legacyText = null;
        addr.sameAsKind = null;
      }
    }
  }
  if (!canViewPrivacyKey('workAddress', privacyMap, viewerRole, isSelf)) {
    for (const addr of next.addresses) {
      if (addr.kind === 'WORK') {
        addr.postalCode = null;
        addr.roadAddress = null;
        addr.jibunAddress = null;
        addr.detailAddress = null;
        addr.legacyText = null;
        addr.sameAsKind = null;
      }
    }
  }

  // 우편물·선물 수신지는 발송 업무용 — 본인과 로컬 관리자만 본다.
  if (!isSelf && !isAdminRole(viewerRole)) {
    for (const addr of next.addresses) {
      if (addr.kind === 'MAIL' || addr.kind === 'GIFT') {
        addr.postalCode = null;
        addr.roadAddress = null;
        addr.jibunAddress = null;
        addr.detailAddress = null;
        addr.legacyText = null;
        addr.sameAsKind = null;
      }
    }
  }

  const showWorkAddress = canViewPrivacyKey('workAddress', privacyMap, viewerRole, isSelf);
  const showCompany = canViewPrivacyKey('companyName', privacyMap, viewerRole, isSelf);
  const showPosition = canViewPrivacyKey('companyPosition', privacyMap, viewerRole, isSelf);
  const showContact = canViewPrivacyKey('companyContact', privacyMap, viewerRole, isSelf);
  for (const company of next.companies) {
    if (!showCompany) {
      company.companyName = null;
      company.industry = null;
      company.businessField = null;
      company.description = null;
      company.services = null;
      company.address = null;
      company.website = null;
    }
    if (!showWorkAddress) company.address = null;
    if (!showPosition) company.position = null;
    if (!showContact) {
      company.phone = null;
      company.fax = null;
      company.email = null;
    }
  }

  if (!canViewPrivacyKey('family', privacyMap, viewerRole, isSelf)) {
    next.families = [];
  }

  if ('weddingAnniversary' in (next as object)) {
    delete (next as Record<string, unknown>).weddingAnniversary;
  }

  return next;
}