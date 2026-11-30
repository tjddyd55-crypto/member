# TEST RESULTS

형식: 날짜(KST) · 대상 · 명령/방법 · 결과(PASS/FAIL/NOT_RUN) · 증빙.
실기기 QA는 실제 기기에서 확인한 경우만 PASS. 에뮬레이터·정적 검사는 별도 표기.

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
| 2026-11-30 | 원격 CI | — | NOT_RUN | 로컬 커밋만, push 없음 |

## PR #78 Bugbot 수정 (develop 동기화)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | Bugbot 3건 회귀 | `npm run test -w @member/api -- gathering-ledger-present gathering-sponsorships gathering-home-summary gathering-finance gathering-entitlement-paths` | PASS | 55개(S4 kind PATCH·행사 영수증 mismatch·entitlement 링크 차단) |
| 2026-11-30 | API typecheck | `npm run typecheck -w @member/api` | PASS | 종료 코드 0 |
| 2026-11-30 | API lint | `npm run lint -w @member/api` | PASS | 종료 코드 0 |
| 2026-11-30 | 원격 CI | — | NOT_RUN | 로컬 커밋만, push 없음 |

## PR #79 Bugbot 수정 (carryOverSourceYear 유지)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | Bugbot 1건 회귀 | `npm run test -w @member/api -- gathering-ledger-present` | PASS | 11개(S4 이월 라벨 PATCH 시 `carryOverSourceYear` 유지) |

## HA-08 모바일 회계 메인

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | lint·typecheck | `npm run lint && npm run typecheck` | PASS | 종료 코드 0 |
| 2026-11-30 | 전체 테스트 | `npm test` | PASS | API 419개(신규 `gathering-accounting-main-ui` 9개, `gathering-fiscal-year-ui` 갱신) |
| 2026-11-30 | 빌드 | `npm run build` | PASS | shared·contracts·gathering-domain·api |
| 2026-11-30 | preview 360/390/430 | `node /workspace/jci-codex/preview/run-ha08-preview.mjs` | NOT_RUN | expo web 캡처 미연결. DB 임시 스키마 migrate·DROP만 확인 |
| 2026-11-30 | Figma PNG 대조 | — | NOT_RUN | preview 캡처 없음 |

## PR #80 Bugbot 수정 (HA-08 모바일 장부)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-11-30 | Bugbot 4건 회귀 | `npm run test -w @member/api -- gathering-accounting-main-ui gathering-fiscal-year-ui gathering-finance-amount-ui` | PASS | 38개 |
| 2026-11-30 | 모바일 타입 | `npm run typecheck -w @member/gathering-mobile` | PASS | 종료 코드 0 |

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

## PR #90 검토 후속 (executor, 2026-12-01)

| 날짜(KST) | 대상 | 방법 | 결과 | 증빙 |
|---|---|---|---|---|
| 2026-12-01 01:49 KST | 홈·회계 UI + DB | 전체 `npm test` (포함 `gathering-ledger-present`·`gathering-sponsorships`·`gathering-finance`·`gathering-home-summary`) | PASS | 62 files / 474 tests, DB 127.0.0.1:55432 |
| 2026-12-01 01:53 KST | 타입·린트·빌드 | `npm run build -w @member/contracts` 후 gathering-mobile typecheck / `npm run lint` / `npm run build` | PASS | 종료 코드 0 |
| 2026-12-01 | 읽기 전용·연도 전달 | `years/[year]`는 CLOSED만, `canWrite={false}`·`readOnly`·`yearOverride`. 장부/회비/영수증(첨부·연결)은 `writable`/`!closed`. 행사 장부는 `?year=` + `yearClosed`로 쓰기 차단. `finance/add`는 현재 연도만 쓰며 마감이면 등록 UI를 막음 | OK | 서버 409(마감)도 유지. 올해 행사 장부(year 없음)는 기존 동작 |
| 2026-12-01 | Cursor Bugbot (PR #90) | 자동 리뷰 | SKIPPED/NOT_RUN | t141u/D-21: 서버·스키마·권한·결제 변경 없음. 읽기 전용·연도 전달은 실행기 코드 리뷰+로컬 DB 테스트+CI를 게이트로 사용. `bugbot run` 미게시 |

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
