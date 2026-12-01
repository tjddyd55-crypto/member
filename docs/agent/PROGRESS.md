# PROGRESS

증빙(PR·커밋·테스트)이 있는 완료 항목만 기록한다.

## 통합 프로젝트 이전 (모임 앱, 참고)
- 모임 앱·관리자 웹·JC 조직 데이터(16지구/312로컬) 운영 반영 완료 — `docs/gathering/*`, PR #1–#59 이력 참고.
- develop `8ad67a7` (PR #58 EAS Update), main `1a63143` (PR #59).

## PHASE 0
| 날짜(KST) | 항목 | 증빙 |
|---|---|---|
| 2026-11-29 | 저장소·CI·배포 구조 분석, Figma 6화면 확인, 모델 매핑, 상태 파일 작성 | 이 PR (`docs/agent-phase0`), `PHASE0_ANALYSIS.md` |

## PHASE 1
| 날짜(KST) | 항목 | 증빙 |
|---|---|---|
| 2026-11-29 | P1-01 DONE (PR #62, 6de04d2, CI PASS, Codex 자동리뷰 지적 0). 모임 로그인 기반 로컬 접근·관리 권한 검사와 보호 라우트 추가 | `apps/api/src/modules/local/`, `local-access.test.ts`, `TEST_RESULTS.md` |
| 2026-11-29 | P1-02 DONE (PR #63, da48ee1, CI PASS, Codex 자동리뷰 지적 0). 로컬 서비스 활성화 상태, 최고관리자 웹 토글, 조직 이력·감사로그, 로컬 접근 가드 연동 | 마이그레이션 `20261129031913_local_service_enabled`, `TEST_RESULTS.md` |
| 2026-11-29 | P1-03 및 P1-04 DONE (PR #64, CI PASS, Codex P2 1건 반영 후 병합; 수정 커밋은 재리뷰 없음). 내 로컬 상태 조회, 수동 가입 요청·취소·재요청, 중복 방지, 로컬 감사로그 | `apps/api/src/modules/local/`, `local-join.test.ts`, `TEST_RESULTS.md` |
| 2026-11-29 | P1-05 및 P1-06 REVIEW. 로컬 가입 대기 목록·승인·거절, YB/OB 수동 지정·변경·되돌리기, 이력 조회·감사로그 구현 | `apps/api/src/modules/local/admin-members.ts`, `local-approval.test.ts`, `TEST_RESULTS.md` |
| 2026-11-29 | P1-07 DONE (PR #67, 4835bb8, CI PASS, Codex 자동리뷰 지적 0). Dev 배포: PR #66 `60a497b` api/gathering-admin SUCCESS, dev DB 마이그레이션 `local_member_class` 적용 로그 확인. Dev 스모크는 비멤버 차단만 확인(관리자 성공 경로는 BLOCKED). P1-08은 WIP 브랜치만 있고 WAITING_QUOTA(07:42 KST). 관리자 본인 확인 후 프로필 연결·해제, 이름·회원번호 후보 검색, 처리 이력·감사로그 | `admin-profile-link.ts`, `local-profile-link.test.ts`, `TEST_RESULTS.md` |
| 2026-11-29 | P1-08 DONE (PR #69, `c12d4ae`, CI verify PASS 2회, Codex 자동리뷰 P2 1건 — 후보 50건 제한 → 이름 검색·더 보기로 반영). Dev 배포 api `f7e9317f`·gathering-admin `c12750bb` SUCCESS(08:13 KST), 마이그레이션 적용 로그 확인. P1-09 착수 직후 Codex 한도(12/3 13:48 KST). 본사 최고관리자의 최초 로컬 관리자 지정·해임을 추가형 마이그레이션으로 마무리. 분류·승인 여부는 지정 이력과 감사로그에 기록 | 로컬 마이그레이션 적용, lint·typecheck·관리자 웹 빌드·Prisma 검증 통과, 전체 테스트 502개 통과. `TEST_RESULTS.md` 참고 |

### P1-05 / P1-06 API 동작

- 재제출한 가입 요청은 같은 멤버십 행을 사용하며, 목록의 요청 일시는 대기 상태로 갱신된 시각이다. 승인 메모는 분류 지정 이력에 기록하며, 메모가 비어 있으면 `가입 승인`을 기록한다.
- 동일 분류 지정은 `409 LOCAL_CLASS_UNCHANGED`를 반환한다. 되돌리기는 최근 이력의 YB 또는 OB를 복원하는 새 행을 남긴다. 최초 분류 지정처럼 이전 분류가 없거나 최근 이력 자체가 되돌리기이면 `409 LOCAL_CLASS_NOT_REVERTIBLE`을 반환한다.

## JCI-6 홈·회계 개편 (별도 워크스트림)
| 날짜(KST) | 항목 | 증빙 |
|---|---|---|
| 2026-11-30 | HA-01 DONE: 기존 홈·회계 코드 분석(기초잔액은 인계 확정 때만 설정되고 사용자 입력 API 없음, 회비는 별도 1회 합산, 영수증은 거래와 미연결, 찬조 모델 없음), 중복 계산 위험 7개 판정, JCI-5 충돌 파일·병합 순서, 데이터 모델·API·권한·UI·테스트 설계 | `docs/gathering/19-home-accounting-plan.md`, docs PR `docs/home-accounting-plan` |
| 2026-11-30 | HA-02 DONE: Figma 확정본 2개 추가(원본 보존) — 회계 메인(기초잔액 카드 삭제, 총수입/총지출 + 전체 폭 현재 잔액, 찬조·협찬 필터, 4개 탭, 추가 버튼 2개), 내역 추가 찬조·협찬 입력 화면 | Figma `ZoATym2M1Kn3NwQjCFqj0n` node `5:2`, `5:74` (스크린샷 대조, 가상 이름) |
| 2026-11-30 | 한도 대기 중 준비: Codex 프롬프트 15개(P1-09b·P1-09 갱신·P1-10·HA-03~HA-14, 박스 `/workspace/jci-codex/prompts/`), 회계 합성 픽스처 계획(S1~S8, 속성 테스트), Figma 확정 화면 2차 4개(홈 `14:75`, 행사별 장부 상세 `14:145`, 지난 기록 `14:211`, 지난 연도 읽기 전용 `14:271`). P1-09 문서의 "하단 탭" 표현을 드로어 메뉴 추가로 정정 | Figma 스크린샷 대조, 코드 변경 없음 |
| 2026-11-30 | 우선순위 변경(D-16): 모임 기능 먼저 출시, 로컬·회원수첩은 이후. 출시 격리 방식 결정(D-18, `release/gathering-ha`), 운영 데이터 불변 규칙(D-17). HA 프롬프트를 새 기준 브랜치로 갱신하고 출시 단계(REL) 프롬프트 추가, P1 프롬프트 보류 표시. 마이그레이션 순서 역전 적용을 로컬 임시 스키마로 검증 후 삭제 | Prisma 6.19.3 `migrate deploy`: main 마이그레이션 + 가상 HA(12/04) 적용 뒤 로컬 4개(11/29) 추가 적용 성공, status up to date |
| 2026-11-30 20:56 KST | 사용자 t134u로 JCI-6 즉시 재개(12/3 Codex 한도 대기 취소). D-18을 OTA(#58) 포함으로 갱신, D-19 Composer 기본 모델 기록. `release/gathering-ha`를 main `1a63143`에서 생성하고 #58을 cherry-pick(`48925ef`, 5 files). HA-03 이후는 박스 `cursor-agent` 인증(B-009) 후 진행 | 이 문서 PR, 브랜치 `release/gathering-ha` |
| 2026-11-30 21:10 KST | HA-03 REVIEW: `presentYearTotals`·`ledgerLines` 추가(인계 이월·결손 이월 표시, `balanceWon`은 `summarizeFinance`와 동치, 찬조 비합산). 도메인 테스트 S1·S2·S3·S5·S7·속성 P 200케이스. B-009 RESOLVED(PR #75 develop 병합). `cursor-agent --model composer-2.5`(D-19) | `packages/gathering-domain/src/ledger.ts`, `ledger.test.ts`, `TEST_RESULTS.md` |
| 2026-11-30 21:16 KST | HA-04 REVIEW: Prisma 스키마·마이그레이션 `20261204090000_gathering_sponsorship_carry_over`(enum 2, 찬조 2테이블, 거래 5컬럼+부분 유니크, 영수증 transactionId). additive 테스트·전체 669 테스트 PASS. 거래 `deletedAt` 없음 → 부분 유니크는 `kind=CARRY_OVER`만 | `prisma/schema.prisma`, `gathering-migration-additive.test.ts`, `TEST_RESULTS.md` |
| 2026-11-30 21:23 KST | HA-05 REVIEW: 찬조·협찬 API(연도별 목록·생성, PATCH/DELETE, 증빙 uploads/complete/download, 회원별 이력), 감사 액션 5종, `buildGatheringSponsorshipKey`, 계약 스키마. S5 합계·인계 fingerprint 불변, S8 권한·마감·첨부·격리. lint·typecheck·npm test(672)·build·migrate status PASS | `sponsorships.ts`, `sponsorship-attachments.ts`, `gathering-sponsorships.test.ts`, `TEST_RESULTS.md` |
| 2026-11-30 21:31 KST | HA-06 REVIEW: `CARRY_OVER` 검증·부분 유니크 409, `GET .../ledger`·행사별 ledger·`GET /finance/archive`, 요약 `presentTotals`·`sponsorshipSummary`, `PATCH /receipts/:id` 거래 연결. `gathering-ledger-present.test.ts` S1~S8·P. lint·typecheck·npm test(682)·build PASS | `finance/ledger.ts`, `transactions.ts`, `gathering-ledger-present.test.ts`, `TEST_RESULTS.md` |
| 2026-11-30 21:36 KST | HA-07 REVIEW: `GET /home` 홈 요약(OPEN 연도·hasArchive·회장단·올해 회원·행사(취소 제외)·사진·`balanceWon`=회계 요약·next/recent·quickActions). `gathering-home-summary.test.ts` 4케이스. lint·typecheck·npm test(686)·build PASS | `home-summary.ts`, `routes/groups.ts`, `contracts`, `TEST_RESULTS.md` |
| 2026-11-30 21:46 KST | PR #77 Bugbot 반영(Composer): 행사 장부 `receiptCount` OR 중복 제거, 찬조 삭제 시 첨부 소프트삭제·다운로드 404·쿼터 제외, `recentEvent`에 회계연도 `endsAt` 상한. 회귀 테스트 3건 추가. push 없음 | `ledger.ts`, `sponsorships.ts`, `sponsorship-attachments.ts`, `home-summary.ts`, `TEST_RESULTS.md` |
| 2026-11-30 22:05 KST | PR #78 Bugbot 3건(Composer): 거래 수정 시 `kind` 불변·이월 PATCH 유지, 영수증-거래 행사 일치(`RECEIPT_EVENT_MISMATCH`), 링크 `assertGatheringWritable`. 커밋만, push 없음 | `transactions.ts`, `receipts.ts`, `gathering-ledger-present.test.ts`, `gathering-entitlement-paths.test.ts`, `TEST_RESULTS.md` |
| 2026-11-30 22:13 KST | PR #79 Bugbot 1건(Composer): `updateTransaction`에서 생략된 `carryOverSourceYear`를 DB 현재값으로 병합(S4 회귀). push 없음 | `transactions.ts`, `gathering-ledger-present.test.ts`, `TEST_RESULTS.md` |
| 2026-11-30 22:32 KST | HA-08 REVIEW: 모바일 회계 메인(Figma `5:2`). `FiscalYearTabs` 제거·`presentTotals` 요약·4탭·필터·통합 장부 행·지난 기록 라우트. UI 테스트·`ledger-view` 매핑. lint·typecheck·npm test(419)·build PASS. preview 캡처 NOT_RUN | `AccountingMainPane.tsx`, `ledger-view.ts`, `gathering-accounting-main-ui.test.ts`, `TEST_RESULTS.md` |
| 2026-11-30 22:43 KST | PR #80 Bugbot 4건(Composer): 장부 빈 목록 재요청 제거·요청 세대 무시·거래 탭 수정·삭제 복구·`receiptMime` 공유. push 없음 | `AccountingMainPane.tsx`, `receipt-mime.ts`, `gathering-accounting-main-ui.test.ts`, `TEST_RESULTS.md` |
| 2026-11-30 22:57 KST | PR #81 Bugbot 2건(Composer): 장부 summary 식별자 변경 시 깜빡임 제거·영수증 성공 후 Notice 초기화. UI 테스트 2건. push 없음 | `AccountingMainPane.tsx`, `gathering-accounting-main-ui.test.ts`, `TEST_RESULTS.md` |
| 2026-11-30 23:59 KST | PR #82 Bugbot: `summaryEpoch`로 요약 재로드 시 장부 목록 동기화·첫 마운트 이중 fetch 방지·`reloadLedger` 제거. UI 테스트 15개 | `AccountingMainPane.tsx`, `gathering-accounting-main-ui.test.ts`, `TEST_RESULTS.md` |
| 2026-12-01 00:40 KST | HA-09 REVIEW: 모바일 내역 추가(`finance/add`, `EntryFormScreen`). 수입·지출·찬조 세그먼트, 찬조 저장 후 증빙 업로드, 회계 메인 추가 버튼 라우팅. 수입·지출 저장 후 영수증 첨부는 회계 메인 영수증 탭 안내(범위 외). UI·폼 테스트 32 PASS, lint·typecheck·build PASS | `EntryFormScreen.tsx`, `sponsorship-form.ts`, `gathering-entry-form-ui.test.ts`, `TEST_RESULTS.md` |
| 2026-12-01 01:00 KST | HA-10 REVIEW: 행사별 장부 상세·회비 미납·영수증 거래 연결·회원 찬조 이력. API 클라이언트 3종·계약 타입 export. 서버·Prisma 무변경. UI·view 테스트 58 PASS | `EventLedgerDetailPane.tsx`, `event-ledger-view.ts`, `AccountingMainPane.tsx`, `gathering-event-ledger-*.test.ts`, `TEST_RESULTS.md` |
| 2026-12-01 00:58 KST | HA-10 검토: 영수증 연결 후보에 행사 거래 포함, `receipts/:id` PATCH/DELETE 무효화. PR #83은 t141u 이전이라 실행기 리뷰만 기록. Bugbot SKIPPED(t141u) |
| 2026-12-01 01:20 KST | HA-11 REVIEW: 모바일 홈 올해 중심(Figma `14:75`). `GET /home`·`home-view`·네이비 헤더·회장단·2×2 집계·다가오는/최근 행사·권한별 빠른 실행. 서버·스키마 무변경. UI·view 9 PASS, lint·typecheck·build PASS | `HomePane.tsx`, `home-view.ts`, `gathering-home-*.test.ts`, `TEST_RESULTS.md` |
| 2026-12-01 01:17 KST | HA-11 검토: 잔액 카드는 연도 있을 때만 "권한 없음", 연도 없으면 숨김. 0원과 null 구분. Bugbot SKIPPED(t141u/D-21) |
| 2026-12-01 01:29 KST | HA-11 CI: t48·invalidation 소스 테스트를 HomePane으로 갱신 |
| 2026-12-01 01:45 KST | HA-12 REVIEW: 지난 기록 목록(Figma `14:211`)·읽기 전용 장부(`14:271`, `GroupFinancePane` 재사용)·행사 장부 `?year=`. `archive-view`·UI·view 테스트 10 PASS. 서버·Prisma 무변경. lint·typecheck·build PASS | `archive.tsx`, `years/[year].tsx`, `AccountingMainPane.tsx`, `gathering-archive-*.test.ts`, `TEST_RESULTS.md` |
| 2026-12-01 01:53 KST | HA-12 검토: 읽기 전용은 마감 연도 쓰기 UI를 차단(영수증·회비·추가·편집). 지난 연도 행사 장부에 year 전달. Bugbot SKIPPED(t141u/D-21) |
| 2026-12-01 02:10 KST | HA-13 REVIEW: §4.9·S1~S8·P 커버리지 검사·공용 픽스처 모듈·HA-05/06/07 테스트 헬퍼 공유. 앱/스키마 동작 변경 없음. DB·preview·실기기는 NOT_RUN/BLOCKED | `fixtures/accounting.ts`, `gathering-accounting-fixtures-coverage.test.ts`, `TEST_RESULTS.md`, 브랜치 `test/home-accounting-suite` |
| 2026-12-01 02:14 KST | HA-13 검토: 픽스처 리팩터는 기대값 동일(단언 약화 없음). 로컬 전체 505 PASS(DB 포함). Bugbot SKIPPED(테스트만) |
