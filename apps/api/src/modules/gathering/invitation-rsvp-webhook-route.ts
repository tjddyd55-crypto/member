import { Readable } from 'node:stream';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { handleGiRsvpWebhook } from './invitation-send.js';

type GiRawRequest = FastifyRequest & { giRawBody?: string };

export const gatheringInvitationRsvpWebhookRoute: FastifyPluginAsync = async (app) => {
  app.addHook('preParsing', async (request, _reply, payload) => {
    const chunks: Buffer[] = [];
    for await (const chunk of payload) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    const raw = Buffer.concat(chunks);
    (request as GiRawRequest).giRawBody = raw.toString('utf8');
    return Readable.from(raw);
  });

  app.post('/api/integrations/global-invitation/rsvp-events', async (request) => {
    const header = request.headers['x-gi-partner-secret'];
    const signature = request.headers['x-gi-signature'];
    const rawBody = (request as GiRawRequest).giRawBody ?? '';
    return handleGiRsvpWebhook(
      typeof header === 'string' ? header : undefined,
      typeof signature === 'string' ? signature : undefined,
      rawBody,
    );
  });
};