import type { LocalMemberClass, LocalSmsRecipientStatus, Prisma } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';

export type SmsTargetType = 'ALL' | 'YB' | 'OB' | 'SELECTED';

export type SmsTargetProfile = {
  id: string;
  name: string;
  phone: string | null;
  memberClass: LocalMemberClass | null;
};

export type SmsAudienceStats = {
  targetCount: number;
  consentedCount: number;
  excludedNoConsentCount: number;
  excludedNoPhoneCount: number;
  deliverableCount: number;
};

export type SmsRecipientPlan = {
  memberProfileId: string;
  status: LocalSmsRecipientStatus;
};

const activeMemberWhere = (localId: string): Prisma.MemberProfileWhereInput => ({
  localId,
  deletedAt: null,
  status: 'ACTIVE',
});

function hasPhone(phone: string | null | undefined): boolean {
  return typeof phone === 'string' && phone.trim().length > 0;
}

export async function loadSmsTargetProfiles(
  localId: string,
  targetType: SmsTargetType,
  memberProfileIds?: string[],
): Promise<SmsTargetProfile[]> {
  if (targetType === 'SELECTED') {
    const ids = [...new Set(memberProfileIds ?? [])];
    if (ids.length === 0) {
      throw new AppError(400, 'SMS_TARGET_EMPTY', '개별 대상을 선택해 주세요.');
    }
    const rows = await prisma.memberProfile.findMany({
      where: { ...activeMemberWhere(localId), id: { in: ids } },
      select: { id: true, name: true, phone: true, memberClass: true, membership: { select: { memberClass: true } } },
    });
    if (rows.length !== ids.length) {
      throw new AppError(400, 'SMS_TARGET_INVALID', '선택한 회원 중 일부를 찾을 수 없습니다.');
    }
    return rows.map(({ membership, ...row }) => ({ ...row, memberClass: membership?.memberClass ?? row.memberClass ?? null }));
  }

  // 권위 값은 LocalMembership.memberClass(변경 시 여기만 갱신), 없으면 프로필 값
  const cls = targetType === 'YB' ? ('YB' as const) : ('OB' as const);
  const classFilter: Prisma.MemberProfileWhereInput =
    targetType === 'YB' || targetType === 'OB'
      ? {
          OR: [
            { membership: { is: { memberClass: cls } } },
            { membership: { is: { memberClass: null } }, memberClass: cls },
            { membership: { is: null }, memberClass: cls },
          ],
        }
      : {};

  const rows = await prisma.memberProfile.findMany({
    where: { ...activeMemberWhere(localId), ...classFilter },
    select: { id: true, name: true, phone: true, memberClass: true, membership: { select: { memberClass: true } } },
    orderBy: { name: 'asc' },
  });
  return rows.map(({ membership, ...row }) => ({ ...row, memberClass: membership?.memberClass ?? row.memberClass ?? null }));
}

export async function loadConsentMap(localId: string, profileIds: string[]): Promise<Map<string, boolean>> {
  if (profileIds.length === 0) return new Map();
  const rows = await prisma.localSmsConsent.findMany({
    where: { localId, memberProfileId: { in: profileIds } },
    select: { memberProfileId: true, consented: true },
  });
  const map = new Map<string, boolean>();
  for (const row of rows) map.set(row.memberProfileId, row.consented);
  return map;
}

export function isConsented(consentMap: Map<string, boolean>, memberProfileId: string): boolean {
  return consentMap.get(memberProfileId) === true;
}

export function computeAudienceStats(
  targets: SmsTargetProfile[],
  consentMap: Map<string, boolean>,
): SmsAudienceStats {
  const targetCount = targets.length;
  let consentedCount = 0;
  let excludedNoConsentCount = 0;
  let excludedNoPhoneCount = 0;

  for (const profile of targets) {
    if (!isConsented(consentMap, profile.id)) {
      excludedNoConsentCount += 1;
      continue;
    }
    consentedCount += 1;
    if (!hasPhone(profile.phone)) excludedNoPhoneCount += 1;
  }

  const deliverableCount = consentedCount - excludedNoPhoneCount;
  return {
    targetCount,
    consentedCount,
    excludedNoConsentCount,
    excludedNoPhoneCount,
    deliverableCount,
  };
}

export function buildRecipientPlans(targets: SmsTargetProfile[], consentMap: Map<string, boolean>): SmsRecipientPlan[] {
  return targets.map((profile) => {
    if (!isConsented(consentMap, profile.id)) {
      return { memberProfileId: profile.id, status: 'SKIPPED_NO_CONSENT' as const };
    }
    if (!hasPhone(profile.phone)) {
      return { memberProfileId: profile.id, status: 'SKIPPED_NO_PHONE' as const };
    }
    return { memberProfileId: profile.id, status: 'MOCK_SENT' as const };
  });
}