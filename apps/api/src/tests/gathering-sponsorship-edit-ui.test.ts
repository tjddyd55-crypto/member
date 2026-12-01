import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sponsorshipEditHref } from '../../../gathering-mobile/src/features/finance/sponsorship-edit';
import { sponsorshipViewToDraft } from '../../../gathering-mobile/src/features/finance/sponsorship-form';
import type { GatheringSponsorshipView } from '@member/contracts';

const source = (path: string) =>
  readFileSync(new URL(`../../../gathering-mobile/${path}`, import.meta.url), 'utf8');

describe('찬조·협찬 수정·삭제 UI', () => {
  it('수정 경로는 sponsorshipId 쿼리로 finance/add에 연결한다', () => {
    expect(sponsorshipEditHref('group-1', 'sp-9')).toBe(
      '/(app)/groups/group-1/finance/add?sponsorship=1&sponsorshipId=sp-9',
    );
  });

  it('기존 기록을 초안으로 옮긴다', () => {
    const row: GatheringSponsorshipView = {
      id: 'sp-1',
      kind: 'HYEOPCHAN',
      title: '식음료',
      description: '음료',
      valueWon: 15000,
      quantity: '2박스',
      note: '비고',
      occurredAt: '2026-07-01T03:00:00.000Z',
      eventId: 'ev-1',
      providerMembershipId: null,
      providerUserId: null,
      providerName: '외부 업체',
      createdAt: '2026-07-01T03:00:00.000Z',
      updatedAt: '2026-07-01T03:00:00.000Z',
    };
    const draft = sponsorshipViewToDraft(row);
    expect(draft.kind).toBe('HYEOPCHAN');
    expect(draft.title).toBe('식음료');
    expect(draft.valueAmount).toBe('15,000');
    expect(draft.providerName).toBe('외부 업체');
    expect(draft.providerMembershipId).toBeNull();
    expect(draft.eventId).toBe('ev-1');
  });

  it('쓰기 가능한 장부 행에서만 수정 화면으로 이동한다', () => {
    const main = source('src/features/finance/AccountingMainPane.tsx');
    const eventLedger = source('src/features/finance/EventLedgerDetailPane.tsx');
    const members = source(
      'app/(app)/groups/[groupId]/members/[membershipId]/sponsorships.tsx',
    );
    for (const file of [main, eventLedger, members]) {
      expect(file).toContain('sponsorshipEditHref');
      expect(file).toContain("accessibilityLabel=\"찬조·협찬 수정\"");
      expect(file).toContain('canOpenSponsorshipEditor');
    }
    expect(main).toContain("item.entryType === 'SPONSORSHIP'");
    expect(source('app/(app)/groups/[groupId]/finance/years/[year].tsx')).toContain(
      'canWrite={false}',
    );
  });

  it('입력 화면은 수정 시 PATCH·DELETE를 쓰고 마감 연도는 읽기 전용이다', () => {
    const entry = source('src/features/finance/EntryFormScreen.tsx');
    const add = source('app/(app)/groups/[groupId]/finance/add.tsx');
    const client = source('src/api/client.ts');
    expect(add).toContain('sponsorshipId');
    expect(entry).toContain('api.updateSponsorship');
    expect(entry).toContain('.deleteSponsorship');
    expect(entry).toContain('이 찬조·협찬 기록을 삭제할까요?');
    expect(entry).toContain('마감된 회계연도의 기록은 수정·삭제할 수 없습니다.');
    expect(client).toContain("method: 'PATCH'");
    expect(client).toContain('deleteSponsorship');
    expect(client).toContain("method: 'DELETE'");
  });

  it('삭제 확인창은 useAppAlert의 dialog를 화면에 붙인다', () => {
    const entry = source('src/features/finance/EntryFormScreen.tsx');
    const txn = source('src/features/finance/AccountingMainPane.tsx');
    expect(entry).toContain('const { alert, dialog } = useAppAlert()');
    expect(entry).toContain('{dialog}');
    const editor = txn.slice(txn.indexOf('export function TransactionEditorModal'));
    expect(editor).toContain('const { alert, dialog } = useAppAlert()');
    expect(editor).toContain('{dialog}');
  });
});
