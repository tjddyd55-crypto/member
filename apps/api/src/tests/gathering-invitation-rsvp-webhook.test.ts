import { describe, expect, it } from 'vitest';
import {
  computeGiWebhookSignatureHex,
  shouldApplyRsvpRevision,
  verifyGiWebhookSignature,
} from '../modules/gathering/invitation-rsvp-verify.js';

describe('GI RSVP webhook signature', () => {
  const secret = 'test-partner-secret-at-least-32-chars!!';
  const rawBody = '{"idempotencyKey":"evt-1","rsvpId":"rsvp-1","revision":1}';

  it('computes stable HMAC-SHA256 hex', () => {
    const sig = computeGiWebhookSignatureHex(secret, rawBody);
    expect(sig).toMatch(/^[a-f0-9]{64}$/);
    expect(computeGiWebhookSignatureHex(secret, rawBody)).toBe(sig);
  });

  it('verifies matching x-gi-signature', () => {
    const sig = computeGiWebhookSignatureHex(secret, rawBody);
    expect(verifyGiWebhookSignature(secret, rawBody, sig)).toBe(true);
    expect(verifyGiWebhookSignature(secret, rawBody, sig.toUpperCase())).toBe(true);
  });

  it('rejects wrong secret or tampered body', () => {
    const sig = computeGiWebhookSignatureHex(secret, rawBody);
    expect(verifyGiWebhookSignature('wrong-secret-also-32-chars-minimum!!', rawBody, sig)).toBe(false);
    expect(verifyGiWebhookSignature(secret, rawBody + ' ', sig)).toBe(false);
    expect(verifyGiWebhookSignature(secret, rawBody, undefined)).toBe(false);
  });
});

describe('shouldApplyRsvpRevision', () => {
  it('applies when nothing stored yet', () => {
    expect(shouldApplyRsvpRevision(null, 1)).toBe(true);
    expect(shouldApplyRsvpRevision(undefined, 0)).toBe(true);
  });

  it('applies only when incoming revision is greater', () => {
    expect(shouldApplyRsvpRevision(3, 4)).toBe(true);
    expect(shouldApplyRsvpRevision(3, 3)).toBe(false);
    expect(shouldApplyRsvpRevision(5, 2)).toBe(false);
  });
});