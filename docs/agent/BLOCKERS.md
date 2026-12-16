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
| B-008 | JCI-6 홈·회계 코드 구현 | HA-03~07 API가 PR #77로 `release/gathering-ha`에 병합됨(merge `1f845e3`, 2026-11-30 21:51 KST, verify PASS). 다음 단계는 HA-08 모바일 회계 UI | Composer(D-19)로 HA-08부터 순차 실행. Codex 한도 우회 금지 | OPEN (API 병합 완료, HA-08 다음) |
| B-009 | 박스 Cursor CLI(`cursor-agent` 2026.11.22-e9042b2) 미인증 | 2026-11-30 21:04 KST `cursor-agent status` → `Logged in as tjddyd55@gmail.com`. PR #75 develop squash-merge(`19396565e14b5036d2eb07312f0d1163abb9e328`, 21:05 KST) | — | RESOLVED |
| B-010 | JCI-7 문자 실발송·발신번호 승인 정책 | 문자 시스템이 아직 없고 업체 미정(기존 B-003, D-OPEN-5, P6-07) | 링크 공유를 먼저 구현. 어댑터만 설계하고 실발송은 승인 후. 대량 발송 테스트 금지 | OPEN (B-003에 종속) |
| B-011 | iOS 실기기·App Store 계정 검증 | iPhone 없음(2026-12-02) | iOS 제스처·웹뷰·실기기 QA는 NOT_RUN/BLOCKED로 기록하고 진행. 출시 전 iPhone 또는 대체 수단 필요 | OPEN |
| B-012 | 모임 회계연도 기준 표기 불일치(D-OPEN-8) | 지시문 12/24~12/23 vs 코드 1/1~12/31 | 사용자 확인 전 현행 유지 | OPEN |
