import type { MemberAddressKind, MembershipRole, PrivacyVisibility } from '@prisma/client';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { ensureMembershipProfile } from './membership-profile.js';
import {
  DEFAULT_PRIVACY_VISIBILITY,
  PRIVACY_FIELD_KEYS,
  applyMemberProfilePrivacy,
  isPrivacyFieldKey,
  resolvePrivacyMap,
  type MemberProfileDetailView,
} from '../../services/privacy.js';
import { localMemberGuard } from './access.js';
import { registerMemberProfileEditRoutes } from './member-profile-edit.js';

type LocalParams = { Params: { localId: string } };
type MemberRoute = { Params: { localId: string; memberProfileId: string } };

const privacyBodySchema = z
  .object({
    fields: z.record(z.enum(['MEMBERS', 'ADMINS', 'PRIVATE'])),
  })
  .strict();

function profileNotFound() {
  return new AppError(404, 'LOCAL_PROFILE_NOT_FOUND', '회원 프로필을 찾을 수 없습니다.');
}

function profileNotLinked() {
  return new AppError(404, 'MEMBER_PROFILE_NOT_LINKED', '연결된 회원 프로필이 없습니다.');
}

function formatDate(value: Date | null | undefined): string | null {
  if (!value) return null;
  return value.toISOString().slice(0, 10);
}

function serializeAddress(
  kind: MemberAddressKind,
  row: {
    postalCode: string | null;
    roadAddress: string | null;
    jibunAddress: string | null;
    detailAddress: string | null;
    sameAsKind: MemberAddressKind | null;
  } | undefined,
  legacyText: string | null,
) {
  const hasStructured = !!(row?.roadAddress || row?.jibunAddress || row?.detailAddress || row?.postalCode);
  return {
    kind,
    postalCode: row?.postalCode ?? null,
    roadAddress: hasStructured ? (row?.roadAddress ?? null) : null,
    jibunAddress: row?.jibunAddress ?? null,
    detailAddress: row?.detailAddress ?? null,
    sameAsKind: row?.sameAsKind ?? null,
    legacyText: hasStructured ? null : legacyText,
  };
}

async function loadMemberBundle(localId: string, memberProfileId: string) {
  const profile = await prisma.memberProfile.findFirst({
    where: { id: memberProfileId, localId, deletedAt: null, status: 'ACTIVE' },
    select: {
      id: true,
      localId: true,
      memberNumber: true,
      name: true,
      hanjaName: true,
      englishName: true,
      phone: true,
      email: true,
      birthDate: true,
      birthCalendarType: true,
      currentPositionText: true,
      spouseName: true,
      homeAddress: true,
      homePhone: true,
      homeFax: true,
      hobby: true,
      specialty: true,
      introduction: true,
      helpOffer: true,
      helpWanted: true,
      photoOriginalFileId: true,
      profileImageFileId: true,
      memberClass: true,
      membership: { select: { memberClass: true, userId: true } },
      addresses: true,
      companies: {
        orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
      },
      families: {
        where: { deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      },
      privacySettings: { select: { fieldKey: true, visibility: true } },
    },
  });
  if (!profile) throw profileNotFound();
  return profile;
}

function buildMemberView(profile: Awaited<ReturnType<typeof loadMemberBundle>>): MemberProfileDetailView {
  const byKind = new Map(profile.addresses.map((a) => [a.kind, a]));
  const primary = profile.companies.find((c) => c.isPrimary) ?? profile.companies[0];
  const workLegacy = primary?.address ?? null;

  const addresses = (['HOME', 'WORK', 'MAIL', 'GIFT'] as const).map((kind) => {
    const legacy =
      kind === 'HOME' ? profile.homeAddress
      : kind === 'WORK' ? workLegacy
      : null;
    return serializeAddress(kind, byKind.get(kind), legacy);
  });

  return {
    id: profile.id,
    localId: profile.localId,
    memberNumber: profile.memberNumber,
    name: profile.name,
    hanjaName: profile.hanjaName,
    englishName: profile.englishName,
    phone: profile.phone,
    email: profile.email,
    birthDate: formatDate(profile.birthDate),
    birthCalendarType: profile.birthCalendarType,
    currentPositionText: profile.currentPositionText,
    spouseName: profile.spouseName,
    homePhone: profile.homePhone,
    homeFax: profile.homeFax,
    hobby: profile.hobby,
    specialty: profile.specialty,
    introduction: profile.introduction,
    helpOffer: profile.helpOffer,
    helpWanted: profile.helpWanted,
    memberClass: profile.membership?.memberClass ?? profile.memberClass ?? null,
    hasPhoto: !!(profile.photoOriginalFileId ?? profile.profileImageFileId),
    addresses,
    companies: profile.companies.map((c) => ({
      id: c.id,
      companyName: c.companyName,
      position: c.position,
      industry: c.industry,
      businessField: c.businessField,
      description: c.description,
      services: c.services,
      address: c.address,
      phone: c.phone,
      fax: c.fax,
      email: c.email,
      website: c.website,
      isPrimary: c.isPrimary,
      sortOrder: c.sortOrder,
    })),
    families: profile.families.map((f) => ({
      id: f.id,
      relationship: f.relationship,
      name: f.name,
      birthDate: formatDate(f.birthDate),
      phone: f.phone,
      sortOrder: f.sortOrder,
    })),
  };
}

async function getMemberDetail(
  localId: string,
  memberProfileId: string,
  viewerUserId: string,
  viewerRole: MembershipRole,
  viewerProfileId: string | null,
) {
  const bundle = await loadMemberBundle(localId, memberProfileId);
  const isSelf = bundle.membership?.userId === viewerUserId
    || viewerProfileId === memberProfileId;
  const privacyMap = resolvePrivacyMap(bundle.privacySettings);
  const base = buildMemberView(bundle);
  return applyMemberProfilePrivacy(base, privacyMap, viewerRole, isSelf);
}

async function getMyProfile(localId: string, memberProfileId: string) {
  const bundle = await loadMemberBundle(localId, memberProfileId);
  const privacyMap = resolvePrivacyMap(bundle.privacySettings);
  const profile = buildMemberView(bundle);
  const privacySettings = PRIVACY_FIELD_KEYS.map((fieldKey) => ({
    fieldKey,
    visibility: (privacyMap[fieldKey] ?? DEFAULT_PRIVACY_VISIBILITY[fieldKey]) as PrivacyVisibility,
  }));
  return { profile, privacySettings };
}

async function updateMyPrivacy(
  localId: string,
  memberProfileId: string,
  actorUserId: string,
  fields: Record<string, PrivacyVisibility>,
) {
  const keys = Object.keys(fields);
  const invalid = keys.filter((k) => !isPrivacyFieldKey(k));
  if (invalid.length > 0) {
    throw new AppError(400, 'LOCAL_PRIVACY_INVALID_FIELD', '허용되지 않은 공개 범위 필드입니다.', {
      invalidKeys: invalid,
    });
  }

  const owned = await prisma.memberProfile.findFirst({
    where: { id: memberProfileId, localId, deletedAt: null },
    select: { id: true },
  });
  if (!owned) throw profileNotFound();

  await prisma.$transaction(async (tx) => {
    for (const [fieldKey, visibility] of Object.entries(fields)) {
      await tx.privacySetting.upsert({
        where: { memberProfileId_fieldKey: { memberProfileId, fieldKey } },
        create: { localId, memberProfileId, fieldKey, visibility },
        update: { visibility },
      });
    }
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_PRIVACY_UPDATED',
        localId,
        actorUserId,
        targetType: 'MemberProfile',
        targetId: memberProfileId,
        metaJson: JSON.stringify({ fieldKeys: keys }),
      },
    });
  });

  const rows = await prisma.privacySetting.findMany({
    where: { memberProfileId, localId },
    select: { fieldKey: true, visibility: true },
  });
  const privacyMap = resolvePrivacyMap(rows);
  return PRIVACY_FIELD_KEYS.map((fieldKey) => ({
    fieldKey,
    visibility: privacyMap[fieldKey],
  }));
}

export const localMemberProfileRoutes: FastifyPluginAsync = async (app) => {
  const memberAuth = { preHandler: [app.authenticateGathering, localMemberGuard] };

  app.get<MemberRoute>('/api/local/:localId/members/:memberProfileId', memberAuth, async (request) => {
    const access = request.localAccess!;
    return getMemberDetail(
      request.params.localId,
      request.params.memberProfileId,
      access.userId,
      access.role,
      access.memberProfileId,
    );
  });

  app.get<LocalParams>('/api/local/:localId/me/profile', memberAuth, async (request) => {
    const access = request.localAccess!;
    let memberProfileId = access.memberProfileId;
    if (!memberProfileId) {
      // 승인됐지만 프로필이 연결되지 않은 기존 회원: 내 정보를 열 때 연결한다.
      memberProfileId = await prisma.$transaction((tx) =>
        ensureMembershipProfile(tx, request.params.localId, access.membershipId),
      );
    }
    if (!memberProfileId) throw profileNotLinked();
    return getMyProfile(request.params.localId, memberProfileId);
  });

  app.put<LocalParams>('/api/local/:localId/me/privacy', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    const body = privacyBodySchema.parse(request.body);
    const privacySettings = await updateMyPrivacy(
      request.params.localId,
      access.memberProfileId,
      access.userId,
      body.fields,
    );
    return { privacySettings };
  });

  await registerMemberProfileEditRoutes(app);
};