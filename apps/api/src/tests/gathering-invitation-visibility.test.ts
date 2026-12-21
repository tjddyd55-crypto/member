import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { SHOW_INVITATIONS } from '../../../gathering-mobile/src/features/invitations/visibility';

it('행사 초대장과 RSVP는 숨기고 모임 참석은 유지한다', () => {
  const source = (path: string) => readFileSync(new URL(
    '../../../gathering-mobile/app/(app)/groups/[groupId]/' + path, import.meta.url,
  ), 'utf8');
  expect(SHOW_INVITATIONS).toBe(false);
  const event = source('events/[eventId].tsx');
  expect(event.match(/SHOW_INVITATIONS && actions\.invitations/g)).toHaveLength(2);
  expect(event).toContain('ATTENDANCE_OPTIONS.map');
  expect(source('invitations/_layout.tsx')).toMatch(/if \(!SHOW_INVITATIONS\)[\s\S]*<Redirect/);
});
