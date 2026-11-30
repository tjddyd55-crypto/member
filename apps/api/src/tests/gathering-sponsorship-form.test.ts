import { describe, expect, it } from 'vitest';
import {
  parseSponsorshipValueWon,
  sponsorshipDraftToBody,
  validateSponsorshipDraft,
  type SponsorshipDraft,
} from '../../../gathering-mobile/src/features/finance/sponsorship-form';

const baseDraft = (): SponsorshipDraft => ({
  kind: 'CHANJO',
  title: '예시 찬조',
  description: '',
  note: '',
  quantity: '',
  valueAmount: '',
  providerMembershipId: 'mem-1',
  providerName: '',
  occurredOn: new Date('2026-06-01T12:00:00+09:00'),
  eventId: null,
});

describe('sponsorship-form 검증', () => {
  it('항목명 빈값을 거부한다', () => {
    expect(validateSponsorshipDraft({ ...baseDraft(), title: '   ' })).toMatch(/항목명/);
  });

  it('항목명 81자를 거부한다', () => {
    expect(validateSponsorshipDraft({ ...baseDraft(), title: '가'.repeat(81) })).toMatch(/80자/);
  });

  it('제공자가 없으면 거부한다', () => {
    expect(
      validateSponsorshipDraft({
        ...baseDraft(),
        providerMembershipId: null,
        providerName: '',
      }),
    ).toMatch(/제공자/);
  });

  it('회원 id만으로 통과한다', () => {
    expect(validateSponsorshipDraft(baseDraft())).toBeNull();
  });

  it('이름만으로 통과한다', () => {
    expect(
      validateSponsorshipDraft({
        ...baseDraft(),
        providerMembershipId: null,
        providerName: '회원 A',
      }),
    ).toBeNull();
  });

  it('금액 1,000은 1000으로 파싱한다', () => {
    expect(parseSponsorshipValueWon('1,000')).toEqual({ ok: true, valueWon: 1000 });
  });

  it('금액 빈값은 null이다', () => {
    expect(parseSponsorshipValueWon('')).toEqual({ ok: true, valueWon: null });
  });

  it('금액 abc는 오류다', () => {
    const result = parseSponsorshipValueWon('abc');
    expect(result.ok).toBe(false);
  });

  it('금액 음수는 오류다', () => {
    const result = parseSponsorshipValueWon('-1');
    expect(result.ok).toBe(false);
  });

  it('수량 41자는 거부한다', () => {
    expect(validateSponsorshipDraft({ ...baseDraft(), quantity: '가'.repeat(41) })).toMatch(/40자/);
  });

  it('CHANJO/HYEOPCHAN 본문 매핑과 occurredAt ISO', () => {
    const chanjo = sponsorshipDraftToBody(baseDraft());
    expect(chanjo.ok).toBe(true);
    if (chanjo.ok) {
      expect(chanjo.body.kind).toBe('CHANJO');
      expect(chanjo.body.providerMembershipId).toBe('mem-1');
      expect(chanjo.body.occurredAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
      expect(chanjo.body.valueWon).toBeNull();
    }
    const hyeop = sponsorshipDraftToBody({ ...baseDraft(), kind: 'HYEOPCHAN', valueAmount: '2,500' });
    expect(hyeop.ok).toBe(true);
    if (hyeop.ok) {
      expect(hyeop.body.kind).toBe('HYEOPCHAN');
      expect(hyeop.body.valueWon).toBe(2500);
    }
  });
});