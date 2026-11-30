# BLOCKERS

| ID | 내용 | 원인 | 필요한 조치 | 상태 |
|---|---|---|---|---|
| B-001 | 수첩 PDF 6개 확인 | 사용자가 재첨부(2026-11-29 01:08 KST), 6개 모두 텍스트 추출 가능 | 해결 — PHASE0_ANALYSIS §10. 작업 사본은 `/home/box/.secrets/jci-handbook`(700)에만 | RESOLVED |
| B-002 | Codex CLI 사용량 소진 | 2026-11-29 08:2x KST P1-09 착수 직후 "try again at Dec 3rd, 2026 1:48 PM" | JCI-6는 Codex를 기다리지 않고 Cursor 기본 Composer로 재개(D-19, t134u). Codex 자체 한도는 2026-12-03 13:48 KST. 한도 우회·유료 모델 전환 금지 | OPEN (Codex 한도는 유지, JCI-6는 Composer로 전환) |
| B-003 | SMS 휴대폰 인증·문자 발송 업체 미정 | 유료 외부 서비스, 사용자 승인 필요 | D-OPEN-5, D-8 결정 전까지 mock | OPEN |
| B-004 | EAS Android 무료 빌드 한도 | 2026-12-01 리셋 | JCI-4 루틴에서 처리 | OPEN |
| B-005 | 실기기 QA | S25는 PC 연결 시에만, iPhone 미준비 | 기기 연결 시 수행, 불가 시 BLOCKED 기록 | OPEN |
| B-006 | 거절된 로컬 가입 요청의 재요청 정책 | 사용자가 재가입 허용 확정(2026-11-29, t123u, D-14) | 해결 — 코드 변경은 TASK_QUEUE P1-09b(Codex 한도 해제 후). 그때까지 서버는 기존대로 `409 LOCAL_REQUEST_REJECTED` | RESOLVED (정책) / 코드 대기 |
| B-007 | Dev 관리자 성공 경로 스모크 | Dev SUPER_ADMIN 자격증명 없음, Dev DB 외부 접근 불가(`railway ssh` 종료) | 사용자가 Dev 전용 SUPER_ADMIN 테스트 계정 제공 또는 P1-10 HTTP 통합 테스트로 대체 | OPEN |
| B-008 | JCI-6 홈·회계 코드 구현 | 분석·설계·Figma와 `release/gathering-ha`(1a63143+#58 `48925ef`)는 준비됨. HA-03 이후 코딩은 박스 Cursor CLI 인증 필요(B-009) | 박스에서 `cursor-agent login` 또는 User API Key(`CURSOR_API_KEY`) 제공. 고급·프리미엄 모델로 전환하지 않음 | OPEN (인증 대기) |
| B-009 | 박스 Cursor CLI(`cursor-agent` 2026.11.22-e9042b2) 미인증 | `cursor-agent status` → unauthenticated. `CURSOR_API_KEY`/`CURSOR_AUTH_TOKEN` 없음 | 사용자가 박스에서 `agent login`(브라우저) 하거나 Cursor Dashboard의 User API Key를 `CURSOR_API_KEY`로 제공. 인증 전 HA-03 코딩 시작 금지, 고급 모델로 우회 금지(D-19) | OPEN |
| B-010 | JCI-7 문자 실발송·발신번호 승인 정책 | 문자 시스템이 아직 없고 업체 미정(기존 B-003, D-OPEN-5, P6-07) | 링크 공유를 먼저 구현. 어댑터만 설계하고 실발송은 승인 후. 대량 발송 테스트 금지 | OPEN (B-003에 종속) |
