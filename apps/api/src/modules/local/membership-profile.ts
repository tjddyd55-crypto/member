import type { Prisma } from '@prisma/client';

/**
 * 승인된 로컬 멤버십에 회원수첩 프로필(MemberProfile)을 연결한다.
 * - 멤버십에 이미 프로필이 있으면 그대로 둔다.
 * - 같은 로컬에 같은 사용자 소유의 프로필이 있고 다른 멤버십에 연결되지 않았으면 그것을 연결한다.
 * - 없을 때만 본인이 앱에 입력한 정보(이름, 전화번호, 생년월일, 이메일)로 새로 만든다.
 * - 연결되지 않은 기존 회원수첩 기록(userId 없음)은 자동 연결하지 않는다(관리자 확인 연결 유지).
 * 결혼기념일·배우자 정보는 넣지 않는다.
 */
export async function ensureMembershipProfile(
  tx: Prisma.TransactionClient,
  localId: string,
  membershipId: string,
): Promise<string | null> {
  const membership = await tx.localMembership.findUnique({
    where: { id: membershipId, localId },
    select: {
      userId: true,
      status: true,
      memberClass: true,
      joinedAt: true,
      memberProfileId: true,
      user: {
        select: {
          phone: true,
          email: true,
          gatheringProfile: { select: { displayName: true, birthDate: true } },
        },
      },
    },
  });
  if (!membership || membership.status !== 'ACTIVE') return membership?.memberProfileId ?? null;
  if (membership.memberProfileId) return membership.memberProfileId;

  const own = await tx.memberProfile.findFirst({
    where: { localId, userId: membership.userId, deletedAt: null, membership: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true, memberClass: true },
  });

  let profileId: string;
  if (own) {
    profileId = own.id;
    if (!own.memberClass && membership.memberClass) {
      await tx.memberProfile.update({
        where: { id: own.id },
        data: { memberClass: membership.memberClass },
      });
    }
  } else {
    const created = await tx.memberProfile.create({
      data: {
        localId,
        userId: membership.userId,
        name: membership.user.gatheringProfile?.displayName?.trim() || '이름 미입력',
        phone: membership.user.phone,
        email: membership.user.email,
        birthDate: membership.user.gatheringProfile?.birthDate ?? null,
        joinedAt: membership.joinedAt,
        memberClass: membership.memberClass,
        status: 'ACTIVE',
      },
      select: { id: true },
    });
    profileId = created.id;
  }

  const linked = await tx.localMembership.updateMany({
    where: { id: membershipId, localId, memberProfileId: null },
    data: { memberProfileId: profileId },
  });
  if (!linked.count) {
    const current = await tx.localMembership.findUnique({
      where: { id: membershipId },
      select: { memberProfileId: true },
    });
    return current?.memberProfileId ?? null;
  }
  await tx.auditLog.create({
    data: {
      localId,
      actorUserId: membership.userId,
      action: 'LOCAL_PROFILE_AUTO_LINKED',
      targetType: 'LocalMembership',
      targetId: membershipId,
      metaJson: JSON.stringify({ membershipId, memberProfileId: profileId, created: !own }),
    },
  });
  return profileId;
}
