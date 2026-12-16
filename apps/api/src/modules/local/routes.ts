import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireGatheringUserId } from '../gathering/http.js';
import { SlidingWindowLimiter } from '../gathering/rate-limit.js';
import { cancelLocalJoin, getLocalMe, requestLocalJoin } from './join-request.js';
import { localMemberGuard, localPermissionGuard } from './access.js';
import { localAdminMemberRoutes } from './admin-members.js';
import { localAdminMemberRegisterRoutes } from './admin-member-register.js';
import { localAdminProfileLinkRoutes } from './admin-profile-link.js';
import { localAdminDuplicatesRoutes } from './admin-duplicates.js';
import { localMemberPhotoRoutes } from './member-photo.js';
import { localMemberProfileRoutes } from './member-profile.js';
import { localMemberSearchRoutes } from './member-search.js';
import { localPositionRoutes } from './positions.js';
import { localPositionAssignmentRoutes } from './position-assignments.js';
import { localPositionYearCopyRoutes } from './position-year-copy.js';
import { localPresidentsRoutes } from './presidents.js';
import { localPositionRosterRoutes } from './position-roster.js';
import { localPermissionGrantRoutes } from './permission-grants.js';
import { localSuccessorPlanRoutes } from './successor-plan.js';
import { localHandoverApplyRoutes } from './handover-apply.js';
import { localEmergencyHandoverRoutes } from './emergency-handover.js';
import { localSecretaryRosterRoutes } from './secretary-roster.js';
import { localDocumentRoutes } from './documents.js';
import { localDocumentExtractRoutes } from './document-extract.js';
import { localBylawReadRoutes } from './bylaw-read.js';
import { localNoticeRoutes } from './notices.js';
import { localEventRoutes } from './events.js';
import { localLibraryRoutes } from './local-library.js';
import { localSmsRoutes } from './sms.js';
import { localDocumentVersionFileRoutes } from './document-version-file.js';
import { localSubscriptionRoutes } from './subscription-routes.js';
import { parseAddressSearchQuery, searchAddresses } from './address-search.js';

type LocalRoute = { Params: { localId: string } };

async function ping(request: FastifyRequest<LocalRoute>) {
  const { localId, role } = request.localAccess!;
  return { ok: true, localId, role };
}

export const gatheringLocalRoutes: FastifyPluginAsync = async (app) => {
  app.decorateRequest('localAccess', null);
  app.setChildLoggerFactory((logger, bindings, options) =>
    logger.child(bindings, {
      ...options,
      // Fastify's default request serializer logs the raw URL, including query values.
      serializers: { req: (request: FastifyRequest) => ({ method: request.method }) },
    }),
  );

  await app.register(localAdminMemberRoutes);
  await app.register(localAdminMemberRegisterRoutes);
  await app.register(localAdminProfileLinkRoutes);
  await app.register(localAdminDuplicatesRoutes);
  await app.register(localMemberSearchRoutes);
  await app.register(localMemberProfileRoutes);
  await app.register(localMemberPhotoRoutes);
  await app.register(localPositionRoutes);
  await app.register(localPositionAssignmentRoutes);
  await app.register(localPositionYearCopyRoutes);
  await app.register(localPresidentsRoutes);
  await app.register(localPositionRosterRoutes);
  await app.register(localPermissionGrantRoutes);
  await app.register(localSuccessorPlanRoutes);
  await app.register(localHandoverApplyRoutes);
  await app.register(localEmergencyHandoverRoutes);
  await app.register(localSecretaryRosterRoutes);
  await app.register(localDocumentRoutes);
  await app.register(localDocumentExtractRoutes);
  await app.register(localBylawReadRoutes);
  await app.register(localNoticeRoutes);
  await app.register(localEventRoutes);
  await app.register(localLibraryRoutes);
  await app.register(localSmsRoutes);
  await app.register(localDocumentVersionFileRoutes);
  await app.register(localSubscriptionRoutes);

  const auth = { preHandler: [app.authenticateGathering] };
  const joinLimiter = new SlidingWindowLimiter(30, 60_000);
  const addressSearchLimiter = new SlidingWindowLimiter(30, 60_000);
  const emptyBody = z.object({}).strict().optional();

  app.get('/api/local/me', auth, (request) => getLocalMe(requireGatheringUserId(request)));

  app.get('/api/local/address-search', auth, async (request) => {
    const userId = requireGatheringUserId(request);
    addressSearchLimiter.assert(userId);
    const query = parseAddressSearchQuery(request.query as { keyword?: string; page?: string; size?: string });
    return searchAddresses(query);
  });

  app.post<LocalRoute>('/api/local/:localId/join-request', auth, async (request, reply) => {
    const userId = requireGatheringUserId(request);
    joinLimiter.assert(userId);
    emptyBody.parse(request.body);
    const { created, membership } = await requestLocalJoin(userId, request.params.localId);
    return reply.code(created ? 201 : 200).send({ membership });
  });

  app.delete<LocalRoute>('/api/local/:localId/join-request', auth, async (request) => {
    const userId = requireGatheringUserId(request);
    joinLimiter.assert(userId);
    return { membership: await cancelLocalJoin(userId, request.params.localId) };
  });

  app.get<LocalRoute>('/api/local/:localId/ping', {
    preHandler: [app.authenticateGathering, localMemberGuard],
  }, ping);
  app.get<LocalRoute>('/api/local/:localId/admin-ping', {
    preHandler: [app.authenticateGathering, localPermissionGuard('members.manage')],
  }, ping);
};
