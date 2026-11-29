# BLOCKERS

| ID | 내용 | 원인 | 필요한 조치 | 상태 |
|---|---|---|---|---|
| B-001 | 수첩 PDF 6개 확인 | 사용자가 재첨부(2026-11-29 01:08 KST), 6개 모두 텍스트 추출 가능 | 해결 — PHASE0_ANALYSIS §10. 작업 사본은 `/home/box/.secrets/jci-handbook`(700)에만 | RESOLVED |
| B-002 | Codex CLI 사용량 소진 | 2026-11-29 00:39 KST `codex exec` → "You’ve hit your usage limit ... try again at 2:41 AM" | 02:41 KST 이후 재개. 그때까지 PHASE 1 코딩 대기 | OPEN (WAITING_QUOTA) — 2026-11-29 05:07 KST P1-08 도중 재차 한도("try again at 7:42 AM"). 07:55 KST 회복 확인, P1-08 완료. 08:2x KST P1-09 착수 직후 다시 한도("try again at Dec 3rd, 2026 1:48 PM") → **2026-12-03 13:48 KST 이후** 재개 |
| B-003 | SMS 휴대폰 인증·문자 발송 업체 미정 | 유료 외부 서비스, 사용자 승인 필요 | D-OPEN-5, D-8 결정 전까지 mock | OPEN |
| B-004 | EAS Android 무료 빌드 한도 | 2026-12-01 리셋 | JCI-4 루틴에서 처리 | OPEN |
| B-005 | 실기기 QA | S25는 PC 연결 시에만, iPhone 미준비 | 기기 연결 시 수행, 불가 시 BLOCKED 기록 | OPEN |
| B-006 | 거절된 로컬 가입 요청의 재요청 정책 | 사용자가 재가입 허용 확정(2026-11-29, t123u, D-14) | 해결 — 코드 변경은 TASK_QUEUE P1-09b(Codex 한도 해제 후). 그때까지 서버는 기존대로 `409 LOCAL_REQUEST_REJECTED` | RESOLVED (정책) / 코드 대기 |
| B-007 | Dev 관리자 성공 경로 스모크 | Dev SUPER_ADMIN 자격증명 없음, Dev DB 외부 접근 불가(`railway ssh` 종료) | 사용자가 Dev 전용 SUPER_ADMIN 테스트 계정 제공 또는 P1-10 HTTP 통합 테스트로 대체 | OPEN |
| B-008 | JCI-6 홈·회계 코드 구현 | Codex 한도(B-002와 동일, 2026-12-03 13:48 KST 이후) | 분석·설계·Figma는 완료. 코드는 JCI-5 P1-10 이후 HA-03부터 | OPEN (WAITING_QUOTA) |
