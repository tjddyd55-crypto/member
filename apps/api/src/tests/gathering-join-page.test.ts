import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it.each(['false', 'true'])('invite landing page, Play public=%s', async (flag) => {
  vi.stubEnv('JCI_PLAY_PUBLISHED', flag);
  const { joinPage } = await import('../modules/gathering/join-page.js');
  expect(joinPage.includes('href="https://play.google.com/store/apps/details?id=kr.jcikorea.app"')).toBe(flag === 'true');
  expect(joinPage.includes('id="test"')).toBe(flag !== 'true');
  expect(joinPage).toContain('모임 코드 복사');
  expect(joinPage).toContain('jcikorea://invite/');
});
