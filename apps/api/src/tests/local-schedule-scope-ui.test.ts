import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../../../gathering-mobile/', import.meta.url);
const source = (path: string) => readFileSync(new URL(path, root), 'utf8');

describe('로컬 일정 화면·전체 일정 화면 범위', () => {
  it('로컬 → 일정 화면은 로컬 일정만 보이고 전체 일정 탭이 없다', () => {
    const pane = source('src/features/local/SchedulePane.tsx');
    expect(pane).not.toContain('api.localSchedule(');
    expect(pane).not.toContain("label: '전체 일정'");
    expect(pane).toContain('api.localEvents(localId, range)');
    expect(pane).toContain('pastText');
  });

  it('전체 일정은 로컬 표시 설정을 따르고 기존 상세 경로를 보존한다', () => {
    expect(source('app/(app)/calendar.tsx')).toContain('<EventsTimeline includeLocal={SHOW_LOCAL} />');
    const row = source('src/features/schedule/EventScheduleRow.tsx');
    expect(row).toContain("'/(app)/local/schedule/[eventId]'");
    expect(row).toContain("'로컬 · '");
    expect(row).toContain("'모임 · '");
    expect(source('app/(app)/local/schedule/[eventId].tsx')).toContain('api.localEvent(');
  });
});
