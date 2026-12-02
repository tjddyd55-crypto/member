# GitHub Issue → Cursor 자동 개발 (운영 안내)

GPT/사용자가 Issue 로 개발 지시문을 올리면, AI 없는 GitHub Actions 게이트가 실행 조건을 검사하고,
통과한 Issue 만 게이트가 Cursor Automation(Webhook Triggered) 웹훅을 호출하고, Cursor 클라우드 에이전트가 개발 → 테스트 → PR → Issue 보고까지 진행합니다.

Cursor 의 GitHub "label changed" 트리거는 PR 라벨 전용이라 Issue 라벨에는 반응하지 않습니다. 그래서 라벨 대신 게이트가 웹훅을 직접 호출합니다.

```mermaid
flowchart LR
  GPT[GPT / 사용자] -->|Issue 생성 + cursor-ready| GH[GitHub Issue]
  GH -->|issues.labeled| GATE[cursor-gate.yml<br/>GitHub Actions, AI 미사용]
  GATE -->|미충족| C1[사유 댓글<br/>cursor-blocked / approval-required / 대기열]
  GATE -->|통과: cursor-in-progress 추가 후 웹훅 POST| CA[Cursor Automation<br/>Webhook Triggered]
  GATE -->|웹훅 실패| F[cursor-failed + 사유 댓글]
  CA --> BR[cursor/issue-N 브랜치<br/>개발·테스트·빌드]
  BR --> PR[PR 생성 · 본문에 완료 보고 · 병합 안 함]
  PR -->|pull_request_target| SYNC[cursor-gate: PR 보고를 Issue 로 옮김]
  SYNC --> REP[Issue 결과 댓글 + 라벨<br/>cursor-review / cursor-failed / cursor-blocked]
  SYNC -->|대기열 다음 작업| GATE
  REP --> GPT
```

## 파일

| 파일 | 역할 |
| --- | --- |
| `.github/ISSUE_TEMPLATE/cursor-dev-task.yml` | 웹용 Issue 양식(16개 항목) |
| `.github/cursor/ISSUE_FORMAT.md` | GPT/API 가 쓰는 같은 형식의 마크다운 본문 |
| `.github/cursor-automation.json` | 게이트 설정: 일시정지, 허용 저장소/요청자/승인권자, 작업 기준 브랜치(`base_branch`), 동시 실행 한도 |
| `.github/scripts/cursor-gate.js` | 게이트 로직 (통과 시에만 웹훅 호출) |
| `.github/scripts/cursor-gate.test.js` | 단위 테스트: `node .github/scripts/cursor-gate.test.js` |
| `.github/workflows/cursor-gate.yml` | 게이트 워크플로 (`issues` 이벤트는 기본 브랜치에 있어야 실행됨) |
| `.cursor/rules/cursor-issue-automation.mdc` | Cursor 실행 순서, 금지 사항, 1회 자동 수정 한도, 한국어 완료 보고 양식 |
| `.github/cursor/AUTOMATION_PROMPT.md` | Cursor 대시보드에 넣을 트리거·프롬프트 |

## 라벨

`cursor-draft` 작성 중 · `cursor-ready` 실행 요청 · `cursor-in-progress` 진행(게이트 전용) · `cursor-testing` 테스트 · `cursor-review` PR 검토 대기 · `cursor-done` 병합 완료(사용자) · `cursor-blocked` 진행 불가 · `cursor-failed` 실패 · `approval-required` 사용자 승인 필요 · `risk-low|medium|high` 위험도 · `priority-high` 대기열 우선

## 게이트가 확인하는 조건

1. 허용 저장소(`allowed_repos`)
2. `cursor-ready` 를 붙인 계정이 `allowed_actors` 에 있는가 (봇 이벤트는 무시)
3. 16개 필수 항목이 모두 채워졌는가
4. 이미 진행 중/완료 라벨이 있는가 (중복 실행 방지)
5. 선행 Issue 완료·선행 PR 병합 여부 (`#번호`)
6. 저장소 안 진행 중 작업 수 < `max_concurrent`(기본 1). 넘으면 대기열에 두고, 앞 작업의 `cursor-in-progress`/`cursor-testing` 이 빠지거나 Issue 가 닫히거나 시간 초과로 실패하면 `priority-high` → 오래된 순으로 다음 작업을 자동 검사. 끝난 Issue 는 목록에서 다시 읽고 명시적으로 제외한다.
7. 위험도 높음 / 사용자 승인 필요 = 예 / 운영 배포 요청 / `approval-required` 라벨이면 **GitHub Environment `cursor-approval` 검토**가 필요하다. Issue 댓글 `/cursor-approve` 만으로는 실행되지 않는다. ChatGPT/GPT 는 승인하지 않는다.

저위험 작업이 통과하면 `cursor-ready` 를 떼고 실행 ID(`gate-<run>-issue-<번호>`) 댓글을 남긴 뒤 `cursor-in-progress` 와 위험도 라벨을 붙이고, 그 직후 Cursor Automation 웹훅을 POST 합니다.
웹훅은 이 경우(모든 조건 통과, 고위험은 환경 검토 후)에만 호출됩니다. 대기열에서 다음 작업이 시작될 때도 같은 방식으로 1회 호출됩니다.
고위험이 환경 검토만 기다리는 동안에는 아직 에이전트가 없으므로, 저위험 1건은 시작할 수 있습니다. 승인한 뒤에는 진행 중 작업 수를 다시 확인하고, 이미 실행 중이면 웹훅을 호출하지 않고 대기합니다. 실행 중인 고위험이 있으면 저위험은 시작하지 않으며, 승인된 고위험 두 건이 동시에 웹훅을 부르지 않습니다.

- 웹훅 본문(JSON): `context`(에이전트에게 전달되는 문자열: 저장소·Issue·run_id·위험도 + 지시문 원문), `repo`, `issue_number`, `issue_url`, `issue_title`, `run_id`, `execution_id`, `gate_run_url`, `risk`, `instructions`(지시문 원문)
- 헤더: `Authorization: Bearer <시크릿>`, `Idempotency-Key: <execution_id>`
- 응답 2xx: "Cursor 호출 완료" 댓글(에이전트 ID 포함). 실패(2xx 아님·미설정·네트워크 오류): `cursor-in-progress` 제거, `cursor-failed` 추가, 사유 댓글, 대기열 다음 작업 검사. 실패한 Issue 는 자동 재실행하지 않습니다. 토큰은 댓글·로그에 쓰지 않습니다.

## 고위험 승인 (GPT가 대신할 수 없는 경로)

ChatGPT GitHub 커넥터는 사용자 계정(`tjddyd55-crypto`)으로 Issue 댓글을 남길 수 있습니다. 그래서 `/cursor-approve` 댓글은 사용자 승인으로 보지 않습니다.

필요한 절차:

1. 게이트가 `approval-required` 라벨과 안내 댓글을 남기고, 같은 워크플로에 `cursor-approval` 환경 검토 대기 작업이 생깁니다.
2. 저장소 소유자(`tjddyd55-crypto`)가 GitHub 웹 또는 모바일의 **Actions → 해당 cursor-gate 실행 → Review deployments** 에서 `cursor-approval` 을 승인합니다. 관리자 우회는 꺼 두었습니다.
3. 대기 작업이 사라졌으면 **Actions → cursor-gate → Run workflow** 에서 `approve_issue` 에 Issue 번호를 넣고 실행한 뒤, 같은 환경 검토를 승인합니다.

GPT는 승인 댓글을 달거나, 배포 검토를 API 로 승인하거나, 승인 워크플로를 실행하지 마세요.

남은 위험: 커넥터가 사용자 토큰으로 GitHub 배포 검토 API(`pending_deployments`)를 호출할 수 있다면, 이론상 환경 승인도 자동화할 수 있습니다. 그때는 GitHub에서 해당 앱의 권한을 줄이거나 해당 호출을 쓰지 않으면 됩니다.

## 멈춘 대기열 (시간 초과·PR 미생성)

- 매시 20분 UTC(한국 시간 매시 20분, UTC+9)에 스케줄 워크플로가 진행 중 작업을 검사합니다. AI 를 호출하지 않습니다. 진행 중 작업이 없으면 짧게 종료합니다.
- 게이트는 웹훅 200 응답의 `backgroundComposerId` 를 `<!-- cursor-gate:webhook-ok ... agent=... -->` 댓글에 기록합니다.
- `cursor-automation.json` 의 `stuck_timeout_minutes`(기본 90분) 동안 진행 중인데 PR/보고가 없으면, **에이전트가 끝났는지 확인하기 전에는 다음 작업을 시작하지 않습니다.**
- 저장소 시크릿 `CURSOR_API_KEY` 가 있으면 `GET https://api.cursor.com/v0/agents/{id}` 로 상태만 조회합니다. 이 GET 은 에이전트를 만들지 않으며 코딩 크레딧을 쓰지 않습니다.
  - `CREATING`/`RUNNING` 등 실행 중: `cursor-in-progress` 를 유지하고 한 번만 댓글을 남긴 뒤, 다음 정기 검사에서 다시 봅니다.
  - `FINISHED`/`ERROR`/`EXPIRED`/`STOPPED` 등 종료 + PR 없음: `cursor-failed` 후 대기열을 진행합니다.
  - `stuck_hard_timeout_minutes`(기본 360분)가 지나도 실행 중이면 `cursor-blocked` 로 바꾸고 대기열은 재개하지 않습니다.
- 키가 없거나 상태를 확인하지 못하면 `cursor-blocked`(시간 초과 — 에이전트 종료 확인 불가)로 바꾸고 **다음 작업을 자동 시작하지 않습니다.** 대기열은 늦은 PR 동기화, 또는 Actions → cursor-gate → Run workflow 의 `release_queue`(Issue 번호)로 재개합니다.
- PR 이 이미 있으면 시간 초과로 실패 처리하지 않습니다. 시간 초과 뒤에 늦은 PR/보고가 오면 그대로 동기화한 뒤 대기열을 재개합니다.
- 웹훅 호출 실패(2xx 아님), PR 을 병합하지 않고 닫은 경우(에이전트 호출 전/확인된 실패)는 `cursor-failed` 후 대기열을 진행합니다.
- 수동 검사: Actions → cursor-gate → Run workflow → `check_stuck`.

## PR → Issue 동기화

Cursor GitHub 앱 토큰은 Issue 쓰기 권한이 없어(HTTP 403) Issue 댓글·라벨을 못 바꿉니다. 그래서 Cursor 는 완료 보고를 PR 본문에 넣고,
`cursor-gate.yml` 이 `pull_request_target`(base 브랜치 코드만 실행, PR 코드 체크아웃 안 함)으로 다음을 합니다.

- 작성자가 `pr_authors`(기본 `cursor[bot]`)이고 브랜치가 `cursor/` 로 시작하며, 본문에 `<!-- cursor-report issue=N -->` 가 있거나 브랜치가 `cursor/issue-N` 인 PR 만 처리(사용자가 직접 돌린 기존 Cursor PR 은 무시)
- `<!-- cursor-report issue=N -->` 보고를 Issue 댓글로 옮김(PR 본문이 바뀌면 같은 댓글을 갱신)
- 작업 상태에 따라 라벨 전환(PASS→`cursor-review`, FAIL→`cursor-failed`, BLOCKED→`cursor-blocked`), 진행 라벨 제거 후 대기열 다음 작업 시작
- PR 병합 시 `cursor-done`
- 미병합으로 닫히면 `cursor-failed` 로 바꾸고 대기열 다음 작업을 검사합니다. 자동 재실행하지 않습니다.
- 수동 재동기화: Actions → cursor-gate → Run workflow → `pr_number`

## 필요한 설정 (저장소별)

- Actions 변수 `CURSOR_AUTOMATION_WEBHOOK_URL`: Automation 의 웹훅 URL
- Actions 시크릿 `CURSOR_AUTOMATION_WEBHOOK_TOKEN`: Automation 에서 Generate auth header 로 만든 키에서 `Bearer ` 뒤의 토큰만
- GitHub Environment `cursor-approval`: 필수 검토자 저장소 소유자, 관리자 우회 꺼짐. 고위험 작업 시작 전에 Review deployments 승인이 필요합니다.
게이트가 GITHUB_TOKEN 으로 바꾼 라벨·댓글은 GitHub 정책상 워크플로를 다시 실행하지 않으므로 자기 이벤트로 반복되지 않습니다.

## 일시정지와 복구

- 전체 즉시 정지: Cursor 대시보드(cursor.com/automations)에서 해당 Automation 을 Off. 이때 게이트의 웹훅 호출이 실패하면 해당 Issue 는 `cursor-failed` 가 됩니다.
- Cursor 호출만 끊기: 변수 `CURSOR_AUTOMATION_WEBHOOK_URL` 삭제(게이트 통과 건은 `cursor-failed` 처리).
- 게이트 정지: `.github/cursor-automation.json` 의 `enabled` 를 `false` 로 바꾸는 PR 병합, 또는 GitHub → Actions → cursor-gate → Disable workflow.
- 재개: 위를 되돌리고, 대기 중이던 Issue 는 Actions 에서 cursor-gate 를 `Run workflow`(workflow_dispatch) 하면 대기열을 다시 검사합니다.
- 완전 제거: 위 파일들을 삭제하는 PR. 라벨은 남겨도 동작에 영향이 없습니다.

## 다른 저장소에 추가하는 방법

1. 이 저장소의 위 파일들을 복사합니다.
2. `.github/cursor-automation.json` 의 `allowed_repos` 와 `base_branch`(작업·PR 기준 브랜치)를 그 저장소 정책에 맞게 바꿉니다.
3. `.cursor/rules/cursor-issue-automation.mdc` 의 기준 브랜치를 그 저장소 정책(예: develop)에 맞춥니다.
4. 라벨 13개를 만듭니다.
5. 기본 브랜치에 들어가야 게이트가 동작하므로, 저장소 정책에 맞는 승격 절차(develop 검증 → main 반영)를 따릅니다.
6. 공개 저장소에서 Environment `cursor-approval` 을 만들고, 필수 검토자를 승인권자로 두며 관리자 우회는 끕니다.
7. Cursor 대시보드에서 `AUTOMATION_PROMPT.md` 대로 Webhook Triggered Automation 을 만들고, 웹훅 URL 은 변수로, 토큰은 시크릿으로 등록합니다.
