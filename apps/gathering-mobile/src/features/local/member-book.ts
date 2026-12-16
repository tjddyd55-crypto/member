import { isAdminRole, type MembershipRole } from '@member/shared';
import type {
  LocalMemberProfileDetail,
  LocalMemberSearchClass,
  LocalMemberSearchField,
  LocalMemberSearchItem,
} from '../../api/client';
import { formatPhone } from '../../utils/phone';
import { LOCAL_COLORS, LOCAL_PHOTO_SIZES } from './local-tokens';

export type MemberBookListStatus = 'loading' | 'ready' | 'error' | 'resetting';

/** 상세·편집: 본인·로컬 관리자만 original, 그 외는 cropped */
export function resolveMemberBookPhotoVariant(input: {
  viewingMemberProfileId: string;
  viewerMemberProfileId: string | null;
  viewerRole: string | null;
  hasPhoto: boolean;
}): 'original' | 'cropped' {
  if (!input.hasPhoto) return 'cropped';
  const isSelf =
    input.viewerMemberProfileId != null && input.viewerMemberProfileId === input.viewingMemberProfileId;
  const role = input.viewerRole as MembershipRole | null;
  const isAdmin = role != null && isAdminRole(role);
  return isSelf || isAdmin ? 'original' : 'cropped';
}

export function shouldBlockMemberBookListPagination(
  status: MemberBookListStatus,
  loadingMore: boolean,
  nextCursor: string | null,
): boolean {
  return !nextCursor || loadingMore || status === 'loading' || status === 'resetting';
}

/** Figma 02 회원수첩 · 원본형 명부 — `LOCAL_COLORS` 단일 출처 */
export const MEMBER_BOOK_COLORS = LOCAL_COLORS;

export const MEMBER_BOOK_LIST_PHOTO = LOCAL_PHOTO_SIZES.list;
export const MEMBER_BOOK_DETAIL_PHOTO = LOCAL_PHOTO_SIZES.detail;

export const MEMBER_BOOK_SEARCH_FIELDS: ReadonlyArray<{
  id: LocalMemberSearchField;
  label: string;
}> = [
  { id: 'all', label: '전체' },
  { id: 'name', label: '이름' },
  { id: 'company', label: '회사' },
  { id: 'industry', label: '업종' },
  { id: 'service', label: '서비스' },
  { id: 'area', label: '분야' },
  { id: 'position', label: '직책' },
];

export const MEMBER_BOOK_CLASS_CHIPS: ReadonlyArray<{
  id: LocalMemberSearchClass;
  label: string;
}> = [
  { id: 'all', label: '전체' },
  { id: 'YB', label: '현역 YB' },
  { id: 'OB', label: '특우 OB' },
];

export const ADDRESS_KIND_LABEL: Record<string, string> = {
  HOME: '자택',
  WORK: '직장',
  MAIL: '우편물 수신지',
  GIFT: '선물 수신지',
};

const FAMILY_RELATIONSHIP_LABEL: Record<string, string> = {
  SPOUSE: '배우자',
  CHILD: '자녀',
  PARENT: '부모',
  OTHER: '기타',
};

export function resolveMemberBookSearchQuery(input: string): string {
  return input.trim().slice(0, 50);
}

export function buildMemberSearchParams(input: {
  q: string;
  field: LocalMemberSearchField;
  memberClass: LocalMemberSearchClass;
  cursor?: string;
  limit?: number;
}): {
  q?: string;
  field: LocalMemberSearchField;
  class: LocalMemberSearchClass;
  cursor?: string;
  limit?: number;
} {
  const q = resolveMemberBookSearchQuery(input.q);
  return {
    ...(q ? { q } : {}),
    field: input.field,
    class: input.memberClass,
    ...(input.cursor ? { cursor: input.cursor } : {}),
    ...(input.limit != null ? { limit: input.limit } : {}),
  };
}

export function memberClassLabel(memberClass: LocalMemberSearchItem['memberClass']): string | null {
  if (memberClass === 'YB') return '현역 YB';
  if (memberClass === 'OB') return '특우 OB';
  return null;
}

export function formatMemberBookClassPosition(item: Pick<LocalMemberSearchItem, 'memberClass' | 'position'>) {
  const parts: string[] = [];
  const classLabel = memberClassLabel(item.memberClass);
  if (classLabel) parts.push(classLabel);
  const position = item.position?.trim();
  if (position) parts.push(position);
  return parts.join(' · ');
}

export function formatMemberBookCompanyLine(
  item: Pick<LocalMemberSearchItem, 'primaryCompany'>,
): string | null {
  const company = item.primaryCompany;
  if (!company) return null;
  const parts: string[] = [];
  const name = company.name?.trim();
  if (name) parts.push(name);
  return parts.length ? parts.join(' · ') : null;
}

export type MemberBookListRowLines = {
  name: string;
  classLine: string | null;
  companyLine: string | null;
  metaLine: string | null;
};

/** Figma 02 목록 행 — API가 내려준 필드만, 빈 값·undefined 문자열 없음 */
export function buildMemberBookRowLines(item: LocalMemberSearchItem): MemberBookListRowLines {
  const name = item.name?.trim();
  const classLine = formatMemberBookClassPosition(item);
  const companyLine = formatMemberBookCompanyLine(item);
  const metaLine = formatMemberBookListContactLine(item);
  return {
    name: name || '',
    classLine: classLine || null,
    companyLine,
    metaLine,
  };
}

export function buildMemberBookListAccessibilityLabel(
  item: LocalMemberSearchItem,
  lines: MemberBookListRowLines = buildMemberBookRowLines(item),
): string {
  const parts = [lines.name, lines.classLine, lines.companyLine].filter((part) => part?.trim());
  return parts.length > 0 ? parts.join(' ') : item.name;
}

export function formatMemberBookListSecondary(item: LocalMemberSearchItem): string | null {
  const industry = item.primaryCompany?.industry?.trim();
  return industry || null;
}

export function formatMemberBookListContactLine(
  item: Pick<LocalMemberSearchItem, 'phone' | 'birthDate' | 'birthCalendarType' | 'joinedAt' | 'memberNumber'>,
): string | null {
  const parts: string[] = [];
  const phone = formatMemberBookPhoneDisplay(item.phone);
  if (phone) parts.push(phone);
  const birth = item.birthDate
    ? formatBirthLine({
        birthDate: item.birthDate,
        birthCalendarType: item.birthCalendarType ?? 'SOLAR',
      })
    : null;
  if (birth) parts.push(birth);
  const joined = item.joinedAt?.trim();
  if (joined) parts.push(`가입 ${joined}`);
  const number = item.memberNumber?.trim();
  if (number) parts.push(number);
  return parts.length ? parts.join(' · ') : null;
}

export function formatDisplayName(profile: Pick<LocalMemberProfileDetail, 'name' | 'hanjaName' | 'englishName'>) {
  const parts = [profile.name.trim()];
  const hanja = profile.hanjaName?.trim();
  const english = profile.englishName?.trim();
  if (hanja) parts.push(`(${hanja})`);
  if (english) parts.push(english);
  return parts.join(' ');
}

export function formatBirthLine(profile: Pick<LocalMemberProfileDetail, 'birthDate' | 'birthCalendarType'>) {
  if (!profile.birthDate) return null;
  const calendar =
    profile.birthCalendarType === 'LUNAR' ? '음력' : profile.birthCalendarType === 'SOLAR' ? '양력' : null;
  return calendar ? `${profile.birthDate} (${calendar})` : profile.birthDate;
}

export function familyRelationshipLabel(relationship: string) {
  return FAMILY_RELATIONSHIP_LABEL[relationship] ?? relationship;
}

export function formatStructuredAddress(input: {
  postalCode: string | null;
  roadAddress: string | null;
  jibunAddress: string | null;
  detailAddress: string | null;
  legacyText: string | null;
}): string | null {
  const structured = [
    input.postalCode ? `(${input.postalCode})` : null,
    input.roadAddress,
    input.jibunAddress ? `[지번] ${input.jibunAddress}` : null,
    input.detailAddress,
  ]
    .filter(Boolean)
    .join(' ');
  const legacy = input.legacyText?.trim();
  const line = structured.trim() || legacy;
  return line || null;
}

export function isAddressVisible(input: {
  postalCode: string | null;
  roadAddress: string | null;
  jibunAddress: string | null;
  detailAddress: string | null;
  legacyText: string | null;
}): boolean {
  return !!formatStructuredAddress(input);
}

export function visibleAddresses(profile: LocalMemberProfileDetail) {
  return profile.addresses
    .filter(isAddressVisible)
    .map((address) => ({
      kind: address.kind,
      label: ADDRESS_KIND_LABEL[address.kind] ?? address.kind,
      text: formatStructuredAddress(address)!,
    }));
}

export function visibleCompanies(profile: LocalMemberProfileDetail) {
  return profile.companies.filter((company) => company.companyName?.trim());
}

export function visibleFamilies(profile: LocalMemberProfileDetail) {
  return profile.families.filter((family) => family.name?.trim());
}

export function memberBookTelHref(phone: string | null | undefined): string | null {
  if (!phone?.trim()) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 8) return null;
  return `tel:${digits}`;
}

export function formatMemberBookPhoneDisplay(phone: string | null | undefined): string | null {
  if (!phone?.trim()) return null;
  return formatPhone(phone);
}