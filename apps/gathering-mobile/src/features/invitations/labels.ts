import type { GatheringInvitationView } from '../../api/client';

const STATUS_LABEL: Record<GatheringInvitationView['status'], string> = {
  DRAFT: '초안',
  LINKED: '연결됨',
  PUBLISHED: '게시됨',
  ARCHIVED: '보관',
};

export function invitationStatusLabel(status: GatheringInvitationView['status']) {
  return STATUS_LABEL[status];
}

export function invitationTitle(title: string | null) {
  const trimmed = title?.trim();
  return trimmed ? trimmed : '제목 없음';
}

export function invitationEventLink(eventId: string | null) {
  return eventId ? '행사 연결' : '행사 미연결';
}

export function formatInvitationDate(iso: string) {
  return new Date(iso).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}