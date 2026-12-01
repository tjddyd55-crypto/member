// 게이트 단위 테스트 (네트워크·GitHub 호출 없음). 실행: node .github/scripts/cursor-gate.test.js
const assert = require('assert');
const path = require('path');
const gate = require('./cursor-gate.js');
const root = path.join(__dirname, '..', '..');
const cfg = require('../cursor-automation.json');
const FIELDS = cfg.required_fields;
const DEF = { '위험도': '낮음 (risk-low)', '사용자 승인 필요 여부': '아니오', '배포 허용 여부': '배포 금지 (PR까지만)', '선행 작업 및 관련 Issue': '없음' };
const body = (over = {}, drop = []) => FIELDS.filter((f) => !drop.includes(f))
  .map((f) => `### ${f}\n\n${over[f] !== undefined ? over[f] : (DEF[f] || '내용')}`).join('\n\n');
const user = { login: 'tjddyd55-crypto', type: 'User' };
const mk = (n, b, labels = ['cursor-ready'], extra = {}) => ({ number: n, state: 'open', title: `t${n}`, html_url: `https://github.com/x/y/issues/${n}`, body: b, labels: labels.map((name) => ({ name })), created_at: `2026-12-01T00:00:${String(n).padStart(2, '0')}Z`, ...extra });

function mockGithub(st) {
  const find = (n) => st.issues.find((i) => i.number === n);
  return {
    rest: {
      issues: {
        addLabels: async ({ issue_number, labels }) => labels.forEach((l) => find(issue_number).labels.push({ name: l })),
        removeLabel: async ({ issue_number, name }) => { const i = find(issue_number); i.labels = i.labels.filter((l) => l.name !== name); },
        createComment: async ({ issue_number, body: b }) => { st.comments.push([issue_number, b]); st.allComments.push({ id: st.allComments.length + 1, issue_number, body: b }); },
        get: async ({ issue_number }) => { const i = find(issue_number); if (!i) { const e = new Error('nf'); e.status = 404; throw e; } return { data: i }; },
        updateComment: async ({ comment_id, body: b }) => { const c = st.allComments.find((x) => x.id === comment_id); c.body = b; st.updated.push(comment_id); },
        listForRepo: 'listForRepo', listComments: 'listComments', listEvents: 'listEvents',
      },
      pulls: { get: async ({ pull_number }) => ({ data: find(pull_number) }) },
    },
    paginate: async (fn, a) => {
      if (fn === 'listForRepo') return st.issues.filter((i) => i.state === 'open' && i.labels.some((l) => l.name === a.labels));
      if (fn === 'listComments') return [...(st.approvals[a.issue_number] || []), ...st.allComments.filter((c) => c.issue_number === a.issue_number)];
      if (fn === 'listEvents') return [{ event: 'labeled', label: { name: 'cursor-ready' }, actor: user }];
    },
  };
}

let failed = 0;
async function run(name, { issues, payload, expect, status = 200, env = true, approvals = {}, eventName = 'issues', check, st: given }) {
  const st = given || { issues, comments: [], approvals, calls: [], allComments: [], updated: [] };
  st.calls = [];
  process.env.CURSOR_WEBHOOK_URL = env ? 'https://example.invalid/webhook/test' : '';
  process.env.CURSOR_WEBHOOK_TOKEN = env ? 'test-token' : '';
  const fetchImpl = async (url, init) => { st.calls.push({ url, init, body: JSON.parse(init.body) }); return { status, json: async () => (status === 200 ? { backgroundComposerId: 'bc-test' } : { error: 'denied' }) }; };
  const [owner, repoName] = cfg.allowed_repos[0].split('/');
  const context = { eventName, payload, repo: { owner, repo: repoName }, runId: 4242, serverUrl: 'https://github.com' };
  let r;
  try {
    r = await gate({ github: mockGithub(st), context, core: { info() {}, setOutput() {} }, root, fetchImpl });
    if (expect !== undefined) assert.strictEqual(r, expect);
    if (check) check(st);
    console.log(`PASS ${name}: ${r} (웹훅 ${st.calls.length}회)`);
  } catch (e) {
    failed++; console.log(`FAIL ${name}: ${r} — ${e.message}`);
  }
}
const labeled = (i, sender = user) => ({ action: 'labeled', label: { name: 'cursor-ready' }, issue: i, sender });
const names = (i) => i.labels.map((l) => l.name);

(async () => {
  let i;
  i = mk(1, body());
  await run('정상 통과 → 웹훅 1회', { issues: [i], payload: labeled(i), expect: 'started', check: (st) => {
    assert.strictEqual(st.calls.length, 1);
    const c = st.calls[0];
    assert.strictEqual(c.init.method, 'POST');
    assert.strictEqual(c.init.headers.Authorization, 'Bearer test-token');
    assert.strictEqual(c.body.issue_number, 1);
    assert.strictEqual(c.body.run_id, '4242');
    assert.strictEqual(c.body.risk, 'low');
    assert.strictEqual(c.body.instructions, i.body);
    assert.strictEqual(c.body.base_branch, cfg.base_branch);
    assert.ok(c.body.context.includes(i.body));
    assert.ok(c.body.context.includes(`base_branch: ${cfg.base_branch}`));
    assert.ok(c.body.context.includes(`git fetch origin ${cfg.base_branch} && git checkout -b cursor/issue-1-`));
    assert.ok(names(i).includes('cursor-in-progress'));
    assert.ok(!st.comments.some(([, b]) => b.includes('test-token')), '토큰이 댓글에 노출됨');
  } });
  i = mk(2, body({}, ['테스트 요구사항']));
  await run('필수 항목 누락 → 웹훅 없음', { issues: [i], payload: labeled(i), expect: 'blocked', check: (st) => assert.strictEqual(st.calls.length, 0) });
  i = mk(3, body());
  await run('미승인 요청자 → 웹훅 없음', { issues: [i], payload: labeled(i, { login: 'stranger', type: 'User' }), expect: 'blocked', check: (st) => assert.strictEqual(st.calls.length, 0) });
  i = mk(4, body());
  await run('봇 이벤트 무시', { issues: [i], payload: labeled(i, { login: 'some-app[bot]', type: 'Bot' }), expect: 'ignored', check: (st) => assert.strictEqual(st.calls.length, 0) });
  i = mk(5, body(), ['cursor-ready', 'cursor-in-progress']);
  await run('중복 실행 → 웹훅 없음', { issues: [i], payload: labeled(i), expect: 'blocked', check: (st) => assert.strictEqual(st.calls.length, 0) });
  i = mk(6, body({ '위험도': '높음 (risk-high)' }));
  await run('고위험 승인 대기 → 웹훅 없음', { issues: [i], payload: labeled(i), expect: 'approval', check: (st) => assert.strictEqual(st.calls.length, 0) });
  i = mk(7, body({ '위험도': '높음 (risk-high)' }));
  await run('승인 후 통과 → 웹훅 1회', { issues: [i], payload: labeled(i), expect: 'started', approvals: { 7: [{ user: { login: 'tjddyd55-crypto' }, body: '/cursor-approve' }] }, check: (st) => assert.strictEqual(st.calls.length, 1) });
  i = mk(8, body({ '선행 작업 및 관련 Issue': '#20' }));
  await run('선행 PR 미병합 → 웹훅 없음', { issues: [i, mk(20, '', [], { pull_request: {}, merged: false })], payload: labeled(i), expect: 'blocked', check: (st) => assert.strictEqual(st.calls.length, 0) });
  i = mk(9, body());
  const busy = mk(10, body(), ['cursor-in-progress']);
  await run('동시 실행 제한 → 대기, 웹훅 없음', { issues: [i, busy], payload: labeled(i), expect: 'queued', check: (st) => assert.strictEqual(st.calls.length, 0) });
  const done = mk(10, body(), ['cursor-review']);
  const q1 = mk(9, body()); const q2 = mk(11, body(), ['cursor-ready', 'priority-high']);
  await run('종료 후 대기열 → priority-high 1건만 시작, 웹훅 1회', { issues: [q1, done, q2], payload: { action: 'unlabeled', label: { name: 'cursor-in-progress' }, issue: done, sender: user }, check: (st) => {
    assert.strictEqual(st.calls.length, 1); assert.strictEqual(st.calls[0].body.issue_number, 11);
    assert.ok(names(q1).includes('cursor-ready') && !names(q1).includes('cursor-in-progress'));
  } });
  i = mk(12, body({ '배포 허용 여부': '운영 배포 허용 (사용자 승인 필수)' }));
  await run('운영 배포 요청 → 승인 대기, 웹훅 없음', { issues: [i], payload: labeled(i), expect: 'approval', check: (st) => assert.strictEqual(st.calls.length, 0) });
  i = mk(13, body());
  await run('웹훅 401 → cursor-failed', { issues: [i], payload: labeled(i), status: 401, expect: 'webhook_failed', check: (st) => {
    assert.ok(names(i).includes('cursor-failed') && !names(i).includes('cursor-in-progress'));
    assert.ok(st.comments.some(([, b]) => b.includes('HTTP 401')));
    assert.ok(!st.comments.some(([, b]) => b.includes('test-token')));
  } });
  i = mk(14, body());
  await run('웹훅 미설정 → cursor-failed', { issues: [i], payload: labeled(i), env: false, expect: 'webhook_failed', check: (st) => assert.strictEqual(st.calls.length, 0) });
  i = mk(15, body(), ['cursor-ready'], { performed_via_github_app: { slug: 'chatgpt-codex-connector' } });
  await run('GPT 경유(사용자 계정) 라벨 → 통과', { issues: [i], payload: labeled(i), expect: 'started' });
  // PR → Issue 동기화
  const realBody = require('fs').existsSync('/tmp/pr9body.md') ? require('fs').readFileSync('/tmp/pr9body.md', 'utf8') : null;
  const prOf = (n, b, extra = {}) => ({ number: n, html_url: `https://github.com/x/y/pull/${n}`, user: { login: 'cursor[bot]', type: 'Bot' }, head: { ref: 'cursor/issue-40-x' }, base: { ref: 'main' }, body: b, ...extra });
  const rep = (status) => `Refs #40\n\n<!-- cursor-report issue=40 -->\n## Cursor 작업 결과: ${status}\n\n- 작업 상태: ${status}\n- 병합 여부: 미병합`;
  let iss = mk(40, body(), ['cursor-in-progress', 'risk-low']);
  const queued = mk(41, body(), ['cursor-ready']);
  const shared = { issues: [iss, queued], comments: [], approvals: {}, calls: [], allComments: [], updated: [] };
  await run('PR 보고 PASS → cursor-review, 대기열 다음 작업 웹훅', { st: shared, eventName: 'pull_request_target', payload: { action: 'opened', pull_request: prOf(90, rep('PASS')) }, expect: 'PASS', check: (st) => {
    assert.deepStrictEqual(names(iss).sort(), ['cursor-review', 'risk-low']);
    assert.ok(st.comments.some(([n, b]) => n === 40 && b.includes('Cursor 완료 보고')));
    assert.strictEqual(st.calls.length, 1); assert.strictEqual(st.calls[0].body.issue_number, 41);
  } });
  await run('PR 본문 수정(FAIL) → 같은 댓글 갱신, cursor-failed', { st: shared, eventName: 'pull_request_target', payload: { action: 'edited', pull_request: prOf(90, rep('FAIL')) }, expect: 'FAIL', check: (st) => {
    assert.ok(names(iss).includes('cursor-failed') && !names(iss).includes('cursor-review'));
    assert.strictEqual(st.updated.length, 1); assert.strictEqual(st.calls.length, 0);
  } });
  await run('다른 작성자 PR 무시', { st: shared, eventName: 'pull_request_target', payload: { action: 'opened', pull_request: prOf(91, rep('PASS'), { user: { login: 'stranger', type: 'User' } }) }, expect: undefined, check: (st) => assert.ok(names(iss).includes('cursor-failed')) });
  iss.labels = [{ name: 'cursor-review' }];
  await run('PR 병합 → cursor-done', { st: shared, eventName: 'pull_request_target', payload: { action: 'closed', pull_request: prOf(90, rep('PASS'), { merged: true, merge_commit_sha: 'abcdef123' }) }, expect: 'merged', check: () => assert.ok(names(iss).includes('cursor-done') && !names(iss).includes('cursor-review')) });
  const other = mk(42, body(), ['bug']);
  await run('보고·cursor/issue-N 브랜치 없는 기존 Cursor PR 무시', { issues: [other], eventName: 'pull_request_target', payload: { action: 'opened', pull_request: prOf(92, 'Closes #42 수동 작업', { head: { ref: 'cursor/some-manual-work-1dda' } }) }, expect: undefined, check: (st) => { assert.deepStrictEqual(names(other), ['bug']); assert.strictEqual(st.comments.length, 0); } });
  if (realBody) {
    const i2 = mk(2, body(), ['cursor-in-progress', 'risk-low']);
    await run('실제 PR #9 본문 파싱', { issues: [i2], eventName: 'pull_request_target', payload: { action: 'opened', pull_request: prOf(9, realBody, { head: { ref: 'cursor/issue-2-readme-member' } }) }, expect: 'BLOCKED', check: (st) => {
      const c = st.comments.find(([n]) => n === 2)[1];
      assert.ok(c.includes('작업 상태: BLOCKED') && !c.includes('<div><a href'));
    } });
  }
  console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
  process.exit(failed ? 1 : 0);
})();
