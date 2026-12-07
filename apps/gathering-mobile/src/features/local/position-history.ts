import { api } from '../../api/client';
import type { LocalMemberPositionHistoryItem } from '../../api/client';

export function organizationDisplayLabel(organization: 'ACTIVE' | 'OB') {
  return organization === 'ACTIVE' ? '현역' : '특우';
}

export function positionCategoryGroupLabel(category: 'PRESIDIUM' | 'SECRETARIAT' | 'OFFICER') {
  switch (category) {
    case 'PRESIDIUM':
      return '회장단';
    case 'SECRETARIAT':
      return '사무국';
    case 'OFFICER':
      return '임원';
    default:
      return category;
  }
}

function formatTermSuffix(termNumber: number | null) {
  if (termNumber == null) return '';
  return ` · ${termNumber}대`;
}

export function formatPositionHistoryLine(item: LocalMemberPositionHistoryItem) {
  const org = organizationDisplayLabel(item.organization);
  return `${item.year} · ${org} · ${item.positionName}${formatTermSuffix(item.termNumber)}`;
}

export async function loadMemberPositionHistory(localId: string, memberProfileId: string) {
  const response = await api.localMemberPositionHistory(localId, memberProfileId);
  return response.items;
}