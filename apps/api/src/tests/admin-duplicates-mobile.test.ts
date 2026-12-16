import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildProfileLinkBody,
  canSubmitProfileLink,
  duplicateGroupReasonLabel,
  formatSuggestionCountBadge,
  normalizeProfileLinkSearchQuery,
  profileLinkConfidenceLabel,
  profileLinkConfirmMessage,
  profileLinkErrorMessage,
  profileLinkMatchReasonLabel,
} from '../../../gathering-mobile/src/features/local/admin-duplicates';

describe('admin-duplicates helpers', () => {
  it('라벨·검색·배지', () => {
    expect(duplicateGroupReasonLabel('memberNumber')).toBe('회원번호');
    expect(duplicateGroupReasonLabel('phone')).toBe('연락처');
    expect(duplicateGroupReasonLabel('nameBirth')).toBe('이름+생일');
    expect(profileLinkMatchReasonLabel('phone')).toBe('연락처 일치');
    expect(profileLinkMatchReasonLabel('name')).toBe('이름 일치');
    expect(profileLinkConfidenceLabel('HIGH')).toBe('높음');
    expect(profileLinkConfidenceLabel('MEDIUM')).toBe('보통');
    expect(profileLinkConfidenceLabel('LOW')).toBe('낮음');
    expect(formatSuggestionCountBadge(0)).toBe('');
    expect(formatSuggestionCountBadge(3)).toBe('3');
    expect(formatSuggestionCountBadge(11)).toBe('10+');
    expect(normalizeProfileLinkSearchQuery('  가상  ')).toBe('가상');
    expect(normalizeProfileLinkSearchQuery('')).toBeNull();
    expect(normalizeProfileLinkSearchQuery(' ')).toBeNull();
    expect(normalizeProfileLinkSearchQuery('a'.repeat(51))).toBeNull();
  });

  it('409 코드 메시지', () => {
    expect(profileLinkErrorMessage('LOCAL_MEMBERSHIP_ALREADY_LINKED', 'x')).toContain('연결');
    expect(profileLinkErrorMessage('LOCAL_PROFILE_ALREADY_LINKED', 'x')).toContain('프로필');
    expect(profileLinkErrorMessage('LOCAL_FORBIDDEN', 'x')).toContain('권한');
    expect(profileLinkErrorMessage(undefined, '기본')).toBe('기본');
  });

  it('확인 대화문', () => {
    const msg = profileLinkConfirmMessage('오로라', '세레나');
    expect(msg).toContain('오로라');
    expect(msg).toContain('세레나');
    expect(msg).toContain('연결 해제');
  });

  it('canSubmitProfileLink는 체크·메모·후보 모두 요구', () => {
    const base = { memberProfileId: 'prof-1', identityVerified: false, verificationNote: '대면 확인' };
    expect(canSubmitProfileLink(base)).toBe(false);
    expect(canSubmitProfileLink({ ...base, identityVerified: true })).toBe(true);
    expect(canSubmitProfileLink({ ...base, identityVerified: true, verificationNote: '' })).toBe(false);
    expect(canSubmitProfileLink({ ...base, identityVerified: true, verificationNote: '   ' })).toBe(false);
    expect(canSubmitProfileLink({ ...base, identityVerified: true, memberProfileId: '' })).toBe(false);
  });

  it('buildProfileLinkBody는 미충족 시 null, 충족 시 identityVerified true 만', () => {
    expect(
      buildProfileLinkBody({
        memberProfileId: 'prof-1',
        identityVerified: false,
        verificationNote: '메모',
      }),
    ).toBeNull();
    expect(
      buildProfileLinkBody({
        memberProfileId: 'prof-1',
        identityVerified: true,
        verificationNote: '   ',
      }),
    ).toBeNull();
    expect(
      buildProfileLinkBody({
        memberProfileId: 'prof-1',
        identityVerified: true,
        verificationNote: ' 대면 확인 ',
      }),
    ).toEqual({
      memberProfileId: 'prof-1',
      identityVerified: true,
      verificationNote: '대면 확인',
    });
  });
});

describe('P2-10 관리자 중복·연결 모바일 소스', () => {
  const mobile = new URL('../../../gathering-mobile/', import.meta.url);

  it('허브·라우트·클라이언트·자동 연결 금지', () => {
    const hub = readFileSync(new URL('app/(app)/local/admin/index.tsx', mobile), 'utf8');
    expect(hub).toContain('중복 회원·계정 연결');
    expect(hub).toContain('/(app)/local/admin/duplicates');
    expect(hub).not.toContain('추후 업데이트');

    const dupRoute = readFileSync(new URL('app/(app)/local/admin/duplicates.tsx', mobile), 'utf8');
    expect(dupRoute).toContain('AdminDuplicatesPane');
    expect(dupRoute).toContain('isLocalAdminRole');

    const linkRoute = readFileSync(new URL('app/(app)/local/admin/link.tsx', mobile), 'utf8');
    expect(linkRoute).toContain('membershipId');
    expect(linkRoute).not.toContain('adminPostMemberProfileLink');

    const pane = readFileSync(new URL('src/features/local/AdminProfileLinkPane.tsx', mobile), 'utf8');
    const postCalls = pane.match(/adminPostMemberProfileLink/g) ?? [];
    expect(postCalls.length).toBe(1);
    expect(pane).toContain('runConfirmedLink');
    expect(pane).toContain('Alert.alert');
    const beforeConfirm = pane.slice(0, pane.indexOf('const runConfirmedLink'));
    expect(beforeConfirm).not.toContain('adminPostMemberProfileLink');
    expect(pane).not.toMatch(/console\.log/);
    expect(pane).not.toContain('profile-unlink');

    const dupPane = readFileSync(new URL('src/features/local/AdminDuplicatesPane.tsx', mobile), 'utf8');
    expect(dupPane).not.toMatch(/console\.log/);
    expect(dupPane).not.toContain('merge');
    expect(dupPane).toContain('member-edit');
    expect(dupPane).toContain('useFocusEffect');
    expect(dupPane).toContain('dupGeneration');
    expect(dupPane).toContain('linkGeneration');
    expect(dupPane).toContain('RefreshControl');

    expect(pane).toContain('searchGeneration');
    expect(pane).toContain('profileNameCache');
    expect(pane).not.toMatch(/setSelectedId\(['"]\s*['"]\)/);

    const client = readFileSync(new URL('src/api/client.ts', mobile), 'utf8');
    expect(client).toContain('adminListDuplicateCandidates');
    expect(client).toContain('adminPostMemberProfileLink');
    expect(client).toContain('adminListProfileLinkHistory');
  });
});