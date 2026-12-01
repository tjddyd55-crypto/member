// Cursor 자동 실행 사전 조건 게이트 (AI 미사용, GitHub Actions 전용)
//
// - cursor-ready 라벨이 붙으면 조건을 검사한다.
// - 통과하면 cursor-ready 를 떼고 cursor-in-progress 를 붙인 뒤 Cursor Automation 웹훅을 호출한다.
//   (Cursor 의 GitHub 라벨 트리거는 PR 라벨 전용이라 Issue 라벨에는 반응하지 않는다.)
//   웹훅 호출이 실패하면 cursor-failed 로 바꾸고 사유를 남긴다.
// - 통과하지 못하면 개발을 시작하지 않고 사유를 Issue 댓글로 남긴다.
// - 진행 중 작업이 끝나면(활성 라벨 제거·Issue 종료) 대기 중인 다음 Issue 를 검사한다.
//
// 이 스크립트가 GITHUB_TOKEN 으로 바꾼 라벨·댓글은 GitHub 정책상 워크플로를 다시 실행하지 않는다.
// 그래서 게이트가 자기 이벤트로 반복 실행되지 않는다.

const fs = require('fs');
const path = require('path');

const MARK = 'cursor-gate';

function loadConfig(root) {
  const file = path.join(root || process.cwd(), '.github', 'cursor-automation.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// Issue 본문을 "### 제목" 단위로 나눈다. Issue Form 과 ISSUE_FORMAT.md 둘 다 같은 형식이다.
function parseSections(body) {
  const out = {};
  if (!body) return out;
  const parts = body.replace(/\r\n/g, '\n').split(/^###[ \t]+/m);
  for (const part of parts.slice(1)) {
    const nl = part.indexOf('\n');
    const title = (nl === -1 ? part : part.slice(0, nl)).trim();
    const value = (nl === -1 ? '' : part.slice(nl + 1)).trim();
    out[title] = value;
  }
  return out;
}

function isEmpty(v) {
  if (v === undefined || v === null) return true;
  const t = String(v).trim();
  return t === '' || t === '_No response_';
}

function riskOf(sections, labelNames) {
  const v = sections['위험도'] || '';
  if (/높음|risk-high|high/i.test(v)) return 'high';
  if (/중간|risk-medium|medium/i.test(v)) return 'medium';
  if (/낮음|risk-low|low/i.test(v)) return 'low';
  if (labelNames.includes('risk-high')) return 'high';
  if (labelNames.includes('risk-medium')) return 'medium';
  if (labelNames.includes('risk-low')) return 'low';
  return null;
}

// 선행 작업 칸에서 같은 저장소의 #번호, Issue/PR URL 을 뽑는다.
function prerequisiteNumbers(text, owner, repo, self) {
  if (isEmpty(text)) return [];
  const nums = new Set();
  for (const m of text.matchAll(/(?:^|[^\w/])#(\d+)\b/g)) nums.add(Number(m[1]));
  const re = new RegExp(`github\\.com/${owner}/${repo}/(?:issues|pull)/(\\d+)`, 'gi');
  for (const m of text.matchAll(re)) nums.add(Number(m[1]));
  nums.delete(self);
  return [...nums];
}

function labelNamesOf(issue) {
  return (issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name));
}

function ciEq(a, b) {
  return String(a).toLowerCase() === String(b).toLowerCase();
}

async function addLabels(github, ctx, number, labels) {
  if (labels.length) await github.rest.issues.addLabels({ ...ctx, issue_number: number, labels });
}

async function removeLabel(github, ctx, number, name, current) {
  if (!current.includes(name)) return;
  try {
    await github.rest.issues.removeLabel({ ...ctx, issue_number: number, name });
  } catch (e) {
    if (e.status !== 404) throw e;
  }
}

async function comment(github, ctx, number, body) {
  await github.rest.issues.createComment({ ...ctx, issue_number: number, body });
}

async function activeIssues(github, ctx, cfg, exclude) {
  const seen = new Map();
  for (const label of cfg.active_labels) {
    const items = await github.paginate(github.rest.issues.listForRepo, {
      ...ctx, state: 'open', labels: label, per_page: 100,
    });
    for (const it of items) if (!it.pull_request && it.number !== exclude) seen.set(it.number, it);
  }
  return [...seen.values()];
}

async function hasApproval(github, ctx, cfg, number) {
  const comments = await github.paginate(github.rest.issues.listComments, {
    ...ctx, issue_number: number, per_page: 100,
  });
  return comments.some(
    (c) => cfg.approvers.some((a) => ciEq(a, c.user.login)) &&
      c.body.trim().startsWith(cfg.approve_command)
  );
}

// 선행 Issue 는 completed 로 닫혀 있어야 하고, 선행 PR 은 병합되어 있어야 한다.
async function unmetPrerequisites(github, ctx, numbers) {
  const unmet = [];
  for (const n of numbers) {
    try {
      const { data: it } = await github.rest.issues.get({ ...ctx, issue_number: n });
      if (it.pull_request) {
        const { data: pr } = await github.rest.pulls.get({ ...ctx, pull_number: n });
        if (!pr.merged) unmet.push(`#${n} PR 미병합`);
      } else if (it.state !== 'closed' || it.state_reason === 'not_planned') {
        unmet.push(`#${n} 미완료(${it.state})`);
      }
    } catch (e) {
      unmet.push(`#${n} 조회 실패(${e.status || e.message})`);
    }
  }
  return unmet;
}

// 한 Issue 를 검사하고 결과대로 라벨/댓글을 바꾼다.
// 반환값: 'started' | 'queued' | 'blocked' | 'approval' | 'ignored' | 'paused'
async function evaluate({ github, ctx, cfg, issue, actor, actorType, runUrl, runId, quietQueue, webhook }) {
  const number = issue.number;
  const labels = labelNamesOf(issue);
  const full = `${ctx.owner}/${ctx.repo}`;
  const footer = `\n\n<sub>게이트 실행: [${runId}](${runUrl}) · Issue #${number}</sub>`;

  if (issue.pull_request) return 'ignored';
  if (issue.state !== 'open') return 'ignored';
  // 1) 봇 자신의 이벤트는 무시 (자기 댓글·라벨로 반복 실행 방지)
  if (actorType === 'Bot') return 'ignored';

  if (!cfg.enabled) {
    await removeLabel(github, ctx, number, cfg.trigger_label, labels);
    await comment(github, ctx, number,
      `<!-- ${MARK}:paused issue=${number} run=${runId} -->\n**[자동화 일시정지]** \`.github/cursor-automation.json\`의 \`enabled\`가 \`false\`라서 실행하지 않았습니다. 재개 후 \`${cfg.trigger_label}\` 라벨을 다시 붙이세요.${footer}`);
    return 'paused';
  }

  const reasons = [];
  // 2) 허용 저장소
  if (!cfg.allowed_repos.some((r) => ciEq(r, full))) reasons.push(`허용되지 않은 저장소입니다: ${full}`);
  // 3) 승인된 요청자
  if (!actor || !cfg.allowed_actors.some((a) => ciEq(a, actor))) {
    reasons.push(`실행 요청자(@${actor || '알 수 없음'})가 허용 목록에 없습니다.`);
  }
  // 4) 필수 항목
  const sections = parseSections(issue.body);
  const missing = cfg.required_fields.filter((f) => isEmpty(sections[f]));
  if (missing.length) reasons.push(`필수 항목이 비어 있거나 없습니다: ${missing.join(', ')}`);
  // 5) 중복 실행
  const dup = labels.filter((l) => cfg.active_labels.includes(l) || cfg.finished_labels.includes(l));
  if (dup.length) reasons.push(`이미 진행 중이거나 끝난 작업입니다(라벨: ${dup.join(', ')}). 다시 실행하려면 해당 라벨을 정리한 뒤 요청하세요.`);
  // 6) 선행 작업
  const prereq = prerequisiteNumbers(sections['선행 작업 및 관련 Issue'], ctx.owner, ctx.repo, number);
  const unmet = await unmetPrerequisites(github, ctx, prereq);
  if (unmet.length) reasons.push(`선행 작업이 끝나지 않았습니다: ${unmet.join(', ')}`);

  if (reasons.length) {
    await removeLabel(github, ctx, number, cfg.trigger_label, labels);
    if (!dup.length) await addLabels(github, ctx, number, ['cursor-blocked']);
    await comment(github, ctx, number,
      `<!-- ${MARK}:blocked issue=${number} run=${runId} -->\n**[개발 시작 안 함 · BLOCKED]** 다음 조건을 충족하지 못했습니다.\n\n${reasons.map((r) => `- ${r}`).join('\n')}\n\n수정 후 \`${cfg.trigger_label}\` 라벨을 다시 붙이면 재검사합니다.${footer}`);
    return 'blocked';
  }

  // 7) 사용자 승인 필요 여부
  const risk = riskOf(sections, labels);
  const needApproval = [];
  if (risk === 'high') needApproval.push('위험도 높음');
  if (/^예/.test((sections['사용자 승인 필요 여부'] || '').trim())) needApproval.push('사용자 승인 필요 = 예');
  if (/운영/.test(sections['배포 허용 여부'] || '')) needApproval.push('운영 배포 허용 요청');
  if (labels.includes('approval-required')) needApproval.push('approval-required 라벨');
  if (needApproval.length && !(await hasApproval(github, ctx, cfg, number))) {
    await removeLabel(github, ctx, number, cfg.trigger_label, labels);
    await addLabels(github, ctx, number, ['approval-required']);
    await comment(github, ctx, number,
      `<!-- ${MARK}:approval issue=${number} run=${runId} -->\n**[사용자 승인 대기 · 개발 시작 안 함]** 사유: ${needApproval.join(', ')}\n\n승인권자(${cfg.approvers.map((a) => '@' + a).join(', ')})가 이 Issue에 \`${cfg.approve_command}\` 댓글을 남긴 뒤 \`${cfg.trigger_label}\` 라벨을 다시 붙이면 진행합니다.${footer}`);
    return 'approval';
  }

  // 8) 프로젝트당 동시 실행 제한 (대기열)
  const running = await activeIssues(github, ctx, cfg, number);
  if (running.length >= cfg.max_concurrent) {
    if (!quietQueue) {
      await comment(github, ctx, number,
        `<!-- ${MARK}:queued issue=${number} run=${runId} -->\n**[대기열 등록]** 이 저장소에서 진행 중인 작업이 있어 기다립니다: ${running.map((r) => '#' + r.number).join(', ')} (동시 실행 한도 ${cfg.max_concurrent}). 앞 작업이 끝나면 자동으로 다시 검사합니다. \`${cfg.trigger_label}\` 라벨은 유지됩니다.${footer}`);
    }
    return 'queued';
  }

  // 통과: 위험도 라벨 동기화 → 상태 전환 → Cursor Automation 웹훅 호출
  // 웹훅은 여기(모든 조건 통과 직후)에서만 호출한다. 승인·중복·동시 제한을 우회하지 않는다.
  const add = [];
  if (risk && !labels.includes(`risk-${risk}`)) add.push(`risk-${risk}`);
  for (const l of ['cursor-draft', 'cursor-blocked', 'cursor-failed', 'approval-required', cfg.trigger_label]) {
    await removeLabel(github, ctx, number, l, labels);
  }
  const executionId = `gate-${runId}-issue-${number}`;
  const baseBranch = String(cfg.base_branch || '').trim();
  await comment(github, ctx, number,
    `<!-- ${MARK}:start issue=${number} run=${runId} -->\n**[게이트 통과 · Cursor 실행 요청]** 필수 항목, 요청자, 중복, 선행 작업, 승인, 동시 실행 조건을 모두 확인했습니다. 실행 ID: \`${executionId}\`. 위험도: ${risk || '미확인'}. 기준 브랜치: \`${baseBranch || '미설정'}\`.${footer}`);
  await addLabels(github, ctx, number, [...add, cfg.start_label]);

  const hook = await notifyCursor({ webhook, ctx, issue, runId, runUrl, executionId, risk, baseBranch });
  if (!hook.ok) {
    const now = labelNamesOf((await github.rest.issues.get({ ...ctx, issue_number: number })).data);
    await removeLabel(github, ctx, number, cfg.start_label, now);
    await addLabels(github, ctx, number, ['cursor-failed']);
    await comment(github, ctx, number,
      `<!-- ${MARK}:webhook-failed issue=${number} run=${runId} -->\n**[Cursor 호출 실패 · FAIL]** 게이트는 통과했지만 Cursor Automation 웹훅 호출에 실패해 개발이 시작되지 않았습니다. 사유: ${hook.reason}\n\n원인을 해결한 뒤 \`cursor-failed\` 를 떼고 \`${cfg.trigger_label}\` 를 다시 붙이세요.${footer}`);
    return 'webhook_failed';
  }
  await comment(github, ctx, number,
    `<!-- ${MARK}:webhook-ok issue=${number} run=${runId} -->\n**[Cursor 호출 완료]** 웹훅 응답 HTTP ${hook.status}.${hook.agentId ? ` Cursor 에이전트: [${hook.agentId}](https://cursor.com/agents/${hook.agentId})` : ' 에이전트 ID: 응답에 없음'}${footer}`);
  return 'started';
}

// Cursor Automation 웹훅 호출. 토큰은 로그·댓글에 쓰지 않는다.
async function notifyCursor({ webhook, ctx, issue, runId, runUrl, executionId, risk, baseBranch }) {
  if (!webhook || !webhook.url || !webhook.token) {
    return { ok: false, reason: '웹훅 URL(변수 CURSOR_AUTOMATION_WEBHOOK_URL) 또는 토큰(시크릿 CURSOR_AUTOMATION_WEBHOOK_TOKEN)이 설정되지 않았습니다.' };
  }
  const branch = String(baseBranch || '').trim();
  if (!branch) {
    return { ok: false, reason: 'cursor-automation.json 에 base_branch 가 없습니다.' };
  }
  const repo = `${ctx.owner}/${ctx.repo}`;
  const payload = {
    context: [
      `GitHub Issue 기반 작업 요청 (게이트 통과)`,
      `repo: ${repo}`,
      `issue_number: ${issue.number}`,
      `issue_url: ${issue.html_url}`,
      `run_id: ${runId}`,
      `execution_id: ${executionId}`,
      `risk: ${risk || '미확인'}`,
      `base_branch: ${branch}`,
      ``,
      `작업은 반드시 origin/${branch} 최신에서 분기하고, PR 대상 브랜치도 ${branch} 이다.`,
      `Cursor 환경 기본 브랜치가 다르더라도 ${branch} 를 사용한다.`,
      branch === 'main'
        ? `기준 브랜치는 main 이다. 다른 브랜치에 직접 push 하지 않는다.`
        : `main 을 기준으로 작업하거나 main 대상 PR 을 만들지 않는다.`,
      `아무 파일도 수정하기 전에: git fetch origin ${branch} && git checkout -b cursor/issue-${issue.number}-<짧은-설명> origin/${branch}`,
      ``,
      `아래는 Issue 본문(개발 지시문) 원문이다. 요약·재작성하지 말고 그대로 따른다.`,
      `----- 지시문 원문 시작 -----`,
      issue.body || '',
      `----- 지시문 원문 끝 -----`,
    ].join('\n'),
    repo,
    issue_number: issue.number,
    issue_url: issue.html_url,
    issue_title: issue.title,
    run_id: String(runId),
    execution_id: executionId,
    gate_run_url: runUrl,
    risk: risk || null,
    base_branch: branch,
    instructions: issue.body || '',
  };
  try {
    const res = await webhook.fetch(webhook.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${webhook.token}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': executionId,
      },
      body: JSON.stringify(payload),
    });
    let data = {};
    try { data = await res.json(); } catch (_) { /* 본문 없음 */ }
    if (res.status < 200 || res.status >= 300) {
      return { ok: false, status: res.status, reason: `HTTP ${res.status}${data && data.error ? ` (${String(data.error).slice(0, 200)})` : ''}` };
    }
    return { ok: true, status: res.status, agentId: data && data.backgroundComposerId };
  } catch (e) {
    return { ok: false, reason: `요청 오류: ${String(e.message || e).slice(0, 200)}` };
  }
}

async function labelActor(github, ctx, number, label) {
  const events = await github.paginate(github.rest.issues.listEvents, { ...ctx, issue_number: number, per_page: 100 });
  const hit = events.filter((e) => e.event === 'labeled' && e.label && e.label.name === label).pop();
  return hit ? { login: hit.actor && hit.actor.login, type: hit.actor && hit.actor.type } : { login: null, type: null };
}

// 대기 중인 cursor-ready Issue 중 priority-high 우선, 오래된 순으로 하나씩 검사
async function dequeue({ github, ctx, cfg, runUrl, runId, core, webhook }) {
  if (!cfg.enabled) return core.info('paused: dequeue skipped');
  const waiting = (await github.paginate(github.rest.issues.listForRepo, {
    ...ctx, state: 'open', labels: cfg.trigger_label, per_page: 100,
  })).filter((it) => !it.pull_request);
  waiting.sort((a, b) => {
    const pa = labelNamesOf(a).includes('priority-high') ? 0 : 1;
    const pb = labelNamesOf(b).includes('priority-high') ? 0 : 1;
    return pa - pb || new Date(a.created_at) - new Date(b.created_at);
  });
  for (const issue of waiting) {
    const who = await labelActor(github, ctx, issue.number, cfg.trigger_label);
    const r = await evaluate({ github, ctx, cfg, issue, actor: who.login, actorType: who.type, runUrl, runId, quietQueue: true, webhook });
    core.info(`dequeue #${issue.number}: ${r}`);
    if (r === 'started' || r === 'queued') break;
  }
}

// ---------------------------------------------------------------------------
// PR → Issue 상태 동기화
// Cursor GitHub 앱 토큰은 Issue 쓰기 권한(issues: write)이 없어 Issue 댓글·라벨을 못 바꾼다.
// 그래서 Cursor 가 PR 본문에 남긴 완료 보고(<!-- cursor-report issue=N -->)를
// 이 워크플로가 Issue 댓글로 옮기고 라벨을 바꾼다. PR 코드는 체크아웃하지 않는다.
const STATUS_LABEL = { PASS: 'cursor-review', FAIL: 'cursor-failed', BLOCKED: 'cursor-blocked' };

// 게이트가 시작한 작업의 PR 만 처리한다: 완료 보고 표식이 있거나 브랜치가 cursor/issue-<번호> 인 경우.
// (사용자가 직접 돌린 Cursor 작업의 기존 cursor/* PR 은 건드리지 않는다.)
function issueFromPr(pr) {
  const body = pr.body || '';
  const m = body.match(/<!--\s*cursor-report\s+issue=(\d+)\s*-->/);
  if (m) return Number(m[1]);
  const b = (pr.head && pr.head.ref || '').match(/^cursor\/issue-(\d+)(?:-|$)/);
  return b ? Number(b[1]) : null;
}

function reportFromPr(body) {
  if (!body) return null;
  const i = body.search(/<!--\s*cursor-report\s+issue=\d+\s*-->/);
  if (i === -1) return null;
  let r = body.slice(i);
  const footer = r.search(/\n\s*<div><a href="https:\/\/cursor\.com\/agents\//);
  if (footer !== -1) r = r.slice(0, footer);
  r = r.replace(/<!--\s*cursor-report\s+issue=\d+\s*-->\s*/, '').trim();
  const st = r.match(/작업 상태:\s*\**\s*(PASS|FAIL|BLOCKED)/i) || r.match(/Cursor 작업 결과:\s*\**\s*(PASS|FAIL|BLOCKED)/i);
  return { text: r.slice(0, 60000), status: st ? st[1].toUpperCase() : null };
}

async function upsertSyncComment(github, ctx, issueNumber, prNumber, body) {
  const marker = `<!-- ${MARK}:pr-sync pr=${prNumber} -->`;
  const comments = await github.paginate(github.rest.issues.listComments, { ...ctx, issue_number: issueNumber, per_page: 100 });
  const prev = comments.find((c) => c.body && c.body.startsWith(marker));
  const full = `${marker}\n${body}`;
  if (prev) {
    if (prev.body === full) return 'unchanged';
    await github.rest.issues.updateComment({ ...ctx, comment_id: prev.id, body: full });
    return 'updated';
  }
  await github.rest.issues.createComment({ ...ctx, issue_number: issueNumber, body: full });
  return 'created';
}

async function syncPr({ github, ctx, cfg, pr, action, runUrl, runId, core, webhook }) {
  const author = pr.user && pr.user.login;
  const allowedAuthors = cfg.pr_authors || ['cursor[bot]'];
  if (!allowedAuthors.some((a) => ciEq(a, author))) return core.info(`skip PR #${pr.number}: author ${author}`);
  if (!(pr.head && /^cursor\//.test(pr.head.ref))) return core.info(`skip PR #${pr.number}: head ${pr.head && pr.head.ref}`);
  const number = issueFromPr(pr);
  if (!number) return core.info(`skip PR #${pr.number}: no issue ref`);
  const { data: issue } = await github.rest.issues.get({ ...ctx, issue_number: number });
  if (issue.pull_request) return core.info('linked number is a PR');
  const labels = labelNamesOf(issue);
  const footer = `\n\n<sub>PR [#${pr.number}](${pr.html_url}) → Issue 동기화: [${runId}](${runUrl})</sub>`;

  if (action === 'closed') {
    if (pr.merged) {
      await removeLabel(github, ctx, number, 'cursor-review', labels);
      await addLabels(github, ctx, number, ['cursor-done']);
      await comment(github, ctx, number, `<!-- ${MARK}:pr-merged pr=${pr.number} -->\n**[병합 완료]** PR #${pr.number} 이 \`${pr.base.ref}\` 에 병합되었습니다 (커밋 \`${(pr.merge_commit_sha || '').slice(0, 7)}\`). 운영 배포 여부는 별도로 확인합니다.${footer}`);
      return 'merged';
    }
    await removeLabel(github, ctx, number, 'cursor-review', labels);
    await comment(github, ctx, number, `<!-- ${MARK}:pr-closed pr=${pr.number} -->\n**[PR 닫힘 · 미병합]** PR #${pr.number} 이 병합되지 않고 닫혔습니다.${footer}`);
    return 'closed';
  }

  const rep = reportFromPr(pr.body);
  let status = rep && rep.status;
  let text;
  if (rep) {
    text = `**[Cursor 완료 보고 · PR #${pr.number} 에서 옮김]**\n\n${rep.text}${footer}`;
  } else {
    status = 'PASS';
    text = `**[PR 생성됨 · 완료 보고 없음]** Cursor 가 PR #${pr.number} 을 만들었지만 PR 본문에 \`<!-- cursor-report issue=${number} -->\` 보고가 없습니다. 테스트 결과는 미확인입니다.${footer}`;
  }
  const res = await upsertSyncComment(github, ctx, number, pr.number, text);
  const target = STATUS_LABEL[status] || 'cursor-review';
  const wasActive = labels.some((l) => cfg.active_labels.includes(l));
  for (const l of [...cfg.active_labels, ...Object.values(STATUS_LABEL)]) {
    if (l !== target) await removeLabel(github, ctx, number, l, labels);
  }
  if (!labels.includes(target)) await addLabels(github, ctx, number, [target]);
  core.info(`sync PR #${pr.number} → issue #${number}: ${status} (${res})`);
  // GITHUB_TOKEN 으로 뗀 라벨은 워크플로를 다시 부르지 않으므로 대기열은 여기서 직접 진행한다.
  if (wasActive) await dequeue({ github, ctx, cfg, runUrl, runId, core, webhook });
  return status;
}

async function main({ github, context, core, root, fetchImpl }) {
  const cfg = loadConfig(root);
  const webhook = {
    url: process.env.CURSOR_WEBHOOK_URL || '',
    token: process.env.CURSOR_WEBHOOK_TOKEN || '',
    fetch: fetchImpl || globalThis.fetch,
  };
  const ctx = { owner: context.repo.owner, repo: context.repo.repo };
  const runId = String(context.runId);
  const runUrl = `${context.serverUrl || 'https://github.com'}/${ctx.owner}/${ctx.repo}/actions/runs/${runId}`;
  const p = context.payload;
  const action = p.action;

  if (context.eventName === 'workflow_dispatch') {
    const prNum = Number((p.inputs && p.inputs.pr_number) || 0);
    if (prNum) {
      const { data: pr } = await github.rest.pulls.get({ ...ctx, pull_number: prNum });
      return syncPr({ github, ctx, cfg, pr, action: pr.state === 'closed' ? 'closed' : 'opened', runUrl, runId, core, webhook });
    }
    return dequeue({ github, ctx, cfg, runUrl, runId, core, webhook });
  }
  if (context.eventName === 'pull_request_target' || context.eventName === 'pull_request') {
    return syncPr({ github, ctx, cfg, pr: p.pull_request, action, runUrl, runId, core, webhook });
  }
  if (context.eventName !== 'issues') return core.info(`skip event ${context.eventName}`);

  if (action === 'labeled' && p.label && p.label.name === cfg.trigger_label) {
    const r = await evaluate({
      github, ctx, cfg, issue: p.issue, actor: p.sender && p.sender.login,
      actorType: p.sender && p.sender.type, runUrl, runId, quietQueue: false, webhook,
    });
    core.info(`evaluate #${p.issue.number}: ${r}`);
    core.setOutput('result', r);
    return r;
  }
  if ((action === 'unlabeled' && p.label && cfg.active_labels.includes(p.label.name)) || action === 'closed') {
    return dequeue({ github, ctx, cfg, runUrl, runId, core, webhook });
  }
  core.info(`skip issues.${action}`);
}

module.exports = main;
module.exports._internal = { parseSections, isEmpty, riskOf, prerequisiteNumbers, evaluate, dequeue, notifyCursor, syncPr, reportFromPr, issueFromPr };
