// Cursor 자동 실행 사전 조건 게이트 (AI 미사용, GitHub Actions 전용)
//
// - cursor-ready 라벨이 붙으면 조건을 검사한다.
// - 통과하면 cursor-ready 를 떼고 cursor-in-progress 를 붙인 뒤 Cursor Automation 웹훅을 호출한다.
//   (Cursor 의 GitHub 라벨 트리거는 PR 라벨 전용이라 Issue 라벨에는 반응하지 않는다.)
//   웹훅 호출이 실패하면 cursor-failed 로 바꾸고 사유를 남긴 뒤 대기열을 진행한다.
// - 통과하지 못하면 개발을 시작하지 않고 사유를 Issue 댓글로 남긴다.
// - 진행 중 작업이 끝나면(활성 라벨 제거·Issue 종료·시간 초과) 대기 중인 다음 Issue 를 검사한다.
// - 고위험/승인 필요 작업은 Issue 댓글(/cursor-approve)만으로 시작하지 않는다.
//   GitHub Environment(cursor-approval) 검토 또는 같은 환경을 거치는 workflow_dispatch 만 승인으로 본다.
//
// 이 스크립트가 GITHUB_TOKEN 으로 바꾼 라벨·댓글은 GitHub 정책상 워크플로를 다시 실행하지 않는다.
// 그래서 게이트가 자기 이벤트로 반복 실행되지 않는다.

const fs = require('fs');
const path = require('path');

const MARK = 'cursor-gate';
const STATUS_LABEL = { PASS: 'cursor-review', FAIL: 'cursor-failed', BLOCKED: 'cursor-blocked' };

function loadConfig(root) {
  const file = path.join(root || process.cwd(), '.github', 'cursor-automation.json');
  return normalizeConfig(JSON.parse(fs.readFileSync(file, 'utf8')));
}

function normalizeConfig(raw) {
  const cfg = Object.assign({}, raw);
  const timeout = Number(cfg.stuck_timeout_minutes);
  cfg.stuck_timeout_minutes = Number.isFinite(timeout) && timeout > 0 ? timeout : 90;
  const hard = Number(cfg.stuck_hard_timeout_minutes);
  cfg.stuck_hard_timeout_minutes = Number.isFinite(hard) && hard > 0 ? hard : 360;
  const envName = String(cfg.approval_environment || 'cursor-approval').trim();
  cfg.approval_environment = envName || 'cursor-approval';
  const max = Number(cfg.max_concurrent);
  cfg.max_concurrent = Number.isFinite(max) && max > 0 ? max : 1;
  return cfg;
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function defaultNow() {
  return Date.now();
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

function excludeSet(exclude) {
  if (exclude == null) return new Set();
  return new Set(Array.isArray(exclude) ? exclude.map(Number) : [Number(exclude)]);
}

function approvalReasons(sections, labels, risk) {
  const need = [];
  if (risk === 'high') need.push('위험도 높음');
  if (/^예/.test((sections['사용자 승인 필요 여부'] || '').trim())) need.push('사용자 승인 필요 = 예');
  if (/운영/.test(sections['배포 허용 여부'] || '')) need.push('운영 배포 허용 요청');
  if (labels.includes('approval-required')) need.push('approval-required 라벨');
  return need;
}

async function addLabels(github, ctx, number, labels) {
  if (labels.length) await github.rest.issues.addLabels({ ...ctx, issue_number: number, labels });
}

async function removeLabel(github, ctx, number, name, current) {
  if (current && !current.includes(name)) return;
  try {
    await github.rest.issues.removeLabel({ ...ctx, issue_number: number, name });
  } catch (e) {
    if (e.status !== 404) throw e;
  }
}

async function comment(github, ctx, number, body) {
  await github.rest.issues.createComment({ ...ctx, issue_number: number, body });
}

async function fetchIssue(github, ctx, number) {
  const { data } = await github.rest.issues.get({ ...ctx, issue_number: number });
  return data;
}

async function activeIssues(github, ctx, cfg, exclude) {
  const seen = new Map();
  const skip = excludeSet(exclude);
  for (const label of cfg.active_labels) {
    const items = await github.paginate(github.rest.issues.listForRepo, {
      ...ctx, state: 'open', labels: label, per_page: 100,
    });
    for (const it of items) {
      if (it.pull_request || skip.has(it.number)) continue;
      seen.set(it.number, it);
    }
  }
  return [...seen.values()];
}

// 목록 API 지연을 고려해 각 Issue 를 다시 읽고, 끝난 작업을 명시적으로 제외한다.
async function listActiveFresh(github, ctx, cfg, exclude, clock) {
  const skip = excludeSet(exclude);
  const sleep = (clock && clock.sleep) || defaultSleep;
  let last = [];
  const retries = 3;
  for (let i = 0; i < retries; i++) {
    const listed = await activeIssues(github, ctx, cfg, [...skip]);
    const confirmed = [];
    for (const it of listed) {
      if (skip.has(it.number)) continue;
      const fresh = await fetchIssue(github, ctx, it.number);
      const labels = labelNamesOf(fresh);
      if (fresh.state === 'open' && !fresh.pull_request && cfg.active_labels.some((l) => labels.includes(l))) {
        confirmed.push(fresh);
      }
    }
    last = confirmed;
    const stale = listed.length !== confirmed.length;
    if (!stale || i === retries - 1) return confirmed;
    await sleep(200 * (2 ** i));
  }
  return last;
}

async function hasApproval(github, ctx, cfg, number) {
  const comments = await github.paginate(github.rest.issues.listComments, {
    ...ctx, issue_number: number, per_page: 100,
  });
  return comments.some(
    (c) => cfg.approvers.some((a) => ciEq(a, c.user && c.user.login)) &&
      String(c.body || '').trim().startsWith(cfg.approve_command)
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

// in-progress 를 먼저 붙인 뒤 실제 활성 수를 다시 읽어, 두 실행이 동시에 시작하지 않게 한다.
async function claimStart(github, ctx, cfg, issue, labels, clock, exclude) {
  const number = issue.number;
  const fresh = await fetchIssue(github, ctx, number);
  const fl = labelNamesOf(fresh);
  if (fl.some((l) => cfg.active_labels.includes(l) || cfg.finished_labels.includes(l))) {
    return 'duplicate';
  }
  if (!fl.includes(cfg.start_label)) {
    await addLabels(github, ctx, number, [cfg.start_label]);
    fl.push(cfg.start_label);
    labels.push(cfg.start_label);
  }
  const active = await listActiveFresh(github, ctx, cfg, exclude, clock);
  if (active.length <= cfg.max_concurrent) return 'claimed';
  const ranked = active.slice().sort((a, b) => a.number - b.number || a.number);
  const keep = new Set(ranked.slice(0, cfg.max_concurrent).map((i) => i.number));
  if (!keep.has(number)) {
    await removeLabel(github, ctx, number, cfg.start_label, fl);
    const idx = labels.indexOf(cfg.start_label);
    if (idx !== -1) labels.splice(idx, 1);
    return 'queued';
  }
  return 'claimed';
}

async function failAndDequeue({ github, ctx, cfg, issue, labels, runUrl, runId, core, webhook, clock, exclude, reason, marker }) {
  const number = issue.number;
  const footer = `\n\n<sub>게이트 실행: [${runId}](${runUrl}) · Issue #${number}</sub>`;
  const now = labels || labelNamesOf(issue);
  await removeLabel(github, ctx, number, cfg.start_label, now);
  await removeLabel(github, ctx, number, 'cursor-testing', now);
  if (!now.includes('cursor-failed')) await addLabels(github, ctx, number, ['cursor-failed']);
  await comment(github, ctx, number,
    `<!-- ${MARK}:${marker} issue=${number} run=${runId} -->\n${reason}${footer}`);
  await dequeue({ github, ctx, cfg, runUrl, runId, core, webhook, clock, exclude: [...(exclude || []), number] });
  return 'failed';
}

// 한 Issue 를 검사하고 결과대로 라벨/댓글을 바꾼다.
// 반환값: 'started' | 'queued' | 'blocked' | 'approval' | 'ignored' | 'paused' | 'webhook_failed' | 'duplicate'
async function evaluate({ github, ctx, cfg, issue, actor, actorType, runUrl, runId, quietQueue, webhook, clock, excludeActive, humanApproved, core }) {
  const number = issue.number;
  const labels = labelNamesOf(issue);
  const full = `${ctx.owner}/${ctx.repo}`;
  const footer = `\n\n<sub>게이트 실행: [${runId}](${runUrl}) · Issue #${number}</sub>`;

  if (issue.pull_request) return 'ignored';
  if (issue.state !== 'open') return 'ignored';
  // 1) 봇 자신의 이벤트는 무시 (자기 댓글·라벨로 반복 실행 방지). 사람이 승인한 시작 경로는 예외.
  if (actorType === 'Bot' && !humanApproved) return 'ignored';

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

  // 7) 사용자 승인. 댓글 /cursor-approve 만으로는 부족하다. GitHub Environment 검토가 필요하다.
  const risk = riskOf(sections, labels);
  const needApproval = approvalReasons(sections, labels, risk);
  const alreadyApproved = humanApproved || await hasHumanApprovedMarker(github, ctx, number);
  if (needApproval.length && !alreadyApproved) {
    await removeLabel(github, ctx, number, cfg.trigger_label, labels);
    await addLabels(github, ctx, number, ['approval-required']);
    if (core && core.setOutput) {
      core.setOutput('needs_approval', 'true');
      core.setOutput('issue_number', String(number));
    }
    await comment(github, ctx, number,
      `<!-- ${MARK}:approval issue=${number} run=${runId} -->\n**[사용자 승인 대기 · 개발 시작 안 함]** 사유: ${needApproval.join(', ')}\n\n` +
      `이 작업은 GitHub 에서 직접 승인해야 합니다. ChatGPT/GPT 는 승인하지 마세요. Issue 댓글 \`${cfg.approve_command || '/cursor-approve'}\` 만으로는 실행되지 않습니다.\n\n` +
      `승인 방법 (택 1):\n` +
      `1. 이 워크플로 실행의 **Review deployments** 에서 \`${cfg.approval_environment}\` 환경을 승인합니다 (GitHub 웹 또는 모바일).\n` +
      `2. 저장소 **Actions → cursor-gate → Run workflow** 에서 \`approve_issue\` 에 \`${number}\` 를 넣고 실행한 뒤, 같은 환경 검토를 승인합니다.\n` +
      `승인권자: ${cfg.approvers.map((a) => '@' + a).join(', ')}.${footer}`);
    return 'approval';
  }

  // 8) 프로젝트당 동시 실행 제한 (대기열). 목록은 항상 다시 읽고, 방금 끝난 Issue 는 제외한다.
  const holds = await listQueueHolds(github, ctx);
  const otherHolds = holds.filter((h) => h.number !== number);
  if (otherHolds.length) {
    if (!quietQueue) {
      await comment(github, ctx, number,
        `<!-- ${MARK}:queue-held issue=${number} run=${runId} -->\n**[대기열 보류]** 에이전트 종료를 확인하지 못한 작업이 있어 다음 작업을 자동으로 시작하지 않습니다: ${otherHolds.map((h) => '#' + h.number).join(', ')}. 늦은 PR 이 동기화되거나, Actions 에서 cursor-gate 를 Run workflow 하고 \`release_queue\` 에 해당 번호를 넣으면 대기열이 재개됩니다.${footer}`);
    }
    return 'queue-held';
  }

  const running = await listActiveFresh(github, ctx, cfg, [number, ...(excludeActive || [])], clock);
  if (running.length >= cfg.max_concurrent) {
    if (alreadyApproved) await ensureTriggerLabel(github, ctx, number, cfg, labels);
    if (!quietQueue) {
      await comment(github, ctx, number,
        `<!-- ${MARK}:queued issue=${number} run=${runId} -->\n**[대기열 등록]** 이 저장소에서 진행 중인 작업이 있어 기다립니다: ${running.map((r) => '#' + r.number).join(', ')} (동시 실행 한도 ${cfg.max_concurrent}). 앞 작업이 끝나면 자동으로 다시 검사합니다. \`${cfg.trigger_label}\` 라벨은 유지됩니다.${footer}`);
    }
    return 'queued';
  }

  // 방금 끝난 Issue 만 제외한다. 자기 자신은 포함해야 동시 claim 을 감지한다.
  const claim = await claimStart(github, ctx, cfg, issue, labels, clock, excludeActive || []);
  if (claim === 'duplicate') {
    return 'blocked';
  }
  if (claim === 'queued') {
    if (alreadyApproved) await ensureTriggerLabel(github, ctx, number, cfg, labels);
    if (!quietQueue) {
      await comment(github, ctx, number,
        `<!-- ${MARK}:queued issue=${number} run=${runId} -->\n**[대기열 등록]** 다른 실행이 먼저 시작되어 이 작업은 대기합니다. 앞 작업이 끝나면 자동으로 다시 검사합니다. \`${cfg.trigger_label}\` 라벨은 유지됩니다.${footer}`);
    }
    return 'queued';
  }

  // 통과: 위험도 라벨 동기화 → 상태 전환 → Cursor Automation 웹훅 호출
  const add = [];
  if (risk && !labels.includes(`risk-${risk}`)) add.push(`risk-${risk}`);
  for (const l of ['cursor-draft', 'cursor-blocked', 'cursor-failed', 'approval-required', cfg.trigger_label]) {
    await removeLabel(github, ctx, number, l, labels);
  }
  if (add.length) await addLabels(github, ctx, number, add);
  const executionId = `gate-${runId}-issue-${number}`;
  const baseBranch = String(cfg.base_branch || '').trim();
  await comment(github, ctx, number,
    `<!-- ${MARK}:start issue=${number} run=${runId} -->\n**[게이트 통과 · Cursor 실행 요청]** 필수 항목, 요청자, 중복, 선행 작업, 승인, 동시 실행 조건을 모두 확인했습니다. 실행 ID: \`${executionId}\`. 위험도: ${risk || '미확인'}. 기준 브랜치: \`${baseBranch || '미설정'}\`.${humanApproved ? ' 사용자 승인: GitHub Environment 검토.' : ''}${footer}`);

  const hook = await notifyCursor({ webhook, ctx, issue, runId, runUrl, executionId, risk, baseBranch });
  if (!hook.ok) {
    const now = labelNamesOf(await fetchIssue(github, ctx, number));
    await removeLabel(github, ctx, number, cfg.start_label, now);
    await addLabels(github, ctx, number, ['cursor-failed']);
    await comment(github, ctx, number,
      `<!-- ${MARK}:webhook-failed issue=${number} run=${runId} -->\n**[Cursor 호출 실패 · FAIL]** 게이트는 통과했지만 Cursor Automation 웹훅 호출에 실패해 개발이 시작되지 않았습니다. 사유: ${hook.reason}\n\n이 Issue 는 자동으로 다시 실행하지 않습니다. 원인을 해결한 뒤 \`cursor-failed\` 를 떼고 \`${cfg.trigger_label}\` 를 다시 붙이세요.${footer}`);
    await dequeue({ github, ctx, cfg, runUrl, runId, core, webhook, clock, exclude: [number] });
    return 'webhook_failed';
  }
  const agentTok = hook.agentId ? ` agent=${hook.agentId}` : '';
  await comment(github, ctx, number,
    `<!-- ${MARK}:webhook-ok issue=${number} run=${runId}${agentTok} -->\n**[Cursor 호출 완료]** 웹훅 응답 HTTP ${hook.status}.${hook.agentId ? ` Cursor 에이전트: [${hook.agentId}](https://cursor.com/agents/${hook.agentId})` : ' 에이전트 ID: 응답에 없음'}${footer}`);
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
async function dequeue({ github, ctx, cfg, runUrl, runId, core, webhook, clock, exclude }) {
  if (!cfg.enabled) return core.info('paused: dequeue skipped');
  const holds = await listQueueHolds(github, ctx);
  const held = holds.filter((h) => !(excludeSet(exclude).has(h.number)));
  if (held.length) {
    if (core && core.info) core.info(`dequeue skipped: queue held by ${held.map((h) => '#' + h.number).join(', ')}`);
    return 'queue-held';
  }
  const waiting = (await github.paginate(github.rest.issues.listForRepo, {
    ...ctx, state: 'open', labels: cfg.trigger_label, per_page: 100,
  })).filter((it) => !it.pull_request && !(excludeSet(exclude).has(it.number)));
  waiting.sort((a, b) => {
    const pa = labelNamesOf(a).includes('priority-high') ? 0 : 1;
    const pb = labelNamesOf(b).includes('priority-high') ? 0 : 1;
    return pa - pb || new Date(a.created_at) - new Date(b.created_at);
  });
  for (const issue of waiting) {
    const live = await fetchIssue(github, ctx, issue.number);
    const who = await labelActor(github, ctx, live.number, cfg.trigger_label);
    const r = await evaluate({
      github, ctx, cfg, issue: live, actor: who.login, actorType: who.type,
      runUrl, runId, quietQueue: true, webhook, clock, excludeActive: exclude, core,
    });
    core.info(`dequeue #${issue.number}: ${r}`);
    if (r === 'started' || r === 'queued' || r === 'approval') break;
  }
}

async function startApproved({ github, ctx, cfg, issueNumber, runUrl, runId, core, webhook, clock }) {
  const issue = await fetchIssue(github, ctx, issueNumber);
  if (issue.pull_request || issue.state !== 'open') return 'ignored';
  if (!(await hasHumanApprovedMarker(github, ctx, issueNumber))) {
    const footer = `\n\n<sub>게이트 실행: [${runId}](${runUrl}) · Issue #${issueNumber}</sub>`;
    await comment(github, ctx, issueNumber,
      `<!-- ${MARK}:human-approved issue=${issueNumber} run=${runId} -->\n**[사용자 승인 확인]** GitHub Environment \`${cfg.approval_environment}\` 검토를 통과했습니다. 댓글 승인만으로는 이 표식을 만들지 않습니다.${footer}`);
  }
  const who = await labelActor(github, ctx, issueNumber, cfg.trigger_label);
  const actor = who.login;
  const actorType = who.type || 'User';
  const r = await evaluate({
    github, ctx, cfg, issue, actor, actorType, runUrl, runId,
    quietQueue: false, webhook, clock, humanApproved: true, core,
  });
  if (core && core.info) core.info(`startApproved #${issueNumber}: ${r}`);
  return r;
}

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

async function findCursorPrs(github, ctx, issueNumber) {
  let refs = [];
  try {
    refs = await github.paginate(github.rest.git.listMatchingRefs, {
      ...ctx, ref: `heads/cursor/issue-${issueNumber}`,
    });
  } catch (_) {
    refs = [];
  }
  const names = refs.map((r) => String(r.ref || '').replace(/^refs\/heads\//, '')).filter(Boolean);
  const found = [];
  for (const branch of names) {
    try {
      const prs = await github.paginate(github.rest.pulls.list, {
        ...ctx, state: 'all', head: `${ctx.owner}:${branch}`, per_page: 10,
      });
      found.push(...prs);
    } catch (_) { /* 무시 */ }
  }
  return found;
}

async function issueStartedAt(github, ctx, issue) {
  const comments = await github.paginate(github.rest.issues.listComments, {
    ...ctx, issue_number: issue.number, per_page: 100,
  });
  const start = comments.filter((c) => c.body && new RegExp(`<!--\\s*${MARK}:start issue=${issue.number}\\b`).test(c.body)).pop();
  if (start && start.created_at) {
    const t = Date.parse(start.created_at);
    if (!Number.isNaN(t)) return t;
  }
  const events = await github.paginate(github.rest.issues.listEvents, {
    ...ctx, issue_number: issue.number, per_page: 100,
  });
  const lab = events.filter((e) => e.event === 'labeled' && e.label && e.label.name === 'cursor-in-progress').pop();
  if (lab && lab.created_at) {
    const t = Date.parse(lab.created_at);
    if (!Number.isNaN(t)) return t;
  }
  return null;
}

async function hasLinkedCursorWork(github, ctx, issue) {
  const comments = await github.paginate(github.rest.issues.listComments, {
    ...ctx, issue_number: issue.number, per_page: 100,
  });
  if (comments.some((c) => c.body && /cursor-gate:pr-sync|<!--\s*cursor-report\s+issue=/.test(c.body))) return { ok: true, why: 'report' };
  const prs = await findCursorPrs(github, ctx, issue.number);
  const openOrReported = prs.filter((pr) => pr.state === 'open' || (pr.body && /<!--\s*cursor-report\s+issue=/.test(pr.body)));
  if (openOrReported.length) return { ok: true, why: 'pr', prs: openOrReported };
  return { ok: false, prs };
}

// 진행 중인데 PR/보고가 없이 시간 초과된 작업을 실패 처리하고 대기열을 연다. AI 를 호출하지 않는다.

async function listIssueComments(github, ctx, number) {
  return github.paginate(github.rest.issues.listComments, { ...ctx, issue_number: number, per_page: 100 });
}

async function ensureTriggerLabel(github, ctx, number, cfg, labels) {
  const live = labelNamesOf(await fetchIssue(github, ctx, number));
  if (!live.includes(cfg.trigger_label)) {
    await addLabels(github, ctx, number, [cfg.trigger_label]);
    if (labels && !labels.includes(cfg.trigger_label)) labels.push(cfg.trigger_label);
  }
}

function parseAgentId(comments) {
  const list = comments || [];
  for (let i = list.length - 1; i >= 0; i--) {
    const body = (list[i] && list[i].body) || '';
    const marked = body.match(/<!--\s*cursor-gate:webhook-ok\b[^>]*\bagent=([^\s>]+)/);
    if (marked && marked[1] && marked[1] !== '없음') return marked[1].trim();
    const linked = body.match(/cursor\.com\/agents\/(bc[-_][A-Za-z0-9-]+)/i);
    if (linked) return linked[1];
  }
  return null;
}

async function hasHumanApprovedMarker(github, ctx, number) {
  const comments = await listIssueComments(github, ctx, number);
  return comments.some((c) => c.body && new RegExp(`<!--\\s*${MARK}:human-approved issue=${number}\\b`).test(c.body));
}

function commentsHoldQueue(comments, number) {
  const bodies = (comments || []).map((c) => c.body || '');
  if (bodies.some((b) => new RegExp(`<!--\\s*${MARK}:queue-released issue=${number}\\b`).test(b))) return false;
  return bodies.some((b) => new RegExp(`<!--\\s*${MARK}:(timeout-unverified|timeout-hard-stop) issue=${number}\\b`).test(b));
}

async function listQueueHolds(github, ctx) {
  const items = await github.paginate(github.rest.issues.listForRepo, {
    ...ctx, state: 'open', labels: 'cursor-blocked', per_page: 100,
  });
  const holds = [];
  for (const it of items) {
    if (it.pull_request) continue;
    const comments = await listIssueComments(github, ctx, it.number);
    if (commentsHoldQueue(comments, it.number)) holds.push(it);
  }
  return holds;
}

async function releaseQueueHold(github, ctx, number, runId, runUrl, reason) {
  const footer = `\n\n<sub>게이트 실행: [${runId}](${runUrl}) · Issue #${number}</sub>`;
  await comment(github, ctx, number,
    `<!-- ${MARK}:queue-released issue=${number} run=${runId} -->\n**[대기열 재개]** ${reason}${footer}`);
}

const AGENT_TERMINAL = new Set(['FINISHED', 'ERROR', 'EXPIRED', 'STOPPED', 'CANCELLED', 'CANCELED', 'ARCHIVED', 'FAILED', 'COMPLETED']);
const AGENT_RUNNING = new Set(['CREATING', 'RUNNING', 'PENDING', 'QUEUED', 'STARTING', 'WAITING']);

function classifyAgentStatus(status) {
  const s = String(status || '').trim().toUpperCase();
  if (AGENT_TERMINAL.has(s)) return 'terminal';
  if (AGENT_RUNNING.has(s)) return 'running';
  return 'unknown';
}

// 상태 조회만 한다. 에이전트를 만들지 않으므로 코딩 크레딧을 쓰지 않는다.
async function queryAgentStatus({ apiKey, agentId, fetchImpl }) {
  if (!apiKey || !agentId) return { ok: false, reason: 'missing-key-or-id' };
  const fetchFn = fetchImpl || globalThis.fetch;
  const url = `https://api.cursor.com/v0/agents/${encodeURIComponent(agentId)}`;
  try {
    const res = await fetchFn(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
    });
    let data = {};
    try { data = await res.json(); } catch (_) { /* 본문 없음 */ }
    if (res.status < 200 || res.status >= 300) {
      return { ok: false, status: res.status, reason: `HTTP ${res.status}`, data };
    }
    const agentStatus = data && (data.status || (data.agent && data.agent.status));
    return { ok: true, status: res.status, agentStatus, kind: classifyAgentStatus(agentStatus), data };
  } catch (e) {
    return { ok: false, reason: `요청 오류: ${String(e.message || e).slice(0, 200)}` };
  }
}

async function releaseQueue({ github, ctx, cfg, issueNumber, runUrl, runId, core, webhook, clock }) {
  const issue = await fetchIssue(github, ctx, issueNumber);
  if (issue.pull_request) return 'ignored';
  const labels = labelNamesOf(issue);
  await removeLabel(github, ctx, issueNumber, cfg.start_label, labels);
  await removeLabel(github, ctx, issueNumber, 'cursor-testing', labels);
  await releaseQueueHold(github, ctx, issueNumber, runId, runUrl, '관리자가 대기열 재개를 확인했습니다. 이 Issue 는 자동으로 다시 실행하지 않습니다.');
  await dequeue({ github, ctx, cfg, runUrl, runId, core, webhook, clock, exclude: [issueNumber] });
  return 'released';
}

// 진행 중인데 PR/보고가 없이 시간 초과된 작업을 검사한다. AI 를 호출하지 않는다.
// 에이전트가 아직 실행 중이거나 종료를 확인하지 못하면 다음 작업을 시작하지 않는다.
async function sweepStuck({ github, ctx, cfg, runUrl, runId, core, webhook, clock, timeoutMinutes, hardTimeoutMinutes, cursorApiKey, fetchImpl }) {
  const minutes = Number(timeoutMinutes);
  const limitMin = Number.isFinite(minutes) && minutes >= 0 ? minutes : cfg.stuck_timeout_minutes;
  const limitMs = limitMin * 60 * 1000;
  const hardMinRaw = Number(hardTimeoutMinutes);
  const hardMin = Number.isFinite(hardMinRaw) && hardMinRaw > 0 ? hardMinRaw : cfg.stuck_hard_timeout_minutes;
  const hardMs = hardMin * 60 * 1000;
  const now = ((clock && clock.now) || defaultNow)();
  const apiKey = cursorApiKey || process.env.CURSOR_API_KEY || '';
  const active = await listActiveFresh(github, ctx, cfg, [], clock);
  if (!active.length) {
    if (core && core.info) core.info('stuck-check: no in-progress, exit');
    return { timedOut: [], blocked: [], stillRunning: [], skipped: 0 };
  }
  const timedOut = [];
  const blocked = [];
  const stillRunning = [];
  for (const issue of active) {
    const started = await issueStartedAt(github, ctx, issue);
    if (started == null) {
      if (core && core.info) core.info(`stuck-check #${issue.number}: no start time, skip`);
      continue;
    }
    const age = now - started;
    if (age < limitMs) continue;
    const linked = await hasLinkedCursorWork(github, ctx, issue);
    if (linked.ok) {
      if (core && core.info) core.info(`stuck-check #${issue.number}: has ${linked.why}, skip`);
      continue;
    }
    const comments = await listIssueComments(github, ctx, issue.number);
    const agentId = parseAgentId(comments);
    const labels = labelNamesOf(issue);
    const footer = `\n\n<sub>게이트 실행: [${runId}](${runUrl}) · Issue #${issue.number}</sub>`;
    const hardExceeded = age >= hardMs;

    let kind = 'unknown';
    let queried = null;
    if (apiKey && agentId) {
      queried = await queryAgentStatus({ apiKey, agentId, fetchImpl: fetchImpl || (clock && clock.fetch) });
      if (queried.ok) kind = queried.kind;
    }

    if (kind === 'running' && !hardExceeded) {
      stillRunning.push(issue.number);
      if (!comments.some((c) => c.body && new RegExp(`<!--\\s*${MARK}:timeout-still-running issue=${issue.number}\\b`).test(c.body))) {
        await comment(github, ctx, issue.number,
          `<!-- ${MARK}:timeout-still-running issue=${issue.number} run=${runId} agent=${agentId || ''} -->\n**[시간 초과 · 에이전트 실행 중]** ${limitMin}분이 지났지만 Cursor 에이전트(\`${agentId || '미확인'}\`) 상태가 \`${queried && queried.agentStatus || 'RUNNING'}\` 이라 다음 작업을 시작하지 않습니다. 다음 정기 검사에서 다시 확인합니다. PR 이 오면 그대로 동기화됩니다.${footer}`);
      }
      if (core && core.info) core.info(`stuck-check #${issue.number}: agent still ${queried && queried.agentStatus}`);
      continue;
    }

    if (kind === 'terminal') {
      await removeLabel(github, ctx, issue.number, cfg.start_label, labels);
      await removeLabel(github, ctx, issue.number, 'cursor-testing', labels);
      await addLabels(github, ctx, issue.number, ['cursor-failed']);
      await comment(github, ctx, issue.number,
        `<!-- ${MARK}:timeout issue=${issue.number} run=${runId} agent=${agentId || ''} -->\n**[시간 초과 · PR 미생성 · FAIL]** 진행 상태로 ${limitMin}분이 지났고 Cursor 에이전트(\`${agentId || '미확인'}\`) 상태는 \`${queried && queried.agentStatus}\` 입니다. 이 Issue 는 자동으로 다시 실행하지 않습니다.${footer}`);
      timedOut.push(issue.number);
      continue;
    }

    // 키 없음, 에이전트 ID 없음, 조회 실패, 알 수 없는 상태, 또는 실행 중인데 하드 제한 초과
    const marker = (kind === 'running' && hardExceeded) ? 'timeout-hard-stop' : 'timeout-unverified';
    const title = (kind === 'running' && hardExceeded)
      ? `**[장시간 실행 · 대기열 보류 · BLOCKED]** ${hardMin}분이 지나도 에이전트가 실행 중입니다. 다음 작업을 자동으로 시작하지 않습니다.`
      : `**[시간 초과 — 에이전트 종료 확인 불가 · BLOCKED]** ${limitMin}분이 지났지만 Cursor 에이전트가 실제로 종료되었는지 확인하지 못해 다음 작업을 시작하지 않습니다.`;
    const detail = !apiKey
      ? '저장소에 `CURSOR_API_KEY` 시크릿이 없어 상태를 조회하지 못했습니다.'
      : (!agentId ? '게이트 댓글에 에이전트 ID가 없습니다.' : (queried && queried.reason ? `상태 조회 실패: ${queried.reason}` : `상태: ${queried && queried.agentStatus || '미확인'}`));
    await removeLabel(github, ctx, issue.number, cfg.start_label, labels);
    await removeLabel(github, ctx, issue.number, 'cursor-testing', labels);
    await addLabels(github, ctx, issue.number, ['cursor-blocked']);
    await comment(github, ctx, issue.number,
      `<!-- ${MARK}:${marker} issue=${issue.number} run=${runId} agent=${agentId || ''} -->\n${title} ${detail} 늦은 PR 이 오면 그대로 동기화한 뒤 대기열을 재개합니다. 또는 Actions 에서 cursor-gate 를 Run workflow 하고 \`release_queue\` 에 \`${issue.number}\` 를 넣으세요. 이 Issue 는 자동으로 다시 실행하지 않습니다.${footer}`);
    blocked.push(issue.number);
  }
  if (timedOut.length) {
    await dequeue({ github, ctx, cfg, runUrl, runId, core, webhook, clock, exclude: [...timedOut, ...blocked] });
  }
  return { timedOut, blocked, stillRunning, skipped: active.length - timedOut.length - blocked.length - stillRunning.length };
}

async function syncPr({ github, ctx, cfg, pr, action, runUrl, runId, core, webhook, clock }) {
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
      await dequeue({ github, ctx, cfg, runUrl, runId, core, webhook, clock, exclude: [number] });
      return 'merged';
    }
    const wasActive = labels.some((l) => cfg.active_labels.includes(l) || labels.includes('cursor-review'));
    for (const l of [...cfg.active_labels, 'cursor-review']) {
      await removeLabel(github, ctx, number, l, labels);
    }
    await addLabels(github, ctx, number, ['cursor-failed']);
    await comment(github, ctx, number, `<!-- ${MARK}:pr-closed pr=${pr.number} -->\n**[PR 닫힘 · 미병합 · FAIL]** PR #${pr.number} 이 병합되지 않고 닫혔습니다. 이 Issue 는 자동으로 다시 실행하지 않습니다.${footer}`);
    if (wasActive) await dequeue({ github, ctx, cfg, runUrl, runId, core, webhook, clock, exclude: [number] });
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
  const comments = await listIssueComments(github, ctx, number);
  const held = commentsHoldQueue(comments, number);
  for (const l of [...cfg.active_labels, ...Object.values(STATUS_LABEL)]) {
    if (l !== target) await removeLabel(github, ctx, number, l, labels);
  }
  if (!labels.includes(target)) await addLabels(github, ctx, number, [target]);
  if (held) await releaseQueueHold(github, ctx, number, runId, runUrl, '늦은 PR/완료 보고가 도착해 대기열을 재개합니다.');
  core.info(`sync PR #${pr.number} → issue #${number}: ${status} (${res})`);
  // 시간 초과로 이미 진행 라벨이 떨어진 뒤 늦게 PR 이 온 경우에도 대기열을 진행한다.
  if (wasActive || held) await dequeue({ github, ctx, cfg, runUrl, runId, core, webhook, clock, exclude: [number] });
  return status;
}

async function main({ github, context, core, root, fetchImpl, sleep, now, humanApproved, approveIssue }) {
  const cfg = loadConfig(root);
  const clock = { sleep: sleep || defaultSleep, now: now || defaultNow };
  const webhook = {
    url: process.env.CURSOR_WEBHOOK_URL || '',
    token: process.env.CURSOR_WEBHOOK_TOKEN || '',
    fetch: fetchImpl || globalThis.fetch,
  };
  const ctx = { owner: context.repo.owner, repo: context.repo.repo };
  const runId = String(context.runId);
  const runUrl = `${context.serverUrl || 'https://github.com'}/${ctx.owner}/${ctx.repo}/actions/runs/${runId}`;
  const p = context.payload || {};
  const action = p.action;
  if (core && core.setOutput) {
    core.setOutput('needs_approval', 'false');
    core.setOutput('issue_number', '');
  }

  const approveNo = Number(approveIssue || (p.inputs && p.inputs.approve_issue) || process.env.APPROVE_ISSUE || 0);
  if (approveNo) {
    return startApproved({
      github, ctx, cfg, issueNumber: approveNo, runUrl, runId, core, webhook, clock,
    });
  }

  const releaseNo = Number((p.inputs && p.inputs.release_queue) || process.env.RELEASE_QUEUE || 0);
  if (releaseNo) {
    return releaseQueue({ github, ctx, cfg, issueNumber: releaseNo, runUrl, runId, core, webhook, clock });
  }

  const checkStuck = context.eventName === 'schedule'
    || process.env.CHECK_STUCK === 'true'
    || process.env.CHECK_STUCK === '1'
    || (p.inputs && (p.inputs.check_stuck === true || p.inputs.check_stuck === 'true'));
  if (context.eventName === 'schedule' || checkStuck) {
    const overrideRaw = process.env.STUCK_TIMEOUT_OVERRIDE || (p.inputs && p.inputs.stuck_timeout_minutes) || '';
    const override = overrideRaw === '' || overrideRaw == null ? undefined : Number(overrideRaw);
    const hardRaw = process.env.STUCK_HARD_TIMEOUT_OVERRIDE || (p.inputs && p.inputs.stuck_hard_timeout_minutes) || '';
    const hardOverride = hardRaw === '' || hardRaw == null ? undefined : Number(hardRaw);
    const result = await sweepStuck({
      github, ctx, cfg, runUrl, runId, core, webhook, clock,
      timeoutMinutes: override, hardTimeoutMinutes: hardOverride,
      cursorApiKey: process.env.CURSOR_API_KEY || '',
      fetchImpl,
    });
    // 종료가 확인된 실패만 대기열을 진행한다. 보류(확인 불가/실행 중)일 때는 다음 작업을 시작하지 않는다.
    if (!(result && result.timedOut && result.timedOut.length)) {
      await dequeue({ github, ctx, cfg, runUrl, runId, core, webhook, clock });
    }
    return result;
  }

  if (context.eventName === 'workflow_dispatch') {
    const prNum = Number((p.inputs && p.inputs.pr_number) || 0);
    if (prNum) {
      const { data: pr } = await github.rest.pulls.get({ ...ctx, pull_number: prNum });
      return syncPr({ github, ctx, cfg, pr, action: pr.state === 'closed' ? 'closed' : 'opened', runUrl, runId, core, webhook, clock });
    }
    return dequeue({ github, ctx, cfg, runUrl, runId, core, webhook, clock });
  }
  if (context.eventName === 'pull_request_target' || context.eventName === 'pull_request') {
    return syncPr({ github, ctx, cfg, pr: p.pull_request, action, runUrl, runId, core, webhook, clock });
  }
  if (context.eventName !== 'issues') return core.info(`skip event ${context.eventName}`);

  if (action === 'labeled' && p.label && p.label.name === cfg.trigger_label) {
    const r = await evaluate({
      github, ctx, cfg, issue: p.issue, actor: p.sender && p.sender.login,
      actorType: p.sender && p.sender.type, runUrl, runId, quietQueue: false, webhook, clock, core,
      humanApproved: !!humanApproved,
    });
    core.info(`evaluate #${p.issue.number}: ${r}`);
    core.setOutput('result', r);
    return r;
  }
  if ((action === 'unlabeled' && p.label && cfg.active_labels.includes(p.label.name)) || action === 'closed') {
    const finished = p.issue && p.issue.number;
    return dequeue({ github, ctx, cfg, runUrl, runId, core, webhook, clock, exclude: finished ? [finished] : [] });
  }
  core.info(`skip issues.${action}`);
}

module.exports = main;
module.exports._internal = {
  parseSections, isEmpty, riskOf, prerequisiteNumbers, evaluate, dequeue, notifyCursor,
  syncPr, reportFromPr, issueFromPr, loadConfig, normalizeConfig, approvalReasons,
  listActiveFresh, claimStart, sweepStuck, startApproved, hasApproval, findCursorPrs,
  hasLinkedCursorWork, issueStartedAt, parseAgentId, queryAgentStatus, classifyAgentStatus,
  commentsHoldQueue, listQueueHolds, releaseQueue, hasHumanApprovedMarker,
};
