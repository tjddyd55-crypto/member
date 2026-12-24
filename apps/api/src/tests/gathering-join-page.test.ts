import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it.each([undefined, 'false', 'true'])('invite landing page never shows TEST entry (JCI_PLAY_PUBLISHED=%s)', async (flag) => {
  if (flag === undefined) vi.stubEnv('JCI_PLAY_PUBLISHED', '');
  else vi.stubEnv('JCI_PLAY_PUBLISHED', flag);
  const { joinPage } = await import('../modules/gathering/join-page.js');
  expect(joinPage).not.toMatch(/TEST|jcikoreatest202|정식 출시 준비/);
  expect(joinPage).toContain('href="https://play.google.com/store/apps/details?id=kr.jcikorea.app"');
  expect(joinPage).toContain('href="https://apps.apple.com/app/id6835749438"');
  expect(joinPage).toContain('모임 코드 복사');
  expect(joinPage).toContain("'jcikorea://invite/' + token");
  expect(joinPage).toContain("'intent://invite/' + token");
  // 1. 앱 다운로드 → 2. 앱에서 바로 모임 참여 → 코드로 참여하기 순서
  const order = ['앱 다운로드', 'id="play"', 'id="appstore"', '앱에서 바로 모임 참여', 'id="open"', '코드로 참여하기'];
  const positions = order.map((s) => joinPage.indexOf(s));
  expect(positions.every((p) => p >= 0)).toBe(true);
  expect([...positions].sort((a, b) => a - b)).toEqual(positions);
});

it('uses JCI_APP_STORE_URL only when it is an apps.apple.com https URL', async () => {
  vi.stubEnv('JCI_APP_STORE_URL', 'https://apps.apple.com/kr/app/jci-korea/id6835749438');
  let mod = await import('../modules/gathering/join-page.js');
  expect(mod.joinPage).toContain('href="https://apps.apple.com/kr/app/jci-korea/id6835749438"');
  vi.resetModules();
  vi.stubEnv('JCI_APP_STORE_URL', 'javascript:alert(1)"><script>');
  mod = await import('../modules/gathering/join-page.js');
  expect(mod.joinPage).not.toContain('javascript:');
  expect(mod.joinPage).toContain('href="https://apps.apple.com/app/id6835749438"');
});
