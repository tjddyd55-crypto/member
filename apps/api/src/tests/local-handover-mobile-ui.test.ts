import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  formatHandoverDateKst,
  formatMemberSearchIdentity,
  handoverOrganizationLabel,
  isHandoverEffectiveDateDue,
  localHandoverErrorMessage,
  canShowEvaluateHandovers,
  emergencyHandoverStatusLabel,
  permissionGrantsEnforcedLabel,
  permissionGrantStatusLabel,
  permissionKeyLabel,
  rosterConfirmRequiresLabel,
  rosterConfirmationStatusLabel,
  successorStatusLabel,
  canSecretaryConfirmRoster,
  clampSecretaryYear,
  defaultSecretaryYear,
  stepSecretaryYear,
} from '../../../gathering-mobile/src/features/local/local-handover';

const mobile = new URL('../../../gathering-mobile/', import.meta.url);
const HUB_DISCLAIMER = '모임 차기 협의회장 인계와 다른 로컬 기능입니다';

function stripHubDisclaimer(source: string): string {
  return source.replace(HUB_DISCLAIMER, '');
}

describe('local-handover · 순수 로직', () => {
  it('상태·조직 라벨', () => {
    expect(successorStatusLabel('NOMINATED')).toBe('지정됨');
    expect(successorStatusLabel('ACCEPTED')).toBe('수락됨');
    expect(successorStatusLabel('DECLINED')).toBe('거절됨');
    expect(successorStatusLabel('CANCELLED')).toBe('취소됨');
    expect(successorStatusLabel('APPLIED')).toBe('적용됨');
    expect(handoverOrganizationLabel('ACTIVE')).toBe('현역');
    expect(handoverOrganizationLabel('OB')).toBe('특우');
  });

  it('오류 코드 한국어 매핑', () => {
    expect(localHandoverErrorMessage('SUCCESSOR_PLAN_EXISTS', 'x')).toContain('진행 중');
    expect(localHandoverErrorMessage('HANDOVER_NOT_DUE', 'x')).toContain('효력일');
    expect(localHandoverErrorMessage('PERMISSION_GRANT_SELF', 'x')).toContain('본인');
    expect(localHandoverErrorMessage('SECRETARY_SELF', 'x')).toContain('사무국장');
    expect(localHandoverErrorMessage('EMERGENCY_HANDOVER_EXISTS', 'x')).toContain('비상');
    expect(localHandoverErrorMessage(undefined, '기본')).toBe('기본');
  });

  it('효력일 KST 표시', () => {
    expect(formatHandoverDateKst(null)).toBe('미설정');
    const label = formatHandoverDateKst('2026-06-15T00:00:00.000Z');
    expect(label).toMatch(/2026/);
  });

  it('동명이인 식별 보조 문구', () => {
    expect(
      formatMemberSearchIdentity({
        memberNumber: '2026001',
        position: '이사',
        memberClass: 'YB',
        primaryCompany: { name: '예시주식회사' },
      }),
    ).toBe('2026001 · 현역 · 이사 · 예시주식회사');
    expect(
      formatMemberSearchIdentity({
        memberNumber: null,
        position: null,
        memberClass: null,
        primaryCompany: null,
      }),
    ).toBe('');
  });

  it('권한·부여 상태 라벨', () => {
    expect(permissionKeyLabel('members.approve')).toBe('가입 승인');
    expect(permissionKeyLabel('sms.manage')).toBe('문자 관리');
    expect(permissionGrantStatusLabel('ACTIVE')).toBe('유효');
    expect(permissionGrantStatusLabel('SCHEDULED')).toBe('예약');
    expect(permissionGrantStatusLabel('EXPIRED')).toBe('만료');
    expect(permissionGrantStatusLabel('REVOKED')).toBe('철회');
  });

  it('명부 확정·확정 주체 라벨 및 사무국장 연도 clamp', () => {
    expect(rosterConfirmationStatusLabel('CONFIRMED')).toBe('확정');
    expect(rosterConfirmationStatusLabel('REVOKED')).toBe('해지');
    expect(rosterConfirmRequiresLabel('PRESIDENT')).toBe('회장만 확정');
    expect(rosterConfirmRequiresLabel('SECRETARY_GENERAL')).toBe('사무국장도 확정');
    const now = new Date('2026-06-01T00:00:00+09:00');
    expect(defaultSecretaryYear(now)).toBe(2026);
    expect(clampSecretaryYear(2020, now)).toBe(2025);
    expect(clampSecretaryYear(2035, now)).toBe(2031);
    expect(stepSecretaryYear(2025, -1, now)).toBe(2025);
    expect(stepSecretaryYear(2031, 1, now)).toBe(2031);
  });

  it('비상 인계·권한 부여 강제·효력일 도래', () => {
    expect(emergencyHandoverStatusLabel('REQUESTED')).toBe('요청됨');
    expect(emergencyHandoverStatusLabel('APPROVED')).toBe('승인됨');
    expect(emergencyHandoverStatusLabel('REJECTED')).toBe('거절됨');
    expect(emergencyHandoverStatusLabel('CANCELLED')).toBe('취소됨');
    expect(permissionGrantsEnforcedLabel(true)).toBe('권한 부여 강제 사용 중');
    expect(permissionGrantsEnforcedLabel(false)).toBe('전환 전');
    const later = {
      id: 'later',
      organization: 'ACTIVE' as const,
      effectiveDate: '2026-02-02T00:00:00+09:00',
      nominee: { memberProfileId: 'me' },
    };
    const earlier = {
      id: 'earlier',
      organization: 'ACTIVE' as const,
      effectiveDate: '2026-01-01T00:00:00+09:00',
      nominee: { memberProfileId: 'other' },
    };
    expect(
      canShowEvaluateHandovers({
        isOwner: false,
        myProfileId: 'me',
        duePlans: [later, earlier],
        planItems: [later, earlier],
      }),
    ).toBe(false);
    expect(
      canShowEvaluateHandovers({
        isOwner: false,
        myProfileId: 'other',
        duePlans: [later, earlier],
        planItems: [later, earlier],
      }),
    ).toBe(true);
    const now = new Date('2026-06-01T12:00:00+09:00');
    expect(isHandoverEffectiveDateDue(null, now)).toBe(false);
    expect(isHandoverEffectiveDateDue('2026-06-01T00:00:00+09:00', now)).toBe(true);
    expect(isHandoverEffectiveDateDue('2026-12-31T00:00:00+09:00', now)).toBe(false);
  });

  it('복수 사무국장 확정 권한', () => {
    expect(
      canSecretaryConfirmRoster({
        isOwner: false,
        rosterConfirmRequires: 'SECRETARY_GENERAL',
        myProfileId: 'b',
        secretaryProfileIds: ['a', 'b'],
      }),
    ).toBe(true);
    expect(
      canSecretaryConfirmRoster({
        isOwner: false,
        rosterConfirmRequires: 'SECRETARY_GENERAL',
        myProfileId: 'c',
        secretaryProfileIds: ['a', 'b'],
      }),
    ).toBe(false);
    expect(
      canSecretaryConfirmRoster({
        isOwner: false,
        rosterConfirmRequires: 'PRESIDENT',
        myProfileId: 'a',
        secretaryProfileIds: ['a'],
      }),
    ).toBe(false);
  });
});

describe('local-handover · 라우트·링크', () => {
  it('허브·successors 에 로컬 인계 문구, 금지 문구·groups 경로 없음', () => {
    const hub = readFileSync(new URL('app/(app)/local/handover/index.tsx', mobile), 'utf8');
    const successorsRoute = readFileSync(new URL('app/(app)/local/handover/successors.tsx', mobile), 'utf8');
    const hubPane = readFileSync(new URL('src/features/local/LocalHandoverHubPane.tsx', mobile), 'utf8');

    expect(hub).toContain('로컬 인계');
    expect(successorsRoute).toContain('로컬 인계');
    expect(hubPane).toContain('로컬 인계');

    for (const src of [stripHubDisclaimer(hub), successorsRoute, stripHubDisclaimer(hubPane)]) {
      expect(src).not.toContain('차기 협의회장');
      expect(src).not.toContain('협의회장 인계');
      expect(src).not.toMatch(/groups\/[^'"]*handover/);
    }
    expect(hubPane).toContain(HUB_DISCLAIMER);
  });

  it('허브에 permissions 링크', () => {
    const hubPane = readFileSync(new URL('src/features/local/LocalHandoverHubPane.tsx', mobile), 'utf8');
    expect(hubPane).toContain('/(app)/local/handover/permissions');
    expect(hubPane).toContain('권한 부여 관리');
  });

  it('permissions 라우트가 PermissionGrantsPane 사용', () => {
    const route = readFileSync(new URL('app/(app)/local/handover/permissions.tsx', mobile), 'utf8');
    expect(route).toContain('PermissionGrantsPane');
    expect(route).toContain('권한 부여 관리');
    expect(route).toContain('로컬 인계');

    const pane = readFileSync(new URL('src/features/local/PermissionGrantsPane.tsx', mobile), 'utf8');
    expect(pane).toContain('localCreatePermissionGrant');
    expect(pane).toContain('localRevokePermissionGrant');
    expect(pane).toContain('localListPermissionGrants');
    expect(pane).toContain('membershipId');
    expect(pane).toContain('부여된 권한이 없습니다');
    expect(pane).toMatch(/const q = memberQuery\.trim\(\);\s*setSelectedMembershipId\(null\);/);
    expect(pane).toContain('formatMemberSearchIdentity');
    expect(pane).toMatch(/const run = loadGeneration\.current;/);
    expect(pane).not.toMatch(/membershipId:\s*m\.id/);
    expect(pane).not.toMatch(/membershipId:\s*selectedMemberId/);

    for (const src of [route, pane, stripHubDisclaimer(readFileSync(new URL('src/features/local/LocalHandoverHubPane.tsx', mobile), 'utf8'))]) {
      expect(src).not.toContain('차기 협의회장');
      expect(src).not.toContain('협의회장 인계');
      expect(src).not.toMatch(/groups\/[^'"]*handover/);
    }
  });

  it('허브에 secretary 링크', () => {
    const hubPane = readFileSync(new URL('src/features/local/LocalHandoverHubPane.tsx', mobile), 'utf8');
    expect(hubPane).toContain('/(app)/local/handover/secretary');
    expect(hubPane).toContain('사무국장 지정·명부 확정');
  });

  it('secretary 라우트가 SecretaryRosterPane 사용', () => {
    const route = readFileSync(new URL('app/(app)/local/handover/secretary.tsx', mobile), 'utf8');
    expect(route).toContain('SecretaryRosterPane');
    expect(route).toContain('사무국장 지정·명부 확정');
    expect(route).toContain('로컬 인계');

    const pane = readFileSync(new URL('src/features/local/SecretaryRosterPane.tsx', mobile), 'utf8');
    expect(pane).toContain('localGetLocalSettings');
    expect(pane).toContain('localPatchLocalSettings');
    expect(pane).toContain('localListSecretaries');
    expect(pane).toContain('localAppointSecretary');
    expect(pane).toContain('localListRosterConfirmations');
    expect(pane).toContain('localConfirmRoster');
    expect(pane).toContain('localRevokeRosterConfirmation');
    expect(pane).toContain('memberProfileId');
    expect(pane).toContain('secretaries');
    expect(pane).toContain('refreshIfSameScope');
    expect(pane).not.toMatch(/items\[0\]/);
    expect(pane).toContain('지정된 사무국장이 없습니다');
    expect(pane).toContain('확정된 명부가 없습니다');
    expect(pane).toMatch(/const q = memberQuery\.trim\(\);\s*setSelectedMemberProfileId\(null\);/);
    expect(pane).toContain('formatMemberSearchIdentity');
    expect(pane).toContain('selectedMemberProfileId === m.id');
    expect(pane).not.toMatch(/memberProfileId:\s*m\.membershipId/);
    expect(pane).toMatch(/profileGeneration\.current/);
    expect(pane).toContain('getLocalMyProfile');

    for (const src of [route, pane, stripHubDisclaimer(readFileSync(new URL('src/features/local/LocalHandoverHubPane.tsx', mobile), 'utf8'))]) {
      expect(src).not.toContain('차기 협의회장');
      expect(src).not.toContain('협의회장 인계');
      expect(src).not.toMatch(/groups\/[^'"]*handover/);
    }
  });

  it('허브에 apply 링크', () => {
    const hubPane = readFileSync(new URL('src/features/local/LocalHandoverHubPane.tsx', mobile), 'utf8');
    expect(hubPane).toContain('/(app)/local/handover/apply');
    expect(hubPane).toContain('인계 적용');
    expect(hubPane).not.toMatch(/id: 'apply'[\s\S]*disabled: true/);
  });

  it('apply 라우트가 HandoverApplyPane 사용', () => {
    const route = readFileSync(new URL('app/(app)/local/handover/apply.tsx', mobile), 'utf8');
    expect(route).toContain('HandoverApplyPane');
    expect(route).toContain('인계 적용');
    expect(route).toContain('로컬 인계');

    const pane = readFileSync(new URL('src/features/local/HandoverApplyPane.tsx', mobile), 'utf8');
    expect(pane).toContain('localHandoverStatus');
    expect(pane).toContain('localListSuccessorPlans');
    expect(pane).toContain('localApplySuccessorHandover');
    expect(pane).toContain('refreshMembershipRole');
    expect(pane).toContain('localEvaluateHandovers');
    expect(pane).toContain('localListEmergencyHandovers');
    expect(pane).toContain('localCreateEmergencyHandover');
    expect(pane).toContain('localCancelEmergencyHandover');
    expect(pane).toContain('getLocalMyProfile');
    expect(pane).toContain('Promise.allSettled');
    expect(pane).toContain('비상 인계 요청이 없습니다');
    expect(pane).toContain('효력일이 도래한 지정이 없습니다');
    expect(pane).toContain('본사 관리자 승인은 이 앱에서 하지 않습니다');
    expect(pane).toContain('도래한 현역 지정만 적용됩니다');
    expect(pane).toMatch(/const q = memberQuery\.trim\(\);\s*setSelectedMembershipId\(null\);/);
    expect(pane).toContain('formatMemberSearchIdentity');
    expect(pane).toContain('nomineeMembershipId: membershipId');
    expect(pane).not.toMatch(/nomineeMembershipId:\s*m\.id/);
    expect(pane).not.toMatch(/nomineeMembershipId:\s*selectedMemberId/);
    expect(pane).not.toContain('gathering-admin');
    expect(pane).toMatch(/refreshIfSameScope/);
    expect(pane).toMatch(/loadGeneration\.current/);

    for (const src of [route, pane, stripHubDisclaimer(readFileSync(new URL('src/features/local/LocalHandoverHubPane.tsx', mobile), 'utf8'))]) {
      expect(src).not.toContain('차기 협의회장');
      expect(src).not.toContain('협의회장 인계');
      expect(src).not.toMatch(/groups\/[^'"]*handover/);
    }
  });

  it('successors 라우트가 SuccessorPlansPane 사용', () => {
    const route = readFileSync(new URL('app/(app)/local/handover/successors.tsx', mobile), 'utf8');
    expect(route).toContain('SuccessorPlansPane');
    const pane = readFileSync(new URL('src/features/local/SuccessorPlansPane.tsx', mobile), 'utf8');
    expect(pane).toContain('지정된 차기 회장이 없습니다');
    expect(pane).toContain('localPreviewSuccessorPlan');
    expect(pane).toContain('Promise.allSettled');
    expect(pane).toContain('getLocalMyProfile');
    expect(pane).toMatch(/const q = memberQuery\.trim\(\);\s*setSelectedMemberId\(null\);/);
  });

  it('홈·관리 허브 링크', () => {
    const home = readFileSync(new URL('src/features/local/LocalHomePane.tsx', mobile), 'utf8');
    const adminHub = readFileSync(new URL('app/(app)/local/admin/index.tsx', mobile), 'utf8');
    expect(home).toContain('로컬 인계·권한');
    expect(home).toContain('/(app)/local/handover');
    expect(adminHub).toContain('로컬 인계·권한');
    expect(adminHub).toContain('/(app)/local/handover');
  });

  it('API 클라이언트 — 로컬 인계 메서드', () => {
    const client = readFileSync(new URL('src/api/client.ts', mobile), 'utf8');
    expect(client).toContain('localListSuccessorPlans');
    expect(client).toContain('localPreviewSuccessorPlan');
    expect(client).toContain('localApplySuccessorHandover');
    expect(client).toContain('localListPermissionGrants');
    expect(client).toContain('localGetLocalSettings');
    expect(client).toContain('localListEmergencyHandovers');
    expect(client).not.toContain('gathering-admin');
  });
});