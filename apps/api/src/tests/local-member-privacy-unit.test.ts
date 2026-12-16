import { describe, expect, it } from 'vitest';
import {
  applyMemberProfilePrivacy,
  resolvePrivacyMap,
  type MemberAddressView,
  type MemberProfileDetailView,
} from '../services/privacy.js';

function addr(kind: string): MemberAddressView {
  return { kind, postalCode: '00001', roadAddress: '예시로 1', jibunAddress: null, detailAddress: '101호', sameAsKind: null, legacyText: null };
}

function view(): MemberProfileDetailView {
  return {
    id: 'p1', localId: 'l1', memberNumber: null, name: '회원 A', hanjaName: null, englishName: null,
    phone: '01000000001', email: null, birthDate: null, birthCalendarType: 'SOLAR', currentPositionText: null,
    spouseName: null, homePhone: null, homeFax: null, hobby: null, specialty: null, introduction: null,
    helpOffer: null, helpWanted: null, memberClass: null, hasPhoto: true,
    addresses: ['HOME', 'WORK', 'MAIL', 'GIFT'].map(addr),
    companies: [{ address: '예시로 2' } as never],
    families: [],
  };
}

const road = (v: MemberProfileDetailView, kind: string) => v.addresses.find((a) => a.kind === kind)?.roadAddress;

describe('회원 상세 공개 범위 — 수신지·직장 주소', () => {
  it('우편물·선물 수신지는 일반 회원에게 숨기고 본인·관리자에게만 보인다', () => {
    const map = resolvePrivacyMap([]);
    const member = applyMemberProfilePrivacy(view(), map, 'MEMBER', false);
    expect(road(member, 'MAIL')).toBeNull();
    expect(road(member, 'GIFT')).toBeNull();
    expect(road(member, 'HOME')).toBe('예시로 1');
    const admin = applyMemberProfilePrivacy(view(), map, 'LOCAL_ADMIN', false);
    expect(road(admin, 'MAIL')).toBe('예시로 1');
    const self = applyMemberProfilePrivacy(view(), map, 'MEMBER', true);
    expect(road(self, 'GIFT')).toBe('예시로 1');
  });

  it('직장 주소 비공개면 회사 주소 문자열도 숨긴다', () => {
    const map = resolvePrivacyMap([{ fieldKey: 'workAddress', visibility: 'PRIVATE' }]);
    const member = applyMemberProfilePrivacy(view(), map, 'MEMBER', false);
    expect(road(member, 'WORK')).toBeNull();
    expect(member.companies[0]?.address).toBeNull();
  });
});
