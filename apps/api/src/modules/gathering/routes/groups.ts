import { gatheringJoinCode } from '../crypto.js';
import { joinPage } from '../join-page.js';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import {
  gatheringAcceptInviteSchema,
  gatheringGroupCreateSchema,
  gatheringInviteCreateSchema,
  gatheringMemberQuerySchema,
  gatheringManualMemberCreateSchema,
  gatheringManualMemberUpdateSchema,
  gatheringManualMemberLinkSchema,
  gatheringMembershipDecisionSchema,
  gatheringRoleAssignSchema,
} from '@member/contracts';
import { gatheringAuthLimiter } from '../rate-limit.js';
import { createGroup, updateGroup } from '../group-write.js';
import { getGroupDetail, listGroupMembers, listMyGroups } from '../group-read.js';
import { gatheringHomeSummary } from '../home-summary.js';
import { acceptGatheringInvite } from '../invite-accept.js';
import {
  createGatheringInvite,
  getOrCreateGatheringInviteLink,
  listGatheringInvites,
  previewGatheringInvite,
  resolveGatheringCode,
  revokeGatheringInvite,
} from '../invite-service.js';
import { linkManualMember, manageManualMember } from '../manual-members.js';
import { decideMembership } from '../membership-service.js';
import { assignGatheringRole, revokeGatheringRole } from '../role-service.js';
import { limitGatheringAuth, requireGatheringUserId } from '../http.js';

const groupParams = z.object({ groupId: z.string().min(1) });
const inviteParams = z.object({ groupId: z.string().min(1), inviteId: z.string().min(1) });
const roleParams = z.object({ groupId: z.string().min(1), assignmentId: z.string().min(1) });
const memberParams = z.object({ groupId: z.string().min(1), membershipId: z.string().min(1) });
const tokenParams = z.object({ token: z.string().min(20) });
const listQuery = z.object({ q: z.string().optional(), groupId: z.string().optional() });

export const gatheringGroupRoutes: FastifyPluginAsync = async (app) => {
  const auth = { preHandler: [app.authenticateGathering] };

  app.get('/api/gathering/groups', auth, async (request) => {
    const query = listQuery.parse(request.query);
    return { items: await listMyGroups(requireGatheringUserId(request), query.q) };
  });

  app.post('/api/gathering/groups', auth, async (request) => {
    const body = gatheringGroupCreateSchema.parse(request.body);
    return createGroup(requireGatheringUserId(request), body);
  });

  app.get('/api/gathering/groups/:groupId', auth, async (request) => {
    const params = groupParams.parse(request.params);
    return getGroupDetail(requireGatheringUserId(request), params.groupId);
  });

  app.get('/api/gathering/groups/:groupId/home', auth, async (request) => {
    const params = groupParams.parse(request.params);
    return gatheringHomeSummary(requireGatheringUserId(request), params.groupId);
  });

  app.patch('/api/gathering/groups/:groupId', auth, async (request) => {
    const params = groupParams.parse(request.params);
    return updateGroup(requireGatheringUserId(request), params.groupId, request.body);
  });

  app.get('/api/gathering/groups/:groupId/members', auth, async (request) => {
    const params = groupParams.parse(request.params);
    const query = gatheringMemberQuerySchema.parse(request.query);
    const items = await listGroupMembers(
      requireGatheringUserId(request),
      params.groupId,
      query.q,
      query.status ?? 'ACTIVE',
    );
    return { items };
  });

  app.post(
    '/api/gathering/groups/:groupId/members/:membershipId/decision',
    auth,
    async (request) => {
      const params = memberParams.parse(request.params);
      const body = gatheringMembershipDecisionSchema.parse(request.body);
      return decideMembership(
        requireGatheringUserId(request),
        params.groupId,
        params.membershipId,
        body.decision,
      );
    },
  );

  const manual = '/api/gathering/groups/:groupId/manual-members';
  app.post(manual, auth, async (request) => {
    const { groupId } = groupParams.parse(request.params);
    return manageManualMember(requireGatheringUserId(request), groupId, {
      action: 'CREATE', input: gatheringManualMemberCreateSchema.parse(request.body),
    });
  });
  app.patch(`${manual}/:membershipId`, auth, async (request) => {
    const { groupId, membershipId } = memberParams.parse(request.params);
    return manageManualMember(requireGatheringUserId(request), groupId, {
      action: 'UPDATE', membershipId, input: gatheringManualMemberUpdateSchema.parse(request.body),
    });
  });
  app.delete(`${manual}/:membershipId`, auth, async (request) => {
    const { groupId, membershipId } = memberParams.parse(request.params);
    return manageManualMember(requireGatheringUserId(request), groupId, { action: 'DELETE', membershipId });
  });
  app.post(`${manual}/:membershipId/link`, auth, async (request) => {
    const { groupId, membershipId } = memberParams.parse(request.params);
    const { targetMembershipId } = gatheringManualMemberLinkSchema.parse(request.body);
    return linkManualMember(requireGatheringUserId(request), groupId, membershipId, targetMembershipId);
  });

  app.post('/api/gathering/groups/:groupId/roles', auth, async (request) => {
    const params = groupParams.parse(request.params);
    const body = gatheringRoleAssignSchema.parse(request.body);
    return assignGatheringRole(requireGatheringUserId(request), params.groupId, body);
  });

  app.post('/api/gathering/groups/:groupId/roles/:assignmentId/revoke', auth, async (request) => {
    const params = roleParams.parse(request.params);
    return revokeGatheringRole(
      requireGatheringUserId(request),
      params.groupId,
      params.assignmentId,
    );
  });

  app.get('/api/gathering/groups/:groupId/invites', auth, async (request) => {
    const params = groupParams.parse(request.params);
    return { items: await listGatheringInvites(requireGatheringUserId(request), params.groupId) };
  });

  app.post('/api/gathering/groups/:groupId/invites', auth, async (request) => {
    const params = groupParams.parse(request.params);
    const body = gatheringInviteCreateSchema.parse(request.body);
    return createGatheringInvite(requireGatheringUserId(request), params.groupId, body);
  });

  app.post('/api/gathering/groups/:groupId/invite-link', auth, async (request) => {
    const params = groupParams.parse(request.params);
    const { url } = await getOrCreateGatheringInviteLink(requireGatheringUserId(request), params.groupId);
    return { url, code: gatheringJoinCode(url.slice(url.lastIndexOf('/') + 1)) };
  });

  app.post('/api/gathering/invite-code', auth, async (request, reply) => {
    limitGatheringAuth(request, gatheringAuthLimiter);
    const { code } = z.object({ code: z.string().length(19) }).strict().parse(request.body);
    reply.header('Cache-Control', 'no-store');
    return resolveGatheringCode(code);
  });

  app.get('/api/gathering/join', async (_request, reply) => {
    return reply.header('Referrer-Policy', 'no-referrer')
      .header('Cache-Control', 'no-store')
      .type('text/html; charset=utf-8').send(joinPage);
  });

  app.post('/api/gathering/groups/:groupId/invites/:inviteId/revoke', auth, async (request) => {
    const params = inviteParams.parse(request.params);
    return revokeGatheringInvite(requireGatheringUserId(request), params.groupId, params.inviteId);
  });

  app.get('/api/gathering/invites/:token', async (request) => {
    limitGatheringAuth(request, gatheringAuthLimiter);
    const params = tokenParams.parse(request.params);
    return previewGatheringInvite(params.token);
  });

  app.post('/api/gathering/invites/:token/accept', auth, async (request) => {
    limitGatheringAuth(request, gatheringAuthLimiter);
    const params = tokenParams.parse(request.params);
    gatheringAcceptInviteSchema.parse(request.body);
    return acceptGatheringInvite(requireGatheringUserId(request), params.token);
  });
};
