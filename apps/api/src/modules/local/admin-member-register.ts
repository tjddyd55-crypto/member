import type { LocalMemberClass, MemberAddressKind, Prisma } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { normalizeKoreanMobile } from '@member/gathering-domain';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { SlidingWindowLimiter } from '../gathering/rate-limit.js';
import { localPermissionGuard } from './access.js';
import {
  emptyToNull,
  parseStrictCalendarDate,
  writeAudit,
} from './member-profile-edit.js';
import {
  type ImportPreviewRow,
  assertImportPreviewTokenFresh,
  issueImportPreviewToken,
  parseImportPreviewToken,
} from './member-import-token.js';
import { parseImportTable, rowsToImportRecords } from './member-import-parse.js';

type LocalParams = { Params: { localId: string } };
type ProfileParams = { Params: { localId: string; memberProfileId: string } };

const memberClassSchema = z.enum(['YB', 'OB']);
const optionalText = (max: number) => z.union([z.string().trim().max(max), z.literal(''), z.null()]).optional();
const dateSchema = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()]).optional();
const postalCodeSchema = z.string().regex(/^\d{5}$/);
const structuredAddressSchema = z
  .object({
    postalCode: postalCodeSchema,
    roadAddress: z.string().trim().min(1).max(500),
    jibunAddress: optionalText(500),
    detailAddress: optionalText(300),
  })
  .strict()
  .optional();

const companyInputSchema = z
  .object({
    companyName: z.string().trim().min(1).max(200).optional(),
    position: optionalText(120),
    industry: optionalText(120),
  })
  .strict()
  .optional();

const profileCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    memberNumber: optionalText(50),
    phone: optionalText(30),
    birthDate: dateSchema,
    joinedAt: dateSchema,
    memberClass: memberClassSchema.optional(),
    position: optionalText(120),
    company: companyInputSchema,
    homeAddress: structuredAddressSchema,
    workAddress: structuredAddressSchema,
  })
  .strict();

const profilePatchSchema = profileCreateSchema.partial().extend({
  name: z.string().trim().min(1).max(100).optional(),
});

const previewBodySchema = z
  .object({
    format: z.enum(['csv', 'xlsx']),
    fileBase64: z.string().min(1),
  })
  .strict();

const commitRowSchema = z.object({
  index: z.number().int().min(0),
  action: z.enum(['create', 'skip']),
});

const commitBodySchema = z
  .object({
    previewToken: z.string().min(1),
    rows: z.array(commitRowSchema).min(1),
  })
  .strict();

const importLimiter = new SlidingWindowLimiter(20, 60_000);

function profileNotFound() {
  return new AppError(404, 'LOCAL_PROFILE_NOT_FOUND', '회원 프로필을 찾을 수 없습니다.');
}

function normalizeAdminPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const v = normalizeKoreanMobile(raw) ?? raw.replace(/\D/g, '');
  return v.length > 0 ? v : null;
}

async function assertUniqueMemberNumber(
  localId: string,
  memberNumber: string | null | undefined,
  excludeId?: string,
  tx: Prisma.TransactionClient = prisma,
) {
  if (!memberNumber) return;
  const existing = await tx.memberProfile.findFirst({
    where: {
      localId,
      memberNumber,
      deletedAt: null,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(409, 'MEMBER_NUMBER_DUPLICATE', '이미 사용 중인 회원번호입니다.');
  }
}

type AddressInput = z.infer<typeof structuredAddressSchema>;
type CompanyInput = z.infer<typeof companyInputSchema>;

async function upsertProfileAddresses(
  tx: Prisma.TransactionClient,
  localId: string,
  memberProfileId: string,
  homeAddress: AddressInput,
  workAddress: AddressInput,
) {
  const kinds: Array<[MemberAddressKind, AddressInput]> = [
    ['HOME', homeAddress],
    ['WORK', workAddress],
  ];
  for (const [kind, body] of kinds) {
    if (!body) continue;
    await tx.memberAddress.upsert({
      where: { memberProfileId_kind: { memberProfileId, kind } },
      create: {
        localId,
        memberProfileId,
        kind,
        postalCode: body.postalCode,
        roadAddress: body.roadAddress,
        jibunAddress: emptyToNull(body.jibunAddress) as string | null,
        detailAddress: emptyToNull(body.detailAddress) as string | null,
      },
      update: {
        postalCode: body.postalCode,
        roadAddress: body.roadAddress,
        jibunAddress: emptyToNull(body.jibunAddress) as string | null,
        detailAddress: emptyToNull(body.detailAddress) as string | null,
        sameAsKind: null,
      },
    });
    if (kind === 'HOME') {
      const line = [body.roadAddress, body.detailAddress].filter(Boolean).join(' ');
      await tx.memberProfile.update({ where: { id: memberProfileId }, data: { homeAddress: line || null } });
    }
  }
}

async function upsertPrimaryCompany(
  tx: Prisma.TransactionClient,
  localId: string,
  memberProfileId: string,
  company: CompanyInput,
) {
  if (!company?.companyName) return;
  const existing = await tx.memberCompany.findFirst({
    where: { memberProfileId, localId, isPrimary: true },
    select: { id: true },
  });
  const data = {
    companyName: company.companyName,
    position: emptyToNull(company.position) as string | null,
    industry: emptyToNull(company.industry) as string | null,
  };
  if (existing) {
    await tx.memberCompany.update({ where: { id: existing.id }, data });
    return;
  }
  await tx.memberCompany.create({
    data: {
      localId,
      memberProfileId,
      ...data,
      isPrimary: true,
      sortOrder: 0,
    },
  });
}

type ProfileWriteBody = z.infer<typeof profileCreateSchema> | z.infer<typeof profilePatchSchema>;

function buildProfileData(body: ProfileWriteBody, isCreate: boolean): {
  data: Prisma.MemberProfileUncheckedCreateInput | Prisma.MemberProfileUpdateInput;
  fields: string[];
} {
  const fields: string[] = [];
  const data: Prisma.MemberProfileUncheckedUpdateInput = {};

  if (body.name !== undefined) {
    data.name = body.name;
    fields.push('name');
  } else if (isCreate) {
    throw new AppError(400, 'NAME_REQUIRED', '이름은 필수입니다.');
  }

  if (body.memberNumber !== undefined) {
    data.memberNumber = emptyToNull(body.memberNumber) as string | null;
    fields.push('memberNumber');
  }
  if (body.phone !== undefined) {
    const phone = body.phone ? normalizeAdminPhone(body.phone) : null;
    if (body.phone && phone && !normalizeKoreanMobile(body.phone)) {
      throw new AppError(400, 'PHONE_INVALID', '휴대폰 번호 형식이 올바르지 않습니다.');
    }
    data.phone = phone;
    fields.push('phone');
  }
  if (body.birthDate !== undefined) {
    data.birthDate = parseStrictCalendarDate(body.birthDate ?? null);
    fields.push('birthDate');
  }
  if (body.joinedAt !== undefined) {
    data.joinedAt = parseStrictCalendarDate(body.joinedAt ?? null);
    fields.push('joinedAt');
  }
  if (body.memberClass !== undefined) {
    data.memberClass = body.memberClass as LocalMemberClass;
    fields.push('memberClass');
  }
  if (body.position !== undefined) {
    data.currentPositionText = emptyToNull(body.position) as string | null;
    fields.push('position');
  }
  if (isCreate) {
    if (data.name === undefined) {
      throw new AppError(400, 'NAME_REQUIRED', '이름은 필수입니다.');
    }
    return {
      data: {
        ...(data as Prisma.MemberProfileUncheckedUpdateInput),
        status: 'ACTIVE',
        userId: null,
        name: data.name,
      } as Prisma.MemberProfileUncheckedCreateInput,
      fields,
    };
  }
  return { data, fields };
}

async function createMemberProfile(
  localId: string,
  actorUserId: string,
  body: z.infer<typeof profileCreateSchema>,
) {
  await assertUniqueMemberNumber(localId, body.memberNumber?.trim() || null);
  const { data, fields } = buildProfileData(body, true);
  const created = await prisma.$transaction(async (tx) => {
    const profile = await tx.memberProfile.create({
      data: {
        ...(data as Prisma.MemberProfileUncheckedCreateInput),
        localId,
      },
    });
    await upsertProfileAddresses(tx, localId, profile.id, body.homeAddress, body.workAddress);
    if (body.homeAddress) fields.push('homeAddress');
    if (body.workAddress) fields.push('workAddress');
    await upsertPrimaryCompany(tx, localId, profile.id, body.company);
    if (body.company?.companyName) fields.push('company');
    await writeAudit(tx, {
      localId,
      actorUserId,
      action: 'LOCAL_MEMBER_PROFILE_CREATED',
      targetType: 'MemberProfile',
      targetId: profile.id,
      fields,
    });
    return profile;
  });
  return { profile: { id: created.id, name: created.name } };
}

async function patchMemberProfile(
  localId: string,
  memberProfileId: string,
  actorUserId: string,
  body: z.infer<typeof profilePatchSchema>,
) {
  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw new AppError(400, 'EMPTY_UPDATE', '변경할 필드가 없습니다.');
  }
  const owned = await prisma.memberProfile.findFirst({
    where: { id: memberProfileId, localId, deletedAt: null },
    select: { id: true },
  });
  if (!owned) throw profileNotFound();
  if (body.memberNumber !== undefined) {
    await assertUniqueMemberNumber(localId, body.memberNumber?.trim() || null, memberProfileId);
  }

  const { data, fields } = buildProfileData(body, false);
  await prisma.$transaction(async (tx) => {
    await tx.memberProfile.update({ where: { id: memberProfileId }, data: data as Prisma.MemberProfileUpdateInput });
    await upsertProfileAddresses(tx, localId, memberProfileId, body.homeAddress, body.workAddress);
    if (body.homeAddress) fields.push('homeAddress');
    if (body.workAddress) fields.push('workAddress');
    await upsertPrimaryCompany(tx, localId, memberProfileId, body.company);
    if (body.company?.companyName) fields.push('company');
    if (fields.length > 0) {
      await writeAudit(tx, {
        localId,
        actorUserId,
        action: 'LOCAL_MEMBER_PROFILE_UPDATED',
        targetType: 'MemberProfile',
        targetId: memberProfileId,
        fields,
      });
    }
  });
  return { profile: { id: memberProfileId } };
}

type ExistingMaps = {
  byMemberNumber: Map<string, string>;
  byPhone: Map<string, string>;
  byNameBirth: Map<string, string>;
};

async function loadExistingDuplicateMaps(localId: string): Promise<ExistingMaps> {
  const profiles = await prisma.memberProfile.findMany({
    where: { localId, deletedAt: null, status: 'ACTIVE' },
    select: { id: true, memberNumber: true, phone: true, name: true, birthDate: true },
  });
  const byMemberNumber = new Map<string, string>();
  const byPhone = new Map<string, string>();
  const byNameBirth = new Map<string, string>();
  for (const p of profiles) {
    if (p.memberNumber) byMemberNumber.set(p.memberNumber, p.id);
    if (p.phone) {
      const norm = normalizeKoreanMobile(p.phone) ?? p.phone;
      byPhone.set(norm, p.id);
    }
    if (p.birthDate) {
      const key = `${p.name}\u0000${p.birthDate.toISOString().slice(0, 10)}`;
      byNameBirth.set(key, p.id);
    }
  }
  return { byMemberNumber, byPhone, byNameBirth };
}

function attachDuplicates(parsed: ReturnType<typeof rowsToImportRecords>, existing: ExistingMaps): ImportPreviewRow[] {
  const fileMemberNumber = new Map<string, number[]>();
  const filePhone = new Map<string, number[]>();
  const fileNameBirth = new Map<string, number[]>();

  for (const row of parsed) {
    const { values } = row;
    if (values.memberNumber) {
      const hits = fileMemberNumber.get(values.memberNumber) ?? [];
      hits.push(row.index);
      fileMemberNumber.set(values.memberNumber, hits);
    }
    if (values.phone) {
      const hits = filePhone.get(values.phone) ?? [];
      hits.push(row.index);
      filePhone.set(values.phone, hits);
    }
    if (values.name && values.birthDate) {
      const key = `${values.name}\u0000${values.birthDate}`;
      const hits = fileNameBirth.get(key) ?? [];
      hits.push(row.index);
      fileNameBirth.set(key, hits);
    }
  }

  return parsed.map((row) => {
    const duplicateInFile: string[] = [];
    const duplicateExisting: string[] = [];
    const { values } = row;
    if (values.memberNumber) {
      const hits = fileMemberNumber.get(values.memberNumber) ?? [];
      if (hits.length > 1) duplicateInFile.push('memberNumber');
      if (existing.byMemberNumber.has(values.memberNumber)) duplicateExisting.push('memberNumber');
    }
    if (values.phone) {
      const hits = filePhone.get(values.phone) ?? [];
      if (hits.length > 1) duplicateInFile.push('phone');
      if (existing.byPhone.has(values.phone)) duplicateExisting.push('phone');
    }
    if (values.name && values.birthDate) {
      const key = `${values.name}\u0000${values.birthDate}`;
      const hits = fileNameBirth.get(key) ?? [];
      if (hits.length > 1) duplicateInFile.push('nameBirth');
      if (existing.byNameBirth.has(key)) duplicateExisting.push('nameBirth');
    }
  return {
      index: row.index,
      values: { ...values },
      errors: row.errors,
      duplicateInFile,
      duplicateExisting,
    };
  });
}

async function previewImport(localId: string, actorUserId: string, format: 'csv' | 'xlsx', fileBase64: string) {
  const table = parseImportTable(format, fileBase64);
  const parsed = rowsToImportRecords(table);
  const existing = await loadExistingDuplicateMaps(localId);
  const rows = attachDuplicates(parsed, existing);
  const previewToken = issueImportPreviewToken({ localId, actorUserId, rows });
  return {
    previewToken,
    expiresInSeconds: 15 * 60,
    rows,
    summary: {
      total: rows.length,
      withErrors: rows.filter((r) => r.errors.length > 0).length,
      withDuplicates: rows.filter((r) => r.duplicateInFile.length > 0 || r.duplicateExisting.length > 0).length,
    },
  };
}

async function createFromImportRow(
  tx: Prisma.TransactionClient,
  localId: string,
  row: ImportPreviewRow,
) {
  const v = row.values;
  if (!v.name) throw new AppError(400, 'NAME_REQUIRED', '이름은 필수입니다.');
  await assertUniqueMemberNumber(localId, v.memberNumber, undefined, tx);
  const profile = await tx.memberProfile.create({
    data: {
      localId,
      name: v.name,
      memberNumber: v.memberNumber,
      phone: v.phone,
      birthDate: v.birthDate ? parseStrictCalendarDate(v.birthDate) : null,
      joinedAt: v.joinedAt ? parseStrictCalendarDate(v.joinedAt) : null,
      memberClass: (v.memberClass as LocalMemberClass | null) ?? null,
      currentPositionText: v.position,
      status: 'ACTIVE',
      userId: null,
    },
  });
  if (v.companyName) {
    await tx.memberCompany.create({
      data: {
        localId,
        memberProfileId: profile.id,
        companyName: v.companyName,
        position: v.companyPosition,
        industry: v.industry,
        isPrimary: true,
        sortOrder: 0,
      },
    });
  }
  return profile;
}

async function commitImport(
  localId: string,
  actorUserId: string,
  previewToken: string,
  actions: Array<{ index: number; action: 'create' | 'skip' }>,
) {
  const payload = parseImportPreviewToken(previewToken);
  if (payload.localId !== localId || payload.actorUserId !== actorUserId) {
    throw new AppError(403, 'IMPORT_PREVIEW_FORBIDDEN', '미리보기를 사용할 수 없습니다.');
  }
  assertImportPreviewTokenFresh(previewToken);

  const rowMap = new Map(payload.rows.map((r) => [r.index, r]));
  const actionMap = new Map(actions.map((a) => [a.index, a.action]));
  if (actionMap.size !== actions.length) {
    throw new AppError(400, 'IMPORT_ACTION_DUPLICATE', '행 선택이 중복되었습니다.');
  }

  const toCreate: ImportPreviewRow[] = [];
  let skipped = 0;
  for (const { index, action } of actions) {
    const row = rowMap.get(index);
    if (!row) {
      throw new AppError(400, 'IMPORT_ROW_UNKNOWN', '미리보기에 없는 행입니다.');
    }
    if (action === 'skip') {
      skipped += 1;
      continue;
    }
    if (row.errors.length > 0) {
      throw new AppError(400, 'IMPORT_ROW_HAS_ERRORS', '오류가 있는 행은 등록할 수 없습니다.');
    }
    toCreate.push(row);
  }

  const created = await prisma.$transaction(async (tx) => {
    const ids: string[] = [];
    for (const row of toCreate) {
      const profile = await createFromImportRow(tx, localId, row);
      ids.push(profile.id);
    }
    await tx.auditLog.create({
      data: {
        localId,
        actorUserId,
        action: 'LOCAL_MEMBER_IMPORT_COMMITTED',
        targetType: 'Local',
        targetId: localId,
        metaJson: JSON.stringify({ created: ids.length, skipped }),
      },
    });
    return ids;
  });

  return { createdCount: created.length, skippedCount: skipped, profileIds: created };
}

export const localAdminMemberRegisterRoutes: FastifyPluginAsync = async (app) => {
  const manage = { preHandler: [app.authenticateGathering, localPermissionGuard('members.manage')] };
  const admin = '/api/local/:localId/admin';

  app.post<LocalParams>(`${admin}/member-profiles`, manage, (request) => {
    const { localId, userId } = request.localAccess!;
    return createMemberProfile(localId, userId, profileCreateSchema.parse(request.body));
  });

  app.patch<ProfileParams>(`${admin}/member-profiles/:memberProfileId`, manage, (request) => {
    const { localId, userId } = request.localAccess!;
    return patchMemberProfile(localId, request.params.memberProfileId, userId, profilePatchSchema.parse(request.body));
  });

  app.post<LocalParams>(`${admin}/member-profiles/import/preview`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    importLimiter.assert(userId);
    const body = previewBodySchema.parse(request.body);
    return previewImport(localId, userId, body.format, body.fileBase64);
  });

  app.post<LocalParams>(`${admin}/member-profiles/import/commit`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    importLimiter.assert(userId);
    const body = commitBodySchema.parse(request.body);
    return commitImport(localId, userId, body.previewToken, body.rows);
  });
};