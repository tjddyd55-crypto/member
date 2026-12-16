import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  dataVersion,
  invalidateMutation,
} from '../../../gathering-mobile/src/state/invalidation';
import {
  groupHomeHref,
  hardwareBackDestination,
} from '../../../gathering-mobile/src/features/group/app-menu';
import {
  resolveSettingsSection,
  visibleSettingsSections,
} from '../../../gathering-mobile/src/features/group/settings/sections';
import { permissionsForRoles, type GatheringRole } from '@member/gathering-domain';

const mobile = (path: string) =>
  readFileSync(new URL(`../../../gathering-mobile/${path}`, import.meta.url), 'utf8');

describe('모임 설정 허브 (drawer·섹션·뒤로가기)', () => {
  it.each([
    ['PRESIDENT', ['basic', 'officers', 'members']],
    ['SECRETARY', ['officers', 'members']],
    ['TREASURER', ['officers']],
    ['MEMBER', ['officers']],
    ['EXECUTIVE', ['officers']],
  ] as const)('%s visible sections', (role, expected) => {
    expect(visibleSettingsSections(permissionsForRoles([role]))).toEqual(expected);
  });

  it('resolveSettingsSection falls back to first visible', () => {
    expect(resolveSettingsSection('basic', ['officers', 'members'])).toBe('officers');
    expect(resolveSettingsSection('members', ['basic', 'officers'])).toBe('basic');
    expect(resolveSettingsSection('officers', ['basic', 'officers', 'members'])).toBe('officers');
    expect(resolveSettingsSection(undefined, ['members'])).toBe('members');
  });

  it('settings back without stack returns group home', () => {
    const pathname = '/groups/g1/settings';
    expect(hardwareBackDestination(pathname, false)).toBe('/(app)/groups/g1');
    expect(groupHomeHref('g1', pathname)).toBe('/(app)/groups/g1');
  });

  it('PATCH group root bumps group kind only', () => {
    const before = dataVersion('g1', 'group');
    const financeBefore = dataVersion('g1', 'finance');
    invalidateMutation('/api/gathering/groups/g1', 'PATCH');
    expect(dataVersion('g1', 'group')).toBe(before + 1);
    expect(dataVersion('g1', 'finance')).toBe(financeBefore);
    const financeAfter = dataVersion('g1', 'finance');
    invalidateMutation('/api/gathering/groups/g1/finance/dues', 'PATCH');
    expect(dataVersion('g1', 'finance')).toBe(financeAfter + 1);
    expect(dataVersion('g1', 'group')).toBe(before + 1);
  });

  it('legacy manage/officers routes redirect to settings sections', () => {
    expect(mobile('app/(app)/groups/[groupId]/manage.tsx')).toContain('Redirect');
    expect(mobile('app/(app)/groups/[groupId]/manage.tsx')).toContain('section=members');
    expect(mobile('app/(app)/groups/[groupId]/officers.tsx')).toContain('Redirect');
    expect(mobile('app/(app)/groups/[groupId]/officers.tsx')).toContain('section=officers');
  });
});