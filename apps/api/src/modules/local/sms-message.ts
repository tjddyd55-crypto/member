export type SmsMessageKind = 'SMS' | 'LMS';

const SMS_BYTE_LIMIT = 90;

export function countSmsEucKrBytes(text: string): number {
  let bytes = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    bytes += code <= 0x7f ? 1 : 2;
  }
  return bytes;
}

export function classifySmsMessage(body: string): { charCount: number; byteCount: number; messageKind: SmsMessageKind } {
  const charCount = [...body].length;
  const byteCount = countSmsEucKrBytes(body);
  const messageKind: SmsMessageKind = byteCount <= SMS_BYTE_LIMIT ? 'SMS' : 'LMS';
  return { charCount, byteCount, messageKind };
}

export type EstimatedSmsCost = {
  estimatedCostKrw: number | null;
  costNote: string;
};

export function estimateSmsCost(deliverableCount: number, messageKind: SmsMessageKind): EstimatedSmsCost {
  void messageKind;
  if (deliverableCount <= 0) {
    return { estimatedCostKrw: null, costNote: '단가 미정' };
  }
  return { estimatedCostKrw: null, costNote: '단가 미정' };
}