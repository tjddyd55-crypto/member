# STEP 18 오류·갭 보고서

- 작성: 2026-12-16 KST · develop `bd863c8`(#184) 기준 · 운영(main)은 변경하지 않았다.
- 근거: `docs/agent/TASK_QUEUE.md`, `BLOCKERS.md`, `TEST_RESULTS.md`, `docs/gathering/19`, `20`, `p804-release-readiness.md`, 코드 TODO/FIXME 검색, lint(=tsc --noEmit)·typecheck, 전체 테스트, `npm audit`.

## 기준선 검증 결과 (로컬 worktree)
| 항목 | 결과 |
|---|---|
| lint (api·mobile·gathering-mobile tsc --noEmit) | PASS, 경고 0 |
| typecheck | PASS, 경고 0 |
| 전체 테스트 | PASS — 281 + 1044 tests, 실패·건너뜀 0 |
| develop CI `verify` (bd863c8) | success |
| 코드 TODO/FIXME | 1건 (실제 SMS 어댑터, 승인 대기) |

## 항목 목록
| ID | 구분 | 내용 | 분류 | 처리 |
|---|---|---|---|---|
| G-01 | 승인 대기 | P7-03 Android/iOS 빌드 검증 | BLOCKED (유료 EAS 빌드 승인) | 보류 |
| G-02 | 최종 QA | P8-03 실기기 QA, 기존 단계별 실기기·시각 확인 NOT_RUN, GI 시나리오 13 | DEFERRED_TO_FINAL_QA | 개발 완료 후 한 번에 |
| G-03 | 승인 대기 | P8-05 휴대폰 본인 확인 (B-003) | BLOCKED (유료 인증 승인) | mock/미구현 유지 |
| G-04 | 승인 대기 | 실제 문자 발송·업체 어댑터 (P6-07, B-010, `apps/api/src/modules/local/sms-adapter.ts` TODO) | BLOCKED (실문자 승인) | mock 유지 |
| G-05 | 승인 대기 | 이용권 실제 결제/PG | BLOCKED (실결제 승인) | 정책만 구현, 결제 미연동 |
| G-06 | 환경 | dev 인증 관리자 성공 경로 스모크 (B-007) | NOT_RUN | dev SUPER_ADMIN 테스트 계정 필요 |
| G-07 | 환경 | iOS 실기기·App Store 검증 수단 (B-011) | BLOCKED | iPhone 또는 대체 수단 필요 |
| G-08 | 결정 대기 | 모임 회계연도 기준 표기 불일치 (B-012, D-OPEN-8: 12/24~12/23 vs 코드 1/1~12/31) | 사용자 확인 전 현행 유지 | 결정 필요 |
| G-09 | 의존성 | `npm audit` 전체 99건(critical 4·high 20·moderate 74), 운영 의존성 95건(critical 2·high 19). 직접 의존성: fastify, prisma, expo-router, zod, vite, vitest | 보안 갭 | 일부는 `npm audit fix`로 가능하나 lockfile 대규모 변경·expo 패키지 재배치 동반. 메이저 필요: expo 58, zod 4, vitest 5. → 별도 PR·승인 후 진행 권장 (이번 결함 수정 범위 밖) |
| G-10 | 문서 | `docs/gathering/20` 156행 "로컬 일정/행사 API는 PHASE 6(P6-05) TODO" — P6-05는 #170으로 DONE | 문서 오래됨 | 문서 정정 |
| G-11 | 문서/상태 | TASK_QUEUE STEP02/#103 행이 REVIEW로 남아 있음(실기기는 NOT_RUN) | 문서 상태 정리 | 문서 정정 |
| G-12 | 정리 | 열린 기존 PR #109, #11, #22, #23 처리 방침 미정 | 사용자 확인 | 결정 필요 |
| G-13 | 검증 제외 | Figma 픽셀 대조, Bugbot | NOT_RUN (방침) | 유지 |

## 코드로 고칠 수 있는 결함
- 이번 점검에서 lint·typecheck·전체 테스트 실패나 테스트로 드러난 기능 결함은 없었다.
- 코드 변경 없이 정리할 수 있는 것은 문서 항목 G-10, G-11뿐이다.
- G-09(의존성 취약점)는 코드 동작 결함은 아니지만 보안 갭이다. 변경 범위가 커서 이번 STEP 19에서는 하지 않고 별도 판단을 요청한다.

## 확인하지 못한 것
- 실기기·시각 QA, dev 인증 관리자 경로, 운영 환경(미접속)

## STEP 19 수정 · STEP 20 재검증 (2026-12-16 KST)
| ID | 수정 | 결과 |
|---|---|---|
| G-10 | docs/gathering/20 156행에 P6-05 DONE(#170) 반영 | 문서 정정 |
| G-11 | TASK_QUEUE STEP02/#103 상태를 DONE(develop 37d9b31) · 실기기 NOT_RUN으로 정정 (PR #104 병합 확인) | 문서 정정 |
| G-09 | 의존성 취약점: 메이저 없이 가능한 항목만 overrides로 수정(아래 G-09 절) | 부분 완료 |
| G-01~G-08, G-12, G-13 | 승인 대기·최종 QA·사용자 결정 항목 | 변경 없음 |

- 코드 결함 수정: 없음 (기준선에서 기능 결함 없음).
- STEP 20 재검증: lint PASS, typecheck PASS, 전체 테스트 PASS (281 + 1044).

## G-09 의존성 취약점 부분 수정 (2026-12-16 KST)
- 사용자 결정: 메이저 업그레이드 없이 고칠 수 있는 것만 dev에서 먼저 수정.
- 방법: 루트 package.json `overrides`에 동일 메이저 패치 버전 지정. `npm audit fix`는 prisma 다운그레이드(6.19.3→6.12.0)와 expo 패키지 재배치를 일으켜 쓰지 않음.
- 추가 overrides: cross-spawn ^7.1.2, shell-quote ^1.12.0, brace-expansion@1 ^1.1.22, brace-expansion@5 ^5.0.12, ws@6 ^6.2.8, ws@7 ^7.5.15, ws@8 ^8.23.2, js-yaml@3 ^3.15.3, nanoid@3 ^3.3.20, source-map-js ^1.3.0, semver@6 ^6.3.2, semver@7 ^7.8.6, fast-uri@3 ^3.1.9, fast-uri@4 ^4.2.4, glob@13 ^13.0.7, fastify ^5.12.10, vite ^7.3.8, effect ^3.22.6, postcss ^8.5.23, terser ^5.51.3, node-forge ^1.4.5.

| 구분 | 수정 전(현재 측정) | 수정 후 |
|---|---|---|
| 전체 | 100 (critical 4, high 20, moderate 75, low 1) | 68 (critical 2, high 10, moderate 56) |
| 운영 의존성 | 96 (critical 2, high 19, moderate 74, low 1) | 84 (critical 0, high 10, moderate 74) |

(STEP18 보고서 작성 당시 기준선은 전체 99·운영 95였고, 이후 audit DB 갱신으로 현재 측정값은 100·96이다.)

남은 항목과 이유:
- critical: vitest, tinypool — 수정은 vitest 4.1.11 이상(메이저). 개발 의존성.
- high: zod — zod 4 메이저 필요.
- high: prisma, @prisma/config, deepmerge-ts — deepmerge-ts 수정본은 8(메이저), prisma 6.19.3이 6.x 최신. audit fix의 6.12.0 다운그레이드는 위험해 제외.
- high: tar — 수정본 8 메이저(expo CLI 개발 도구).
- high: image-size — 수정본 2.0.3 이상(메이저), metro 의존.
- high: decode-uri-component, query-string, @react-navigation/core, expo-router — 수정본 decode-uri-component 0.5.1은 ESM 전용이라 query-string 7의 `require`가 실패함을 확인, 제외. expo-router 58은 메이저.
- moderate: expo·react-native 계열 — 전이 경로가 expo 58 / react-native 0.89 메이저 업그레이드를 요구. SDK 호환 유지를 위해 제외.
- 상태: 부분 완료(메이저 필요 항목은 별도 승인 후 진행).
