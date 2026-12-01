// 게이트 단위 테스트 (네트워크·GitHub 호출 없음). 실행: node .github/scripts/cursor-gate.test.js
const assert = require('assert');
const path = require('path');
const gate = require('./cursor-gate.js');
const { _internal } = gate;
const root = path.join(__dirname, '..', '..');
const cfg = require('../cursor-automation.json');
const FIELDS = cfg.required_fields;
const DEF = { '위험도': '낮음 (risk-low)', '사용자 승인 필요 여부': '아니오', '배포 허용 여부': '배포 금지 (PR까지만)', '선행 작업 및 관련 Issue': '없음' };
const body = (over = {}, drop = []) => FIELDS.filter((f) => !drop.includes(f))
  .map((f) => `### ${f}\n\n${over[f] !== undefined ? over[f] : (DEF[f] || '내용')}`).join('\n\n');
const user = { login: 'tjddyd55-crypto', type: 'User' };
const mk = (n, b, labels = ['cursor-ready'], extra = {}) => ({ number: n, state: 'open', title: `t${n}`, html_url: `https://github.com/x/y/issues/${n}`, body: b, labels: labels.map((name) => ({ name })), created_at: `2026-12-01T00:00:${String(n).padStart(2, '0')}Z`, ...extra });
const instantSleep = async () => {};

function mockGithub(st) {
  const find = (n) => st.issues.find((i) => i.number === n);
  return {
    rest: {
      issues: {
        addLabels: async ({ issue_number, labels }) => labels.forEach((l) => find(issue_number).labels.push({ name: l })),
        removeLabel: async ({ issue_number, name }) => { const i = find(issue_number); i.labels = i.labels.filter((l) => l.name !== name); },
        createComment: async ({ issue_number, body: b }) => { st.comments.push([issue_number, b]); st.allComments.push({ id: st.allComments.length + 1, issue_number, body: b, user, created_at: st.commentTime || '2026-12-01T00:10:00Z' }); },
        get: async ({ issue_number }) => { const i = find(issue_number); if (!i) { const e = new Error('nf'); e.status = 404; throw e; } return { data: i }; },
        updateComment: async ({ comment_id, body: b }) => { const c = st.allComments.find((x) => x.id === comment_id); c.body = b; st.updated.push(comment_id); },
        listForRepo: 'listForRepo', listComments: 'listComments', listEvents: 'listEvents',
      },
      pulls: {
        get: async ({ pull_number }) => ({ data: find(pull_number) }),
        list: 'listPulls',
      },
      git: { listMatchingRefs: 'listMatchingRefs' },
    },
    paginate: async (fn, a) => {
      if (fn === 'listForRepo') {
        return st.issues.filter((i) => {
          const labels = (st.listLabels && st.listLabels[i.number]) || i.labels;
          return i.state === 'open' && labels.some((l) => l.name === a.labels);
        });
      }
      if (fn === 'listComments') return [...(st.approvals[a.issue_number] || []), ...st.allComments.filter((c) => c.issue_number === a.issue_number)];
      if (fn === 'listEvents') return st.events && st.events[a.issue_number] || [{ event: 'labeled', label: { name: 'cursor-ready' }, actor: user, created_at: '2026-12-01T00:00:10Z' }];
      if (fn === 'listMatchingRefs') return (st.refs || []).filter((r) => String(r.ref || '').startsWith(`refs/heads/${a.ref}`) || String(r.ref || '').startsWith(`refs/${a.ref}`) || String(r.ref || '').includes(a.ref));
      if (fn === 'listPulls') return (st.prs || []).filter((pr) => !a.head || `${a.head}` === `${(pr.head && pr.head.label) || ''}` || (pr.head && `${st.owner || 'tjddyd55-crypto'}:${pr.head.ref}` === a.head));
      return [];
    },
  };
}

let failed = 0;
async function run(name, { issues, payload, expect, status = 200, env = true, approvals = {}, eventName = 'issues', check, st: given, hookStatus, now, humanApproved, approveIssue, inputs }) {
  const st = given || { issues, comments: [], approvals, calls: [], allComments: [], updated: [], listLabels: undefined, refs: [], prs: [], events: undefined };
  st.calls = [];
  process.env.CURSOR_WEBHOOK_URL = env ? 'https://example.invalid/webhook/test' : '';
  process.env.CURSOR_WEBHOOK_TOKEN = env ? 'test-token' : '';
  const fetchImpl = async (url, init) => {
    const parsed = JSON.parse(init.body);
    st.calls.push({ url, init, body: parsed });
    const s = hookStatus ? hookStatus(parsed, st.calls.length) : status;
    return { status: s, json: async () => (s === 200 ? { backgroundComposerId: 'bc-test' } : { error: 'denied' }) };
  };
  const [owner, repoName] = cfg.allowed_repos[0].split('/');
  const context = { eventName, payload: inputs ? { ...(payload || {}), inputs } : payload, repo: { owner, repo: repoName }, runId: 4242, serverUrl: 'https://github.com' };
  const outputs = {};
  let r;
  try {
    r = await gate({
      github: mockGithub(st), context,
      core: { info() {}, setOutput(k, v) { outputs[k] = v; } },
      root, fetchImpl, sleep: instantSleep, now: now || (() => Date.parse('2026-12-01T02:00:00Z')),
      humanApproved, approveIssue,
    });
    st.outputs = outputs;
    if (expect !== undefined) assert.strictEqual(r, expect);
    if (check) check(st, r);
    console.log(`PASS ${name}: ${typeof r === 'object' && r && r.timedOut ? 'timedOut=' + r.timedOut.join(',') : r} (웹훅 ${st.calls.length}회)`);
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
  await run('고위험 승인 대기 → 웹훅 없음', { issues: [i], payload: labeled(i), expect: 'approval', check: (st) => {
    assert.strictEqual(st.calls.length, 0);
    assert.ok(names(i).includes('approval-required'));
    assert.strictEqual(st.outputs.needs_approval, 'true');
    assert.strictEqual(st.outputs.issue_number, '6');
    assert.ok(st.comments.some(([, b]) => b.includes('Review deployments') && b.includes('/cursor-approve') && b.includes('만으로는 실행되지 않습니다')));
  } });
  i = mk(7, body({ '위험도': '높음 (risk-high)' }));
  await run('댓글 /cursor-approve 만으로는 시작 안 함', { issues: [i], payload: labeled(i), expect: 'approval', approvals: { 7: [{ user: { login: 'tjddyd55-crypto' }, body: '/cursor-approve' }] }, check: (st) => assert.strictEqual(st.calls.length, 0) });
  i = mk(71, body({ '위험도': '높음 (risk-high)' }), ['approval-required', 'risk-high']);
  await run('Environment 승인 후 고위험 시작 → 웹훅 1회', { issues: [i], approveIssue: 71, eventName: 'workflow_dispatch', expect: 'started', check: (st) => {
    assert.strictEqual(st.calls.length, 1);
    assert.ok(names(i).includes('cursor-in-progress'));
    assert.ok(!names(i).includes('approval-required'));
    assert.ok(st.comments.some(([, b]) => b.includes('GitHub Environment 검토')));
  } });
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
  const nextAfterFail = mk(16, body(), ['cursor-ready']);
  await run('웹훅 401 → cursor-failed 후 대기열 다음 시작', {
    issues: [i, nextAfterFail], payload: labeled(i), hookStatus: (b, n) => (n === 1 ? 401 : 200),
    check: (st) => {
      assert.ok(names(i).includes('cursor-failed') && !names(i).includes('cursor-in-progress'));
      assert.ok(st.comments.some(([, b]) => b.includes('HTTP 401') && b.includes('자동으로 다시 실행하지 않습니다')));
      assert.ok(!st.comments.some(([, b]) => b.includes('test-token')));
      assert.strictEqual(st.calls.length, 2);
      assert.strictEqual(st.calls[1].body.issue_number, 16);
      assert.ok(names(nextAfterFail).includes('cursor-in-progress'));
    },
  });
  i = mk(14, body());
  await run('웹훅 미설정 → cursor-failed', { issues: [i], payload: labeled(i), env: false, expect: 'webhook_failed', check: (st) => assert.strictEqual(st.calls.length, 0) });
  i = mk(15, body(), ['cursor-ready'], { performed_via_github_app: { slug: 'chatgpt-codex-connector' } });
  await run('GPT 경유(사용자 계정) 라벨 → 통과', { issues: [i], payload: labeled(i), expect: 'started' });

  // 목록 API 가 끝난 작업을 아직 in-progress 로 돌려도, 재조회로 대기열을 시작한다.
  const staleDone = mk(21, body(), ['cursor-review']);
  const queuedAfter = mk(22, body(), ['cursor-ready']);
  await run('dequeue 레이스: 목록은 낡고 get()은 최신이면 다음 작업 시작', {
    issues: [staleDone, queuedAfter],
    payload: { action: 'unlabeled', label: { name: 'cursor-in-progress' }, issue: staleDone, sender: user },
    check: (st) => {
      assert.strictEqual(st.calls.length, 1);
      assert.strictEqual(st.calls[0].body.issue_number, 22);
      assert.ok(names(queuedAfter).includes('cursor-in-progress'));
    },
    st: { issues: [staleDone, queuedAfter], comments: [], approvals: {}, calls: [], allComments: [], updated: [], listLabels: { 21: [{ name: 'cursor-in-progress' }] } },
  });

  // 동시 claim: 둘 다 라벨을 붙인 뒤, 번호가 큰 쪽이 양보하고 작은 쪽이 유지
  {
    const a = mk(30, body(), ['cursor-ready']);
    const b = mk(31, body(), ['cursor-ready']);
    const clock = { sleep: instantSleep, now: () => Date.parse('2026-12-01T02:00:00Z') };
    const st = { issues: [a, b], comments: [], approvals: {}, calls: [], allComments: [], updated: [] };
    const ctx = { owner: 'tjddyd55-crypto', repo: 'tech-asset-library' };
    const conf = _internal.normalizeConfig(cfg);
    const ra = await _internal.claimStart(mockGithub(st), ctx, conf, a, names(a), clock, []);
    assert.strictEqual(ra, 'claimed');
    const rb = await _internal.claimStart(mockGithub(st), ctx, conf, b, names(b), clock, []);
    assert.strictEqual(rb, 'queued');
    assert.ok(!names(b).includes('cursor-in-progress'));
    assert.ok(names(a).includes('cursor-in-progress'));
    console.log('PASS 동시 claim 시 큰 번호가 양보');
  }

  // PR → Issue 동기화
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

  const closedIss = mk(43, body(), ['cursor-in-progress', 'risk-low']);
  const afterClose = mk(44, body(), ['cursor-ready']);
  await run('PR 미병합 종료 → cursor-failed 후 대기열 진행', {
    issues: [closedIss, afterClose],
    eventName: 'pull_request_target',
    payload: { action: 'closed', pull_request: prOf(93, 'Refs #43', { merged: false, head: { ref: 'cursor/issue-43-x' } }) },
    expect: 'closed',
    check: (st) => {
      assert.ok(names(closedIss).includes('cursor-failed'));
      assert.ok(!names(closedIss).includes('cursor-in-progress'));
      assert.ok(st.comments.some(([, b]) => b.includes('PR 닫힘') && b.includes('자동으로 다시 실행하지 않습니다')));
      assert.strictEqual(st.calls.length, 1);
      assert.strictEqual(st.calls[0].body.issue_number, 44);
    },
  });

  // 시간 초과 점검
  const idleCfg = _internal.normalizeConfig(cfg);
  assert.strictEqual(idleCfg.stuck_timeout_minutes, 90);
  assert.strictEqual(idleCfg.approval_environment, 'cursor-approval');

  await run('stuck-check: 진행 작업 없으면 즉시 종료, 웹훅 없음', {
    issues: [mk(50, body(), ['cursor-ready'])],
    eventName: 'schedule',
    check: (st, r) => {
      assert.deepStrictEqual(r.timedOut, []);
      // 대기열은 검사하므로 ready 저위험 1건은 시작될 수 있음. 일정 점검만 보면 진행 중 없음.
    },
  });

  // 위 테스트는 ready 가 있어 dequeue 가 웹훅을 호출할 수 있다. 명시적으로 in-progress 없는 빈 저장소:
  await run('stuck-check: 활성·대기 없으면 웹훅 0회', {
    issues: [mk(51, body(), ['bug'])],
    eventName: 'schedule',
    check: (st, r) => {
      assert.deepStrictEqual(r.timedOut, []);
      assert.strictEqual(st.calls.length, 0);
    },
  });

  const stuck = mk(52, body(), ['cursor-in-progress']);
  const afterStuck = mk(53, body(), ['cursor-ready']);
  await run('stuck-check: 시간 초과+PR 없음 → failed 후 다음 대기 시작, 실패한 건 재실행 안 함', {
    issues: [stuck, afterStuck],
    eventName: 'schedule',
    inputs: { check_stuck: true, stuck_timeout_minutes: '1' },
    now: () => Date.parse('2026-12-01T03:00:00Z'),
    check: (st, r) => {
      assert.deepStrictEqual(r.timedOut, [52]);
      assert.ok(names(stuck).includes('cursor-failed') && !names(stuck).includes('cursor-in-progress'));
      assert.ok(st.comments.some(([n, b]) => n === 52 && b.includes('시간 초과') && b.includes('PR 미생성')));
      assert.ok(st.calls.length >= 1);
      assert.ok(st.calls.every((c) => c.body.issue_number !== 52));
      assert.ok(names(afterStuck).includes('cursor-in-progress'));
    },
    st: {
      issues: [stuck, afterStuck], comments: [], approvals: {}, calls: [], allComments: [
        { id: 1, issue_number: 52, body: '<!-- cursor-gate:start issue=52 run=1 -->', user, created_at: '2026-12-01T00:00:00Z' },
      ], updated: [], refs: [], prs: [], events: {
        52: [
          { event: 'labeled', label: { name: 'cursor-ready' }, actor: user, created_at: '2026-12-01T00:00:00Z' },
          { event: 'labeled', label: { name: 'cursor-in-progress' }, actor: { login: 'github-actions[bot]', type: 'Bot' }, created_at: '2026-12-01T00:00:05Z' },
        ],
        53: [{ event: 'labeled', label: { name: 'cursor-ready' }, actor: user, created_at: '2026-12-01T00:00:10Z' }],
      },
    },
  });

  const notStuck = mk(54, body(), ['cursor-in-progress']);
  await run('stuck-check: PR 이 있으면 시간 초과여도 실패하지 않음', {
    issues: [notStuck],
    eventName: 'schedule',
    inputs: { stuck_timeout_minutes: '1' },
    now: () => Date.parse('2026-12-01T03:00:00Z'),
    check: (st, r) => {
      assert.deepStrictEqual(r.timedOut, []);
      assert.ok(names(notStuck).includes('cursor-in-progress'));
      assert.strictEqual(st.calls.length, 0);
    },
    st: {
      issues: [notStuck], comments: [], approvals: {}, calls: [], allComments: [
        { id: 1, issue_number: 54, body: '<!-- cursor-gate:start issue=54 run=1 -->', user, created_at: '2026-12-01T00:00:00Z' },
      ], updated: [], refs: [{ ref: 'refs/heads/cursor/issue-54-docs' }],
      prs: [{ number: 99, state: 'open', head: { ref: 'cursor/issue-54-docs' }, body: 'Refs #54' }],
      events: { 54: [{ event: 'labeled', label: { name: 'cursor-in-progress' }, actor: user, created_at: '2026-12-01T00:00:00Z' }] },
    },
  });

  const recent = mk(55, body(), ['cursor-in-progress']);
  await run('stuck-check: 아직 제한 시간 전이면 그대로 둠', {
    issues: [recent],
    eventName: 'schedule',
    inputs: { stuck_timeout_minutes: '90' },
    now: () => Date.parse('2026-12-01T00:30:00Z'),
    check: (st, r) => {
      assert.deepStrictEqual(r.timedOut, []);
      assert.ok(names(recent).includes('cursor-in-progress'));
    },
    st: {
      issues: [recent], comments: [], approvals: {}, calls: [], allComments: [
        { id: 1, issue_number: 55, body: '<!-- cursor-gate:start issue=55 run=1 -->', user, created_at: '2026-12-01T00:00:00Z' },
      ], updated: [], refs: [], prs: [], events: {},
    },
  });

  const realBody = require('fs').existsSync('/tmp/pr9body.md') ? require('fs').readFileSync('/tmp/pr9body.md', 'utf8') : null;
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
