import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { assertOperatorSecret } from '../gathering/subscription/service.js';
import { requireGatheringUserId } from '../gathering/http.js';
import { localMemberGuard } from './access.js';
import { grantLocalSubscription, readLocalSubscription } from './subscription.js';

const params = z.object({ localId: z.string().min(1) });
const grantSchema = z.object({
  source: z.enum(['PAID', 'COMPLIMENTARY']),
  idempotencyKey: z.string().trim().min(8).max(80),
  note: z.string().trim().max(500).optional(),
  startsAt: z.string().datetime().optional(),
});

export const localSubscriptionRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Params: { localId: string } }>(
    '/api/local/:localId/subscription',
    { preHandler: [app.authenticateGathering, localMemberGuard] },
    async (request) => readLocalSubscription(params.parse(request.params).localId),
  );

  app.post<{ Params: { localId: string } }>(
    '/api/local/admin/:localId/subscription',
    { preHandler: [app.authenticateGathering] },
    async (request) => {
      assertOperatorSecret(request.headers['x-gathering-operator-secret']);
      return grantLocalSubscription(
        requireGatheringUserId(request),
        params.parse(request.params).localId,
        grantSchema.parse(request.body),
      );
    },
  );
};
