import type { GatheringEventView } from '@member/contracts';
import { formatEventDateTime } from './range';

export const NO_NEXT_SCHEDULE = '예정된 일정이 없습니다';

type NextEventLike = Pick<GatheringEventView, 'groupId' | 'title' | 'startsAt' | 'status' | 'ended'>;

// Picks each group's earliest upcoming, non-cancelled, not-yet-ended event from the shared upcoming timeline.
export function nextEventsByGroup<T extends NextEventLike>(items: T[]): Record<string, T> {
  const result: Record<string, T> = {};
  for (const item of items) {
    if (item.status !== 'SCHEDULED' || item.ended) continue;
    const current = result[item.groupId];
    if (!current || new Date(item.startsAt).getTime() < new Date(current.startsAt).getTime()) {
      result[item.groupId] = item;
    }
  }
  return result;
}

export function nextScheduleLabel(event: Pick<NextEventLike, 'title' | 'startsAt'> | undefined) {
  if (!event) return NO_NEXT_SCHEDULE;
  return `다음 일정 ${formatEventDateTime(event.startsAt)} ${event.title}`;
}
