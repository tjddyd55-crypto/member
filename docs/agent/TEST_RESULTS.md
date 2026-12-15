# TEST RESULTS

형식: 날짜(KST) · 대상 · 명령/방법 · 결과(PASS/FAIL/NOT_RUN) · 증빙.
실기기 QA는 실제 기기에서 확인한 경우만 PASS. 에뮬레이터·정적 검사는 별도 표기.

## STEP14 / INV-F 시나리오 (2026-12-16 KST)
- 자동: `gathering-invitation-invf.test.ts` 시나리오 1·3·4·5·6·7·8·9·10·11 PASS(전체 `npm test` 포함). 기존 launch·웹훅 서명·모바일 결제 차단 테스트 PASS.
- GI 쪽: 시나리오 2·12는 GI 로컬 partner 테스트로 확인(GI CI는 main에서만 실행).
- 실기기: 시나리오 13 및 화면 QA DEFERRED_TO_FINAL_QA. 실발송·실결제 없음.

## STEP12 / PHASE 5 (2026-12-07 KST)
| 날짜(KST) | PR | 방법 | 결과 | 비고 |
|---|---|---|---|---|
| 2026-12-07 | #157 P5-01 | verify-wt(lint·typecheck·test: api 105 files/901 tests) + Actions | PASS (head `3ad87d3`, run 47845038111) | Codex P2 2건 수정 후 해당 테스트만 재실행. 병합 `99f1027`. Dev 배포 SUCCESS, 마이그레이션 `20261210000000_local_permission_grant` 적용 로그 확인, `/health` 200 |
| 2026-12-07 | #158 P5-02 | verify-wt(api 106 files/910 tests) + Actions | PASS (head `af93997`, run 47848094341) | Codex P1(타인 plan preview 403)·P2(복수 배정 memberNames) 반영. 병합 `559ac05`. Dev `api` 배포 `88c1e315` SUCCESS, 마이그레이션 `20261211000000_local_successor_plan` 적용 로그 확인, `/health` 200(2026-12-08 00:03 KST) |
| 2026-12-08 | #159 P5-03 | verify-wt(api 107 files/919 tests) + Actions | PASS (head `0d67338`, run 47852640966) | Codex P2 2건(그랜트 재사용, 읽기 가드 연도·조직) 반영. 병합 `6eea7e5`. Dev `api` 배포 `e6da055c` SUCCESS, 마이그레이션 `20261212000000_local_secretary_roster` 적용 로그 확인, `/health` 200(2026-12-08 00:25 KST) |
| 2026-12-08 | #160 P5-04 | verify-wt(api 108 files/936 tests) + Actions | PASS (head `601cb93`, run 146762342099) | Codex P1(2차 인계 backfill 금지)·P2 2건 반영. 병합 `189f0e1`. Dev `api` 배포 `682b0142` SUCCESS, 마이그레이션 `20261213000000_local_handover_apply` 적용 로그 확인, `/health` 200(2026-12-08 00:47 KST) |
| 2026-12-08 | #161 P5-05 | 관련 테스트 + Actions | PASS (head `7d50090`, run 47861205867) | 본사 관리자 fixture 정리 누수 수정. 병합 `4f534ce`. Dev `api` 배포 `cfa96728` SUCCESS, 마이그레이션 `20261214000000_local_emergency_handover` 적용 로그 확인, `/health` 200(2026-12-08 01:06 KST) |
| 2026-12-08 | #162 P5-06 허브·지정 | verify-wt + Actions | PASS (head `d29ae66`, run 47865559278) | 코덱스 P2(프로필 미연결·검색 선택) 수정 후 병합 `1915573`. Dev `api` `d22e5d28`·admin `2c9d43f3` SUCCESS, 신규 마이그레이션 없음, `/health` 200(2026-12-08 01:30 KST) |
| 2026-12-08 | #163 P5-06 권한 부여 | verify-wt + Actions | PASS (head `81ac395`, run 47869099778) | 코덱스 P2(동명이인·페이지 세대) 수정 후 병합 `a918c29`. Dev `api` `450dd1bc`·admin `5bb721db` SUCCESS, 신규 마이그레이션 없음, `/health` 200(2026-12-08 01:47 KST) |
| 2026-12-08 | #164 P5-06 사무국장·명부 | verify-wt + Actions | PASS (head `58b7bf0`, run 47874179743) | 코덱스 P2(복수 사무국장·필터 새로고침) 및 secretaryRow 스타일 수정 후 병합 `3aeba78`. Dev `api` `9bd86a71`·admin `699c3211` SUCCESS, 신규 마이그레이션 없음, `/health` 200(2026-12-08 02:11 KST) |
| 2026-12-08 | #165 P5-06 인계 적용 | verify-wt + Actions | PASS (head `ce4f5c3`, run 47877587457) | 코덱스 P2(적용 후 역할·일괄 적용 첫 도래 현역) 수정 후 병합 `1448516`. Dev `api` `c4bf6ff4`·admin `ca0763ee` SUCCESS, 신규 마이그레이션 없음, `/health` 200(2026-12-08 02:26 KST) |
## STEP13 / PHASE 6 (2026-12-08 KST)
| 날짜(KST) | PR | 방법 | 결과 | 비고 |
|---|---|---|---|---|
| 2026-12-08 | #166 P6-01 | verify-wt + Actions | PASS (head `b7cc406`, run 47881812025) | Codex P2 2건·tsc TS7022 수정 후 병합 `b1d83e1`. Dev `api` `6787d787`·admin `11de48ad` SUCCESS, 마이그레이션 `20261215000000_local_bylaw_structure` 적용, `/health` 200(2026-12-08 02:51 KST) |
| 2026-12-15 | #167 P6-02 PDF 추출 | verify-wt + Actions | PASS (head `a0a0490`, run 49503499410) | Codex P2 2건 수정 후 병합 `d842ff3`. Dev `api` `920c79ca`·admin `78515072` SUCCESS, 마이그레이션 `20261216000000_local_bylaw_extract` 적용, `/health` 200(18:12 KST). 이전 기록: 마이그레이션 `20261216000000_local_bylaw_extract`, 가상 PDF만, 2016 본문 미수록 |
| 2026-12-15 | P6-07 로컬 문자 | verify-wt + Actions | verify-wt PASS(lint·typecheck·test 281+1013) | Bugbot SKIPPED(t154u). 모바일 시각 QA·S25 DEFERRED_TO_FINAL_QA |


Bugbot: STEP12 전체 NOT_RUN(사용자 지시). NOT_RUN: dev 인증 API 호출, 모바일 시각 QA, Figma 픽셀 대조, S25 실기기, 운영/production·OTA.

## STEP11 / PHASE 4 (2026-12-07 KST)
| 날짜(KST) | PR | 방법 | 결과 | 비고 |
|---|---|---|---|---|
| 2026-12-07 | #149 P4-02 | worktree `jci-wt-p402` verify-wt(lint·typecheck·test, api 98 files/831 tests) + Actions `verify` | PASS (head `d9ac823`, run 47814778370) | 이전 SHA CI 실패 원인은 P4-01 테스트의 `/010/` 정규식이 cuid와 우연히 일치하던 flaky. 병합 `14f0d2a` |
| 2026-12-07 | #150 P4-03 | verify-wt(api 99 files/842 tests) + Actions | PASS (head `5e03956`, run 47817092506) | Codex P2 2건(lock 후 재조회, 개명 직전회장) 수정·회귀 테스트 추가. 병합 `6d0ab10` |
| 2026-12-07 | #151 P4-04 | verify-wt(api 100 files/854 tests) + Actions | PASS (head `b69c3c8`, run 47820982785) | Codex P2 2건(이력 필터 교체 전 회원 매칭, 스캔 상한 cursor) 수정·회귀 테스트 추가. 병합 `7d053c8` |
| 2026-12-07 | #152 P4-05 | verify-wt(api 101 files/867 tests, `local-presidents.test.ts`·`local-presidents-ui.test.ts`·`local-position-assignments.test.ts` 포함) + Actions | PASS (head `17513f9`, run 47824753839) | Codex P2(모바일 `sortByTerm` 대수·연도 혼합 비교) 수정·회귀 테스트 추가, 회장 교체 시 대수 초기화 수정. 병합 `1363de6`. Dev `api` 배포 `cf1f51ee` SUCCESS, 마이그레이션 `20261209000000_position_assignment_term_number` 적용 로그 확인, `/health` 200 |
| 2026-12-07 | #154 P4-06 | verify-wt + Actions `verify` | PASS (head `66bf676`, run 47830803607) | 병합 `3a3a2a2`. 마이그레이션 없음, Dev 배포 SUCCESS, `/health` 200 |
| 2026-12-07 | #155 P4-07 | verify-wt(lint PASS·typecheck PASS·test: 패키지 19 files/281 tests, api 104 files/894 tests, `local-admin-positions-ui.test.ts` 포함) + Actions `verify` | PASS (head `aeb762d`, run 47837306365) | Codex P2 3건(연도 변경 시 폼 초기화, 회원 교체 시 대수 미승계, 마스터 기준 회장 판별) 수정·회귀 테스트 추가. 병합 `6a59d50`. 마이그레이션 없음. Dev 두 서비스(api·gathering-admin) 배포 SUCCESS(`9b41f067`·`af593777`), `/health` 200(2026-12-07 23:10 KST), 운영 미적용 |

Bugbot: #149~#152·#154·#155 `SKIPPED(수동 정책, 사용자 승인 없이 실행하지 않음 — P4-05 는 nullable 컬럼 1개 추가형, 해당 승인 없음)`. #154·#155 는 저위험 UI·읽기 전용/모바일 변경으로 SKIPPED. dev 인증 호출(직책·역대회장·명부)·S25 실기기·Figma 픽셀 대조·모바일 시각 확인은 모두 NOT_RUN.

## Bugbot 기록 규칙 (D-21)

모든 PR은 아래 표에 Bugbot 결과를 한 줄로 남긴다. 값은 다음 중 하나다.

- `RUN(once)` — 코드가 안정된 뒤 Bugbot을 1회 실행함(검토 커밋 SHA)
- `SKIPPED(사유)` — 정책상 생략. 예: 단순 UI·문구·스타일만
- `NOT_RUN` — 실행이 필요했거나 대기됐으나 최종 커밋에서 완료되지 않음(사유)

GitHub Actions `ci`(테스트·타입 검사·린트·빌드)는 기존대로 유지한다. Bugbot 생략이 CI 생략을 뜻하지 않는다.

### 소급 기록

| 날짜(KST) | PR | 최종 커밋 | Bugbot | 비고 |
|---|---|---|---|---|
| 2026-12-01 00:25 | [#82](https://github.com/tjddyd55-crypto/member/pull/82) | `c23e2ac` | NOT_RUN | 이전 커밋 `e5d0a94`에는 자동 Bugbot이 달렸으나, 최종 커밋 `c23e2ac`은 대기(queued) 후 CI(`verify` PASS, run 46445237755)만 확인하고 병합됨. 해당 SHA에는 Cursor Bugbot 체크가 없음 |
| 2026-12-01 00:43 | [#83](https://github.com/tjddyd55-crypto/member/pull/83) | `b7f4877` | RUN(once) | 단순 UI·문구·스타일 PR이 아님. 찬조 폼 검증(`sponsorship-form.ts`), 클라이언트 회계 쓰기·첨부 업로드, finance 무효화가 포함되어 정책상 1회 검사가 필요하다. 서버 런타임·스키마는 변경 없음. Bugbot이 병합 커밋 `b7f4877`을 1회 검토함(체크 `Cursor Bugbot` conclusion `neutral`, 이슈 5건, Autofix OFF). 이 실행은 High effort였음. 이후 기본은 Low/Default |
| 2026-12-01 22:15 | Issue #106 Draft PR | `cursor/issue-106-session-recovery` | NOT_RUN | 인증 변경이라 D-21상 코드 안정 후 1회가 필요하다. 이번 에이전트는 `bugbot run`을 게시하지 않았다(봇이 달면 Bugbot이 무시함, 수동 정책 유지, Autofix 없음). 사용자가 최종 커밋에서 1회 실행 |

## 기준선 (PHASE 0)
| 날짜 | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-28 | develop `8ad67a7` 전체 CI | GitHub Actions `ci` | PASS | run 46123667219 |
| 2026-11-28 | main `1a63143` 전체 CI | GitHub Actions `ci` | PASS | run 46126711548 |
| 2026-11-29 | PR #60 docs/agent (`5411433`) | GitHub Actions `ci` | PASS | run 46161326258 (1m53s). Codex 자동 리뷰는 사용량 한도로 실행 실패(문서 전용이라 CI 기준 병합) |

## PHASE 1 이후
| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-29 | Prisma Client 생성 | `npx prisma generate --schema prisma/schema.prisma` | PASS | 종료 코드 0 |
| 2026-11-29 | 워크스페이스 빌드 | `npm run build` | PASS | 종료 코드 0 |
| 2026-11-29 | API 타입 검사 | `npm run typecheck -w @member/api` | PASS | 종료 코드 0 |
| 2026-11-29 | P1-01 로컬 접근 | `npm test -w @member/api -- src/tests/local-access.test.ts` | PASS | 로컬 Postgres, 12개 통과 |
| 2026-11-29 | 전체 테스트 최초 실행 | `npm test` | FAIL | 모임 도메인 73개 통과. API 388개 통과, 회원수첩 가상 시드 누락으로 5개 파일에서 13개 실패 |
| 2026-11-29 | 격리된 로컬 테스트 스키마 준비 | `npx prisma migrate deploy --schema prisma/schema.prisma`, `npm run db:seed` | PASS | 기존 마이그레이션과 가상 시드 적용. 테스트 후 임시 스키마 정리 |
| 2026-11-29 | 전체 테스트 재실행 | `npm test` | PASS | 모임 도메인 73개, API 401개 통과. 로컬 접근 12개 및 회원수첩 회귀 4개 포함 |
| 2026-11-29 | 원격 CI | PR에서 확인 | NOT_RUN | |
| 2026-11-29 | 실기기 QA(로컬 기능) | — | NOT_RUN | UI 없음(API만) |

## P1-02 로컬 서비스 활성화

| 날짜 | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-29 | 로컬 스키마 변경 | `npx prisma migrate dev --create-only --name local_service_enabled`, `npx prisma migrate deploy` | PASS | Postgres 55432. 생성 SQL에서 기존 외래 키 차이를 걷어내고 `Local`의 두 컬럼 추가만 적용 |
| 2026-11-29 | 마이그레이션 이전 로컬 행 | 적용 전에 가상 로컬을 만든 뒤 동일 행 조회 | PASS | `isActive=true`, `serviceEnabled=false`, `serviceEnabledAt=NULL`. 가상 로컬과 지구만 정리 |
| 2026-11-29 | Prisma Client 생성 | `npx prisma generate --schema prisma/schema.prisma` | PASS | 종료 코드 0 |
| 2026-11-29 | 워크스페이스 빌드 | `npm run build` | PASS | 종료 코드 0 |
| 2026-11-29 | API 타입 검사 | `npm run typecheck -w @member/api` | PASS | 종료 코드 0 |
| 2026-11-29 | 관리자 웹 타입 검사 | `npm run typecheck -w @member/gathering-admin` | PASS | 종료 코드 0 |
| 2026-11-29 | 전체 테스트 최초 실행 | `npm test` | FAIL | 모임 도메인 73개 및 API 402개 통과. 신규 감사로그 테스트의 필드명 단언 1건 실패 |
| 2026-11-29 | 전체 테스트 재실행 | `npm test` | PASS | 모임 도메인 73개, API 403개 통과. JC 조직 11개, 로컬 접근 13개, 회원수첩 회귀 4개 포함 |
| 2026-11-29 | 관리자 웹 브라우저 조작 | — | NOT_RUN | |
| 2026-11-29 | 원격 CI | — | NOT_RUN | |

## 실기기 QA
| 기기 | 빌드 | 결과 |
|---|---|---|
| Galaxy S25 | 모임 앱 vc15 (2026-11-25) | 모임 기능 기존 QA만. 로컬 기능 NOT_RUN |
| iPhone | — | BLOCKED (B-005) |

## PHASE 1 — P1-03 / P1-04
| 날짜 | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-29 | 신규 로컬 테스트 최초 실행 | `npm run test -w @member/api -- src/tests/local-join.test.ts` | FAIL | 단언 10개 통과. 종료 시 가상 계정의 복구 코드 외래 키로 정리 실패. 정리 코드를 수정하고 실패 실행의 가상 행만 삭제 |
| 2026-11-29 | 워크스페이스 빌드 | `npm run build` | PASS | 종료 코드 0 |
| 2026-11-29 | 전체 타입 검사 | `npm run typecheck` | PASS | API 포함, 종료 코드 0 |
| 2026-11-29 | 전체 테스트 | `npm test` | PASS | 로컬 Postgres 55432. 모임 도메인 73개, API 413개. 신규 로컬 가입 10개, 기존 로컬 접근 13개, 회원수첩 회귀 4개 포함 |
| 2026-11-29 | 신규 로컬 테스트 재실행 | `npm run test -w @member/api -- src/tests/local-join.test.ts` | PASS | 10개 통과. 종료 후 가상 지구 잔여 행 0건 확인 |
| 2026-11-29 | 원격 CI | — | NOT_RUN | |
| 2026-11-29 | PR #64 Codex P2 반영(미승인 가입 요청이 계정 삭제를 막지 않음) | `npm test` + 신규 gathering-account 테스트 | PASS | API 414 + domain 73, typecheck/build PASS |

## PHASE 1 — P1-05 / P1-06

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-29 | 로컬 추가형 마이그레이션 | `npx prisma migrate dev --create-only --name local_member_class`, SQL 검토, `npx prisma migrate deploy`, `npx prisma migrate status` | PASS | 기존 모임 외래 키 재작성 구문을 제거한 뒤 로컬 Postgres 55432에 `20261129040234_local_member_class` 적용 확인 |
| 2026-11-29 | Prisma Client 생성 | `npm run db:generate` | PASS | 종료 코드 0 |
| 2026-11-29 | 워크스페이스 빌드 | `npm run build` | PASS | 종료 코드 0 |
| 2026-11-29 | 전체 타입 검사 | `npm run typecheck` | PASS | API 포함, 종료 코드 0 |
| 2026-11-29 | 로컬 승인·거절 및 분류 | `npm test -w @member/api -- src/tests/local-approval.test.ts` | PASS | 가상 데이터 사용, 5개 통과. 전체 테스트 후 가상 지구 잔여 0건 |
| 2026-11-29 | 전체 테스트 | `npm test` | PASS | 로컬 Postgres 55432. 모임 도메인 73개, API 419개 통과. local-approval 5개, local-access 13개, local-join 10개, member-book-regression 4개 포함 |
| 2026-11-29 | 원격 CI 및 실기기 QA | — | NOT_RUN | |
| 2026-11-29 | PR #66 Codex P2 반영(시드가 분류 이력 먼저 삭제) | `npm run db:seed` (분류 이력 1행 삽입 후 재실행) | PASS | 이력 행 존재 상태에서 시드 성공, 이력 0행으로 정리 |

## PHASE 1 — P1-07

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-29 | 기존 로컬 DB에서 마이그레이션 생성 시도 | `npm run db:migrate -- --create-only --name member_profile_link` | FAIL | 기존 모임 마이그레이션 체크섬 불일치. 기존 DB는 초기화하지 않음 |
| 2026-11-29 | 별도 로컬 DB의 추가형 마이그레이션 | `npm run db:migrate -- --create-only --name member_profile_link`, SQL 검토, `npm run db:migrate:deploy`, `prisma migrate status` | PASS | 로컬 Postgres 55432. 생성된 SQL에서 기존 모임 외래 키 재작성 구문을 제거하고 최종 SQL 적용. 새 enum·테이블·인덱스·외래 키만 추가 |
| 2026-11-29 | Prisma Client 생성 | `npm run db:generate` | PASS | 종료 코드 0 |
| 2026-11-29 | 신규 프로필 연결 테스트 | `npm run test -w @member/api -- src/tests/local-profile-link.test.ts` | PASS | 가상 데이터로 4개 통과 |
| 2026-11-29 | 전체 테스트 최초 실행 | `npm test` | FAIL | 시드가 없는 검증 DB에서 도메인 73개 통과, API 409개 통과 및 시드 의존 테스트 14개 실패 |
| 2026-11-29 | 가상 시드 초기 적재 | `npm run db:seed` | PASS | 새 검증 DB에 가상 데이터만 초기 적재 |
| 2026-11-29 | 워크스페이스 빌드 | `npm run build` | PASS | 종료 코드 0 |
| 2026-11-29 | 전체 타입 검사 | `npm run typecheck` | PASS | 종료 코드 0 |
| 2026-11-29 | 전체 테스트 재실행 | `npm test` | PASS | 로컬 Postgres 55432. 도메인 73개, API 423개. local-profile-link 4개, local-access 13개, local-join 10개, local-approval 5개, member-book-regression 4개 포함. P1-07 가상 지구와 연결 이력 잔여 0건 확인 |
| 2026-11-29 | 원격 CI 및 실기기 QA | — | NOT_RUN | |

## PHASE 1 — P1-08

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-29 | ADD-ONLY 확인 | `git diff origin/develop -- prisma/schema.prisma`, 마이그레이션 SQL 검토 | PASS | 신규 마이그레이션 1개. enum·테이블·인덱스 생성과 새 테이블 외래 키 2개 추가. 기존 테이블 변경 0건. `LocalMemberClassChange`와 `admin-members.ts`는 develop과 동일 |
| 2026-11-29 | 로컬 DB 적용 | 이전 P1-08 변경 복구 후 `npx prisma migrate deploy` | PASS | Postgres 55432의 public에 적용하고 체크섬 일치 확인. `changedByUserId` NOT NULL 확인. 이전 `changedByAdminId` 컬럼 및 actor CHECK 제약 0개 |
| 2026-11-29 | Prisma Client | `npm run db:generate` | PASS | 종료 코드 0 |
| 2026-11-29 | 린트 | `npm run lint` | PASS | 3개 워크스페이스, 종료 코드 0 |
| 2026-11-29 | 타입 검사 | `npm run typecheck` | PASS | 7개 워크스페이스, 종료 코드 0 |
| 2026-11-29 | 전체 테스트 | `npm test` | PASS | 도메인 73개 + API 429개 = 502개. P1-08 6개 포함. 본사 지정의 분류 이력 0행, 지정 이력·감사로그 메타, 수동 전환 전 되돌리기 거부 및 전환 후 되돌리기 성공 확인. 테스트 임시 스키마 잔여 0개 |
| 2026-11-29 | 관리자 웹 빌드 | `npm run build -w @member/gathering-admin` | PASS | 종료 코드 0. Vite 500 kB 초과 청크 경고 |
| 2026-11-29 | Prisma 스키마 | `npx prisma validate` | PASS | 종료 코드 0. Prisma 설정 사용 중단 예정 경고 |
| 2026-11-29 | P1-08 후보 이름 검색·페이지 | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build -w @member/gathering-admin` | PASS | 종료 코드 모두 0. 도메인 73개 + API 431개 = 504개. 51번째 후보 지정, 로컬 범위, 전화·이메일 비노출 및 엄격한 쿼리 검증 통과. 테스트 임시 스키마 제거 확인. Vite 500 kB 초과 청크 경고 |

## PHASE 1 — P1-08 CI·Dev
| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-29 | CI | GitHub Actions `verify` (PR #69) | PASS | run 46199893773, 46200344691 |
| 2026-11-29 | Dev 배포 | Railway development, develop `c12d4ae` | PASS | api `f7e9317f`·gathering-admin `c12750bb` SUCCESS, `Applying migration 20261129045855_local_owner_assignment` 로그, `/health` 200 |
| 2026-11-29 | Dev 스모크(비인증·비멤버) | 가상 테스트 계정 curl | PASS | `/api/local/me` 200 state `SERVICE_NOT_ENABLED`, 가입 요청 403 `LOCAL_SERVICE_NOT_ENABLED`, 로컬 ping·관리 API 403 `LOCAL_NOT_MEMBER`, 비로그인 401, 신규 `/api/gathering-admin/jc-orgs/locals/:id/owner(-candidates)` 비로그인 401, 관리자 웹 200 |
| 2026-11-29 | Dev 관리자 성공 경로 | 본사 활성화·최초 관리자 지정·승인/거절·YB/OB | BLOCKED (B-007) | Dev SUPER_ADMIN 자격증명 없음 |

## JCI-6 — HA-03 도메인 표시용 합계

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | `@member/gathering-domain` ledger | `npm run test -w @member/gathering-domain` | PASS | 278개(ledger 209, S1·S2·S3·S5·S7·속성 P 200). `presentYearTotals`·`ledgerLines` |
| 2026-11-30 | 워크스페이스 빌드 | `npm run build` | PASS | 종료 코드 0 |
| 2026-11-30 | lint | `npm run lint` | PASS | api·mobile·gathering-mobile tsc |
| 2026-11-30 | typecheck | `npm run typecheck` | PASS | shared·contracts·domain·api·mobile·gathering-mobile·gathering-admin |
| 2026-11-30 | 전체 테스트 | `npm test` | PASS | 도메인 278 + API 389 |
| 2026-11-30 | db:migrate:deploy | — | NOT_RUN | HA-03 마이그레이션 없음 |
| 2026-11-30 | 원격 CI | — | NOT_RUN | 로컬 커밋만, push 없음 |

## JCI-6 — HA-04 추가형 마이그레이션

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | 마이그레이션 생성·적용 | `20261204090000_gathering_sponsorship_carry_over`, `npm run db:migrate:deploy`, `npx prisma migrate status` | PASS | 로컬 Postgres 55432, up to date. 로컬 테이블 미참조, 데이터 변경문 없음 |
| 2026-11-30 | 추가형 마이그레이션 검증 | `gathering-migration-additive.test.ts` | PASS | DROP/데이터 변경문 부재, `kind` 기본 GENERAL |
| 2026-11-30 | Prisma Client | `npm run db:generate` | PASS | 종료 코드 0 |
| 2026-11-30 | lint | `npm run lint` | PASS | 종료 코드 0 |
| 2026-11-30 | typecheck | `npm run typecheck` | PASS | 종료 코드 0 |
| 2026-11-30 | 전체 테스트 | `npm test` | PASS | 도메인 278 + API 391 |
| 2026-11-30 | 빌드 | `npm run build` | PASS | 종료 코드 0 |
| 2026-11-30 | 원격 CI | — | NOT_RUN | 로컬 커밋만, push 없음 |
| 2026-11-30 21:18 KST | 마이그레이션 타임스탬프 교정 | `20261130121321` → `20261204090000_gathering_sponsorship_carry_over` | PASS | 지시(20261203 이후). SQL 불변, 로컬 55432 `_prisma_migrations` 이름만 갱신. additive 테스트 2 PASS |

## JCI-6 — HA-05 찬조·협찬 API

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | 찬조·협찬 API 회귀 | `npm run test -w @member/api -- gathering-sponsorships gathering-finance gathering-handover` | PASS | 40개(신규 2: S5·S8) |
| 2026-11-30 | object-key | `npm run test -w @member/gathering-domain` | PASS | `buildGatheringSponsorshipKey` 포함 279개 |
| 2026-11-30 | lint | `npm run lint` | PASS | 종료 코드 0 |
| 2026-11-30 | typecheck | `npm run typecheck` | PASS | 종료 코드 0 |
| 2026-11-30 | 전체 테스트 | `npm test` | PASS | 도메인 279 + API 393 |
| 2026-11-30 | 빌드 | `npm run build` | PASS | 종료 코드 0 |
| 2026-11-30 | db:migrate:deploy | `npm run db:migrate:deploy`, `npx prisma migrate status` | PASS | 로컬 55432, up to date(신규 마이그레이션 없음) |
| 2026-11-30 | 원격 CI | — | NOT_RUN | 로컬 커밋만, push 없음 |

## JCI-6 — HA-06 이월 검증·통합 장부·지난 기록

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | 장부·표시 합계 HTTP | `npm run test -w @member/api -- gathering-ledger-present gathering-finance gathering-handover gathering-open-year-instant` | PASS | 50개(S1~S8·P·아카이브) |
| 2026-11-30 | lint | `npm run lint` | PASS | 종료 코드 0 |
| 2026-11-30 | typecheck | `npm run typecheck` | PASS | 종료 코드 0 |
| 2026-11-30 | 전체 테스트 | `npm test` | PASS | 도메인 279 + API 403 |
| 2026-11-30 | 빌드 | `npm run build` | PASS | 종료 코드 0 |
| 2026-11-30 | db:migrate:deploy | — | NOT_RUN | HA-06 신규 마이그레이션 없음 |
| 2026-11-30 | 원격 CI | — | NOT_RUN | 로컬 커밋만, push 없음 |

## JCI-6 — HA-07 홈 요약 API

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | 홈 요약 API | `npm run test -w @member/api -- gathering-home-summary` | PASS | 4개(S1·S6·quickActions·접근) |
| 2026-11-30 | lint | `npm run lint` | PASS | 종료 코드 0 |
| 2026-11-30 | typecheck | `npm run typecheck` | PASS | 종료 코드 0 |
| 2026-11-30 | 전체 테스트 | `npm test` | PASS | 도메인 279 + API 407 |
| 2026-11-30 | 빌드 | `npm run build` | PASS | 종료 코드 0 |
| 2026-11-30 | db:migrate:deploy | — | NOT_RUN | HA-07 신규 마이그레이션 없음 |
| 2026-11-30 | migrate status | `npx prisma migrate status` | PASS | 로컬 55432, up to date |
| 2026-11-30 | 원격 CI | — | NOT_RUN | 로컬 커밋만, push 없음 |

## PR #77 Bugbot 수정 (HA-03~07)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | Bugbot 3건 회귀 | `npm run test -w @member/api -- gathering-ledger-present gathering-sponsorships gathering-home-summary` | PASS | 19개(기존 S1~S8·권한 + receiptCount·찬조 첨부 고아·recentEvent endsAt) |
| 2026-11-30 | API typecheck | `npm run typecheck -w @member/api` | PASS | 종료 코드 0 |
| 2026-11-30 | API lint | `npm run lint -w @member/api` | PASS | 종료 코드 0 |
| 2026-11-30 21:49 KST | 원격 CI (PR #77, head `c2bb249`) | GitHub Actions `verify` | PASS | run 46421935993, 약 2분 30초. merge commit `1f845e3` (21:51 KST) |

## PR #79 Bugbot 수정 (이월 kind·영수증 링크, develop 동기화 전)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | Bugbot 3건 회귀 | `npm run test -w @member/api -- gathering-ledger-present gathering-sponsorships gathering-home-summary gathering-finance gathering-entitlement-paths` | PASS | 55개(S4 kind PATCH·행사 영수증 mismatch·entitlement 링크 차단) |
| 2026-11-30 | Bugbot 1건 회귀 | `npm run test -w @member/api -- gathering-ledger-present` | PASS | 11개(S4 이월 라벨 PATCH 시 `carryOverSourceYear` 유지) |
| 2026-11-30 | API typecheck | `npm run typecheck -w @member/api` | PASS | 종료 코드 0 |
| 2026-11-30 | API lint | `npm run lint -w @member/api` | PASS | 종료 코드 0 |
| 2026-11-30 22:16 KST | 원격 CI (PR #79, head `4b9c35d`) | GitHub Actions `verify` | PASS | run 46426358110, 약 2분 36초. merge commit `aea0932` (22:19 KST) |

## JCI-7 PHASE A/B (문서, 2026-11-30)

기능 코드 없음. 아래는 저장소 읽기 분석이며 앱/API 테스트를 실행하지 않았다. 14개 시나리오는 INV-F에서 자동/실기기를 구분해 기록한다.

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 21:07 | GI `main` `87717cbb64`, member `develop` `19396565` | GitHub 트리·주요 파일·스키마·라우트 읽기 | NOT_RUN (분석만) | `docs/gathering/20-invitation-integration-plan.md` |
| 2026-11-30 | 이 문서 PR CI | GitHub Actions `verify` | NOT_RUN (PR 후 기록) | |
| 2026-11-30 | 실기기·실문자·실결제 | — | NOT_RUN | 이번 범위 밖, 무단 실행 금지 |
| 2026-11-30 21:13 | t138u 반영(출석과 RSVP 분리) 문서 수정 | 문서만 | NOT_RUN | PR #76 후속 커밋 |

## HA-08 모바일 회계 메인

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | lint·typecheck | `npm run lint && npm run typecheck` | PASS | 종료 코드 0 |
| 2026-11-30 | 전체 테스트 | `npm test` | PASS | API 419개(신규 `gathering-accounting-main-ui`, `gathering-fiscal-year-ui` 갱신) |
| 2026-11-30 | 빌드 | `npm run build` | PASS | shared·contracts·gathering-domain·api |
| 2026-11-30 | preview 360/390/430 | `node /workspace/jci-codex/preview/run-ha08-preview.mjs` | NOT_RUN | expo web 캡처 미연결. DB 임시 스키마 migrate·DROP만 확인 |
| 2026-11-30 | Figma PNG 대조 | — | NOT_RUN | preview 캡처 없음 |
| 2026-11-30 22:34 KST | UI 소스 검사(독립 재실행) | `npm run test -w @member/api -- gathering-accounting-main-ui gathering-fiscal-year-ui gathering-finance-amount-ui gathering-finance-date-ui gathering-ui-layout` | PASS | 47개. contracts·gathering-mobile typecheck PASS |

## PR #80 Bugbot 수정 (HA-08 모바일 장부)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | Bugbot 4건 회귀 | `npm run test -w @member/api -- gathering-accounting-main-ui gathering-fiscal-year-ui gathering-finance-amount-ui` | PASS | 38개 |
| 2026-11-30 | 모바일 타입 | `npm run typecheck -w @member/gathering-mobile` | PASS | 종료 코드 0 |
| 2026-11-30 22:46 KST | 원격 CI (PR #80, head `d57c08a`) | GitHub Actions `verify` | PASS | run 46431412063, 약 2분 10초. merge commit `6b74379` (22:48 KST) |
| 2026-12-01 00:02 KST | 원격 CI (PR #82, head `c23e2ac`) | GitHub Actions `verify` | PASS | run 46445237755, 약 2분 20초. merge commit `ac2f8c2` (00:25 KST) |

## PR #81 Bugbot 수정 (develop 동기화)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | Bugbot 2건 회귀 | `npm run test -w @member/api -- gathering-accounting-main-ui` | PASS | 14개 |
| 2026-11-30 | 모바일 타입 | `npm run typecheck -w @member/gathering-mobile` | PASS | 종료 코드 0 |

## PR #82 Bugbot (요약 갱신 후 장부 목록)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | summaryEpoch 회귀 | `npm run test -w @member/api -- gathering-accounting-main-ui` | PASS | 15개 |
| 2026-11-30 | 모바일 타입 | `npm run typecheck -w @member/gathering-mobile` | PASS | 종료 코드 0 |

## HA-09 모바일 내역 추가

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-12-01 | 찬조 폼 단위 | `npm run test -w @member/api -- gathering-sponsorship-form` | PASS | 11개 |
| 2026-12-01 | 내역 추가 UI 소스 | `npm run test -w @member/api -- gathering-entry-form-ui` | PASS | 6개 |
| 2026-12-01 | 회계 메인 UI 회귀 | `npm run test -w @member/api -- gathering-accounting-main-ui` | PASS | 15개 |
| 2026-12-01 | 타입 검사 | `npm run typecheck -w @member/contracts && npm run typecheck -w @member/gathering-mobile` | PASS | 워크스페이스 패키지 빌드 선행 |
| 2026-12-01 | lint·build | `npm run lint && npm run build` | PASS | 종료 코드 0 |
| 2026-12-01 | DB 통합(찬조 API) | `gathering-sponsorships.test.ts` | NOT_RUN | 클라우드 VM에 테스트 DB 없음 |
| 2026-12-01 | preview 390 캡처 | expo web | NOT_RUN | 클라우드 VM에서 expo web 미실행 |

## PR #83 로컬 재확인 (box, 2026-12-01)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-12-01 00:40 KST | 폼·UI·메인 + 금융 UI + DB 찬조 API | `npm run test -w @member/api -- gathering-sponsorship-form gathering-entry-form-ui gathering-accounting-main-ui gathering-sponsorships gathering-ledger-present gathering-finance` | PASS | 8 files / 81 tests (포함 `gathering-sponsorships` 3, DB 127.0.0.1:55432) |
| 2026-12-01 00:41 KST | 타입·린트 | `npm run typecheck && npm run lint` | PASS | 종료 코드 0 |
| 2026-12-01 00:41 KST | 원격 CI (PR #83, head `b7f4877`) | GitHub Actions `verify` | PASS | run 46452757912 |
| 2026-12-01 00:43 KST | Cursor Bugbot (PR #83) | 기존 자동 리뷰 | SKIPPED/NOT_RUN | t140u: Bugbot은 수동이며, 안정된 코드의 위험 변경(회계 계산/DB/권한/PII/인증/결제/문자)에만 1회. 이번 PR은 모바일 입력 UI(+클라이언트, 서버·스키마 변경 없음). CI+로컬 테스트+lint를 게이트로 병합 |

## HA-10 모바일 행사별 장부·회비·영수증·찬조 이력

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-12-01 | 행사 장부 표시·회비 미납 | `npm run test -w @member/api -- gathering-event-ledger-view` | PASS | 3개 |
| 2026-12-01 | HA-10 UI 소스 검사 | `npm run test -w @member/api -- gathering-event-ledger-ui` | PASS | 4개 |
| 2026-12-01 | 회계 메인·내역 추가·찬조·금액·날짜 회귀 | `npm run test -w @member/api -- gathering-accounting-main-ui gathering-entry-form-ui gathering-sponsorship-form gathering-finance-amount-ui gathering-finance-date-ui` | PASS | 51개 |
| 2026-12-01 | 타입 검사 | `npm run typecheck -w @member/contracts && npm run typecheck -w @member/gathering-mobile` | PASS | 패키지 빌드 선행 |
| 2026-12-01 | lint·build | `npm run lint && npm run build` | PASS | 종료 코드 0 |
| 2026-12-01 | DB 통합 | `gathering-ledger-present`, `gathering-sponsorships`, `gathering-finance` | NOT_RUN | 클라우드 VM에 테스트 DB 없음 |
| 2026-12-01 | preview 390 행사 장부 상세 | expo web | NOT_RUN | 클라우드 VM에서 expo web 미실행 |
| 2026-12-01 | Bugbot | 수동 판단 | NOT_RUN (t141u/D-21: Bugbot 수동 전용, 상위 에이전트가 회계 변경 위험도에 따라 최종 커밋에 1회만 판단) | 코드 변경만 |

## HA-11 모바일 홈(올해 중심)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-12-01 | 홈 표시 로직 | `npm run test -w @member/api -- gathering-home-view` | PASS | 4개 |
| 2026-12-01 | 홈 UI 소스 | `npm run test -w @member/api -- gathering-home-ui` | PASS | 5개 |
| 2026-12-01 | HA-08~10 회귀 | `npm run test -w @member/api -- gathering-accounting-main-ui gathering-entry-form-ui gathering-event-ledger-ui gathering-event-ledger-view gathering-sponsorship-form` | PASS | 42개 |
| 2026-12-01 | contracts 빌드·타입 | `npm run build -w @member/contracts && npm run typecheck -w @member/contracts && npm run typecheck -w @member/gathering-mobile` | PASS | shared·gathering-domain 빌드 선행 |
| 2026-12-01 | lint·build | `npm run lint && npm run build` | PASS | 종료 코드 0 |
| 2026-12-01 | DB 통합 | `gathering-home-summary.test.ts` | NOT_RUN | 클라우드 VM에 테스트 DB 없음 |
| 2026-12-01 | preview 390(관리자/일반) | expo web | NOT_RUN | 클라우드 VM에서 expo web 미실행 |
| 2026-12-01 | Bugbot | 수동 판단 | NOT_RUN (t141u/D-21: Bugbot 수동 전용, 상위 에이전트가 최종 커밋에 1회만 판단) | 서버·스키마 변경 없음 |

## PR #86 검토 후속 (executor, 2026-12-01)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-12-01 | 영수증 연결 후보 | 연도 전체 거래(행사 거래 포함). 행사 영수증이면 해당 행사만 (`receiptLinkCandidates`) | FIX | 서버는 연도 일반 영수증을 행사 거래에도 연결할 수 있음(eventId 불일치 400은 영수증에 eventId가 있을 때만) |
| 2026-12-01 | 무효화 | `PATCH`/`DELETE /receipts/:id`도 finance 무효화 | FIX | `invalidation.ts`, `gathering-invalidation` 테스트 |
| 2026-12-01 | Cursor Bugbot (PR #86) | 자동 리뷰 | SKIPPED/NOT_RUN | t141u/D-21: Bugbot 수동 전용. 서버·스키마·권한·결제 변경 없음. 회비 미납은 순수 함수(청구-납부, 0 바닥)와 단위 테스트로 검증. 실행기 코드 리뷰+로컬 DB 테스트+CI를 게이트로 사용. `bugbot run` 미게시 |
| 2026-12-01 | PR #83 (HA-09) 리뷰 기록 | — | 실행기 리뷰만 | t141u 도입 전에 CI+로컬 테스트로 병합됨. 별도 Bugbot/`bugbot run` 없음 |
| 2026-12-01 01:03 KST | 로컬 재확인(검토 수정 후) | `gathering-event-ledger-view/ui`·invalidation·회계 UI 회귀 + `gathering-sponsorships`·`gathering-ledger-present`·`gathering-finance` | PASS | 11 files / 112 tests, DB 127.0.0.1:55432 |
| 2026-12-01 01:04 KST | 타입·린트·빌드 | `npm run build` 후 `typecheck`/`lint` (`@member/gathering-mobile`) | PASS | 루트 typecheck는 contracts dist 미생성 시 실패할 수 있음. build 선행 후 PASS |
| 2026-12-01 01:08 KST | 원격 CI (PR #86, head `c756beb`) | GitHub Actions `verify` | PASS | run 46457844374, 약 2분 36초. merge commit `a0ef9b7` |

## HA-12 지난 기록·읽기 전용 장부

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-12-01 | archive 표시 로직 | `npm run test -w @member/api -- gathering-archive-view` | PASS | 5개 |
| 2026-12-01 | archive UI 소스 | `npm run test -w @member/api -- gathering-archive-ui` | PASS | 5개 |
| 2026-12-01 | HA-08~11 회귀 | `npm run test -w @member/api -- gathering-accounting-main-ui gathering-entry-form-ui gathering-event-ledger-ui gathering-event-ledger-view gathering-home-view gathering-home-ui gathering-t48-ui` | PASS | 50개 |
| 2026-12-01 | contracts 빌드·타입 | `npm run build -w @member/contracts && npm run typecheck -w @member/contracts && npm run typecheck -w @member/gathering-mobile` | PASS | shared·gathering-domain 빌드 선행 |
| 2026-12-01 | lint·build | `npm run lint && npm run build` | PASS | 종료 코드 0 |
| 2026-12-01 | DB 통합 | `gathering-ledger-present` 등 | NOT_RUN | 클라우드 VM에 테스트 DB 없음 |
| 2026-12-01 | preview 390(목록·읽기 전용 장부) | expo web | NOT_RUN | 클라우드 VM에서 expo web 미실행 |
| 2026-12-01 | Bugbot | 수동 판단 | NOT_RUN (t141u/D-21: Bugbot 수동 전용, 상위 에이전트가 최종 커밋에 1회만 판단) | 서버·스키마 변경 없음 |

## PR #88 검토 후속 (executor, 2026-12-01)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-12-01 01:17 KST | 홈·회계 UI + DB 홈 요약 | `npm run test -w @member/api -- gathering-home-view gathering-home-ui gathering-home-summary ...` | PASS | 8 files / 57 tests (포함 `gathering-home-summary` 5, DB 127.0.0.1:55432) |
| 2026-12-01 | 잔액 카드 | 연도 있고 `balanceWon===null` → "권한 없음"(탭 불가). 연도 없으면 카드 숨김. 0·음수는 금액 표시 | FIX | `balanceCardDisplay(balance, hasYear)` |
| 2026-12-01 | Cursor Bugbot (PR #88) | 자동 리뷰 | SKIPPED/NOT_RUN | t141u/D-21: 서버·스키마·권한 로직 변경 없음. 잔액 null은 기존 GET /home(FINANCE_READ) 응답을 표시만 함. 실행기 리뷰+로컬 DB 테스트+CI를 게이트로 사용. `bugbot run` 미게시 |
| 2026-12-01 | CI 회귀 테스트 | HomePane 이전 후 `gathering-t48-ui`·`gathering-invalidation`이 옛 `index.tsx` 홈을 검사 | FIX | `gathering-t48-ui.test.ts`, `gathering-invalidation.test.ts`가 `HomePane.tsx`/`home-view.ts`를 본다 |
| 2026-12-01 01:34 KST | 원격 CI (PR #88, head `6639f1e`) | GitHub Actions `verify` | PASS | run 46462837071. merge commit `f90c262` |

## PR #90 검토 후속 (executor, 2026-12-01)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-12-01 01:49 KST | 홈·회계 UI + DB | 전체 `npm test` (포함 `gathering-ledger-present`·`gathering-sponsorships`·`gathering-finance`·`gathering-home-summary`) | PASS | 62 files / 474 tests, DB 127.0.0.1:55432 |
| 2026-12-01 01:53 KST | 타입·린트·빌드 | `npm run build -w @member/contracts` 후 gathering-mobile typecheck / `npm run lint` / `npm run build` | PASS | 종료 코드 0 |
| 2026-12-01 | 읽기 전용·연도 전달 | `years/[year]`는 CLOSED만, `canWrite={false}`·`readOnly`·`yearOverride`. 장부/회비/영수증(첨부·연결)은 `writable`/`!closed`. 행사 장부는 `?year=` + `yearClosed`로 쓰기 차단. `finance/add`는 현재 연도만 쓰며 마감이면 등록 UI를 막음 | OK | 서버 409(마감)도 유지. 올해 행사 장부(year 없음)는 기존 동작 |
| 2026-12-01 | Cursor Bugbot (PR #90) | 자동 리뷰 | SKIPPED/NOT_RUN | t141u/D-21: 서버·스키마·권한·결제 변경 없음. 읽기 전용·연도 전달은 실행기 코드 리뷰+로컬 DB 테스트+CI를 게이트로 사용. `bugbot run` 미게시 |
| 2026-12-01 01:56 KST | 원격 CI (PR #90, head `e204feb`) | GitHub Actions `verify` | PASS | run 46467103015. merge commit `8393007` |

## HA-13 테스트 묶음·회귀·시각 대조

브랜치: `test/home-accounting-suite` · 기준: `release/gathering-ha` (`8393007`~) · 모델: Composer 2.5 · 앱/스키마/마이그레이션/합산 로직 변경: **없음**(테스트·문서·공용 픽스처만).

### 명령별 결과 (2026-12-01 02:10 KST, 클라우드 VM)

| 대상 | 명령 | 결과 | 개수/비고 |
|---|---|---|---|
| contracts 빌드 | `npm run build -w @member/contracts` | PASS | 종료 코드 0 |
| 도메인 회귀 | `npm run test -w @member/gathering-domain` | PASS | 279 |
| 픽스처 커버리지 | `npm run test -w @member/api -- gathering-accounting-fixtures-coverage` | PASS | 31 (§4.9 1~13·S1~S8·P·§2 위험 파일 존재) |
| 홈·회계 UI·순수 함수 | `npm run test -w @member/api -- gathering-accounting-fixtures-coverage gathering-accounting-main-ui … gathering-pr32-regression` (20 files) | PASS | 192 |
| 전체 gathering-* (API) | `npm run test -w @member/api -- gathering-` | PARTIAL | DB 없음: **355 passed**, 22 files는 `DATABASE_URL` 미설정으로 beforeAll 실패 |
| DB 통합 (ledger·sponsorship·home·finance·handover·member-book-regression 등) | 동일 | NOT_RUN | 사유: 클라우드 VM에 테스트 DB 없음 (`DATABASE_URL` 미설정) |
| typecheck | `npm run typecheck -w @member/contracts` · `@member/gathering-mobile` | PASS | `npm run build`로 shared·gathering-domain 선행 |
| lint·build | `npm run lint && npm run build` | PASS | 종료 코드 0 |
| preview 360/390/430 (6화면) | expo web | NOT_RUN | 클라우드 VM에서 expo web 미실행 |
| Android S25 · iOS 실기기 | — | BLOCKED | 기기 미연결(B-005). 추측 PASS 없음 |
| Bugbot | 수동 판단 | NOT_RUN | t141u/D-21: Bugbot 수동 전용, 상위 에이전트가 최종 커밋에 1회만 판단 |

### 설계 §4.9 항목 1~13 대조

| # | 내용 | 픽스처/근거 | 주요 테스트 |
|---|---|---|---|
| 1 | 합산·잔액·음수·0 | S1, P | `ledger.test.ts`, `gathering-ledger-present.test.ts` |
| 2 | 인계 이월 표시 | S2 | 위 + handover 회귀 |
| 3 | 수동 이월 409 | S4 | `gathering-ledger-present.test.ts` |
| 4 | 찬조 생성·검증 | S5 | `gathering-sponsorships.test.ts` |
| 5 | 찬조 합계·지문 불변 | S5 | sponsorships + `ledger.test.ts` |
| 6 | 행사별·회원별 찬조 | S5, S8 | `gathering-sponsorships.test.ts` |
| 7 | 마감 409·권한 403 | S8 | sponsorships |
| 8 | 첨부·용량 | S8 | sponsorships |
| 9 | 영수증 거래 연결 | — | `gathering-ledger-present.test.ts` (receiptCount·PATCH), `gathering-event-ledger-view` |
| 10 | 과거 연도 격리 | S6 | ledger-present + `gathering-home-summary.test.ts` |
| 11 | 회비 1회·DUES_TOTAL | S7 | ledger-present + `ledger.test.ts` + `gathering-finance.test.ts` |
| 12 | 홈 API | S1, S6 | `gathering-home-summary.test.ts` |
| 13 | 모임 회귀 | — | `gathering-*.test.ts` 전체(CI/로컬 DB에서 실행) |

### 합성 픽스처 S1~S8·P 실행 위치 (고정)

| ID | 도메인 | API 통합 |
|---|---|---|
| S1 | `packages/gathering-domain/src/ledger.test.ts` | `gathering-ledger-present`, `gathering-home-summary` |
| S2 | `ledger.test.ts` | `gathering-ledger-present` |
| S3 | `ledger.test.ts` | `gathering-ledger-present` |
| S4 | — | `gathering-ledger-present` |
| S5 | `ledger.test.ts`, `gathering-event-ledger-view` | `gathering-ledger-present`, `gathering-sponsorships` |
| S6 | — | `gathering-ledger-present`, `gathering-home-summary` |
| S7 | `ledger.test.ts` | `gathering-ledger-present` |
| S8 | — | `gathering-ledger-present`, `gathering-sponsorships` |
| P (200) | `ledger.test.ts` | `gathering-ledger-present` |

고정 검사: `apps/api/src/tests/gathering-accounting-fixtures-coverage.test.ts` · 기대값 상수: `apps/api/src/tests/fixtures/accounting.ts`.

### §2 이중 합산 위험 7개 → 테스트 매핑

| # | 위험 | 대표 테스트 |
|---|---|---|
| 1 | 행사·일반 이중 합산 | S1 API/도메인, `gathering-event-ledger-view` |
| 2 | 회비 이중 수입 | S7, `gathering-finance.test.ts` 회비 합산 |
| 3 | 이월·기초잔액 이중 | S2, S4, 도메인 S2 |
| 4 | 찬조 수입 합산 | S5 sponsorships + 도메인 |
| 5 | 찬조 지출 합산 | S5 (잔액 불변) |
| 6 | 과거 연도 혼입 | S6 ledger + home |
| 7 | 인계 후 잔액 이중 | S2/S4 + `gathering-handover.test.ts` |

### 앱/스키마 변경

없음. 프로덕션 코드 변경 없음. 테스트 헬퍼 추출만.

## PR #92 검토 후속 (executor, 2026-12-01)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-12-01 02:12 KST | 전체 테스트 | `npm test` (로컬 Postgres 127.0.0.1:55432) | PASS | 63 files / 505 tests. 커버리지 31 + 기존 474. 기대값 약화 없음(헬퍼 `statusCode===200`만 공용 모듈로 이동, `it()` 단언 동일) |
| 2026-12-01 02:13 KST | DB 핵심 묶음 | `gathering-ledger-present`·`gathering-sponsorships`·`gathering-home-summary`·`gathering-finance`·`gathering-handover`·`member-book-regression`·`isolation` 등 | PASS | 11 files / 101 tests (필터 포함 finance UI·isolation-races) |
| 2026-12-01 02:14 KST | 타입·린트·빌드 | contracts 빌드 후 gathering-mobile typecheck / `npm run lint` / `npm run build` | PASS | 종료 코드 0 |
| 2026-12-01 | Cursor Bugbot (PR #92) | 자동 리뷰 | SKIPPED/NOT_RUN | t141u/D-21: 테스트·문서만, 앱/스키마 변경 없음. `bugbot run` 미게시 |
| 2026-12-01 02:18 KST | 원격 CI (PR #92, head `afdd1b8`) | GitHub Actions `verify` | PASS | run 46471186530. merge commit `7450862` |


## HA-14 — Dev 읽기 전용 확인 (2026-12-01)

수동 배포·수동 `prisma migrate deploy` 없음. Development만 확인. Production `gathering-api`·`gathering-admin-prod`·`gathering-postgres`, old `api`/`Postgres`, main, ONE FC는 변경하지 않음.

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-12-01 02:23–02:24 KST | Railway jci-korea development `api` | 읽기 전용 list-deployments / describe-environment | PASS | 최신 배포 `b2b06a10` SUCCESS, branch `develop`, commit `7545061` (PR #93 merge). 자동 배포. 도메인 https://api-development-46a6.up.railway.app. preDeploy `npm run db:migrate:deploy`, start `npm run start -w @member/api`, healthcheck `/health` |
| 2026-12-01 02:23 KST | development `gathering-admin` | 동일 | PASS | 최신 배포 `80386a69` SUCCESS, 같은 tip `7545061`. 도메인 https://gathering-admin-development.up.railway.app |
| 2026-11-30 22:27 KST | Dev DB 마이그레이션 `20261204090000_gathering_sponsorship_carry_over` | 배포 `5727988b`(commit `3861b27`, PR #78, 이후 REMOVED) 로그 | PASS | 로그: Applying migration `20261204090000_gathering_sponsorship_carry_over` 후 All migrations have been successfully applied. |
| 2026-12-01 02:24 KST | 현재 api 배포 마이그레이션 | `b2b06a10` preDeploy 로그 | PASS (이미 적용) | `prisma migrate deploy --schema prisma/schema.prisma`, `29 migrations found in prisma/migrations`, `No pending migrations to apply.` 수동 migrate 실행 안 함 |
| 2026-12-01 02:29 KST | Dev API `/health` | `GET https://api-development-46a6.up.railway.app/health` | PASS | HTTP 200, `{"ok":true}` |
| 2026-12-01 02:29 KST | Dev gathering-admin `/health` | `GET https://gathering-admin-development.up.railway.app/health` | PASS | HTTP 200, `ok` |
| 2026-12-01 02:29 KST | 비로그인 GET 스모크 | `/api/gathering/groups`, `/home`, `/finance`, `/finance/archive`, `/finance/years/2026/ledger`, `ledger?type=sponsorship`, `/sponsorships` | PASS | 모두 401 `UNAUTHORIZED` (`인증이 필요합니다.`). 쓰기 요청 없음 |
| 2026-12-01 | 인증 GET 스모크(`/home`, finance 요약, ledger, archive) | 기존 Dev 테스트 계정 | BLOCKED | 박스에 기존 Dev 모임 테스트 계정 자격증명 없음. 신규 계정 미생성(쓰기 금지). Prod 심사용 계정 미사용 |
| 2026-12-01 | production `gathering-api` 배포 설정(REL용, 읽기 전용) | describe-service (production env, 설정만) | 확인 | preDeployCommand `npm run db:migrate:deploy`(스크립트는 `prisma migrate deploy --schema prisma/schema.prisma`), startCommand `npm run start -w @member/api`, branch `main`, healthcheck `/health`. 설정·배포·DB 변경 없음. 최근 production 배포는 2026-11-28 17:37 KST SUCCESS(이번 작업에서 미접촉) |

## STEP07 #115 — 전체 회계·일정 재무 공통 입력 폼 (2026-12-02)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-12-02 | API·도메인 회귀 | `source /workspace/jci-codex/env.sh` 후 `npm test` | PASS | 71 files / 568 tests |
| 2026-12-02 | STEP07 전용 | `npm run test -w @member/api -- gathering-finance-entry-form gathering-entry-form-ui` | PASS | UI 5 + API 4 (savingRef·원장 일치·entry-events·타모임·403/409/이월) |
| 2026-12-02 | 타입·린트 | `npm run typecheck`, `npm run lint` | PASS | 종료 코드 0 (`@member/contracts` build 포함) |
| 2026-12-02 | Android/iOS 실기기 | 수동 탭·저장·복귀 | NOT_RUN | VM/CI 정적·API 검증만 |

## AUTH-106 — 모임 앱 로그인 세션 복구 (2026-12-01)

서버 계약: refresh는 `401 INVALID_REFRESH`(없음·만료·폐기·재사용)와 `403 USER_BLOCKED`만 세션 종료. 갱신으로 받은 액세스 토큰이 다시 `401 UNAUTHORIZED`이면 종료. 그 외 HTTP와 전송 실패는 토큰을 유지한다. 일반 403은 세션 무효가 아니다.

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-12-01 22:15 | 세션 복구·요청 헤더 | `npm run test -w @member/api -- src/tests/gathering-session-recovery.test.ts src/tests/gathering-client-headers.test.ts` | PASS | 2 files / 27 tests. 부팅 성공, 네트워크·시간 초과·5xx·429·일반 403 후 재시도, 401 후 refresh 성공, refresh 일시 실패 후 복구, 만료·차단·누락, 갱신 후 401, 로그인 실패 유지, 동시 갱신 1회, 계정 전환·로그아웃 경합, 화면 게이트 |
| 2026-12-01 22:15 | 도메인 테스트(SharedRefreshGate 포함) | `npm run test -w @member/gathering-domain` | PASS | 18 files / 279 tests. `session-gate.test.ts` 2개 포함 |
| 2026-12-01 22:15 | 패키지·API 빌드 | `npx prisma generate --schema prisma/schema.prisma`, `npm run build` | PASS | shared, contracts, gathering-domain, api. 종료 코드 0 |
| 2026-12-01 22:15 | 모임 앱 타입 검사 | `npm run typecheck -w @member/gathering-mobile` | PASS | 종료 코드 0. 이 패키지 lint는 같은 tsc |
| 2026-12-01 22:15 | 전체 `npm test` | Postgres | NOT_RUN | 로컬 5432·55432 닫힘, Docker 없음. DB 통합 모임 회귀는 이 환경에서 실행하지 못함. 변경은 모임 앱 클라이언트 인증 경로뿐이며 API 테스트 소스는 세션 복구 테스트만 추가 |
| 2026-12-01 22:15 | 실기기 부팅·비행기 모드·계정 전환 | — | NOT_RUN | 기기 없음 |
| 2026-12-01 22:15 | Cursor Bugbot | 수동 1회 | NOT_RUN | D-21. 에이전트가 `bugbot run`을 달지 않음. Autofix 없음 |

## STEP03 PR108 — 로그인 경합 안정화 (2026-12-02)

| 항목 | 구현·테스트 이름 | 자동 검증 | 실기기 |
|---|---|---|---|
| (1) 늦은 401·epoch | `client.ts` `retryAfterRefresh` / `액세스 토큰 갱신 경로 > 늦은 401이 다른 계정 로그인 뒤 도착하면 갱신·재시도하지 않는다` | PASS | NOT_RUN |
| (2) 로그아웃 상태 epoch | `AuthProvider.tsx` `shouldApplyLogoutState` / `명시 로그아웃 > 로컬 토큰을 먼저 지우고 epoch가 바뀌면 B 세션 상태를 건드리지 않는다` | PASS | NOT_RUN |
| (3) 로그아웃 로컬 우선·timeout | `logout-session.ts` `revokeRefreshTokenOnServer` / `명시 로그아웃 > 서버 revoke는 제한 시간이 있고 늦은 응답이 새 토큰을 바꾸지 않는다` | PASS | NOT_RUN |
| (4) 일시 오류 토큰 유지 | `refresh-session.ts`, `sessionBootDecision` / `부팅 복구 판단`·`리프레시 토큰 회전` 각 케이스 | PASS | NOT_RUN |
| (5) 확정 인증 실패만 삭제 | `session-recovery.ts`, `client.ts` / `확정된 인증 실패는 로그인으로 보낸다`, `갱신 만료와 갱신 뒤 다시 401은 세션을 끝낸다` | PASS | NOT_RUN |
| (6) 부팅 me() 일시 실패 유지 | `restore-session.ts` / `연결 오류 뒤 다시 조회하면 재로그인 없이 복구한다` 등 | PASS | NOT_RUN |
| (7) 시나리오·딥링크 | `post-boot-navigation.ts`, 기존 refresh·부팅 테스트 / `딥링크·부팅 후 이동 > …`, `동시에 두 요청이 401이어도 갱신은 한 번이다` | PASS | NOT_RUN (재실행·딥링크 실기기 상위 에이전트 확인 예정) |

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-12-02 14:00 | STEP03 회귀 | `npm run test -w @member/api -- src/tests/gathering-session-recovery.test.ts` | PASS | 29 tests |
| 2026-12-02 14:01 | 전체 테스트 | `source /workspace/jci-codex/env.sh` 후 `npm test` | PASS | 70 files / 582 tests |
| 2026-12-02 14:01 | 타입·린트 | `npm run typecheck`, `npm run lint` | PASS | 종료 코드 0 |
| 2026-12-02 | 실기기 재실행·계정 전환·딥링크 | — | NOT_RUN | 상위 에이전트 확인 예정 |
| 2026-12-02 | iOS | — | NOT_RUN | B-005 |
| 2026-12-02 | Cursor Bugbot | — | NOT_RUN | STEP03 정책상 미실행 |

## STEP06 #112 — 초대·사진 폴더 원터치 링크 (2026-12-02)

| 테스트명 | 방법 | 결과 | Android/iOS 실기기 |
|---|---|---|---|
| 안정 초대 링크 반복·재시작·동시(5건) | `gathering-one-tap-links.test.ts` | PASS | NOT_RUN |
| 폐기·만료 후 새 URL, 옛 토큰 차단 | 동일 | PASS | NOT_RUN |
| 승인 필요 모임 승인 흐름 | 동일 | PASS | NOT_RUN |
| INVITE_MANAGE 403·타 모임 격리·랜덤 토큰 호환 | 동일 | PASS | NOT_RUN |
| 감사로그 토큰 평문 미기록 | 동일 | PASS | NOT_RUN |
| 사진 폴더 upload-link 반복·동시·공개 접근 | 동일 | PASS | NOT_RUN |
| 모바일 관리·UploadLinkPanel 소스 검사 | 동일 | PASS | NOT_RUN |
| 전체 회귀 | `npm test` (70 files / 565 tests) | PASS | NOT_RUN |
| 타입·린트 | `npm run typecheck`, `npm run lint` | PASS | NOT_RUN |

## STEP02 PR104 — 모임 뒤로가기 검증·보완 (Issue #103, 2026-12-02)

브랜치 `fix/issue-103-gathering-tab-back` · `origin/develop`(`7ebcb91`) rebase 후 수정 · 서버 런타임 변경 없음.

| 명령 | 결과 | 증빙 |
|---|---|---|
| `npm test` (env.sh, 로컬 Postgres) | PASS | 70 files / **588** tests |
| `npm run typecheck` | PASS | 종료 코드 0 |
| `npm run lint` | PASS | 종료 코드 0 |

### 경로별 뒤로 동작 (코드 추적 + 단위·소스 테스트)

| # | 경로 | Android 하드웨어 (AppChrome) | 앱 헤더 뒤로 | iOS 스와이프 (Stack) | 수정 |
|---|---|---|---|---|---|
| 1 | 모임 목록 → 모임 홈 → **회원 탭** → 뒤로 → **같은 모임 홈**(view=home) | `shouldReturnToGroupHome` → `setParams({ view:'home' })` | 하단 탭 화면: 전용 헤더 뒤로 없음(드로어·하드웨어만) | `headerShown:false` Stack 기본 제스처; 탭 URL은 `?view=` 유지 | 없음(기존) |
| 2 | **사진 탭** → 뒤로 → 모임 홈 | 동일 | 동일 | 동일 | 없음 |
| 3 | **일정 탭** → 뒤로 → 모임 홈 | 동일 | 동일 | 동일 | 없음 |
| 4 | **회계 탭** → 뒤로 → 모임 홈 | 동일 | 동일 | 동일 | 없음 |
| 5 | **자료실 탭** → 뒤로 → 모임 홈 | 동일 (`documents` 라우트는 `?view=documents` 리다이렉트) | 동일 | 동일 | 없음 |
| 6 | **회원 상세**(찬조·협찬) → 회원 탭 | 스택 있음: `null`(네이티브 pop). 없음: `hardwareBackDestination` → `?view=members` | 닫기: `router.back()` | pop 시 회원 탭 유지(진입 스택 가정) | **보완** (`groupHomeHref`·`groupTabBackView`) |
| 7 | **사진 상세**(앨범/폴더) → 사진 탭 | 스택 없음: `?view=photos` | `AlbumGallery` 헤더: `back` 또는 `groupHomeHref` | pop 또는 폴백 | **보완** (헤더·하드웨어 view 복원) |
| 8 | **일정 상세** → 일정 탭 | 스택 없음: `?view=schedule` | `[eventId].tsx` 헤더 동일 규칙 | pop 또는 폴백 | **보완** |
| 9 | **회계 상세**/입력(`finance/add` 등) → 진입 화면 | 스택 있음: pop(`EntryFormScreen` 등). 없음: `?view=finance` | 폼·상세는 `router.back()` (EntryForm 변경 없음) | pop | **보완** (하드웨어·탭 view만; `/finance/*`는 `/events`보다 먼저 매칭) |
| 10 | **모임 홈**(view=home) → 전체 모임 목록 | `hardwareBackDestination` → `/(app)/groups` | 전역 헤더에 뒤로 아이콘 없음 | 단일 화면이면 제스처 무발; reset 진입 후 스택 1칸이면 하드웨어와 동일 규칙 | 없음 |

실기기: Android **NOT_RUN(PENDING)**(상위 에이전트) · iOS **NOT_RUN** (B-005).

### STEP06 #112 orchestrator 리뷰 보강 (2026-12-02 KST)
- 리뷰 지적: 안정 초대 링크가 생성 시점의 requiresApproval을 고정 → 모임이 나중에 승인 필요로 바꿔도 기존 링크로 즉시 가입 가능. 수정: 안정 링크는 미리보기·수락 시 모임의 현재 `inviteRequiresApproval`을 따름(레거시 초대는 스냅샷 유지).
- 테스트 추가: '링크 복사 후 모임 승인 설정을 켜면 같은 안정 링크도 현재 설정(승인 대기)을 따른다'. one-tap 13/13, 전체 api 607 + domain 279 PASS, typecheck/lint PASS.

## STEP07b 회비 (2026-12-02)

| 테스트명 | 방법 | 결과 |
|---|---|---|
| 회원 선택 납부 → 거래 1건·잔액 1회 | `gathering-dues-simple.test.ts` | PASS |
| 수동 이름·멱등·마감 409·403·타 모임 차단 | 동일 | PASS |
| 구형 청구 API 회귀(거래 미생성·합계 유지) | 동일 | PASS |
| 동시 멱등 요청(Promise.all)·거래·결제 1건 | 동일 | PASS |
| 회비 연동 거래 삭제 후 합계·미납 일관 | 동일 | PASS |
| 연동 거래 금액 동기화·연도·방향 409 | 동일 | PASS |
| 구형 upsert 연동 Due 보호 `DUE_LEDGER_PROTECTED` | 동일 | PASS |
| 신형 회비+인계 마감 closingBalance 1회 집계 | 동일 | PASS |
| 이중 집계 방지 `legacyDuesPaidWon` | `dues-balance.test.ts` | PASS |
| 회원 회비 탭 UI·멱등 키·in-flight 가드 | `gathering-dues-tab-view.test.ts` | PASS |
| 추가형 마이그레이션 | `gathering-migration-additive.test.ts` | PASS |
| 전체 회귀 | `source /workspace/jci-codex/env.sh` 후 `npm test` | PASS (77 files / **664** tests) |
| 타입·린트 | `npm run typecheck`, `npm run lint` | PASS |

### STEP07b orchestrator 회계 리뷰 보강 (2026-12-02 KST)
- 멱등 경합: `recordLedgerDuePayment`에서 lock 후 트랜잭션 내 idempotencyKey 선조회, catch 재조회 제거.
- 회비 연동 거래 수정·삭제: 결제·Due 동기화, `DUE_LINKED_TRANSACTION`·`DUE_LEDGER_PROTECTED`.
- 모바일: 회원 선택·수동 모드 전환 시 멱등 키 갱신, 저장 in-flight 가드 유지.

회계연도: 서버 현행 달력 연(1/1~12/31 KST) 유지. 12/24~12/23 경계는 D-OPEN-8 결정 대기(클라이언트 재정의 없음).

### STEP03 PR108 Bugbot 1회 반영 (2026-12-02 KST)
- Bugbot(abf5444, Medium) "Ignored restore can stick booting": 부팅 중 로그인/가입이 epoch를 올려 초기 복구가 ignored되고 그 로그인이 실패하면 booting 고착. 수정: login/register 실패 시 epoch가 그대로면 booting→ready(로그인 화면 노출), 예외는 그대로 전달.
- 테스트 추가 1건(session-recovery 30/30). 전체 api 637 + domain 279 PASS, typecheck/lint PASS. Bugbot 재실행 안 함(1회 정책). 실기기 S25/iOS NOT_RUN.

### STEP07 PR119 Bugbot 1회 반영 (2026-12-02 KST)
- High "Past event ledger uses current year": 일정 재무 탭이 현재 회계연도 장부만 열어 지난해 행사 거래·찬조가 사라짐 → 행사 시작일이 속한 서버 회계연도(`financeYearOfInstant`, 끝 포함) 장부를 열도록 수정. 추가 버튼은 기존 규칙(열린 회계연도가 있으면 추가, 연도는 결제일 기준 서버 귀속) 유지.
- Medium "Event ledger add does not lock": 단독 행사 장부(`finance/events/:eventId`)에서도 `eventContext=1`로 행사 고정.
- 테스트 2건 추가. api 648 / domain 279 PASS, typecheck·lint PASS. Bugbot 재실행 안 함.

### STEP07b 오케스트레이터 회계 리뷰 보강 (2026-12-02 KST)
- 연동 거래 삭제·금액 수정 시 Due 재계산이 장부 연동 결제 합만 남겨 **구형(절대값) 납부액을 지우던 문제** 수정: 변경 전 구형 부분(paid − 연동 결제 합)을 보존해 재계산.
- 테스트 '구형 납부가 있는 회원의 회비 연동 거래를 삭제·수정해도 구형 납부액은 보존된다' 추가, 테스트 날짜를 고정 2026 → 그룹 회계연도 기준으로 변경(연도 경과 시 깨짐 방지).
- 마이그레이션 이름을 기존 최신(20261204090000) 뒤로 정렬되게 `20261205090000_gathering_due_ledger_payments`로 변경(추가형, 미적용 상태에서만 변경).
- api 667 / domain 279 PASS, typecheck·lint PASS. 실기기 NOT_RUN.

## STEP08 P1-10 — PHASE 1 권한 통합 + 모임 회귀 (2026-12-02)

브랜치 `test/local-p1-10` · worktree `/workspace/jci-wt-p110` · 기준 `origin/develop` `82e3446` · 앱 코드 변경 없음(테스트·문서만).

| 명령 | 결과 | 증빙 |
|---|---|---|
| `source /workspace/jci-codex/env.sh` 후 `npm run lint` | PASS | 종료 코드 0 |
| `npm run typecheck` | PASS | 종료 코드 0 |
| `npm test` | PASS | **78** files / **676** tests (domain 279 + api 676; 전체 합 955) |
| `npm run build` | PASS | api·packages 빌드 종료 코드 0 |
| `npx prisma migrate status` | up to date | member_wtp110 전용 DB(마이그레이션 pending 없음) |

### 추가 테스트 (`local-phase1-integration.test.ts`)

| 테스트 | 내용 |
|---|---|
| 본사 활성화 → 최초 관리자 → 승인·거절·재승인·권한·감사·격리 | HTTP: `PATCH …/service`, `POST …/owner`, join/approve/reject, `GET /api/local/me` A~D, 401/403 매트릭스, L2 무영향, 감사 순서 |
| 모임 API 응답 형태 회귀 스냅숏 | `POST/GET /api/gathering/groups`, `GET …/home` 최상위 키 계약 검사 |

### 모임 회귀

`gathering-*.test.ts`, `member-book-regression.test.ts`, `isolation.test.ts` 포함 전체 스위트 PASS(676). 발견 앱 버그 없음.

### 비고

- 이전 실패 런에서 남은 `phase1.root.*` 슈퍼관리자 픽스처는 테스트 `beforeAll` 정리 및 DB 수동 정리 후 `gathering-admin*.test.ts` 회귀 해소.
- B-007 Dev 관리자 스모크: 본 통합 테스트가 HTTP 성공 경로 대체 검증.

### STEP07b PR #120 리뷰 2차 보강 (2026-12-02 KST)
- **A 연동분 정정**: `GatheringMemberDue`에 `legacyAmountWon`·`legacyPaidAmountWon`·`legacyPaidAt` 스냅샷(추가형 nullable). 첫 장부 연동 시 캡처 후 `due-ledger-recalc`로 `paidAmountWon`·`paidAt`·`amountWon`·`status` 일괄 재계산(등록·수정·삭제 동일 경로). `legacyDuesPaidWon`은 스냅샷 우선·없으면 기존 차감식.
- **B membershipId null**: `findOrCreateDueForPayment`에서 userId Due 발견 시 `membershipId` 보강. `partitionDues`는 `paidAmountWon>0`만 납부로 보고 `membershipId`/`userId` fallback 매칭.
- **C 멱등 키**: 회비 폼에서 회원·수동·`manualName`·금액·납부일 변경 시 `idempotencyKey` 갱신.
- 추가 테스트: 연동 감액 가짜 미납 없음, 연동-only 삭제 후 0/null, 구형 부분납+연동 paidAt·PARTIAL 복원, 스냅샷 이중집계, 회비 탭 partition·멱등 의존성.
- `npm test` **77 files / 674 tests** PASS, `typecheck`·`lint` PASS.

### STEP08 P1-09 내 로컬 모바일 (2026-12-02 KST, Composer, worktree `feat/local-p1-09`)
| 항목 | 명령 | 결과 | 수치/비고 |
|---|---|---|---|
| lint | `source env.sh && npm run lint` | PASS | 전 워크스페이스 |
| typecheck | `npm run typecheck` | PASS | `@member/gathering-mobile` 포함 |
| build | `npm run build` | PASS | contracts/gathering-domain/shared/api |
| migrate | `npx prisma migrate status` | PASS | 29 migrations, up to date (`member_wtp109`) |
| test 전체 | `npm test` | FAIL | **650 PASS / 12 FAIL** (75 files, 662 tests). 실패: `isolation.test.ts`(7), `member-book-regression.test.ts`(2), `gathering.test.ts`(2), `gathering-review-fixes.test.ts`(1) — worktree DB `member_wtp109`에 foundation `prisma db seed` 미적용(`01000001003` 등 없음). P1-09 변경과 무관 |
| P1-09 UI·회귀 | `vitest gathering-local-ui`, `gathering-ui-layout`, `gathering-drawer-ui`, `local-join` | PASS | 33+11 tests |
| 시각 preview | `expo export --platform web` + `run-p109-preview.mjs` | NOT_RUN | 웹 번들이 worktree `@member/contracts` dist/export 경로 불일치로 실패. 하네스 `/workspace/jci-codex/preview/run-p109-preview.mjs` 작성만 완료 |
| 스크린샷 | `/workspace/jci-p109-preview/*.png` | NOT_RUN | preview 미실행 |

- 추가 테스트 파일: `apps/api/src/tests/gathering-local-ui.test.ts` (상태 분기·메뉴·문구 14건).
- Bugbot: NOT_RUN (push/PR 없음, 로컬 커밋만).

### STEP09 P2-01·P2-11 로컬 회원 프로필 스키마·조회·공개범위 (2026-12-02 KST, Composer, worktree `jci-wt-p2a`)
| 항목 | 명령 | 결과 | 수치/비고 |
|---|---|---|---|
| lint | `source env.sh && npm run lint` | PASS | api·mobile·gathering-mobile |
| typecheck | `npm run typecheck` | PASS | 전 워크스페이스 |
| test | `npm test` | PASS | domain 279 + api **80 files / 692 tests** (`local-member-profile.test.ts` 1, `gathering-migration-additive.test.ts` +1) |
| build | `npm run build` | PASS | shared/contracts/gathering-domain/api |
| migrate | `npx prisma migrate deploy` · `migrate status` | PASS | `20261206000000_local_member_profile_phase2` 적용, **32 migrations up to date** (DB `member_wtp2a`) |

- `family` 공개범위 기본값: 코드 `DEFAULT_PRIVACY_VISIBILITY.family = PRIVATE` (D-OPEN-6b 문서 미갱신, 결정 필요 시 DECISIONS 반영 대기).
- Bugbot: NOT_RUN (push/PR 없음).
- 실기기·스토어: NOT_RUN.

### STEP09 P2-04~P2-07 내 정보 수정 API (2026-12-02 KST, Composer, worktree `jci-wt-p2edit`)
### STEP09 P2-02 로컬 증명사진 (2026-12-02 KST, Composer, worktree `jci-wt-p2photo`)
| 항목 | 명령 | 결과 | 수치/비고 |
|---|---|---|---|
| lint | `source env.sh && npm run lint` | PASS | api·mobile·gathering-mobile |
| typecheck | `npm run typecheck` | PASS | 전 워크스페이스 |
| test | `npm test` | PASS | domain 279 + api **82 files / 695 tests** (`local-member-profile-edit.test.ts` 1) |
| build | `npm run build` | PASS | shared/contracts/gathering-domain/api |
| migrate | `npx prisma migrate status` | PASS | 스키마 변경 없음, 32 migrations up to date (`member_wtp2edit`) |

- 추가 API: PATCH `me/profile`, PUT/DELETE `me/addresses/:kind`, CRUD `me/families`, CRUD+order `me/companies`, GET `me/profile/history`.
- 감사 `metaJson`는 변경 필드 키만 기록(값 미포함).
| test | `npm test` | PASS | domain **281** + api **82 files / 697 tests** (`local-member-photo.test.ts` 3, `member-photo-policy.test.ts` 2) |
| build | `npm run build` | PASS | shared/contracts/gathering-domain/api |
| migrate | `npx prisma migrate status` | PASS | 스키마 변경 없음, 기존 마이그레이션 유지 |

- R2: 테스트는 `MemoryObjectStorage`만 사용, 실 R2 호출 없음.
- Bugbot·실기기·스토어: NOT_RUN (push/PR 없음).
### STEP09 P2-03 도로명주소 검색 (2026-12-02 KST, Composer, worktree `feat/local-p2-address-search`, base develop `b221263`)

| 항목 | 명령 | 결과 | 수치/비고 |
|---|---|---|---|
| lint | `source /workspace/jci-codex/env.sh && npm run lint` | PASS | api·gathering-mobile 포함 |
| typecheck | `npm run typecheck` | PASS | 전 워크스페이스 |
| test | `npm test` | PASS | **80 files / 700 tests** (domain 279 + api 421). 신규 `local-address-search.test.ts` 10건 |
| build | `npm run build` | PASS | shared·contracts·gathering-domain·api |
| migrate | — | 없음 | 스키마 변경 없음 |

- 추가 API: `GET /api/local/address-search` (gathering 인증, 키워드 2~80자·분당 30회, `JUSO_API_KEY` 없으면 mock provider).
- 추가 테스트: provider 선택·Juso 매핑·errorCode·502·400·401·429·`AddressSearchField` 소스 검사.
- `JUSO_API_KEY` 실키 미발급 — 운영·통합 환경 Juso 연동 NOT_RUN.
- Bugbot: NOT_RUN (push/PR 없음).

### STEP09 P2-09 로컬 관리자 회원 등록·일괄 가져오기 API (2026-12-02 KST, Composer, worktree `feat/local-p2-admin-register`, base `origin/develop`)

| 항목 | 명령 | 결과 | 수치/비고 |
|---|---|---|---|
| lint | `source /workspace/jci-codex/env.sh && npm run lint` | PASS | api·gathering-mobile 포함 |
| typecheck | `npm run typecheck` | PASS | 전 워크스페이스 |
| test | `npm test` | PASS | domain **281** + api **86 files / 727 tests** (신규 `local-admin-member-register.test.ts` 9건) |
| migrate | `npx prisma migrate deploy` | PASS | 추가 `20261202153000_member_profile_roster_class` |

- 추가 API: `POST/PATCH /api/local/:localId/admin/member-profiles`, `POST .../import/preview`, `POST .../import/commit` (`members.manage`, 분당 20회 import 제한, 미리보기 HMAC 토큰 15분·1회).
- 스키마: `MemberProfile.memberClass` (미연결 명부 YB/OB, 추가만).
- 모바일: `adminCreateMemberProfile` 등 4 메서드 (`apps/gathering-mobile/src/api/client.ts`).
- Bugbot: NOT_RUN (push/PR 없음).

### STEP09 P2-09 관리자 UI (2026-12-02 KST, Composer, worktree `jci-wt-adm1` / `feat/local-p2-admin-ui-register`, base `origin/develop`)

| 항목 | 명령 | 결과 | 수치/비고 |
|---|---|---|---|
| lint | `source /workspace/jci-codex/env.sh && npm run lint` | PASS | api·gathering-mobile 포함 |
| typecheck | `npm run typecheck` | PASS | 전 워크스페이스 |
| test | `npm test` | PASS | domain **281** + api **92 files / 776 tests** (신규 `admin-member-mobile.test.ts` **9건**) |

- 모바일: `/(app)/local/admin` 허브(Figma 06) — 직접 등록·일괄 등록(CSV/XLSX), 중복·계정 연결 자리 표시(미연결).
- `member-new`·`member-edit`·`import` — 검증·dirty 이탈 확인·미리보기 토큰 TTL·중복 행 기본 skip.
- 로컬 홈(D) `회원 관리` 타일·상세 `관리자 수정`(LOCAL_OWNER/LOCAL_ADMIN).
- 헬퍼: `admin-member-form.ts`·`admin-member-import.ts`; API `createLocalMemberProfile`·`patchLocalMemberProfile`·`previewLocalMemberImport`·`commitLocalMemberImport`.
- **NOT_RUN**: 실기기·360/390/430 시각 확인, 관리자 403 E2E, 실제 CSV/XLSX 업로드. Bugbot: NOT_RUN (push/PR 없음).

### STEP09 P2-08 로컬 회원 검색 API (2026-12-02 KST, Composer, worktree `feat/local-p2-member-search`, base `origin/develop`)

| 항목 | 명령 | 결과 | 수치/비고 |
|---|---|---|---|
| lint | `source /workspace/jci-codex/env.sh && npm run lint` | PASS | api·gathering-mobile 포함 |
| typecheck | `npm run typecheck` | PASS | 전 워크스페이스 |
| test | `npm test` | PASS | domain **279** + api **83 files / 706 tests** (신규 `local-member-search.test.ts` 1건) |
| migrate | — | 없음 | 스키마 변경 없음 |

- 추가 API: `GET /api/local/:localId/members` — 로컬 ACTIVE 회원 검색(필드·YB/OB·커서 페이지), 공개범위에 따라 비공개 회사 정보는 결과·매칭 모두 제외, 분당 60회 제한.
- 모바일: `searchLocalMembers` (`apps/gathering-mobile/src/api/client.ts`).
- Bugbot: NOT_RUN (push/PR 없음).

### STEP09 P2-10 중복 후보 탐지·연결 제안 API (2026-12-02 KST, Composer, worktree `feat/local-p2-duplicate-link`, base `origin/develop` `5f5f288`)

| 항목 | 명령 | 결과 | 수치/비고 |
|---|---|---|---|
| lint | `source /workspace/jci-codex/env.sh && npm run lint` | PASS | api·gathering-mobile 포함 |
| typecheck | `npm run typecheck` | PASS | 전 워크스페이스 |
| test | `npm test` | PASS | api **90 files / 758 tests** (신규 `local-duplicates.test.ts` **5건**) |
| migrate | — | 없음 | 스키마 변경 없음 |

- 추가 API(읽기 전용, `members.manage`): `GET /api/local/:localId/admin/duplicate-candidates` (`autoMerge: false`, 최대 100그룹), `GET .../members/:membershipId/profile-link-suggestions` (`requiresAdminConfirmation: true`, 최대 10건), `GET .../unlinked-memberships` (커서 페이지, `limit`≤50).
- 연결 쓰기: 기존 `POST .../profile-link`만 사용(`identityVerified`+`verificationNote` 필수).
- 로컬 DB: worktree env 기준 `npm test` PASS(시드/픽스처는 테스트 자체 생성).
- Bugbot: NOT_RUN (push/PR 없음).

### STEP09 회원수첩 모바일 — P2-12 목록·상세 (2026-12-02 KST, Composer, worktree `feat/local-p2-memberbook-mobile`, base `origin/develop`)

| 항목 | 명령 | 결과 | 수치/비고 |
|---|---|---|---|
| lint | `source /workspace/jci-codex/env.sh && npm run lint` | PASS | api·gathering-mobile 포함 |
| typecheck | `npm run typecheck` | PASS | 전 워크스페이스 |
| test | `npm test` | PASS | domain **281** + api **86 files / 727 tests** (`local-member-search.test.ts` +1, `member-book-mobile.test.ts` +1) |
| migrate | — | 없음 | 스키마 변경 없음 |

- 모바일: `/(app)/local/members` 목록(검색 300ms·필드·YB/OB 칩·68×91 사진·커서 페이지·당겨서 새로고침·목록 행 연락처 한 줄), `/(app)/local/members/[memberProfileId]` 상세(3:4 사진·공개 필드만·`tel:`).
- API: `GET /api/local/:localId/members` — `q` 생략·빈 값(0~50자) 시 동일 로컬 ACTIVE 전원 목록(분류·공개범위·이름 정렬·커서 페이지). 응답 항목에 `phone`·`birthDate`·`joinedAt`·`memberNumber` 추가(연락처·생년월일은 `canViewPrivacyKey`와 상세 API 동일 규칙).
- 로컬 홈 승인(D) 회원수첩 타일·배너 → 목록. `app-menu` 하드웨어 뒤로: 목록→로컬 홈, 상세→목록.
- 빈 검색: 클라이언트 `q` 생략 → 서버 전체 명단. (제거: 기본 검색어 `이` hack).
- 실기기·Figma 360/390/430px 스크린샷 대조: NOT_RUN. Bugbot: NOT_RUN (push/PR 없음).

### STEP09 내 정보 편집 — P2-13 모바일 (2026-12-02 KST, Composer, worktree `feat/local-p2-myinfo-mobile`, base `origin/develop`)

| 항목 | 명령 | 결과 | 수치/비고 |
|---|---|---|---|
| lint | `source /workspace/jci-codex/env.sh && npm run lint` | PASS | api·gathering-mobile |
| typecheck | `npm run typecheck` | PASS | 전 워크스페이스 |
| test | `npm test` | PASS | domain **281** + api **90 files / 761 tests** (신규 `my-info-edit-mobile.test.ts` 8건, `gathering-local-ui`·`member-book-mobile` 갱신) |

- 모바일: `/(app)/local/me/edit` — 섹션별 저장(기본·주소 HOME/WORK/MAIL/GIFT·가족 동의·사업체 10개·공개·변경 이력), `MemberPhotoEditor`·`AddressSearchField`, 잠금 필드 안내, 나가기 dirty 확인.
- 로컬 홈 타일 `내 정보`·본인 상세 `편집` 진입.
- 클라이언트: `patchLocalMyProfile`·주소·가족·사업체·`getLocalMyProfileHistory`·`putLocalMyPrivacy`.
- 헬퍼·검증: `src/features/local/my-info-edit.ts` + 단위 테스트.
- 실기기·실제 사진 업로드·Figma 폭 스크린샷: NOT_RUN. Bugbot: NOT_RUN (push/PR 없음).

## 모임 설정 허브 통합 (feat/group-settings-hub, t150u)
- lint·typecheck PASS, API 테스트 729 PASS (신규 `gathering-group-name.test.ts`, `gathering-settings-hub.test.ts`; drawer·invalidation 갱신), 모바일 도메인 281 PASS. migrate 없음.
- 메뉴: 드로어 `모임 설정`·`관리`·`집행부` 3개 → `모임 설정` 1개(탭 기본 설정/집행부/회원·초대, 권한별 노출). `/manage`·`/officers` 는 설정 허브로 Redirect.
- 이름 변경: 기존 PATCH `/groups/:id`(GROUP_SETTINGS=협의회장만), 감사로그에는 이름 본문 없이 길이만 기록.
- 실기기(Android/iOS): NOT_RUN. Bugbot: NOT_RUN.

### STEP09 P2-10 관리자 UI (2026-12-02 KST, Composer, worktree `jci-wt-adm2` / `feat/local-p2-admin-ui-duplicates`, base `feat/local-p2-admin-ui-register`)

| 항목 | 명령 | 결과 | 수치/비고 |
|---|---|---|---|
| lint | `source /workspace/jci-codex/env.sh && npm run lint` | PASS | api·gathering-mobile 포함 |
| typecheck | `npm run typecheck` | PASS | 전 워크스페이스 |
| test | `npm test` | PASS | domain **281** + api **93 files / 782 tests** (신규 `admin-duplicates-mobile.test.ts` **6건**, `admin-member-mobile.test.ts` 허브 기대값 갱신) |

- 모바일: `/(app)/local/admin` 허브에서 **중복 회원·계정 연결** 활성화 → `duplicates` (세그먼트 **중복 후보**·**계정 연결**) · `link?membershipId=`.
- 중복 후보: 그룹별 사유 칩(회원번호/연락처/이름+생일), 연결됨 배지, 프로필 탭 시 `member-edit`로 수동 정정(병합 UI 없음).
- 계정 연결: 미연결 멤버십 목록·제안 수 배지·더 보기; 연결 화면에서 제안(신뢰도/사유 칩)·수동 검색·본인 확인 체크·메모·최종 확인 후에만 `POST profile-link`.
- 클라이언트(추가 전용): `adminListDuplicateCandidates`·`adminListUnlinkedMemberships`·`adminListProfileLinkSuggestions`·`adminListProfileLinkCandidates`·`adminPostMemberProfileLink`·`adminListProfileLinkHistory`.
- 헬퍼: `admin-duplicates.ts` (`canSubmitProfileLink`·`buildProfileLinkBody`·409 메시지).
- **NOT_RUN**: 실기기·360/390/430 시각 확인, dev 인증 관리자 성공 경로 E2E, 연결 해제. Bugbot: NOT_RUN (push/PR 없음).

## STEP09 병합 확인 (2026-12-02 19:50 KST)
- #134 P2-10 → develop `2534317`: 로컬 domain 281 + api 758 PASS, CI verify PASS(run 46862223640). Codex P2(unlinked-memberships 커서가 미반환 lookahead 행을 가리킴) 수정 + 1건 페이지 순회 회귀 테스트(수정 전 FAIL 확인).
- #135 P2-13 → develop `7917f6e`: domain 281 + api 762 PASS, CI verify PASS(run 46863186323). Codex P2 2건(섹션 저장 시 타 섹션 미저장 편집 유지, `beforeRemove` 이탈 확인) 반영.
- Dev JUSO: 인증된 dev 테스트 계정으로 `GET /api/local/address-search?keyword=고양시 장항동` → 200, `provider: juso`, total 1560(목 아님). 박스에서 JUSO 직접 호출이 빈 응답이던 것과 달리 dev API 경유는 정상.
- Dev 배포: `/health` 200, P2-10 관리자 경로 비인증 401(라우트 존재). 인증 관리자 성공 경로·S25 실기기·실제 사진 업로드: NOT_RUN. Bugbot: NOT_RUN(미사용).

## STEP09 관리자 UI 병합 확인 (2026-12-02 20:40 KST)
- #137 P2-09 관리자 UI → develop `e1391b3`: 로컬 lint·typecheck·domain 281 + api 776 PASS(신규 9), CI verify PASS(develop run 46869976502). Bugbot SKIPPED(UI 전용, 권한 로직 무변경).
- #138 P2-10 관리자 UI → develop `c948f60`: 로컬 lint·typecheck·domain 281 + api 783 PASS(연결 본문 빌더 부정 테스트, POST가 확인 핸들러 한 곳에서만 호출됨을 검증하는 소스 테스트 추가), CI verify PASS(develop run 46872887269). Bugbot SKIPPED.
- NOT_RUN: S25 실기기, 360/390/430 시각 확인, 실제 파일 업로드 E2E, dev 인증 관리자 성공 경로, 실제 사진 업로드(dev R2).

### STEP10 P3-01 로컬 디자인 토큰·IdPhoto3x4 (2026-12-02 KST, Composer, worktree `jci-wt-p301`)
- lint·typecheck PASS, domain 281 + api 94 files / 788 tests PASS(신규 `local-tokens-mobile.test.ts` 5건: Figma hex 일치, 목록·상세 사진 크기 유지, 3:4 헬퍼, MemberPhoto→IdPhoto3x4 위임, navy hex 단일 정의). CI verify PASS(run 46874426820, 코드 커밋 256dd77).
- NOT_RUN: 360/390/430 시각 비교(P3-06), 실기기. Bugbot SKIPPED(저위험 UI 리팩터).

## STEP10 P3-02~P3-04 병합 확인 (2026-12-02 21:35 KST, Composer)
- #141 P3-02 → develop `0886274`: lint·typecheck PASS, domain 281 + api 793(신규 5), CI verify PASS(run 46877198323), Codex 지적 0건.
- #142 P3-03 → develop `a614b55`: api 791→792(신규 pure fn·a11y·fullText), CI verify PASS(run 46878203543). Codex P2 1건(LabelRow 4줄 말줄임으로 도움 제공/요청 잘림) → `fullText` 속성으로 수정+소스 테스트. 가입일 '가입 ' 접두어 유지(날짜 모호성 방지).
- #143 P3-04 → develop `373683d`: api 805(신규 12), CI verify PASS(run 46879651224), Codex 지적 0건. 헤더 제목·하드웨어 뒤로가기 추가.
- Bugbot: 세 PR 모두 SKIPPED(저위험 UI). NOT_RUN: 360/390/430 시각 비교(P3-06), 실기기, 역대회장 실데이터(P4-05).

## STEP10 P3-05 병합 확인 (2026-12-02 21:55 KST, Composer)
- #145 P3-05 → develop `f30e1fb`(squash): lint·typecheck PASS, domain 281 + api 810 PASS(`my-info-edit-mobile.test.ts` 10: 사진 헬퍼·원시 hex 금지·detail 사진·a11y 소스 테스트). CI verify PASS(run 46882399965, head `4ea8505`), Codex 지적 0건. Bugbot SKIPPED(저위험 UI).

## STEP10 P3-06 360/390/430 웹 시각 확인 (2026-12-02 21:55 KST)
- 방법: worktree 에서 `npx expo export -c --platform web`(Metro 캐시 `-c` 필수 — 다른 체크아웃에서 만든 캐시가 expo-router 앱 루트를 잘못 가리켜 "No routes found" 발생; 앱 전용 의존성 `expo-image-picker` 등은 worktree 루트 node_modules 에 복사해야 해석됨) → 정적 서버 + Playwright(시스템 Chrome, `CHROME_PATH`) + `**/api/**` 목 응답(전부 가상 데이터, 실서버·실데이터 미사용, 토큰은 localStorage 가짜 값).
- 결과: 홈·회원수첩·회원 상세·역대회장·내 정보 편집 5화면 × 360/390/430 = 15장, `scrollWidth > clientWidth` 0건, 페이지 오류 0건. 캡처는 박스 `/workspace/jci-codex/p306-shots/`(저장소 미포함).
- 수정(코드 리뷰+스크린샷): 회원수첩 구분 칩 `minWidth:100`+wrap 으로 360px 에서 2줄 → 한 줄 3등분, 역대회장 빈 상태 좌측 여백 추가. 신규 소스 테스트 반영, domain 281 + api 809 PASS(수정 PR 브랜치).
- 미수행(NOT_RUN): Figma 이미지와 픽셀 단위 대조(Figma 에는 내 정보 편집 전용 프레임 없음), S25 실기기, 역대회장 4열 그리드 실데이터 화면(데이터 없음 → 빈 상태만 캡처, 4열 폭 계산은 단위 테스트), 앱 상단 크롬(☰ 내 로컬)과 화면 네이비 헤더가 이중으로 보이는 구조는 기존 AppChrome 설계로 이번에 변경 안 함.
- 관찰(미수정): 내 정보 편집 사진 블록 폭이 120px 라 '사진 선택/삭제' 버튼이 세로로 쌓임(기능 이상 없음).

## STEP11 P4-01 연도별 직책 구조 (2026-12-02 22:10 KST, Composer, worktree `jci-wt-p401`)
- lint·typecheck PASS, domain 281 + api 97 files / 820 tests(신규 `local-positions.test.ts` 10건: 권한·중복 409·동시 생성 경합(advisory lock)·seed 정리 순서·검증·비활성·연도 슬롯 upsert·타 로컬 404·감사 로그에 값 없음, 마이그레이션 추가형 검사 1건). Codex P2 2건(직책명 동시성, seed FK 순서) 수정. 부하(load 40~150)로 `local-member-search` 1건이 타임아웃 → 단독 재실행 PASS.
- NOT_RUN: dev 서버 인증 호출(병합 후 배포 시 확인), 모바일 UI(P4-07), 운영 DB 적용(별도 승인). Bugbot SKIPPED(권한 가드는 기존 `positions.manage` 재사용, 개인정보 없는 구조 데이터).
- 알려진 한계: 직책명 중복 방지는 서비스 레이어(DB 유니크 없음, 기존 데이터 충돌 회피) → 동시 요청 경합 가능성은 관리자 전용 저빈도라 수용.

## #147 dev 배포 검증 (2026-12-02 22:30 KST)
- 마이그레이션 `20261208000000_local_position_structure` 검토: CREATE TYPE 2개, `ALTER TABLE PositionMaster ADD COLUMN ... NOT NULL DEFAULT` 3개, `CREATE TABLE PositionYearSlot`(+유니크·인덱스·FK RESTRICT)뿐. DROP·타입 변경·데이터 UPDATE 없음 → 추가형이며 기존 행은 기본값으로 채워짐. `gathering-migration-additive` 테스트에 검사 추가됨.
- Railway jci-korea development `api` 배포 `7183acef`(develop `f200f77`) SUCCESS. 배포 로그: dev Postgres에 34개 마이그레이션 중 신규 1건 적용 완료. `GET https://api-development-46a6.up.railway.app/health` → 200 `{"ok":true}`.
- production 환경·운영 DB는 건드리지 않음(운영 적용은 별도 승인·백업 후).
- NOT_RUN: dev 서버 인증 호출(직책 API), 모바일 UI.
| 2026-12-15 | #168 P6-03 조항 검색·05 화면 | verify-wt + Actions | PASS (head `79909db`, run 49508424168) | Codex P2 2건 수정 후 병합 `c0d255d`. Dev `api` `a508bb93`·admin `e6377564` SUCCESS, 신규 마이그레이션 없음, `/health` 200(18:40 KST) |
| 2026-12-15 | #169 P6-04 로컬 공지 | verify-wt + Actions | PASS (head `5d2c5ea`, run 49512714675) | Codex P2 1건 수정 후 병합 `f10027e`. Dev `api` `a19f1527`·admin `df7c3fa2` SUCCESS, 마이그레이션 `20261217000000_local_notice_audience` 적용, `/health` 200(19:02 KST) |
| 2026-12-15 | P6-05 로컬 일정·전체 일정 | verify-wt + Actions | 이 PR 검증·병합 후 기록 | 마이그레이션 `20261218000000_local_event_description`, 가상 데이터만 |
