import type { GatheringFinanceEntryEvent } from '@member/contracts';

export const ENTRY_EVENT_NONE_LABEL = '전체 회계(행사 없음)';

export function formatEntryEventLabel(event: Pick<GatheringFinanceEntryEvent, 'title' | 'startsAt'>) {
  const date = new Date(event.startsAt).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' });
  return `${date} · ${event.title}`;
}

export function findEntryEvent(
  events: GatheringFinanceEntryEvent[],
  eventId: string | null | undefined,
) {
  if (!eventId) return null;
  return events.find((event) => event.id === eventId) ?? null;
}