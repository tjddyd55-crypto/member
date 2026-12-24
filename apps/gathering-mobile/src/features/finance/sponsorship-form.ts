import type { z } from 'zod';
import { gatheringSponsorshipBodySchema, type GatheringSponsorshipView } from '@member/contracts';
import { calendarDateFromPaidAt, paidAtFromCalendarDate } from '../forms/values';
import { formatAmountInput, parseAmountInput } from './amount';

export type SponsorshipKind = 'CHANJO' | 'HYEOPCHAN';

export type SponsorshipDraft = {
  kind: SponsorshipKind;
  title: string;
  description: string;
  note: string;
  quantity: string;
  valueAmount: string;
  providerMembershipId: string | null;
  providerName: string;
  occurredOn: Date;
  eventId: string | null;
};

export type SponsorshipBody = z.infer<typeof gatheringSponsorshipBodySchema>;

export function parseSponsorshipValueWon(
  raw: string,
): { ok: true; valueWon: number | null } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, valueWon: null };
  if (/[^0-9,]/.test(trimmed)) {
    return { ok: false, message: '금액은 숫자만 입력해 주세요.' };
  }
  const parsed = parseAmountInput(trimmed);
  if (!Number.isFinite(parsed)) {
    return { ok: false, message: '금액을 확인해 주세요.' };
  }
  if (!Number.isSafeInteger(parsed)) {
    return { ok: false, message: '금액이 너무 큽니다.' };
  }
  if (parsed < 0) return { ok: false, message: '금액은 0 이상이어야 합니다.' };
  return { ok: true, valueWon: parsed };
}

export function validateSponsorshipDraft(draft: SponsorshipDraft): string | null {
  const title = draft.title.trim();
  if (!title) return '항목명을 입력해 주세요.';
  if (title.length > 80) return '항목명은 80자 이하여야 합니다.';

  const memberId = draft.providerMembershipId?.trim() || null;
  const name = draft.providerName.trim();
  if (!memberId && !name) return '제공자는 회원 선택 또는 이름 입력 중 하나가 필요합니다.';
  if (name.length > 60) return '제공자 이름은 60자 이하여야 합니다.';

  const description = draft.description.trim();
  if (description.length > 500) return '내용은 500자 이하여야 합니다.';

  const note = draft.note.trim();
  if (note.length > 500) return '비고는 500자 이하여야 합니다.';

  const quantity = draft.quantity.trim();
  if (quantity.length > 40) return '수량은 40자 이하여야 합니다.';

  const value = parseSponsorshipValueWon(draft.valueAmount);
  if (!value.ok) return value.message;

  return null;
}

export function sponsorshipDraftToBody(
  draft: SponsorshipDraft,
): { ok: true; body: SponsorshipBody } | { ok: false; message: string } {
  const error = validateSponsorshipDraft(draft);
  if (error) return { ok: false, message: error };

  const value = parseSponsorshipValueWon(draft.valueAmount);
  if (!value.ok) return { ok: false, message: value.message };

  const title = draft.title.trim();
  const description = draft.description.trim();
  const note = draft.note.trim();
  const quantity = draft.quantity.trim();
  const memberId = draft.providerMembershipId?.trim() || null;
  const name = draft.providerName.trim();

  return {
    ok: true,
    body: {
      kind: draft.kind,
      title,
      description: description || null,
      valueWon: value.valueWon,
      quantity: quantity || null,
      note: note || null,
      occurredAt: paidAtFromCalendarDate(draft.occurredOn),
      eventId: draft.eventId,
      providerMembershipId: memberId,
      providerName: memberId ? null : name || null,
    },
  };
}
export function sponsorshipViewToDraft(row: GatheringSponsorshipView): SponsorshipDraft {
  return {
    kind: row.kind,
    title: row.title,
    description: row.description ?? '',
    note: row.note ?? '',
    quantity: row.quantity ?? '',
    valueAmount: row.valueWon != null && row.valueWon > 0 ? formatAmountInput(String(row.valueWon)) : '',
    providerMembershipId: row.providerMembershipId,
    providerName: row.providerMembershipId ? '' : (row.providerName ?? ''),
    occurredOn: calendarDateFromPaidAt(row.occurredAt),
    eventId: row.eventId,
  };
}

/**
 * '내용 또는 금액' 한 칸 ↔ 기존 API 필드(description, valueWon) 매핑.
 * - 숫자(쉼표·'원' 허용)만 입력하면 금액(valueWon)으로 저장
 * - 그 외 글자는 내용(description)으로 저장 (물품 찬조 등)
 */
export function sponsorshipContentFromDraft(draft: Pick<SponsorshipDraft, 'description' | 'valueAmount'>): string {
  const description = draft.description.trim();
  const amount = draft.valueAmount.trim();
  if (description && amount) return description + ' (' + amount + '원)';
  if (description) return description;
  return amount;
}

export function sponsorshipContentToFields(raw: string): { description: string; valueAmount: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { description: '', valueAmount: '' };
  const money = trimmed.replace(/\s*원$/, '');
  if (/^[0-9][0-9,]*$/.test(money)) {
    return { description: '', valueAmount: formatAmountInput(money) };
  }
  return { description: trimmed, valueAmount: '' };
}
