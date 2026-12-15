import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import jwt from 'jsonwebtoken';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { gatheringAuthLimiter } from '../modules/gathering/rate-limit.js';

let app: FastifyInstance;
const userIds: string[] = [];
const groupIds: string[] = [];
const SECRET = 'test-gi-partner-secret-0123456789abcdef';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  delete process.env.GI_PARTNER_LAUNCH_SECRET;
  delete process.env.GI_PARTNER_BASE_URL;
  await cleanup();
  await app.close();
  await prisma.$disconnect();
});

const auth = (token: string) => ({ authorization: 'Bearer ' + token });

async function register(name: string) {
  gatheringAuthLimiter.reset();
  const phone = '010' + Math.floor(10000000 + Math.random() * 89999999);
  const res = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      name,
      phone,
      password: 'Passw0rd!',
      localJcName: '서울테스트',
      directoryConsent: true,
      birthDate: '1990-01-15',
      sex: 'MALE',
    },
  });
  expect(res.statusCode).toBe(200);
  userIds.push(res.json().user.id);
  return res.json() as { tokens: { accessToken: string }; user: { id: string } };
}

async function createGroup(token: string, name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/gathering/groups', headers: auth(token), payload: { name } });
  expect(res.statusCode).toBe(200);
  groupIds.push(res.json().id);
  return res.json() as { id: string };
}

async function cleanup() {
  if (groupIds.length > 0) {
    await prisma.gatheringInvitationLaunch.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringInvitation.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringEventAttendance.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringEvent.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringAuditLog.deleteMany({ where: { groupId: { in: groupIds } } });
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
  if (userIds.length === 0) return;
  await prisma.gatheringPushToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringNotification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringAuditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.gatheringSession.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringRecoveryCode.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringLocalAffiliation.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringProfile.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

describe('STEP14 INV-C 초대장 launch 토큰', () => {
  it('설정이 없으면 503, 권한 없는 회원·외부인은 거절, 회장은 무료 JCI 템플릿 토큰을 받는다', async () => {
    const owner = await register('초대장회장');
    const member = await register('초대장회원');
    const outsider = await register('초대장외부');
    const group = await createGroup(owner.tokens.accessToken, '초대장모임');
    const invite = await app.inject({ method: 'POST', url: '/api/gathering/groups/' + group.id + '/invites', headers: auth(owner.tokens.accessToken), payload: {} });
    const accepted = await app.inject({ method: 'POST', url: '/api/gathering/invites/' + invite.json().token + '/accept', headers: auth(member.tokens.accessToken), payload: { directoryConsent: true } });
    expect(accepted.statusCode).toBe(200);

    const launch = (token: string, payload: object = {}) =>
      app.inject({ method: 'POST', url: '/api/gathering/groups/' + group.id + '/invitations/launch', headers: auth(token), payload });

    delete process.env.GI_PARTNER_LAUNCH_SECRET;
    expect((await launch(owner.tokens.accessToken)).statusCode).toBe(503);

    process.env.GI_PARTNER_LAUNCH_SECRET = SECRET;
    process.env.GI_PARTNER_BASE_URL = 'https://gi-dev.example.test/';

    expect((await launch(member.tokens.accessToken)).statusCode).toBe(403);
    expect([403, 404]).toContain((await launch(outsider.tokens.accessToken)).statusCode);

    const event = await prisma.gatheringEvent.create({
      data: { groupId: group.id, title: '송년회', startsAt: new Date('2026-12-20T10:00:00Z'), place: '서울', createdByUserId: owner.user.id },
    });
    const res = await launch(owner.tokens.accessToken, { eventId: event.id });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ templateId: 'ORGANIZATION_02_JCI', scope: 'invitation:create', free: true, launchUrl: 'https://gi-dev.example.test/partner/jci' });
    expect(body.prefill).toMatchObject({ groupName: '초대장모임', title: '송년회', place: '서울' });
    const claims = jwt.verify(body.token, SECRET, { issuer: 'jci-korea', audience: 'global-invitation' }) as Record<string, unknown>;
    expect(claims).toMatchObject({ sub: owner.user.id, groupId: group.id, eventId: event.id, templateId: 'ORGANIZATION_02_JCI', free: true });

    const audit = await prisma.gatheringAuditLog.findFirst({ where: { groupId: group.id, action: 'GATHERING_INVITATION_LAUNCH' } });
    expect(audit?.metaJson ?? '').not.toContain(body.token);

    // 목록·상세
    const list = await app.inject({ method: 'GET', url: '/api/gathering/groups/' + group.id + '/invitations', headers: auth(owner.tokens.accessToken) });
    expect(list.statusCode).toBe(200);
    expect(list.json().items.map((i: { id: string }) => i.id)).toContain(body.invitationId);
    expect((await app.inject({ method: 'GET', url: '/api/gathering/groups/' + group.id + '/invitations', headers: auth(member.tokens.accessToken) })).statusCode).toBe(403);

    // 다른 모임 행사로는 프리필 불가
    const otherGroup = await createGroup(outsider.tokens.accessToken, '다른모임');
    const foreignEvent = await prisma.gatheringEvent.create({
      data: { groupId: otherGroup.id, title: '외부행사', startsAt: new Date(), createdByUserId: outsider.user.id },
    });
    expect((await launch(owner.tokens.accessToken, { eventId: foreignEvent.id })).statusCode).toBe(404);

    // 교환: 파트너 비밀 필요, 1회용
    const consume = (secret: string | undefined, token: string) =>
      app.inject({
        method: 'POST',
        url: '/api/integrations/global-invitation/launch/consume',
        headers: secret ? { 'x-gi-partner-secret': secret } : {},
        payload: { token },
      });
    expect((await consume(undefined, body.token)).statusCode).toBe(401);
    expect((await consume('wrong-secret-wrong-secret-wrong-secret', body.token)).statusCode).toBe(401);
    const forged = jwt.sign({ sub: owner.user.id, jti: claims.jti }, 'another-secret-another-secret-000000');
    expect((await consume(SECRET, forged)).statusCode).toBe(401);
    const ok = await consume(SECRET, body.token);
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ groupId: group.id, invitationId: body.invitationId, free: true, templateId: 'ORGANIZATION_02_JCI' });
    expect((await consume(SECRET, body.token)).statusCode).toBe(401);

    // 편집 launch
    const edit = await launch(owner.tokens.accessToken, { invitationId: body.invitationId });
    expect(edit.statusCode).toBe(200);
    expect(edit.json().scope).toBe('invitation:edit');

    // 앱 출석은 건드리지 않는다
    expect(await prisma.gatheringEventAttendance.count({ where: { groupId: group.id } })).toBe(0);
  });
});
