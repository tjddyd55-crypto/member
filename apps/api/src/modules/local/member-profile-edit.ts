import type { BirthCalendarType, MemberAddressKind, Prisma } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { localMemberGuard } from './access.js';

type LocalParams = { Params: { localId: string } };
type AddressParams = { Params: { localId: string; kind: MemberAddressKind } };
type FamilyParams = { Params: { localId: string; id: string } };
type CompanyParams = { Params: { localId: string; id: string } };

const PROFILE_LOCKED_KEYS = new Set([
  'memberNumber',
  'phone',
  'name',
  'joinedAt',
  'status',
  'localId',
  'userId',
  'adminMemo',
  'currentPositionText',
  'memberClass',
  'role',
  'photoOriginalFileId',
  'profileImageFileId',
  'photoCropX',
  'photoCropY',
  'photoCropWidth',
  'photoCropHeight',
  'photoUpdatedAt',
  'weddingAnniversary',
  'id',
  'createdAt',
  'updatedAt',
  'deletedAt',
  'membershipCategoryId',
  'homeAddress',
]);

const EDITABLE_PROFILE_KEYS = [
  'hanjaName',
  'englishName',
  'email',
  'birthDate',
  'birthCalendarType',
  'homePhone',
  'homeFax',
  'spouseName',
  'hobby',
  'specialty',
  'introduction',
  'helpOffer',
  'helpWanted',
] as const;

const optionalText = (max: number) => z.union([z.string().trim().max(max), z.literal(''), z.null()]).optional();

const profilePatchSchema = z
  .object({
    hanjaName: optionalText(80),
    englishName: optionalText(120),
    email: z.union([z.string().trim().email().max(200), z.literal(''), z.null()]).optional(),
    birthDate: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()]).optional(),
    birthCalendarType: z.enum(['SOLAR', 'LUNAR']).optional(),
    homePhone: optionalText(30),
    homeFax: optionalText(30),
    spouseName: optionalText(80),
    hobby: optionalText(500),
    specialty: optionalText(500),
    introduction: optionalText(4000),
    helpOffer: optionalText(2000),
    helpWanted: optionalText(2000),
  })
  .strict();

const addressKindParam = z.enum(['HOME', 'WORK', 'MAIL', 'GIFT']);
const postalCodeSchema = z.string().regex(/^\d{5}$/);

const addressBodySchema = z.union([
  z
    .object({
      sameAsKind: z.enum(['HOME', 'WORK']),
    })
    .strict(),
  z
    .object({
      postalCode: postalCodeSchema,
      roadAddress: z.string().trim().min(1).max(500),
      jibunAddress: optionalText(500),
      detailAddress: optionalText(300),
    })
    .strict(),
]);

const FAMILY_RELATIONSHIPS = ['SPOUSE', 'CHILD', 'PARENT', 'OTHER'] as const;
const familyForbiddenKeys = new Set(['weddingAnniversary', 'spouseBirthday', 'consentAt', 'consentByUserId']);

const familyCreateSchema = z
  .object({
    relationship: z.enum(FAMILY_RELATIONSHIPS),
    name: z.string().trim().min(1).max(100),
    birthDate: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()]).optional(),
    consent: z.literal(true),
  })
  .strict();

const familyPatchSchema = z
  .object({
    relationship: z.enum(FAMILY_RELATIONSHIPS).optional(),
    name: z.string().trim().min(1).max(100).optional(),
    birthDate: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()]).optional(),
  })
  .strict();

const companyBodySchema = z
  .object({
    companyName: z.string().trim().min(1).max(200),
    position: optionalText(120),
    industry: optionalText(120),
    businessField: optionalText(200),
    description: optionalText(4000),
    services: optionalText(4000),
    address: optionalText(500),
    phone: optionalText(30),
    fax: optionalText(30),
    email: z.union([z.string().trim().email().max(200), z.literal(''), z.null()]).optional(),
    website: optionalText(300),
    isPrimary: z.boolean().optional(),
  })
  .strict();

const companyPatchSchema = companyBodySchema.partial().extend({
  companyName: z.string().trim().min(1).max(200).optional(),
});

const companyOrderSchema = z.object({ ids: z.array(z.string().min(1)).min(1).max(10) }).strict();

const MAX_COMPANIES = 10;

const HISTORY_ACTIONS = [
  'MEMBER_PROFILE_UPDATED',
  'MEMBER_ADDRESS_UPDATED',
  'MEMBER_FAMILY_CREATED',
  'MEMBER_FAMILY_UPDATED',
  'MEMBER_FAMILY_DELETED',
  'MEMBER_COMPANY_CREATED',
  'MEMBER_COMPANY_UPDATED',
  'MEMBER_COMPANY_DELETED',
  'MEMBER_COMPANY_ORDER_UPDATED',
] as const;

function profileNotLinked() {
  return new AppError(404, 'MEMBER_PROFILE_NOT_LINKED', '연결된 회원 프로필이 없습니다.');
}

function rejectLockedKeys(body: Record<string, unknown>) {
  const keys = Object.keys(body);
  const locked = keys.filter((k) => PROFILE_LOCKED_KEYS.has(k));
  if (locked.length > 0) {
    throw new AppError(400, 'FIELD_LOCKED', '수정할 수 없는 필드입니다.', { fields: locked });
  }
}

function rejectFamilyForbidden(body: Record<string, unknown>) {
  const forbidden = Object.keys(body).filter((k) => familyForbiddenKeys.has(k));
  if (forbidden.length > 0) {
    throw new AppError(400, 'FIELD_LOCKED', '수정할 수 없는 필드입니다.', { fields: forbidden });
  }
}

export function emptyToNull(value: string | null | undefined): string | null | undefined {
  if (value === '') return null;
  return value;
}

export function parseStrictCalendarDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const d = new Date(`${value}T12:00:00.000Z`);
  if (Number.isNaN(d.getTime())) {
    throw new AppError(400, 'INVALID_DATE', '날짜 형식이 올바르지 않습니다.');
  }
  if (d.toISOString().slice(0, 10) !== value) {
    throw new AppError(400, 'INVALID_DATE', '날짜 형식이 올바르지 않습니다.');
  }
  return d;
}

function changedStringKeys(
  before: Record<string, string | null | undefined>,
  after: Record<string, string | null | undefined>,
  keys: string[],
): string[] {
  const changed: string[] = [];
  for (const key of keys) {
    const a = before[key] ?? null;
    const b = after[key] ?? null;
    if (a !== b) changed.push(key);
  }
  return changed;
}

export async function writeAudit(
  tx: Prisma.TransactionClient,
  data: {
    localId: string;
    actorUserId: string;
    action: string;
    targetType: string;
    targetId: string;
    fields: string[];
  },
) {
  await tx.auditLog.create({
    data: {
      localId: data.localId,
      actorUserId: data.actorUserId,
      action: data.action,
      targetType: data.targetType,
      targetId: data.targetId,
      metaJson: JSON.stringify({ fields: data.fields }),
    },
  });
}

async function assertFamilyOwned(localId: string, memberProfileId: string, familyId: string) {
  const row = await prisma.memberFamily.findFirst({
    where: { id: familyId, localId, memberProfileId, deletedAt: null },
    select: { id: true },
  });
  if (!row) throw new AppError(404, 'MEMBER_FAMILY_NOT_FOUND', '가족 정보를 찾을 수 없습니다.');
}

async function assertCompanyOwned(localId: string, memberProfileId: string, companyId: string) {
  const row = await prisma.memberCompany.findFirst({
    where: { id: companyId, localId, memberProfileId },
    select: { id: true },
  });
  if (!row) throw new AppError(404, 'MEMBER_COMPANY_NOT_FOUND', '사업체 정보를 찾을 수 없습니다.');
}

async function patchMyProfile(
  localId: string,
  memberProfileId: string,
  actorUserId: string,
  raw: Record<string, unknown>,
) {
  rejectLockedKeys(raw);
  const body = profilePatchSchema.parse(raw);
  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw new AppError(400, 'EMPTY_UPDATE', '변경할 필드가 없습니다.');
  }

  const current = await prisma.memberProfile.findFirst({
    where: { id: memberProfileId, localId, deletedAt: null },
    select: {
      hanjaName: true,
      englishName: true,
      email: true,
      birthDate: true,
      birthCalendarType: true,
      homePhone: true,
      homeFax: true,
      spouseName: true,
      hobby: true,
      specialty: true,
      introduction: true,
      helpOffer: true,
      helpWanted: true,
    },
  });
  if (!current) throw new AppError(404, 'LOCAL_PROFILE_NOT_FOUND', '회원 프로필을 찾을 수 없습니다.');

  const update: Prisma.MemberProfileUpdateInput = {};
  const afterSnapshot: Record<string, string | null | undefined> = {};
  const beforeSnapshot: Record<string, string | null | undefined> = {};

  for (const key of EDITABLE_PROFILE_KEYS) {
    const cur = current[key];
    beforeSnapshot[key] =
      key === 'birthDate' ? (cur instanceof Date ? cur.toISOString().slice(0, 10) : null)
      : key === 'birthCalendarType' ? (cur as BirthCalendarType | undefined)
      : (cur as string | null | undefined);
  }

  if (body.hanjaName !== undefined) update.hanjaName = emptyToNull(body.hanjaName) as string | null;
  if (body.englishName !== undefined) update.englishName = emptyToNull(body.englishName) as string | null;
  if (body.email !== undefined) update.email = emptyToNull(body.email) as string | null;
  if (body.birthDate !== undefined) update.birthDate = parseStrictCalendarDate(body.birthDate ?? null);
  if (body.birthCalendarType !== undefined) update.birthCalendarType = body.birthCalendarType;
  if (body.homePhone !== undefined) update.homePhone = emptyToNull(body.homePhone) as string | null;
  if (body.homeFax !== undefined) update.homeFax = emptyToNull(body.homeFax) as string | null;
  if (body.spouseName !== undefined) update.spouseName = emptyToNull(body.spouseName) as string | null;
  if (body.hobby !== undefined) update.hobby = emptyToNull(body.hobby) as string | null;
  if (body.specialty !== undefined) update.specialty = emptyToNull(body.specialty) as string | null;
  if (body.introduction !== undefined) update.introduction = emptyToNull(body.introduction) as string | null;
  if (body.helpOffer !== undefined) update.helpOffer = emptyToNull(body.helpOffer) as string | null;
  if (body.helpWanted !== undefined) update.helpWanted = emptyToNull(body.helpWanted) as string | null;

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.memberProfile.update({
      where: { id: memberProfileId },
      data: update,
      select: {
        hanjaName: true,
        englishName: true,
        email: true,
        birthDate: true,
        birthCalendarType: true,
        homePhone: true,
        homeFax: true,
        spouseName: true,
        hobby: true,
        specialty: true,
        introduction: true,
        helpOffer: true,
        helpWanted: true,
      },
    });

    for (const key of EDITABLE_PROFILE_KEYS) {
      const val = row[key];
      afterSnapshot[key] =
        key === 'birthDate' ? (val instanceof Date ? val.toISOString().slice(0, 10) : null)
        : key === 'birthCalendarType' ? (val as BirthCalendarType)
        : (val as string | null | undefined);
    }

    const fields = changedStringKeys(beforeSnapshot, afterSnapshot, keys);
    if (fields.length > 0) {
      await writeAudit(tx, {
        localId,
        actorUserId,
        action: 'MEMBER_PROFILE_UPDATED',
        targetType: 'MemberProfile',
        targetId: memberProfileId,
        fields,
      });
    }
    return row;
  });

  return { profile: updated };
}

async function upsertAddress(
  localId: string,
  memberProfileId: string,
  actorUserId: string,
  kind: MemberAddressKind,
  raw: Record<string, unknown>,
) {
  const body = addressBodySchema.parse(raw);
  const fieldKeys: string[] = [`address:${kind}`];

  if ('sameAsKind' in body) {
    if (body.sameAsKind === kind) {
      throw new AppError(400, 'ADDRESS_SAME_AS_SELF', '자기 자신과 동일한 주소를 지정할 수 없습니다.');
    }
    if (kind === 'MAIL' || kind === 'GIFT') {
      throw new AppError(400, 'ADDRESS_SAME_AS_INVALID', '이 주소 종류에는 동일 주소 지정을 사용할 수 없습니다.');
    }

    await prisma.$transaction(async (tx) => {
      await tx.memberAddress.upsert({
        where: { memberProfileId_kind: { memberProfileId, kind } },
        create: {
          localId,
          memberProfileId,
          kind,
          sameAsKind: body.sameAsKind,
          postalCode: null,
          roadAddress: null,
          jibunAddress: null,
          detailAddress: null,
        },
        update: {
          sameAsKind: body.sameAsKind,
          postalCode: null,
          roadAddress: null,
          jibunAddress: null,
          detailAddress: null,
        },
      });
      await writeAudit(tx, {
        localId,
        actorUserId,
        action: 'MEMBER_ADDRESS_UPDATED',
        targetType: 'MemberProfile',
        targetId: memberProfileId,
        fields: fieldKeys,
      });
    });
    return { kind, sameAsKind: body.sameAsKind };
  }

  const detailAddress = emptyToNull(body.detailAddress) as string | null | undefined;
  const jibunAddress = emptyToNull(body.jibunAddress) as string | null | undefined;

  await prisma.$transaction(async (tx) => {
    await tx.memberAddress.upsert({
      where: { memberProfileId_kind: { memberProfileId, kind } },
      create: {
        localId,
        memberProfileId,
        kind,
        postalCode: body.postalCode,
        roadAddress: body.roadAddress,
        jibunAddress: jibunAddress ?? null,
        detailAddress: detailAddress ?? null,
        sameAsKind: null,
      },
      update: {
        postalCode: body.postalCode,
        roadAddress: body.roadAddress,
        jibunAddress: jibunAddress ?? null,
        detailAddress: detailAddress ?? null,
        sameAsKind: null,
      },
    });
    await writeAudit(tx, {
      localId,
      actorUserId,
      action: 'MEMBER_ADDRESS_UPDATED',
      targetType: 'MemberProfile',
      targetId: memberProfileId,
      fields: fieldKeys,
    });
  });

  return {
    kind,
    postalCode: body.postalCode,
    roadAddress: body.roadAddress,
    jibunAddress: jibunAddress ?? null,
    detailAddress: detailAddress ?? null,
    sameAsKind: null,
  };
}

async function deleteAddress(localId: string, memberProfileId: string, actorUserId: string, kind: MemberAddressKind) {
  await prisma.$transaction(async (tx) => {
    await tx.memberAddress.deleteMany({ where: { memberProfileId, localId, kind } });
    if (kind === 'HOME') {
      await tx.memberProfile.update({
        where: { id: memberProfileId },
        data: { homeAddress: null },
      });
    }
    if (kind === 'WORK') {
      const primary = await tx.memberCompany.findFirst({
        where: { memberProfileId, localId, isPrimary: true },
        select: { id: true },
      });
      if (primary) {
        await tx.memberCompany.update({
          where: { id: primary.id },
          data: { address: null },
        });
      }
    }
    await writeAudit(tx, {
      localId,
      actorUserId,
      action: 'MEMBER_ADDRESS_UPDATED',
      targetType: 'MemberProfile',
      targetId: memberProfileId,
      fields: [`address:${kind}:deleted`],
    });
  });
  return { deleted: true, kind };
}

async function createFamily(
  localId: string,
  memberProfileId: string,
  actorUserId: string,
  raw: Record<string, unknown>,
) {
  rejectFamilyForbidden(raw);
  if (!('consent' in raw) || raw.consent !== true) {
    throw new AppError(400, 'FAMILY_CONSENT_REQUIRED', '가족 정보 등록에 동의가 필요합니다.');
  }
  const body = familyCreateSchema.parse(raw);
  const birthDate = parseStrictCalendarDate(body.birthDate ?? null);
  const now = new Date();

  const family = await prisma.$transaction(async (tx) => {
    const maxOrder = await tx.memberFamily.aggregate({
      where: { memberProfileId, localId, deletedAt: null },
      _max: { sortOrder: true },
    });
    const sortOrder = (maxOrder._max.sortOrder ?? -1) + 1;
    const row = await tx.memberFamily.create({
      data: {
        localId,
        memberProfileId,
        relationship: body.relationship,
        name: body.name,
        birthDate: birthDate ?? null,
        consentAt: now,
        consentByUserId: actorUserId,
        sortOrder,
      },
    });
    await writeAudit(tx, {
      localId,
      actorUserId,
      action: 'MEMBER_FAMILY_CREATED',
      targetType: 'MemberFamily',
      targetId: row.id,
      fields: ['relationship', 'name', ...(body.birthDate !== undefined ? ['birthDate'] : [])],
    });
    return row;
  });

  return {
    family: {
      id: family.id,
      relationship: family.relationship,
      name: family.name,
      birthDate: family.birthDate ? family.birthDate.toISOString().slice(0, 10) : null,
    },
  };
}

async function patchFamily(
  localId: string,
  memberProfileId: string,
  actorUserId: string,
  familyId: string,
  raw: Record<string, unknown>,
) {
  rejectFamilyForbidden(raw);
  await assertFamilyOwned(localId, memberProfileId, familyId);
  const body = familyPatchSchema.parse(raw);
  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw new AppError(400, 'EMPTY_UPDATE', '변경할 필드가 없습니다.');
  }

  const data: Prisma.MemberFamilyUpdateInput = {};
  const fields: string[] = [];
  if (body.relationship !== undefined) {
    data.relationship = body.relationship;
    fields.push('relationship');
  }
  if (body.name !== undefined) {
    data.name = body.name;
    fields.push('name');
  }
  if (body.birthDate !== undefined) {
    data.birthDate = parseStrictCalendarDate(body.birthDate ?? null);
    fields.push('birthDate');
  }

  const family = await prisma.$transaction(async (tx) => {
    const row = await tx.memberFamily.update({
      where: { id: familyId },
      data,
    });
    await writeAudit(tx, {
      localId,
      actorUserId,
      action: 'MEMBER_FAMILY_UPDATED',
      targetType: 'MemberFamily',
      targetId: familyId,
      fields,
    });
    return row;
  });

  return {
    family: {
      id: family.id,
      relationship: family.relationship,
      name: family.name,
      birthDate: family.birthDate ? family.birthDate.toISOString().slice(0, 10) : null,
    },
  };
}

async function deleteFamily(localId: string, memberProfileId: string, actorUserId: string, familyId: string) {
  await assertFamilyOwned(localId, memberProfileId, familyId);
  await prisma.$transaction(async (tx) => {
    await tx.memberFamily.update({
      where: { id: familyId },
      data: { deletedAt: new Date() },
    });
    await writeAudit(tx, {
      localId,
      actorUserId,
      action: 'MEMBER_FAMILY_DELETED',
      targetType: 'MemberFamily',
      targetId: familyId,
      fields: ['deletedAt'],
    });
  });
  return { deleted: true, id: familyId };
}

async function countCompanies(memberProfileId: string, localId: string) {
  return prisma.memberCompany.count({ where: { memberProfileId, localId } });
}

async function ensureSinglePrimary(
  tx: Prisma.TransactionClient,
  localId: string,
  memberProfileId: string,
  primaryId: string,
) {
  await tx.memberCompany.updateMany({
    where: { memberProfileId, localId, id: { not: primaryId } },
    data: { isPrimary: false },
  });
  await tx.memberCompany.update({ where: { id: primaryId }, data: { isPrimary: true } });
}

async function promoteFirstPrimary(tx: Prisma.TransactionClient, localId: string, memberProfileId: string) {
  const first = await tx.memberCompany.findFirst({
    where: { memberProfileId, localId },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
  if (!first) return;
  await ensureSinglePrimary(tx, localId, memberProfileId, first.id);
}

async function createCompany(
  localId: string,
  memberProfileId: string,
  actorUserId: string,
  raw: Record<string, unknown>,
) {
  const body = companyBodySchema.parse(raw);
  const existing = await countCompanies(memberProfileId, localId);
  if (existing >= MAX_COMPANIES) {
    throw new AppError(400, 'MEMBER_COMPANY_LIMIT', '사업체는 최대 10개까지 등록할 수 있습니다.');
  }

  const company = await prisma.$transaction(async (tx) => {
    const maxOrder = await tx.memberCompany.aggregate({
      where: { memberProfileId, localId },
      _max: { sortOrder: true },
    });
    const sortOrder = (maxOrder._max.sortOrder ?? -1) + 1;
    const isFirst = existing === 0;
    const wantPrimary = body.isPrimary === true || isFirst;

    const row = await tx.memberCompany.create({
      data: {
        localId,
        memberProfileId,
        companyName: body.companyName,
        position: emptyToNull(body.position) as string | null,
        industry: emptyToNull(body.industry) as string | null,
        businessField: emptyToNull(body.businessField) as string | null,
        description: emptyToNull(body.description) as string | null,
        services: emptyToNull(body.services) as string | null,
        address: emptyToNull(body.address) as string | null,
        phone: emptyToNull(body.phone) as string | null,
        fax: emptyToNull(body.fax) as string | null,
        email: emptyToNull(body.email) as string | null,
        website: emptyToNull(body.website) as string | null,
        isPrimary: wantPrimary,
        sortOrder,
      },
    });

    if (wantPrimary) {
      await ensureSinglePrimary(tx, localId, memberProfileId, row.id);
    }

    await writeAudit(tx, {
      localId,
      actorUserId,
      action: 'MEMBER_COMPANY_CREATED',
      targetType: 'MemberCompany',
      targetId: row.id,
      fields: ['companyName', ...(body.isPrimary ? ['isPrimary'] : [])],
    });
    return tx.memberCompany.findUniqueOrThrow({ where: { id: row.id } });
  });

  return { company };
}

async function patchCompany(
  localId: string,
  memberProfileId: string,
  actorUserId: string,
  companyId: string,
  raw: Record<string, unknown>,
) {
  await assertCompanyOwned(localId, memberProfileId, companyId);
  const body = companyPatchSchema.parse(raw);
  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw new AppError(400, 'EMPTY_UPDATE', '변경할 필드가 없습니다.');
  }

  const company = await prisma.$transaction(async (tx) => {
    await tx.memberCompany.update({
      where: { id: companyId },
      data: {
        ...(body.companyName !== undefined && { companyName: body.companyName }),
        ...(body.position !== undefined && { position: emptyToNull(body.position) as string | null }),
        ...(body.industry !== undefined && { industry: emptyToNull(body.industry) as string | null }),
        ...(body.businessField !== undefined && { businessField: emptyToNull(body.businessField) as string | null }),
        ...(body.description !== undefined && { description: emptyToNull(body.description) as string | null }),
        ...(body.services !== undefined && { services: emptyToNull(body.services) as string | null }),
        ...(body.address !== undefined && { address: emptyToNull(body.address) as string | null }),
        ...(body.phone !== undefined && { phone: emptyToNull(body.phone) as string | null }),
        ...(body.fax !== undefined && { fax: emptyToNull(body.fax) as string | null }),
        ...(body.email !== undefined && { email: emptyToNull(body.email) as string | null }),
        ...(body.website !== undefined && { website: emptyToNull(body.website) as string | null }),
      },
    });

    if (body.isPrimary === true) {
      await ensureSinglePrimary(tx, localId, memberProfileId, companyId);
    }

    await writeAudit(tx, {
      localId,
      actorUserId,
      action: 'MEMBER_COMPANY_UPDATED',
      targetType: 'MemberCompany',
      targetId: companyId,
      fields: keys,
    });
    return tx.memberCompany.findUniqueOrThrow({ where: { id: companyId } });
  });

  return { company };
}

async function deleteCompany(localId: string, memberProfileId: string, actorUserId: string, companyId: string) {
  const existing = await prisma.memberCompany.findFirst({
    where: { id: companyId, localId, memberProfileId },
    select: { isPrimary: true },
  });
  if (!existing) throw new AppError(404, 'MEMBER_COMPANY_NOT_FOUND', '사업체 정보를 찾을 수 없습니다.');

  await prisma.$transaction(async (tx) => {
    await tx.memberCompany.delete({ where: { id: companyId } });
    if (existing.isPrimary) {
      await promoteFirstPrimary(tx, localId, memberProfileId);
    }
    await writeAudit(tx, {
      localId,
      actorUserId,
      action: 'MEMBER_COMPANY_DELETED',
      targetType: 'MemberCompany',
      targetId: companyId,
      fields: ['deleted'],
    });
  });
  return { deleted: true, id: companyId };
}

async function reorderCompanies(
  localId: string,
  memberProfileId: string,
  actorUserId: string,
  ids: string[],
) {
  const rows = await prisma.memberCompany.findMany({
    where: { memberProfileId, localId },
    select: { id: true },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
  if (rows.length !== ids.length) {
    throw new AppError(400, 'MEMBER_COMPANY_ORDER_INVALID', '정렬 대상 목록이 일치하지 않습니다.');
  }
  const owned = new Set(rows.map((r) => r.id));
  if (new Set(ids).size !== ids.length) {
    throw new AppError(400, 'MEMBER_COMPANY_ORDER_INVALID', '정렬 대상 목록이 일치하지 않습니다.');
  }
  if (!ids.every((id) => owned.has(id))) {
    throw new AppError(400, 'MEMBER_COMPANY_ORDER_INVALID', '정렬 대상 목록이 일치하지 않습니다.');
  }

  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < ids.length; i += 1) {
      await tx.memberCompany.update({ where: { id: ids[i] }, data: { sortOrder: i } });
    }
    await writeAudit(tx, {
      localId,
      actorUserId,
      action: 'MEMBER_COMPANY_ORDER_UPDATED',
      targetType: 'MemberProfile',
      targetId: memberProfileId,
      fields: ['sortOrder'],
    });
  });
  return { ids };
}

async function getProfileHistory(localId: string, _memberProfileId: string, actorUserId: string) {
  const logs = await prisma.auditLog.findMany({
    where: {
      localId,
      actorUserId,
      action: { in: [...HISTORY_ACTIONS] },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: { id: true, action: true, createdAt: true, metaJson: true, targetType: true },
  });

  const items = logs
    .map((log) => {
      let fields: string[] = [];
      if (log.metaJson) {
        try {
          const parsed = JSON.parse(log.metaJson) as { fields?: string[] };
          fields = Array.isArray(parsed.fields) ? parsed.fields : [];
        } catch {
          fields = [];
        }
      }
      return {
        id: log.id,
        action: log.action,
        targetType: log.targetType,
        createdAt: log.createdAt.toISOString(),
        fields,
      };
    })
  return { items: items.slice(0, 50) };
}

export async function registerMemberProfileEditRoutes(app: FastifyInstance): Promise<void> {
  const memberAuth = { preHandler: [app.authenticateGathering, localMemberGuard] };
  app.patch<LocalParams>('/api/local/:localId/me/profile', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    const raw = (request.body ?? {}) as Record<string, unknown>;
    return patchMyProfile(request.params.localId, access.memberProfileId, access.userId, raw);
  });

  app.put<AddressParams>('/api/local/:localId/me/addresses/:kind', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    const kind = addressKindParam.parse(request.params.kind) as MemberAddressKind;
    const raw = (request.body ?? {}) as Record<string, unknown>;
    return upsertAddress(request.params.localId, access.memberProfileId, access.userId, kind, raw);
  });

  app.delete<AddressParams>('/api/local/:localId/me/addresses/:kind', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    const kind = addressKindParam.parse(request.params.kind) as MemberAddressKind;
    return deleteAddress(request.params.localId, access.memberProfileId, access.userId, kind);
  });

  app.post<LocalParams>('/api/local/:localId/me/families', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    const raw = (request.body ?? {}) as Record<string, unknown>;
    return createFamily(request.params.localId, access.memberProfileId, access.userId, raw);
  });

  app.patch<FamilyParams>('/api/local/:localId/me/families/:id', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    const raw = (request.body ?? {}) as Record<string, unknown>;
    return patchFamily(request.params.localId, access.memberProfileId, access.userId, request.params.id, raw);
  });

  app.delete<FamilyParams>('/api/local/:localId/me/families/:id', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    return deleteFamily(request.params.localId, access.memberProfileId, access.userId, request.params.id);
  });

  app.post<LocalParams>('/api/local/:localId/me/companies', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    const raw = (request.body ?? {}) as Record<string, unknown>;
    return createCompany(request.params.localId, access.memberProfileId, access.userId, raw);
  });

  app.patch<CompanyParams>('/api/local/:localId/me/companies/:id', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    const raw = (request.body ?? {}) as Record<string, unknown>;
    return patchCompany(request.params.localId, access.memberProfileId, access.userId, request.params.id, raw);
  });

  app.delete<CompanyParams>('/api/local/:localId/me/companies/:id', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    return deleteCompany(request.params.localId, access.memberProfileId, access.userId, request.params.id);
  });

  app.put<LocalParams>('/api/local/:localId/me/companies/order', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    const body = companyOrderSchema.parse(request.body ?? {});
    return reorderCompanies(request.params.localId, access.memberProfileId, access.userId, body.ids);
  });

  app.get<LocalParams>('/api/local/:localId/me/profile/history', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    return getProfileHistory(request.params.localId, access.memberProfileId, access.userId);
  });
}