import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  nextEventsByGroup,
  nextScheduleLabel,
  NO_NEXT_SCHEDULE,
} from '../../../gathering-mobile/src/features/schedule/next-schedule';

const source = (path: string) =>
  readFileSync(new URL('../../../gathering-mobile/' + path, import.meta.url), 'utf8');

const ev = (
  groupId: string,
  title: string,
  startsAt: string,
  extra: Partial<{ status: 'SCHEDULED' | 'CANCELLED'; ended: boolean }> = {},
) => ({
  groupId,
  title,
  startsAt,
  status: 'SCHEDULED' as const,
  ended: false,
  ...extra,
});

describe('QA device fixes', () => {
  it('picks the earliest upcoming scheduled event per group', () => {
    const result = nextEventsByGroup([
      ev('a', 'later', '2026-12-20T10:00:00.000Z'),
      ev('a', 'cancelled', '2026-12-17T10:00:00.000Z', { status: 'CANCELLED' }),
      ev('a', 'ended', '2026-12-16T01:00:00.000Z', { ended: true }),
      ev('a', 'next', '2026-12-18T10:00:00.000Z'),
      ev('b', 'only-cancelled', '2026-12-18T10:00:00.000Z', { status: 'CANCELLED' }),
    ]);
    expect(result.a?.title).toBe('next');
    expect(result.b).toBeUndefined();
  });

  it('labels the next event in KST or says there is none', () => {
    expect(nextScheduleLabel(undefined)).toBe(NO_NEXT_SCHEDULE);
    expect(NO_NEXT_SCHEDULE).toBe('예정된 일정이 없습니다');
    expect(nextScheduleLabel(ev('a', 'QA-EVENT', '2026-12-16T10:00:00.000Z'))).toContain(
      '19:00 QA-EVENT',
    );
  });

  it('my gatherings card no longer shows the placeholder', () => {
    const screen = source('app/(app)/groups/index.tsx');
    expect(screen).not.toContain('일정 기능이 준비되면 표시됩니다');
    expect(screen).toContain("api.eventsTimeline(undefined, 'upcoming'");
    expect(screen).toContain('nextScheduleLabel(nextEvents[item.id])');
  });

  it('profile save stays on my info with a success notice when a profile exists', () => {
    const screen = source('app/(app)/profile.tsx');
    expect(screen).toContain('const hadProfile = Boolean(profile);');
    expect(screen).toContain('if (hadProfile) {');
    expect(screen).toContain('setSaved(true);');
    expect(screen).toContain('<Notice>프로필을 저장했습니다.</Notice>');
  });
});
