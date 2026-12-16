import { createHmac, timingSafeEqual } from 'node:crypto';

export function computeGiWebhookSignatureHex(secret: string, rawBody: string): string {
  return createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

export function verifyGiWebhookSignature(secret: string, rawBody: string, signatureHeader: string | undefined): boolean {
  if (!signatureHeader?.trim()) return false;
  const expected = computeGiWebhookSignatureHex(secret, rawBody);
  const provided = signatureHeader.trim().toLowerCase();
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** revision 이 저장된 값보다 클 때만 RSVP를 갱신한다. 같거나 작으면 멱등 무시. */
export function shouldApplyRsvpRevision(storedRevision: number | null | undefined, incomingRevision: number): boolean {
  if (storedRevision == null) return true;
  return incomingRevision > storedRevision;
}