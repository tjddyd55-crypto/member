import { describe, expect, it } from 'vitest';
import { isPaymentUrl } from '../../../gathering-mobile/src/features/invitations/is-payment-url';

describe('isPaymentUrl', () => {
  it('결제·정산 경로를 막는다', () => {
    expect(isPaymentUrl('https://example.com/payment')).toBe(true);
    expect(isPaymentUrl('https://example.com/checkout/confirm')).toBe(true);
    expect(isPaymentUrl('https://example.com/app/Billing')).toBe(true);
    expect(isPaymentUrl('https://example.com/pricing/plans')).toBe(true);
  });

  it('toss·stripe 관련 URL을 막는다', () => {
    expect(isPaymentUrl('https://pay.toss.im/checkout')).toBe(true);
    expect(isPaymentUrl('https://checkout.stripe.com/pay/cs_test')).toBe(true);
  });

  it('일반 편집·미리보기 URL은 허용한다', () => {
    expect(isPaymentUrl('https://gi.example.com/partner/jci')).toBe(false);
    expect(isPaymentUrl('https://example.com/events/abc/preview')).toBe(false);
  });
});
import { invitationEditorEntryUrl } from '../../../gathering-mobile/src/features/invitations/editor-url';

describe('invitationEditorEntryUrl', () => {
  it('토큰은 fragment로만 전달하고 쿼리는 제거한다', () => {
    expect(invitationEditorEntryUrl('https://gi.example.com/partner/jci?x=1#old', 'a b')).toBe(
      'https://gi.example.com/partner/jci#token=a%20b',
    );
  });
});
