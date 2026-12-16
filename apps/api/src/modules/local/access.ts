// PHASE 5(P5-01)에서 직책과 분리된 권한 부여 기록 테이블로 교체. 직책을 받았다고 자동 권한 없음.
import type { MembershipRole, MembershipStatus, Prisma } from '@prisma/client';
import type { FastifyRequest } from 'fastify';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';

export type LocalPermissionKey =
  | 'members.approve'
  | 'members.manage'
  | 'positions.manage'
  | 'notices.manage'
  | 'documents.manage'
  | 'sms.manage'
  | 'admin.grant';

export const GRANTABLE_PERMISSION_KEYS = [
  'members.approve',
  'members.manage',
  'positions.manage',
  'notices.manage',
  'documents.manage',
  'sms.manage',
] as const satisfies readonly LocalPermissionKey[];

export type GrantableLocalPermissionKey = (typeof GRANTABLE_PERMISSION_KEYS)[number];

export type LocalAccess = {
  userId: string;
  localId: string;
  membershipId: string;
  role: MembershipRole;
  memberProfileId: string | null;
  /** 로컬 조회 시 채워짐. 미설정 시 전환기 호환으로 false 와 동일 */
  permissionGrantsEnforced?: boolean;
};

const membershipErrors = {
  PENDING: 'LOCAL_PENDING',
  REJECTED: 'LOCAL_REJECTED',
  SUSPENDED: 'LOCAL_SUSPENDED',
  WITHDRAWN: 'LOCAL_WITHDRAWN',
} satisfies Record<Exclude<MembershipStatus, 'ACTIVE'>, string>;

function forbidden(code: string) {
  return new AppError(403, code, '로컬에 접근할 수 없습니다.');
}

export function activePermissionGrantWhere(
  localId: string,
  membershipId: string,
  permissionKey: string,
  now: Date,
): Prisma.LocalPermissionGrantWhereInput {
  return {
    localId,
    membershipId,
    permissionKey,
    revokedAt: null,
    startsAt: { lte: now },
    OR: [{ endsAt: null }, { endsAt: { gt: now } }],
  };
}

export async function hasLocalPermission(
  access: LocalAccess,
  key: LocalPermissionKey,
  now = new Date(),
): Promise<boolean> {
  if (access.role === 'LOCAL_OWNER') {
    return true;
  }
  // admin.grant 는 소유자만.
  if (key === 'admin.grant') {
    return false;
  }
  const grantsEnforced = access.permissionGrantsEnforced === true;
  if (access.role === 'LOCAL_ADMIN' && !grantsEnforced) {
    return true;
  }
  const grant = await prisma.localPermissionGrant.findFirst({
    where: activePermissionGrantWhere(access.localId, access.membershipId, key, now),
    select: { id: true },
  });
  return grant !== null;
}

export async function requireLocalMember(request: FastifyRequest, localId: string): Promise<LocalAccess> {
  const userId = request.gatheringUserId;
  if (!userId) {
    throw new AppError(401, 'UNAUTHORIZED', '인증이 필요합니다.');
  }

  const membership = await prisma.localMembership.findUnique({
    where: { userId_localId: { userId, localId } },
    select: {
      id: true,
      role: true,
      status: true,
      memberProfileId: true,
      local: { select: { isActive: true, serviceEnabled: true, permissionGrantsEnforced: true } },
      user: { select: { status: true } },
    },
  });

  if (!membership?.local.isActive) {
    throw forbidden('LOCAL_NOT_MEMBER');
  }
  if (membership.user.status !== 'ACTIVE') {
    throw forbidden('LOCAL_FORBIDDEN');
  }
  if (membership.status !== 'ACTIVE') {
    throw forbidden(membershipErrors[membership.status]);
  }

  if (!membership.local.serviceEnabled) {
    throw forbidden('LOCAL_SERVICE_DISABLED');
  }

  return {
    userId,
    localId,
    membershipId: membership.id,
    role: membership.role,
    memberProfileId: membership.memberProfileId,
    permissionGrantsEnforced: membership.local.permissionGrantsEnforced,
  };
}

export async function requireLocalPermission(access: LocalAccess, key: LocalPermissionKey, now = new Date()): Promise<void> {
  if (!(await hasLocalPermission(access, key, now))) {
    throw forbidden('LOCAL_FORBIDDEN');
  }
}

type LocalRequest = FastifyRequest<{ Params: { localId: string } }>;

export async function localMemberGuard(request: LocalRequest): Promise<void> {
  request.localAccess = await requireLocalMember(request, request.params.localId);
}

export function localPermissionGuard(key: LocalPermissionKey) {
  return async (request: LocalRequest): Promise<void> => {
    const access = await requireLocalMember(request, request.params.localId);
    await requireLocalPermission(access, key);
    request.localAccess = access;
  };
}

declare module 'fastify' {
  interface FastifyRequest {
    localAccess?: LocalAccess | null;
  }
}