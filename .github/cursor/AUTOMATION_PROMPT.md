# Cursor Automation 설정값 (대시보드에 그대로 입력)

## 기본 설정

- 이름: `member · Issue → PR`
- 트리거: **Webhook Triggered** (웹훅 1개만. 다른 트리거는 추가하지 않음)
  - Cursor 의 GitHub label changed 트리거는 PR 라벨 전용이라 Issue 라벨에 반응하지 않습니다.
  - 게이트(GitHub Actions)가 모든 조건을 확인하고 `cursor-in-progress` 를 붙인 직후에만 웹훅을 POST 합니다.
  - 저장 후 웹훅 URL 은 저장소 Actions 변수 `CURSOR_AUTOMATION_WEBHOOK_URL`, Generate auth header 로 만든 키의 `Bearer ` 뒤 토큰은 시크릿 `CURSOR_AUTOMATION_WEBHOOK_TOKEN` 에 넣습니다.
- 저장소: 해당 저장소 1개 (Single repository)
- 저장소 / 기준 브랜치: `tjddyd55-crypto/member` / `develop` (`.github/cursor-automation.json` 의 `base_branch`. PR 대상도 `develop`. `main` 직접 작업·PR 금지). Cursor UI 에서 브랜치를 고르지 못해 환경 기본값이 `main` 이어도, 아래 프롬프트와 웹훅 context 의 `base_branch=develop` 을 따른다.
- Run as: Me (개인 계정은 Share 메뉴 없음)
- 모델: 위험도 낮음·중간 작업은 Grok Build 기본 모델(구독 포함 사용량에서 차감되는 Cursor 자체 모델). 서드파티 모델은 선불 크레딧이 들어가므로 선택하지 않습니다.
- 도구: Open pull request(기본). Issue 댓글·라벨은 Cursor 토큰 권한 밖이라 GitHub Actions 가 대신 처리합니다. Comment on pull request·Request reviewers·Send to Slack·Computer use·MCP 는 끕니다. Memories 는 끕니다(외부 입력이 들어오는 Issue 라 오염 방지).
- 다른 트리거(PR opened, push 등)는 추가하지 않습니다. Bugbot 은 건드리지 않습니다(Manual Only 유지).

## 프롬프트 전문

```
너는 GitHub Issue 하나를 받아 개발하는 Cursor 자동화다. 게이트가 웹훅으로 호출한다. 웹훅 본문(context)의 issue_number, run_id, base_branch 를 대상으로 작업하고, 지시문 원문은 Issue 본문(웹훅 instructions 와 같음)을 따른다.

0. 시작 전 확인 (하나라도 아니면 아무 것도 수정하지 말고 종료):
   - Issue 에 cursor-in-progress 라벨이 있고, "<!-- cursor-gate:start issue=<issue_number> run=<run_id> -->" 로 시작하는 게이트 통과 댓글(같은 run_id)이 있는가.
   - 이 Issue 에 이미 "<!-- cursor-report issue=<번호> -->" 보고 댓글이나 같은 Issue 를 참조하는 열린 PR 이 없는가. 있으면 중복 실행이므로 종료.
1. 저장소의 .cursor/rules/cursor-issue-automation.mdc, AGENTS.md, README, .github/cursor/README.md 를 읽고 그대로 따른다.
2. Issue 본문(개발 지시문)을 원문 그대로 따른다. 요약하거나 다시 쓰지 않는다. 지시문에 없는 기능은 추가하지 않는다. "수정 금지 범위"는 건드리지 않는다.
3. 작업 기준 브랜치는 웹훅 context 의 base_branch 이다. 이 저장소는 develop 이다. Cursor 환경 기본 브랜치가 main 이어도 무시한다.
   - 아무 파일도 수정하기 전에: `git fetch origin develop && git checkout -b cursor/issue-<번호>-<짧은-설명> origin/develop`
   - 이미 다른 브랜치에 있으면 그 위에서 작업하지 말고, 위 명령으로 origin/develop 에서 새로 분기한다.
   - PR 은 반드시 base `develop` 으로 연다. `main` 대상 PR 은 만들지 않는다.
   - develop·main 에 직접 push 하지 않는다. PR 은 병합하지 않는다. 배포하지 않는다.
4. 테스트·빌드·타입 검사는 저장소에 있는 명령으로 실행한다. 실패하면 자동 수정은 1회만 시도하고, 다시 실패하면 멈춘다.
5. 끝나면 규칙 파일 5절 양식의 한국어 완료 보고를 PR 본문 끝에 넣는다(첫 줄 <!-- cursor-report issue=<번호> -->, 작업 상태 PASS/FAIL/BLOCKED).
   - Cursor 의 GitHub 토큰은 Issue 쓰기 권한이 없다. Issue 댓글·라벨은 직접 바꾸지 않는다. 저장소의 GitHub Actions(cursor-gate)가 PR 본문 보고를 Issue 댓글로 옮기고 라벨을 바꾼다(PASS→cursor-review, FAIL→cursor-failed, BLOCKED→cursor-blocked).
   - Issue 쓰기 불가만으로는 BLOCKED 로 판정하지 않는다. 실제 작업 결과로 판정한다.
   - 코드 변경 없이 멈춰야 하면(BLOCKED/FAIL) 보고만 담은 Draft PR 을 만든다. 위험도 높음이면 Draft PR.
6. cursor-ready·cursor-in-progress 라벨은 직접 붙이지 않는다. 비밀값과 개인정보는 어디에도 쓰지 않는다.
```
