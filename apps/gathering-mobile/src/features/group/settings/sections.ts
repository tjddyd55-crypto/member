export type SettingsSectionId = 'basic' | 'officers' | 'members';

export const SETTINGS_SECTION_LABELS: Record<SettingsSectionId, string> = {
  basic: '기본 설정',
  officers: '집행부',
  members: '회원·초대',
};

export function visibleSettingsSections(permissions: readonly string[]): SettingsSectionId[] {
  const has = (permission: string) => permissions.includes(permission);
  const sections: SettingsSectionId[] = [];
  if (has('GROUP_SETTINGS')) sections.push('basic');
  if (has('MEMBER_READ')) sections.push('officers');
  if (has('INVITE_MANAGE') || has('MEMBER_MANAGE')) sections.push('members');
  return sections;
}

export function resolveSettingsSection(
  requested: string | undefined,
  visible: readonly SettingsSectionId[],
): SettingsSectionId {
  if (visible.length === 0) return 'basic';
  if (requested === 'basic' || requested === 'officers' || requested === 'members') {
    if (visible.includes(requested)) return requested;
  }
  return visible[0];
}

export function validateGroupDisplayName(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed.length < 1) return '이름을 입력하세요.';
  if (trimmed.length > 40) return '이름은 40자 이하여야 합니다.';
  return null;
}