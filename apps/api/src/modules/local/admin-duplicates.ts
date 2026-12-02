import { createHash } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { normalizeKoreanMobile } from '@member/gathering-domain';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { localPermissionGuard } from './access.js';

type LocalParams = { Params: { localId: string } };
type MemberParams = { Params: { localId: string; membershipId: string } };

const unlinkedQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).optional(),
}).strict();

const DUPLICATE_REASONS = ['memberNumber', 'phone', 'nameBirth'] as const;
type DuplicateReason = (typeof DUPLICATE_REASONS)[number];
type Confidence = 'HIGH' | 'MEDIUM' | 'LOW';

const MAX_DUPLICATE_GROUPS = 100;
const MAX_SUGGESTIONS = 10;
const SUGGESTION_COUNT_CAP = 11;

function membershipNotFound() {
  return new AppError(404, 'LOCAL_MEMBERSHIP_NOT_FOUND', '로컬 멤버십이 없습니다.');
}

function maskPhone(phone: string | null | undefined): string | null {
  return phone && phone.length > 4 ? `****${phone.slice(-4)}` : null;
}

function normalizeAdminPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const v = normalizeKoreanMobile(raw) ?? raw.replace(/\D/g, '');
  return v.length > 0 ? v : null;
}

function hashKey(material: string): string {
  return createHash('sha256').update(material).digest('hex').slice(0, 32);
}

function duplicateKeyId(reason: DuplicateReason, keyMaterial: string, localId: string): string {
  return hashKey(`${localId}\u0000${reason}\u0000${keyMaterial}`);
}

type ProfileRow = {
  id: string;
  name: string;
  memberNumber: string | null;
  phone: string | null;
  birthDate: Date | null;
  userId: string | null;
  hasMembership: boolean;
};

class UnionFind {
  parent = new Map<string, string>();

  constructor(private readonly mergeRoots: (from: string, to: string) => void) {}

  find(id: string): string {
    const parent = this.parent.get(id) ?? id;
    if (parent === id) {
      this.parent.set(id, id);
      return id;
    }
    const root = this.find(parent);
    this.parent.set(id, root);
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return;
    this.parent.set(rb, ra);
    this.mergeRoots(rb, ra);
  }

  ensure(id: string): void {
    if (!this.parent.has(id)) this.parent.set(id, id);
  }
}

type ProfileView = {
  memberProfileId: string;
  name: string;
  memberNumber: string | null;
  phoneMasked: string | null;
  linked: boolean;
};

async function loadActiveProfiles(localId: string): Promise<ProfileRow[]> {
  const rows = await prisma.memberProfile.findMany({
    where: { localId, deletedAt: null, status: 'ACTIVE' },
    select: {
      id: true,
      name: true,
      memberNumber: true,
      phone: true,
      birthDate: true,
      userId: true,
      membership: { select: { id: true } },
    },
    orderBy: [{ id: 'asc' }],
  });
  return rows.map(({ membership, ...row }) => ({
    ...row,
    hasMembership: membership !== null,
  }));
}

function toProfileView(row: ProfileRow): ProfileView {
  return {
    memberProfileId: row.id,
    name: row.name,
    memberNumber: row.memberNumber,
    phoneMasked: maskPhone(row.phone),
    linked: row.userId !== null || row.hasMembership,
  };
}

async function listDuplicateCandidates(localId: string) {
  const profiles = await loadActiveProfiles(localId);
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const componentKeys = new Map<string, Set<string>>();
  const componentReasons = new Map<string, Set<DuplicateReason>>();
  const mergeRoots = (from: string, to: string) => {
    const fromKeys = componentKeys.get(from);
    if (fromKeys) {
      const toKeys = componentKeys.get(to) ?? new Set<string>();
      for (const key of fromKeys) toKeys.add(key);
      componentKeys.set(to, toKeys);
      componentKeys.delete(from);
    }
    const fromReasons = componentReasons.get(from);
    if (fromReasons) {
      const toReasons = componentReasons.get(to) ?? new Set<DuplicateReason>();
      for (const reason of fromReasons) toReasons.add(reason);
      componentReasons.set(to, toReasons);
      componentReasons.delete(from);
    }
  };
  const uf = new UnionFind(mergeRoots);

  const touch = (root: string, keyId: string, reason: DuplicateReason) => {
    const keys = componentKeys.get(root) ?? new Set<string>();
    keys.add(keyId);
    componentKeys.set(root, keys);
    const reasons = componentReasons.get(root) ?? new Set<DuplicateReason>();
    reasons.add(reason);
    componentReasons.set(root, reasons);
  };

  const buckets = {
    memberNumber: new Map<string, string[]>(),
    phone: new Map<string, string[]>(),
    nameBirth: new Map<string, string[]>(),
  };

  for (const p of profiles) {
    uf.ensure(p.id);
    if (p.memberNumber) {
      const ids = buckets.memberNumber.get(p.memberNumber) ?? [];
      ids.push(p.id);
      buckets.memberNumber.set(p.memberNumber, ids);
    }
    const phoneNorm = normalizeAdminPhone(p.phone);
    if (phoneNorm) {
      const ids = buckets.phone.get(phoneNorm) ?? [];
      ids.push(p.id);
      buckets.phone.set(phoneNorm, ids);
    }
    if (p.birthDate) {
      const birth = p.birthDate.toISOString().slice(0, 10);
      const key = `${p.name}\u0000${birth}`;
      const ids = buckets.nameBirth.get(key) ?? [];
      ids.push(p.id);
      buckets.nameBirth.set(key, ids);
    }
  }

  const linkBucket = (reason: DuplicateReason, keyMaterial: string, ids: string[]) => {
    if (ids.length < 2) return;
    const keyId = duplicateKeyId(reason, keyMaterial, localId);
    const first = ids[0];
    if (!first) return;
    const rest = ids.slice(1);
    uf.ensure(first);
    touch(uf.find(first), keyId, reason);
    for (const id of rest) {
      uf.ensure(id);
      uf.union(first, id);
      touch(uf.find(first), keyId, reason);
    }
  };

  for (const [memberNumber, ids] of buckets.memberNumber) {
    linkBucket('memberNumber', memberNumber, ids);
  }
  for (const [phone, ids] of buckets.phone) {
    linkBucket('phone', hashKey(phone), ids);
  }
  for (const [nameBirth, ids] of buckets.nameBirth) {
    linkBucket('nameBirth', hashKey(nameBirth), ids);
  }

  const components = new Map<string, Set<string>>();
  for (const p of profiles) {
    const root = uf.find(p.id);
    const set = components.get(root) ?? new Set<string>();
    set.add(p.id);
    components.set(root, set);
  }

  const groups = [...components.entries()]
    .filter(([, ids]) => ids.size > 1)
    .map(([root, ids]) => {
      const keys = [...(componentKeys.get(root) ?? new Set<string>())].sort();
      const reasons = [...(componentReasons.get(root) ?? new Set<DuplicateReason>())]
        .sort((a, b) => DUPLICATE_REASONS.indexOf(a) - DUPLICATE_REASONS.indexOf(b));
      const sortedIds = [...ids].sort();
      return {
        groupId: hashKey(`${localId}\u0000${keys.join(',')}`),
        reasons,
        profiles: sortedIds.map((id) => toProfileView(byId.get(id)!)),
      };
    })
    .sort((a, b) => (a.groupId === b.groupId ? 0 : a.groupId < b.groupId ? -1 : 1))
    .slice(0, MAX_DUPLICATE_GROUPS);

  return { autoMerge: false as const, groups };
}

type UnlinkedCandidate = {
  id: string;
  name: string;
  memberNumber: string | null;
  phone: string | null;
};

async function loadUnlinkedProfileCandidates(localId: string): Promise<UnlinkedCandidate[]> {
  return prisma.memberProfile.findMany({
    where: {
      localId, userId: null, deletedAt: null, status: 'ACTIVE', membership: null,
    },
    select: { id: true, name: true, memberNumber: true, phone: true },
    orderBy: [{ id: 'asc' }],
  });
}

function suggestionReasons(
  userPhone: string | null,
  displayName: string | null,
  profile: UnlinkedCandidate,
): Array<'phone' | 'name'> {
  const reasons: Array<'phone' | 'name'> = [];
  const phoneNorm = normalizeAdminPhone(userPhone);
  const profilePhone = normalizeAdminPhone(profile.phone);
  if (phoneNorm && profilePhone && phoneNorm === profilePhone) reasons.push('phone');
  if (displayName && displayName === profile.name) reasons.push('name');
  return reasons;
}

function confidenceFor(reasons: Array<'phone' | 'name'>): Confidence {
  if (reasons.includes('phone') && reasons.includes('name')) return 'HIGH';
  if (reasons.includes('phone')) return 'MEDIUM';
  return 'LOW';
}

function rankSuggestions(
  userPhone: string | null,
  displayName: string | null,
  candidates: UnlinkedCandidate[],
) {
  const scored = candidates
    .map((profile) => {
      const reasons = suggestionReasons(userPhone, displayName, profile);
      if (!reasons.length) return null;
      const score = (reasons.includes('phone') ? 2 : 0) + (reasons.includes('name') ? 1 : 0);
      return {
        memberProfileId: profile.id,
        name: profile.name,
        memberNumber: profile.memberNumber,
        phoneMasked: maskPhone(profile.phone),
        reasons,
        confidence: confidenceFor(reasons),
        score,
        id: profile.id,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
  scored.sort((a, b) => (b.score - a.score) || (a.name.localeCompare(b.name)) || (a.id.localeCompare(b.id)));
  return scored.slice(0, MAX_SUGGESTIONS).map(({ score: _s, id: _i, ...rest }) => rest);
}

function countSuggestions(
  userPhone: string | null,
  displayName: string | null,
  candidates: UnlinkedCandidate[],
): number {
  let count = 0;
  for (const profile of candidates) {
    if (suggestionReasons(userPhone, displayName, profile).length) {
      count += 1;
      if (count >= SUGGESTION_COUNT_CAP) return count;
    }
  }
  return count;
}

async function listProfileLinkSuggestions(localId: string, membershipId: string) {
  const membership = await prisma.localMembership.findUnique({
    where: { id: membershipId, localId },
    select: {
      status: true,
      memberProfileId: true,
      user: {
        select: {
          phone: true,
          gatheringProfile: { select: { displayName: true } },
        },
      },
    },
  });
  if (!membership) throw membershipNotFound();
  if (membership.status !== 'ACTIVE') {
    throw new AppError(409, 'LOCAL_MEMBER_NOT_ACTIVE', '활성 로컬 회원만 조회할 수 있습니다.');
  }
  if (membership.memberProfileId) {
    throw new AppError(409, 'LOCAL_MEMBERSHIP_ALREADY_LINKED', '이미 프로필이 연결된 로컬 멤버십입니다.');
  }

  const displayName = membership.user.gatheringProfile?.displayName ?? null;
  const candidates = await loadUnlinkedProfileCandidates(localId);
  const items = rankSuggestions(membership.user.phone, displayName, candidates);
  return { requiresAdminConfirmation: true as const, items };
}

async function listUnlinkedMemberships(localId: string, query: z.infer<typeof unlinkedQuerySchema>) {
  const candidates = await loadUnlinkedProfileCandidates(localId);
  const rows = await prisma.localMembership.findMany({
    where: { localId, status: 'ACTIVE', memberProfileId: null, ...(query.cursor ? { id: { gt: query.cursor } } : {}) },
    orderBy: { id: 'asc' },
    take: query.limit + 1,
    select: {
      id: true,
      role: true,
      user: {
        select: {
          phone: true,
          gatheringProfile: { select: { displayName: true } },
        },
      },
    },
  });
  const page = rows.slice(0, query.limit);
  const nextCursor = rows.length > query.limit ? page[page.length - 1]!.id : null;
  return {
    items: page.map(({ id, role, user }) => ({
      membershipId: id,
      displayName: user.gatheringProfile?.displayName ?? null,
      phoneMasked: maskPhone(user.phone),
      role,
      suggestionCount: countSuggestions(
        user.phone,
        user.gatheringProfile?.displayName ?? null,
        candidates,
      ),
    })),
    nextCursor,
  };
}

export const localAdminDuplicatesRoutes: FastifyPluginAsync = async (app) => {
  const manage = { preHandler: [app.authenticateGathering, localPermissionGuard('members.manage')] };
  const admin = '/api/local/:localId/admin';

  app.get<LocalParams>(`${admin}/duplicate-candidates`, manage, (request) =>
    listDuplicateCandidates(request.localAccess!.localId),
  );

  app.get<MemberParams>(`${admin}/members/:membershipId/profile-link-suggestions`, manage, (request) =>
    listProfileLinkSuggestions(request.localAccess!.localId, request.params.membershipId),
  );

  app.get<LocalParams>(`${admin}/unlinked-memberships`, manage, (request) =>
    listUnlinkedMemberships(request.localAccess!.localId, unlinkedQuerySchema.parse(request.query)),
  );
};
