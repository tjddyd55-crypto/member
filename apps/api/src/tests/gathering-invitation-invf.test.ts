import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { gatheringAuthLimiter } from '../modules/gathering/rate-limit.js';

// STEP14 INV-F: 14개 시나리오 중 member 쪽 자동 검증. GI 쪽(2·12)과 실기기는 별도 기록.
process.env.INVITATION_SMS_PROVIDER = 'mock';

let app: FastifyInstance;
const userIds: string[] = [];
const groupIds: string[] = [];
const SECRET = 'test-gi-partner-secret-0123456789abcdef';
const GI_BASE = 'https://gi-dev.example.test';

const auth = (token: string) => ({ authorization: 'Bearer ' + token });

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.GI_PARTNER_LAUNCH_SECRET = SECRET;
  process.env.GI_PARTNER_BASE_URL = GI_BASE;
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  vi.unstubAllGlobals();
  delete process.env.GI_PARTNER_LAUNCH_SECRET;
  delete process.env.GI_PARTNER_BASE_URL;
  delete process.env.INVITATION_SMS_PROVIDER;
  if (groupIds.length > 0) {
    const g = { groupId: { in: groupIds } };
    await prisma.gatheringInvitationSendLog.deleteMany({ where: g });
    await prisma.gatheringInvitationRsvp.deleteMany({ where: g });
    await prisma.gatheringInvitationRecipient.deleteMany({ where: g });
    await prisma.gatheringInvitationStorageReport.deleteMany({ where: g });
    await prisma.gatheringInvitationLaunch.deleteMany({ where: g });
    await prisma.gatheringInvitation.deleteMany({ where: g });
    await prisma.gatheringEventAttendance.deleteMany({ where: g });
    await prisma.gatheringEvent.deleteMany({ where: g });
    await prisma.gatheringAuditLog.deleteMany({ where: g });
    await prisma.gatheringRoleAssignment.deleteMany({ where: g });
    await prisma.gatheringExecutiveTerm.deleteMany({ where: g });
    await prisma.gatheringInvite.deleteMany({ where: g });
    await prisma.gatheringMembership.deleteMany({ where: g });
    await prisma.gatheringFinanceYear.deleteMany({ where: g });
    await prisma.gatheringSubscriptionAudit.deleteMany({ where: g });
    await prisma.gatheringSubscription.deleteMany({ where: g });
    await prisma.gatheringTrialClaim.deleteMany({ where: g });
    await prisma.gatheringGroup.deleteMany({ where: { id: { in: groupIds } } });
  }
  if (userIds.length > 0) {
    const u = { userId: { in: userIds } };
    await prisma.gatheringPushToken.deleteMany({ where: u });
    await prisma.gatheringNotification.deleteMany({ where: u });
    await prisma.gatheringAuditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
    await prisma.gatheringSession.deleteMany({ where: u });
    await prisma.gatheringRecoveryCode.deleteMany({ where: u });
    await prisma.gatheringLocalAffiliation.deleteMany({ where: u });
    await prisma.gatheringProfile.deleteMany({ where: u });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
  await app.close();
  await prisma.$disconnect();
});

async function register(name: string) {
  gatheringAuthLimiter.reset();
  const phone = '010' + Math.floor(10000000 + Math.random() * 89999999);
  const res = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: { name, phone, password: 'Passw0rd!', localJcName: '서울테스트', directoryConsent: true, birthDate: '1990-01-15', sex: 'MALE' },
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

async function join(ownerToken: string, groupId: string, memberToken: string) {
  const invite = await app.inject({ method: 'POST', url: '/api/gathering/groups/' + groupId + '/invites', headers: auth(ownerToken), payload: {} });
  const accepted = await app.inject({
    method: 'POST',
    url: '/api/gathering/invites/' + invite.json().token + '/accept',
    headers: auth(memberToken),
    payload: { directoryConsent: true },
  });
  expect(accepted.statusCode).toBe(200);
}

function webhook(payload: object, opts: { secret?: string; badSig?: boolean } = {}) {
  const raw = JSON.stringify(payload);
  const sig = createHmac('sha256', SECRET).update(raw).digest('hex');
  return app.inject({
    method: 'POST',
    url: '/api/integrations/global-invitation/rsvp-events',
    headers: {
      'content-type': 'application/json',
      'x-gi-partner-secret': opts.secret ?? SECRET,
      'x-gi-signature': opts.badSig ? '0'.repeat(64) : sig,
    },
    payload: raw,
  });
}

describe('STEP14 INV-F 초대장 시나리오(자동)', () => {
  it('시나리오 1·3·4·5·6·7·8·9·10·11', async () => {
    const owner = await register('INVF회장');
    const member = await register('INVF회원');
    const outsider = await register('INVF외부');
    const group = await createGroup(owner.tokens.accessToken, 'INVF모임');
    const other = await createGroup(outsider.tokens.accessToken, 'INVF다른모임');
    await join(owner.tokens.accessToken, group.id, member.tokens.accessToken);
    const ot = owner.tokens.accessToken;
    const base = '/api/gathering/groups/' + group.id + '/invitations';

    const event = await prisma.gatheringEvent.create({
      data: { groupId: group.id, title: 'INVF행사', startsAt: new Date('2026-12-30T10:00:00Z'), place: '서울', createdByUserId: owner.user.id },
    });

    // 1·3: 무료 JCI 템플릿 launch, 행사 프리필
    const launch = await app.inject({ method: 'POST', url: base + '/launch', headers: auth(ot), payload: { eventId: event.id } });
    expect(launch.statusCode).toBe(200);
    expect(launch.json()).toMatchObject({ free: true, templateId: 'ORGANIZATION_02_JCI' });
    expect(launch.json().prefill).toMatchObject({ title: 'INVF행사' });
    const invitationId: string = launch.json().invitationId;

    // 4: 편집 재접속(edit scope)
    const edit = await app.inject({ method: 'POST', url: base + '/launch', headers: auth(ot), payload: { invitationId } });
    expect(edit.statusCode).toBe(200);
    expect(edit.json()).toMatchObject({ scope: 'invitation:edit', invitationId });

    // 공개 링크 자동 전달(#176): GI 조회 결과를 저장
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).endsWith('/public-link')) {
        return new Response(JSON.stringify({ jciInvitationId: invitationId, giInvitationId: randomUUID(), published: true, shareSlug: 'invf-slug', sharePath: '/i/invf-slug' }), { status: 200 });
      }
      if (String(url).endsWith('/recipients')) {
        const rows = await prisma.gatheringInvitationRecipient.findMany({ where: { invitationId }, select: { id: true } });
        return new Response(JSON.stringify({ items: rows.map((r) => ({ recipientRef: r.id, recipientId: randomUUID(), token: 'tok-' + r.id })) }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const share = await app.inject({ method: 'GET', url: base + '/' + invitationId + '/share', headers: auth(ot) });
    expect(share.statusCode).toBe(200);
    expect(share.json().publicUrl).toBe(GI_BASE + '/i/invf-slug');

    // 7: 외부 호스트 공개 링크 거절, 허용 호스트 저장
    const bad = await app.inject({ method: 'PUT', url: base + '/' + invitationId + '/public-url', headers: auth(ot), payload: { publicUrl: 'https://evil.example.com/i/x' } });
    expect(bad.statusCode).toBe(400);

    // 5: 전체 회원 선택, 중복 추가 무시
    const all1 = await app.inject({ method: 'POST', url: base + '/' + invitationId + '/recipients', headers: auth(ot), payload: { all: true } });
    expect(all1.statusCode).toBe(200);
    const all2 = await app.inject({ method: 'POST', url: base + '/' + invitationId + '/recipients', headers: auth(ot), payload: { all: true } });
    expect(all2.statusCode).toBe(200);
    const list = await app.inject({ method: 'GET', url: base + '/' + invitationId + '/recipients', headers: auth(ot) });
    expect(list.statusCode).toBe(200);
    const recipients = list.json().items as Array<{ id: string; kind: string }>;
    expect(recipients.length).toBe(2);
    expect(await prisma.gatheringInvitationRecipient.count({ where: { invitationId } })).toBe(2);

    // 6: 선택(외부인) 추가
    const ext = await app.inject({ method: 'POST', url: base + '/' + invitationId + '/recipients', headers: auth(ot), payload: { externals: [{ name: '외부손님' }] } });
    expect(ext.statusCode).toBe(200);
    expect(await prisma.gatheringInvitationRecipient.count({ where: { invitationId, kind: 'EXTERNAL' } })).toBe(1);

    // 수신자 링크
    const links = await app.inject({ method: 'POST', url: base + '/' + invitationId + '/recipients/links', headers: auth(ot), payload: {} });
    expect(links.statusCode).toBe(200);
    for (const item of links.json().items as Array<{ link: string | null }>) {
      if (item.link) expect(item.link.startsWith(GI_BASE + '/i/invf-slug?t=')).toBe(true);
    }

    // 문자 mock: 기본은 mock, 실발송 없음
    const ids = recipients.map((r) => r.id);
    const quote = await app.inject({ method: 'POST', url: base + '/' + invitationId + '/sms/quote', headers: auth(ot), payload: { recipientIds: ids } });
    expect(quote.statusCode).toBe(200);
    const sms = await app.inject({ method: 'POST', url: base + '/' + invitationId + '/sms/send', headers: auth(ot), payload: { recipientIds: ids, confirmed: true } });
    expect([200, 503]).toContain(sms.statusCode);
    if (sms.statusCode === 200) expect(sms.json().status).toBe('MOCK_SENT');

    // 8·9·10: 웹훅 인증, RSVP 저장, 중복·이전 revision 무시, 앱 출석 불변
    await prisma.gatheringEventAttendance.create({
      data: { groupId: group.id, eventId: event.id, userId: member.user.id, status: 'ATTENDING' },
    });
    const attendanceBefore = await prisma.gatheringEventAttendance.findMany({ where: { eventId: event.id } });
    const memberRecipient = await prisma.gatheringInvitationRecipient.findFirst({ where: { invitationId, kind: 'MEMBER', membership: { userId: member.user.id } } });
    const rsvpId = randomUUID();
    const payload = (revision: number, attendance: string, key = randomUUID()) => ({
      idempotencyKey: key,
      rsvpId,
      revision,
      jciInvitationId: invitationId,
      groupId: group.id,
      eventId: event.id,
      recipientRef: memberRecipient?.id ?? null,
      attendance,
      guestCount: 0,
      occurredAt: new Date().toISOString(),
      source: 'recipient',
    });
    expect((await webhook(payload(1, 'yes'), { secret: 'wrong-secret-wrong-secret-wrong-secret' })).statusCode).toBe(401);
    expect((await webhook(payload(1, 'yes'), { badSig: true })).statusCode).toBe(401);
    const dupKey = randomUUID();
    expect((await webhook(payload(1, 'yes', dupKey))).json()).toMatchObject({ ok: true, duplicate: false });
    expect((await webhook(payload(1, 'yes', dupKey))).json()).toMatchObject({ ok: true, duplicate: true });
    expect((await webhook(payload(2, 'no'))).statusCode).toBe(200);
    expect((await webhook(payload(1, 'maybe'))).statusCode).toBe(200);
    const stored = await prisma.gatheringInvitationRsvp.findUnique({ where: { giRsvpId: rsvpId } });
    expect(stored).toMatchObject({ attendance: 'no', revision: 2 });
    expect(await prisma.gatheringInvitationRsvp.count({ where: { invitationId } })).toBe(1);

    const pub = await webhook({ ...payload(1, 'yes'), rsvpId: randomUUID(), recipientRef: null, source: 'public' });
    expect(pub.statusCode).toBe(200);
    const summary = await app.inject({ method: 'GET', url: '/api/gathering/groups/' + group.id + '/events/' + event.id + '/invitation-rsvp-summary', headers: auth(ot) });
    expect(summary.statusCode).toBe(200);
    expect(summary.json()).toMatchObject({ yes: 1, no: 1, publicResponded: 1 });

    const attendanceAfter = await prisma.gatheringEventAttendance.findMany({ where: { eventId: event.id } });
    expect(attendanceAfter).toEqual(attendanceBefore);

    // 11: 다른 모임·권한 없는 회원 접근 차단
    expect((await app.inject({ method: 'GET', url: base + '/' + invitationId, headers: auth(member.tokens.accessToken) })).statusCode).toBe(403);
    expect([403, 404]).toContain((await app.inject({ method: 'GET', url: base + '/' + invitationId, headers: auth(outsider.tokens.accessToken) })).statusCode);
    const cross = await app.inject({
      method: 'GET',
      url: '/api/gathering/groups/' + other.id + '/invitations/' + invitationId,
      headers: auth(outsider.tokens.accessToken),
    });
    expect(cross.statusCode).toBe(404);
    expect((await webhook({ ...payload(3, 'yes'), groupId: other.id })).statusCode).toBe(409);
  });
});
