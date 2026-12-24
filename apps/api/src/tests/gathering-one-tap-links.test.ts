import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { gatheringAuthLimiter } from '../modules/gathering/rate-limit.js';
import {
  gatheringJoinCode,
  inviteLink,
  stableGatheringInviteToken,
  stableGatheringUploadToken,
} from '../modules/gathering/crypto.js';

let app: FastifyInstance;
let restarted: FastifyInstance;
const createdUserIds: string[] = [];
const createdGroupIds: string[] = [];

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  app = await buildApp();
  await app.ready();
  restarted = await buildApp();
  await restarted.ready();
});

afterAll(async () => {
  const owned = await prisma.gatheringGroup.findMany({
    where: { createdByUserId: { in: createdUserIds } },
    select: { id: true },
  });
  const groupIds = [...new Set([...createdGroupIds, ...owned.map((group) => group.id)])];
  if (groupIds.length) {
    await prisma.gatheringAuditLog.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringUploadLink.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringMediaFolder.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringRoleAssignment.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringExecutiveTerm.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringInvite.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringMembership.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringFinanceYear.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringSubscriptionAudit.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringSubscription.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringTrialClaim.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringGroup.deleteMany({ where: { id: { in: groupIds } } });
  }
  if (createdUserIds.length) {
    await prisma.gatheringSession.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.gatheringRecoveryCode.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.gatheringLocalAffiliation.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.gatheringProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await app.close();
  await restarted.close();
  await prisma.$disconnect();
});

function authHeader(token: string) {
  return { authorization: `Bearer ${token}` };
}

async function register(name: string) {
  const phone = `010${Math.floor(10000000 + Math.random() * 89999999)}`;
  const res = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      name,
      phone,
      password: 'Passw0rd!',
      localJcName: '서울테스트로컬',
      directoryConsent: true,
      birthDate: '1990-01-15',
      sex: 'MALE',
    },
  });
  expect(res.statusCode).toBe(200);
  const body = res.json() as { tokens: { accessToken: string }; user: { id: string } };
  createdUserIds.push(body.user.id);
  return body;
}

async function createGroup(token: string, name: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/gathering/groups',
    headers: authHeader(token),
    payload: { name, description: `${name} 설명` },
  });
  expect(res.statusCode).toBe(200);
  const body = res.json() as { id: string };
  createdGroupIds.push(body.id);
  return body;
}

async function inviteLinkUrl(token: string, groupId: string, server: FastifyInstance = app) {
  const res = await server.inject({
    method: 'POST',
    url: `/api/gathering/groups/${groupId}/invite-link`,
    headers: authHeader(token),
    payload: {},
  });
  expect(res.statusCode).toBe(200);
  return res.json().url as string;
}

function tokenFromInviteUrl(url: string) {
  return url.replace('jcikorea://invite/', '');
}

describe('STEP06 #112 원터치 링크', () => {
  it('안정 초대 링크는 반복 호출과 앱 재시작 후에도 같은 URL을 돌려준다', async () => {
    const owner = await register('원터치회장');
    const group = await createGroup(owner.tokens.accessToken, '원터치 모임');
    const first = await inviteLinkUrl(owner.tokens.accessToken, group.id);
    const second = await inviteLinkUrl(owner.tokens.accessToken, group.id);
    const third = await inviteLinkUrl(owner.tokens.accessToken, group.id, restarted);
    expect(second).toBe(first);
    expect(third).toBe(first);
    const invites = await prisma.gatheringInvite.findMany({ where: { groupId: group.id } });
    expect(invites.filter((row) => !row.revokedAt)).toHaveLength(1);
  });

  it('동시 invite-link 요청 5건은 초대 1건만 만든다', async () => {
    const owner = await register('동시회장');
    const group = await createGroup(owner.tokens.accessToken, '동시 모임');
  const urls = await Promise.all(
      Array.from({ length: 5 }, () =>
        app.inject({
          method: 'POST',
          url: `/api/gathering/groups/${group.id}/invite-link`,
          headers: authHeader(owner.tokens.accessToken),
          payload: {},
        }),
      ),
    );
    for (const res of urls) expect(res.statusCode).toBe(200);
    const unique = new Set(urls.map((res) => res.json().url as string));
    expect(unique.size).toBe(1);
    const invites = await prisma.gatheringInvite.findMany({ where: { groupId: group.id } });
    expect(invites.filter((row) => !row.revokedAt)).toHaveLength(1);
  });

  it('폐기 후 새 URL이 발급되고 옛 토큰으로는 가입할 수 없다', async () => {
    const owner = await register('폐기회장');
    const guest = await register('폐기손님');
    const group = await createGroup(owner.tokens.accessToken, '폐기 모임');
    const before = await inviteLinkUrl(owner.tokens.accessToken, group.id);
    const beforeToken = tokenFromInviteUrl(before);
    const invite = await prisma.gatheringInvite.findFirstOrThrow({ where: { groupId: group.id } });
    await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/invites/${invite.id}/revoke`,
      headers: authHeader(owner.tokens.accessToken),
      payload: {},
    });
    const after = await inviteLinkUrl(owner.tokens.accessToken, group.id);
    expect(after).not.toBe(before);
    const oldAccept = await app.inject({
      method: 'POST',
      url: `/api/gathering/invites/${beforeToken}/accept`,
      headers: authHeader(guest.tokens.accessToken),
      payload: { directoryConsent: true },
    });
    expect(oldAccept.json().error?.code).toBe('INVITE_REVOKED');
    const newToken = tokenFromInviteUrl(after);
    const ok = await app.inject({
      method: 'POST',
      url: `/api/gathering/invites/${newToken}/accept`,
      headers: authHeader(guest.tokens.accessToken),
      payload: { directoryConsent: true },
    });
    expect(ok.statusCode).toBe(200);
  });

  it('만료된 안정 초대는 무시하고 새 URL을 만든다', async () => {
    const owner = await register('만료회장');
    const group = await createGroup(owner.tokens.accessToken, '만료 모임');
    const first = await inviteLinkUrl(owner.tokens.accessToken, group.id);
    const invite = await prisma.gatheringInvite.findFirstOrThrow({ where: { groupId: group.id } });
    await prisma.gatheringInvite.update({
      where: { id: invite.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const next = await inviteLinkUrl(owner.tokens.accessToken, group.id);
    expect(next).not.toBe(first);
    expect(tokenFromInviteUrl(next)).toBe(stableGatheringInviteToken(
      (await prisma.gatheringInvite.findFirstOrThrow({
        where: { groupId: group.id, revokedAt: null, expiresAt: { gt: new Date() } },
      })).id,
    ));
  });

  it('예전 초대 승인 설정이 켜진 모임도 초대 링크로 승인 없이 바로 가입한다', async () => {
    const owner = await register('승인원터치');
    const guest = await register('승인대기');
    const group = await createGroup(owner.tokens.accessToken, '승인 원터치');
    await prisma.gatheringGroup.update({
      where: { id: group.id },
      data: { inviteRequiresApproval: true },
    });
    const url = await inviteLinkUrl(owner.tokens.accessToken, group.id);
    const token = tokenFromInviteUrl(url);
    const preview = await app.inject({ method: 'GET', url: `/api/gathering/invites/${token}` });
    expect(preview.json().requiresApproval).toBe(false);
    const accepted = await app.inject({
      method: 'POST',
      url: `/api/gathering/invites/${token}/accept`,
      headers: authHeader(guest.tokens.accessToken),
      payload: { directoryConsent: true },
    });
    expect(accepted.json()).toMatchObject({ groupId: group.id, status: 'ACTIVE' });
    const membership = await prisma.gatheringMembership.findUniqueOrThrow({
      where: { groupId_userId: { groupId: group.id, userId: guest.user.id } },
    });
    expect(membership.status).toBe('ACTIVE');
  });

  it('예전 초대 승인 설정이 켜진 모임도 모임 코드로 승인 없이 바로 가입한다', async () => {
    const owner = await register('코드승인회장');
    const guest = await register('코드가입회원');
    const group = await createGroup(owner.tokens.accessToken, '코드 승인 모임');
    await prisma.gatheringGroup.update({
      where: { id: group.id },
      data: { inviteRequiresApproval: true },
    });
    const link = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/invite-link`,
      headers: authHeader(owner.tokens.accessToken),
      payload: {},
    });
    expect(link.statusCode).toBe(200);
    const code = link.json().code as string;
    expect(code).toBe(gatheringJoinCode(tokenFromInviteUrl(link.json().url as string)));
    const resolved = await app.inject({
      method: 'POST',
      url: '/api/gathering/invite-code',
      headers: authHeader(guest.tokens.accessToken),
      payload: { code },
    });
    expect(resolved.statusCode).toBe(200);
    const accepted = await app.inject({
      method: 'POST',
      url: `/api/gathering/invites/${resolved.json().token}/accept`,
      headers: authHeader(guest.tokens.accessToken),
      payload: { directoryConsent: true },
    });
    expect(accepted.json()).toMatchObject({ groupId: group.id, status: 'ACTIVE' });
    const inside = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}`,
      headers: authHeader(guest.tokens.accessToken),
    });
    expect(inside.statusCode).toBe(200);
  });

  it('링크 복사 후 모임 승인 설정을 켜도 같은 안정 링크로 바로 가입한다', async () => {
    const owner = await register('설정변경원터치');
    const guest = await register('설정변경대기');
    const group = await createGroup(owner.tokens.accessToken, '설정변경 원터치');
    await prisma.gatheringGroup.update({
      where: { id: group.id },
      data: { inviteRequiresApproval: false },
    });
    const url = await inviteLinkUrl(owner.tokens.accessToken, group.id);
    await prisma.gatheringGroup.update({
      where: { id: group.id },
      data: { inviteRequiresApproval: true },
    });
    const token = tokenFromInviteUrl(url);
    const preview = await app.inject({ method: 'GET', url: `/api/gathering/invites/${token}` });
    expect(preview.json().requiresApproval).toBe(false);
    const accepted = await app.inject({
      method: 'POST',
      url: `/api/gathering/invites/${token}/accept`,
      headers: authHeader(guest.tokens.accessToken),
      payload: { directoryConsent: true },
    });
    expect(accepted.json().status).toBe('ACTIVE');
  });

  it('INVITE_MANAGE 없는 회원은 403이다', async () => {
    const owner = await register('권한원터치회장');
    const member = await register('권한원터치회원');
    const group = await createGroup(owner.tokens.accessToken, '권한 원터치');
    const manualInvite = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/invites`,
      headers: authHeader(owner.tokens.accessToken),
      payload: { requiresApproval: false },
    });
    await app.inject({
      method: 'POST',
      url: `/api/gathering/invites/${manualInvite.json().token}/accept`,
      headers: authHeader(member.tokens.accessToken),
      payload: { directoryConsent: true },
    });
    const denied = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/invite-link`,
      headers: authHeader(member.tokens.accessToken),
      payload: {},
    });
    expect(denied.statusCode).toBe(403);
  });

  it('타 모임 groupId로는 초대 링크를 열 수 없다', async () => {
    const owner = await register('격리회장');
    const other = await createGroup(owner.tokens.accessToken, '다른 모임');
    const target = await createGroup(owner.tokens.accessToken, '격리 모임');
    const denied = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${target.id}/invite-link`,
      headers: authHeader(owner.tokens.accessToken),
      payload: {},
    });
    expect(denied.statusCode).toBe(200);
    expect(denied.json().url).toMatch(/^jcikorea:\/\/invite\//);
    const foreign = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${other.id}/invite-link`,
      headers: authHeader(owner.tokens.accessToken),
      payload: {},
    });
    expect(foreign.statusCode).toBe(200);
    expect(foreign.json().url).not.toBe(denied.json().url);
  });

  it('기존 랜덤 토큰 초대는 그대로 수락 가능하다', async () => {
    const owner = await register('랜덤호환');
    const guest = await register('랜덤손님');
    const group = await createGroup(owner.tokens.accessToken, '랜덤 호환');
    const legacy = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/invites`,
      headers: authHeader(owner.tokens.accessToken),
      payload: { requiresApproval: false },
    });
    const token = legacy.json().token as string;
    const accepted = await app.inject({
      method: 'POST',
      url: `/api/gathering/invites/${token}/accept`,
      headers: authHeader(guest.tokens.accessToken),
      payload: { directoryConsent: true },
    });
    expect(accepted.statusCode).toBe(200);
    const stable = await inviteLinkUrl(owner.tokens.accessToken, group.id);
    const stableRow = (
      await prisma.gatheringInvite.findMany({
        where: { groupId: group.id, revokedAt: null },
        orderBy: { createdAt: 'desc' },
      })
    ).find((row) => stable === inviteLink(stableGatheringInviteToken(row.id)));
    expect(stableRow).toBeTruthy();
  });

  it('감사로그에 초대 토큰 평문이 기록되지 않는다', async () => {
    gatheringAuthLimiter.reset();
    const owner = await register('감사회장');
    const group = await createGroup(owner.tokens.accessToken, '감사 모임');
    const res = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/invite-link`,
      headers: authHeader(owner.tokens.accessToken),
      payload: {},
    });
    const token = tokenFromInviteUrl(res.json().url as string);
    const logs = await prisma.gatheringAuditLog.findMany({
      where: { groupId: group.id, action: 'GATHERING_INVITE_CREATE' },
    });
    expect(logs.length).toBeGreaterThan(0);
    for (const row of logs) {
      const payload = row.metaJson ?? '';
      expect(payload.includes(token)).toBe(false);
      expect(payload.includes(token.slice(0, 12))).toBe(false);
    }
  });

  it('사진 폴더 upload-link는 반복·동시 호출 시 같은 URL을 돌려준다', async () => {
    const owner = await register('업로드회장');
    const group = await createGroup(owner.tokens.accessToken, '업로드 모임');
    const folder = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/folders`,
      headers: authHeader(owner.tokens.accessToken),
      payload: { title: '행사 사진' },
    });
    const folderId = folder.json().id as string;
    const once = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/upload-link`,
      headers: authHeader(owner.tokens.accessToken),
      payload: { folderId },
    });
    expect(once.statusCode).toBe(200);
    const parallel = await Promise.all(
      Array.from({ length: 5 }, () =>
        app.inject({
          method: 'POST',
          url: `/api/gathering/groups/${group.id}/upload-link`,
          headers: authHeader(owner.tokens.accessToken),
          payload: { folderId },
        }),
      ),
    );
    for (const row of parallel) expect(row.statusCode).toBe(200);
    const urls = new Set(parallel.map((row) => row.json().url as string));
    expect(urls.size).toBe(1);
    expect(parallel[0].json().url).toBe(once.json().url);
    const links = await prisma.gatheringUploadLink.findMany({
      where: { groupId: group.id, folderId, revokedAt: null },
    });
    expect(links).toHaveLength(1);
    const page = await app.inject({
      method: 'GET',
      url: once.json().url as string,
    });
    expect(page.statusCode).toBe(200);
    expect(stableGatheringUploadToken(links[0].id)).toBe(
      (once.json().url as string).split('/').pop(),
    );
  });
});

describe('STEP06 #112 모바일 UI', () => {
  const source = (path: string) =>
    readFileSync(new URL(`../../../gathering-mobile/${path}`, import.meta.url), 'utf8');

  it('관리 화면에서 발급·목록·URL 표시를 제거하고 초대 링크 복사와 토스트만 남긴다', () => {
    const manage = source('src/features/group/settings/MembersSection.tsx');
    expect(manage).toContain('초대 링크 복사');
    expect(manage).toContain("toast('복사되었습니다')");
    expect(manage).toContain('inviteBusy');
    for (const removed of [
      '초대 링크 다시 발급',
      '초대 링크 만들기',
      '발급한 링크',
      'api.createInvite',
      'api.invites',
      'api.revokeInvite',
      'Share.share',
      'jcikorea://invite',
    ])
      expect(manage).not.toContain(removed);
    expect(manage).toMatch(/inviteError.*FormError/s);
    expect(manage).not.toMatch(/toast\('복사되었습니다'\)[\s\S]*catch[\s\S]*toast\('복사되었습니다'\)/);
  });

  it('UploadLinkPanel은 링크 복사 한 번과 실패 시 성공 토스트 미표시를 따른다', () => {
    const panel = source('src/features/media/UploadLinkPanel.tsx');
    expect(panel).toContain('링크 복사');
    expect(panel).toContain("toast('복사되었습니다')");
    expect(panel).toContain('copyUploadLink');
    for (const removed of [
      '업로드 링크 만들기',
      'setUploadLinkState',
      'uploadLinks(',
      'Share.share',
      '일시중지',
      '폐기',
    ])
      expect(panel).not.toContain(removed);
    const catchBlock = panel.slice(panel.indexOf('} catch'));
    expect(catchBlock).not.toContain("toast('복사되었습니다')");
  });
});