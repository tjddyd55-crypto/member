# PROGRESS

증빙(PR·커밋·테스트)이 있는 완료 항목만 기록한다.

PR마다 Bugbot 결과는 `TEST_RESULTS.md` 「Bugbot 기록」에 `RUN(once)` / `SKIPPED(사유)` / `NOT_RUN`으로 남긴다(D-21).

## STEP14 / GLOBAL INVITATION 연동 (2026-12-16 KST)
- #173~#177 및 INV-F PR develop 병합, GI #8·#9·#10 `chore/cleanup-legacy` 병합. STEP14 코드 DONE. 실기기 DEFERRED_TO_FINAL_QA.

## STEP13 / PHASE 6 정관·소통 (2026-12-08 KST)
| 날짜(KST) | 항목 | 증빙 |
|---|---|---|
| 2026-12-08 | P6-01 정관 장·조·항·호 구조, 버전, 시행일 API. 기존 Document* 추가형 확장. 회원은 게시된 현행 버전만 조회. 2016 정관 본문 미수록 | #166 병합 `b1d83e1`, CI run 47881812025, Dev api `6787d787`·admin `11de48ad`, 마이그레이션 `20261215000000_local_bylaw_structure` 적용, `/health` 200(02:51 KST) |
| 2026-12-08 | P6-02 PDF 텍스트 추출→검수 대기→게시. 지정 페이지만 추출, 원문 페이지 대조, 성공 시 PENDING_REVIEW. 수첩 PDF·2016 본문 미수록 | #167(P6-02) |
| 2026-12-15 | P6-03 조항 검색 API(게시·현행 정관만) + 05 전자 정관 모바일 화면(현역/특우 탭·검색·장 카드·개정 이력). 홈 타일 연결. 마이그레이션 없음 | #168(P6-03) |
| 2026-12-15 | P6-04 로컬 공지 API(게시 상태·대상 ALL/YB/OB·고정) + 모바일 공지 화면·관리자 작성/게시/삭제. 추가형 마이그레이션 `20261217000000_local_notice_audience` | #169(P6-04) |
| 2026-12-15 | P6-05 로컬 일정 API + 전체 일정(로컬+모임) 통합 조회 + 모바일 일정 화면. 추가형 마이그레이션 `20261218000000_local_event_description` | 이 PR(P6-05) |
| 2026-12-15 | P6-06 로컬 자료실(폴더·파일, 권한 다운로드) + 정관 원본 PDF 보기. 추가형 마이그레이션 `20261219000000_local_library` | #171(P6-06) 병합 `18b8bb6` |
| 2026-12-15 | P6-07 로컬 문자: 대상(전체/현역/특우/개별)·미리보기·이력·예약 기록·비용 안내(단가 미정)·수신동의. 어댑터 기본 비활성, mock만. 실발송·업체 연동 없음. 추가형 마이그레이션 `20261220000000_local_sms` | 이 PR(P6-07) |

## STEP11 / PHASE 4 직책·역대회장 (2026-12-07 KST)
| 날짜(KST) | 항목 | 증빙 |
|---|---|---|
| 2026-12-07 | P4-02 기본 직책 멱등 생성 API(`POST /api/local/:localId/positions/defaults`). 연도 lock(`local-position-year:<localId>:<year>`)으로 기본값 생성·수동 슬롯 쓰기 직렬화. 불안정하던 P4-01 테스트(cuid 안의 `010` 오탐)를 전화번호 패턴으로 한정 | PR #149 → develop `14f0d2a`, CI verify PASS |
| 2026-12-07 | P4-03 연도별 직책 배정·변경·공석(`.../years/:year/assignments`)·직전회장 후보 제안(자동 배정 없음). 복수 직책 허용, 정원·중복 검증, 변경·삭제는 lock 후 재조회, 개명된 직전회장 인식 | PR #150 → develop `6d0ab10`, CI verify PASS |
| 2026-12-07 | P4-04 연도 복사(`POST .../years/:toYear/copy-from/:fromYear`, 기본은 슬롯만, 배정은 `includeAssignments`)·변경 이력(`GET .../positions/history`, AuditLog 기반, 필터·cursor, 스캔 상한 시 cursor 반환) | PR #151 → develop `7d053c8`, CI verify PASS |
| 2026-12-07 | P4-05 역대회장 조회 API(`GET /api/local/:localId/presidents?kind=active|ob`, 연임 병합, 대수는 관리자가 입력한 `termNumber`만 사용·없으면 null)와 모바일 `loadPresidents` 연결. 마이그레이션 `20261209000000_position_assignment_term_number`(nullable 컬럼 추가, 추가형). 리뷰 반영 2건: 회장 배정 회원 교체 시 대수 미지정이면 `termNumber` 초기화, 모바일 `sortByTerm` 을 연도 우선 정렬로 수정(Codex P2). 실데이터·샘플 없음 | PR #152 → develop `1363de6`, CI verify PASS(head `17513f9`, run 47824753839). Dev `api` 배포 `cf1f51ee` SUCCESS·마이그레이션 적용 로그 확인, `/health` 200(운영 미적용) |
| 2026-12-07 | P4-06 회원별 직책 이력·조직/연도별 명부 읽기 전용 API(`position-roster.ts`, localMemberGuard)와 모바일(회원수첩 상세 이력 섹션, `PositionRosterPane`, `/local/members/roster`). 조직/연도·회원 전환 시 요청 시퀀스로 stale 응답 무시(리뷰 반영). 마이그레이션 없음 | PR #154 → develop `3a3a2a2`, CI verify PASS(head `66bf676`, run 47830803607). Dev 배포 SUCCESS(api·gathering-admin), `/health` 200 |
| 2026-12-07 | P4-07 관리자 직책·역대회장 관리 화면(`/local/admin/positions`, 허브 메뉴 추가): 현역/특우·연도 슬롯·배정 추가/변경/해임, 기본 직책 생성, 연도 복사, 직전회장 후보 표시(자동 배정 없음), 변경 이력, 회장 직책에서만 대수(1~999, 선택) 입력·해제(입력 없으면 추정 안 함). 서버·스키마 변경 없음, 테스트는 가상 이름만. Codex P2 3건 반영: 연도·조직 변경 시 폼 초기화·로딩 중 행 조작 잠금, 회원 교체 시 이전 대수 미승계(termNumber 생략), 회장 판별을 연도 슬롯이 아닌 마스터(positionId) 기준으로 | PR #155 → develop `6a59d50`, CI verify PASS(head `aeb762d`, run 47837306365). 마이그레이션 없음. Dev 두 서비스(api·gathering-admin) 배포 SUCCESS(`9b41f067`·`af593777`), `/health` 200(2026-12-07 23:10 KST), 운영 미적용 |

## STEP12 / PHASE 5 인계 (2026-12-07 KST)
| 날짜(KST) | 항목 | 증빙 |
|---|---|---|
| 2026-12-07 | P5-01 직책과 분리된 권한 부여 기록 `LocalPermissionGrant`(권한 키·부여자·기간·해지). 권한 판정: LOCAL_OWNER 전체, `admin.grant` 는 소유자만(그랜트로 부여 불가), LOCAL_ADMIN 은 전환기 호환으로 기존 폭 유지(P5-04 에서 정리), MEMBER 는 유효 그랜트(미해지·기간 내)만. 소유자 전용 부여/해지(soft)/조회 API, advisory lock, 감사로그(`LOCAL_PERMISSION_*`). Codex P2 2건 반영: 기간 겹침 중복 방지, 목록 DB 필터+cursor 페이지네이션 | PR #157 → develop `99f1027`, CI verify PASS(head `3ad87d3`, run 47845038111). 마이그레이션 `20261210000000_local_permission_grant`(DDL만) Dev 배포 `ebfa510d`·`4efedc1f` SUCCESS·적용 로그 확인, `/health` 200. 운영 미적용 |
| 2026-12-07 | P5-02 차기 회장 지정(소유자)→후보 본인 수락/거절→소유자 취소·수정, 차기 회장단 사전 구성 읽기 전용 preview(배정은 기존 직책 배정 API 로 targetYear 에 생성, 자동 배정 없음). 권한·역할은 바꾸지 않음(전환은 P5-04). 후보는 자기 지정만 조회, 전이는 조건부 updateMany, 감사로그(`LOCAL_SUCCESSOR_*`, 이름·연락처 없음) | PR #158 → develop `559ac05`, CI verify PASS(head `af93997`, run 47848094341). 마이그레이션 `20261211000000_local_successor_plan`(DDL만) Dev `api` 배포 `88c1e315` SUCCESS·적용 로그 확인, `/health` 200(2026-12-08 00:03 KST). 운영 미적용 |
| 2026-12-08 | P5-03 사무국장 지정(소유자, 해당 연도 사무국장 배정 + P5-01 그랜트 기본 `members.manage`·`positions.manage`, 역할은 MEMBER 유지)과 명부 확정. 확정 권한 설정 `rosterConfirmRequires`(기본 PRESIDENT, D-OPEN-1). SECRETARY_GENERAL 이면 해당 연도·조직 사무국장도 확정 가능. 해지는 소유자만. 권한·역할 전환 없음(P5-04) | PR #159 → develop `6eea7e5`, CI verify PASS(head `0d67338`, run 47852640966). 마이그레이션 `20261212000000_local_secretary_roster`(DDL만) Dev `api` 배포 `e6da055c`·gathering-admin `873d7292` SUCCESS·적용 로그 확인, `/health` 200(2026-12-08 00:25 KST). 운영 미적용 |
| 2026-12-08 | P5-04 효력일 권한 전환: ACCEPTED+ACTIVE plan 의 `effectiveDate` 도래 시 요청으로 평가·적용(`apply`/`evaluate`). LOCAL_OWNER 이전(이전 소유자 MEMBER, 후보 OWNER), 연임은 역할 유지. OB plan 은 소유권 불변. 실패 시 트랜잭션 롤백으로 역할·플래그 불변. 적용 후 `permissionGrantsEnforced=true`(LOCAL_ADMIN 일괄 권한 종료, 기존 LOCAL_ADMIN 은 grantable 키 그랜트 보완). `admin.grant` 는 계속 소유자만 | PR #160 → develop `189f0e1`, CI verify PASS(head `601cb93`, run 146762342099). 마이그레이션 `20261213000000_local_handover_apply`(DDL만) Dev `api` 배포 `682b0142`·gathering-admin `36756265` SUCCESS·적용 로그 확인, `/health` 200(2026-12-08 00:47 KST). 운영 미적용 |
| 2026-12-08 | P5-05 일반 인계 실패·취소 시 역할·권한 불변을 테스트로 고정. 비상 인계는 소유자 또는 본사 SUPER_ADMIN 요청 후 **기존 SUPER_ADMIN+CSRF 승인**으로만 소유권 이전(새 본사 역할 없음). 거절·취소는 권한 불변. 승인 시 OPEN ACTIVE successor plan 은 CANCELLED. 감사로그(요청/승인/거절, 이름·연락처 없음) | PR #161 → develop `4f534ce`, CI verify PASS(head `7d50090`, run 47861205867). 마이그레이션 `20261214000000_local_emergency_handover`(DDL만) Dev `api` 배포 `cfa96728`·gathering-admin `6aa04763` SUCCESS·적용 로그 확인, `/health` 200(2026-12-08 01:06 KST). 운영 미적용 |
| 2026-12-08 | P5-06 인계 모바일(1): 로컬 전용 허브 `/(app)/local/handover`(모임 `groups/.../handover`·차기 협의회장 화면과 분리), 차기 회장 지정·수락·거절·취소·효력일·미리보기. 홈·관리 허브에서 진입 | PR #162 → develop `1915573`, CI verify PASS(head `d29ae66`, run 47865559278). Dev `api` 배포 `d22e5d28`·gathering-admin `2c9d43f3` SUCCESS, 신규 마이그레이션 없음, `/health` 200(2026-12-08 01:30 KST). 운영 미적용 |
| 2026-12-08 | P5-06 인계 모바일(2): 권한 부여 관리 화면 `/(app)/local/handover/permissions`. 검색 응답에 ACTIVE `membershipId` 추가. 소유자만 부여·철회 | PR #163 → develop `a918c29`, CI verify PASS(head `81ac395`, run 47869099778). Dev `api` 배포 `450dd1bc`·gathering-admin `5bb721db` SUCCESS, 신규 마이그레이션 없음, `/health` 200(2026-12-08 01:47 KST). 운영 미적용 |
| 2026-12-08 | P5-06 인계 모바일(3): 사무국장 지정·명부 확정 화면 `/(app)/local/handover/secretary` | PR #164 → develop `3aeba78`, CI verify PASS(head `58b7bf0`, run 47874179743). Dev `api` 배포 `9bd86a71`·gathering-admin `699c3211` SUCCESS, 신규 마이그레이션 없음, `/health` 200(2026-12-08 02:11 KST). 운영 미적용 |
| 2026-12-08 | P5-06 인계 모바일(4)·STEP12 코드 완료: 인계 적용·비상 인계 요청 화면 `/(app)/local/handover/apply`. 본사 승인은 gathering-admin만 | PR #165 → develop `1448516`, CI verify PASS(head `ce4f5c3`, run 47877587457). Dev `api` 배포 `c4bf6ff4`·gathering-admin `ca0763ee` SUCCESS, 신규 마이그레이션 없음, `/health` 200(2026-12-08 02:26 KST). 운영 미적용 |




## P1-09 내 로컬 모바일 (STEP08, 2026-12-02 KST)
| 날짜(KST) | 항목 | 증빙 |
|---|---|---|
| 2026-12-02 | 드로어 `내 로컬` 진입, `GET /api/local/me` A/B/C/D UI, 거절 후 재요청, Figma 01 토큰·타일 6개(준비 중), API `localMe`/`requestLocalJoin`/`cancelLocalJoin`, `gathering-local-ui.test.ts` | `feat/local-p1-09` 로컬 커밋, `TEST_RESULTS.md` STEP08 |

## AUTH-106 모임 앱 세션 복구 (Issue #106)
| 날짜(KST) | 항목 | 증빙 |
|---|---|---|
| 2026-12-01 22:15 | AUTH-106 REVIEW. 최초 `refreshMe` 실패와 refresh의 모든 비정상 HTTP가 토큰을 지우던 경로를 고쳤다. 네트워크 단절, 시간 초과, 429, 5xx, 깨진 본문, 일반 403은 토큰을 유지하고 다시 시도 화면을 보인다. 세션을 지우는 경우는 refresh의 `401 INVALID_REFRESH`, `403 USER_BLOCKED`, 리프레시 토큰 누락, 갱신 직후 `401 UNAUTHORIZED`, 사용자 로그아웃뿐이다. 서버·DB 변경 없음. DONE으로 올리지 않는다 | `session-recovery.ts`, `refresh-session.ts`, `AuthProvider.tsx`, `gathering-session-recovery.test.ts`, `TEST_RESULTS.md` |
| 2026-12-02 14:01 | STEP03/#106 (PR #108). 늦은 401·로그아웃 경합 epoch 가드, 로그아웃 로컬 우선·서버 revoke timeout, `SESSION_CHANGED`, 딥링크 부팅 순수 로직. 서버 인증 정책 변경 없음. push·Bugbot 없음 | `client.ts`, `logout-session.ts`, `post-boot-navigation.ts`, `AuthProvider.tsx`, `app/index.tsx`, `gathering-session-recovery.test.ts`, `TEST_RESULTS.md` STEP03 |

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
| 2026-11-30 21:46 KST | PR #77 Bugbot 반영(Composer): 행사 장부 `receiptCount` OR 중복 제거, 찬조 삭제 시 첨부 소프트삭제·다운로드 404·쿼터 제외, `recentEvent`에 회계연도 `endsAt` 상한. 회귀 테스트 3건 추가 | `ledger.ts`, `sponsorships.ts`, `sponsorship-attachments.ts`, `home-summary.ts`, `TEST_RESULTS.md` |
| 2026-11-30 21:51 KST | PR #77 merge commit으로 `release/gathering-ha`에 병합(`1f845e3`, head `c2bb249`). CI `verify` PASS(run 46421935993) | https://github.com/tjddyd55-crypto/member/pull/77 |
| 2026-11-30 22:05~22:13 KST | PR #78 Bugbot 후속(Composer, PR #79): 거래 수정 시 `kind` 불변·`carryOverSourceYear` 유지, 영수증-거래 행사 일치(`RECEIPT_EVENT_MISMATCH`), 링크 `assertGatheringWritable` | `transactions.ts`, `receipts.ts`, `gathering-ledger-present.test.ts`, `gathering-entitlement-paths.test.ts`, `TEST_RESULTS.md` |
| 2026-11-30 22:19 KST | PR #79 merge commit으로 `release/gathering-ha`에 병합(`aea0932`, head `4b9c35d`). CI `verify` PASS(run 46426358110) | https://github.com/tjddyd55-crypto/member/pull/79 |
| 2026-11-30 22:26 KST | develop 동기화 PR #78 merge commit `3861b27` | https://github.com/tjddyd55-crypto/member/pull/78 |
| 2026-11-30 22:32 KST | HA-08 REVIEW: 모바일 회계 메인(Figma `5:2`). `FiscalYearTabs` 제거·`presentTotals` 요약·4탭·필터·통합 장부 행·지난 기록 라우트. UI 테스트·`ledger-view` 매핑. lint·typecheck PASS. preview 캡처 NOT_RUN(expo web 미연결) | `AccountingMainPane.tsx`, `ledger-view.ts`, `gathering-accounting-main-ui.test.ts`, `TEST_RESULTS.md` |
| 2026-11-30 22:43 KST | PR #80 Bugbot 4건(Composer): 장부 빈 목록 재요청 제거·요청 세대 무시·거래 탭 수정·삭제 복구·`receiptMime` 공유 | `AccountingMainPane.tsx`, `receipt-mime.ts`, `gathering-accounting-main-ui.test.ts`, `TEST_RESULTS.md` |
| 2026-11-30 22:48 KST | PR #80 merge commit으로 `release/gathering-ha`에 병합(`6b74379`, head `d57c08a`). CI `verify` PASS(run 46431412063). 다음 단계는 develop 동기화 후 HA-09 | https://github.com/tjddyd55-crypto/member/pull/80 |
| 2026-11-30 22:57 KST | PR #81 Bugbot 2건(Composer): 장부 summary 식별자 변경 시 깜빡임 제거·영수증 성공 후 Notice 초기화 (PR #82) | `AccountingMainPane.tsx`, `gathering-accounting-main-ui.test.ts` |
| 2026-11-30 23:59 KST | PR #82 Bugbot: `summaryEpoch`로 요약 재로드 시 장부 목록 동기화·첫 마운트 이중 fetch 방지 (Composer 2.5, Cursor cloud agent) | `AccountingMainPane.tsx`, `gathering-accounting-main-ui.test.ts` |
| 2026-12-01 00:25 KST | PR #82 merge commit으로 `release/gathering-ha`에 병합(`ac2f8c2`, head `c23e2ac`). CI `verify` PASS(run 46445237755). UI 15·mobile typecheck 로컬 재확인 PASS | https://github.com/tjddyd55-crypto/member/pull/82 |
| 2026-12-01 00:40 KST | HA-09 REVIEW: 모바일 내역 추가(`finance/add`, `EntryFormScreen`). 수입·지출·찬조 세그먼트, 찬조 증빙 업로드, API 클라이언트. 클라우드: 폼 11·UI 6·메인 15·typecheck/lint/build PASS, `gathering-sponsorships` NOT_RUN(VM DB 없음) | `EntryFormScreen.tsx`, `sponsorship-form.ts`, `gathering-entry-form-ui.test.ts` |
| 2026-12-01 00:43 KST | PR #83 로컬 재확인: 폼/UI/메인 + DB `gathering-sponsorships`(3) 포함 관련 81 PASS, typecheck/lint PASS. CI verify PASS. Bugbot SKIPPED/NOT_RUN(t140u: 수동, 회계 UI 입력 화면이며 서버/스키마 변경 없음) | https://github.com/tjddyd55-crypto/member/pull/83 |
| 2026-12-01 00:43 KST | PR #83 merge commit으로 `release/gathering-ha`에 병합(`552083a`, head `b7f4877`) | https://github.com/tjddyd55-crypto/member/pull/83 |
| 2026-12-01 01:00 KST | HA-10 REVIEW: 행사별 장부 상세·회비 미납·영수증 거래 연결·회원 찬조 이력. API 클라이언트 3종·계약 타입 export. 서버·Prisma 무변경 | `EventLedgerDetailPane.tsx`, `event-ledger-view.ts`, `AccountingMainPane.tsx` |
| 2026-12-01 01:04 KST | HA-10 검토 수정(c756beb): 영수증 연결 후보에 행사 거래 포함, `receipts/:id` PATCH/DELETE finance 무효화. 회비 미납 가장자리 테스트 추가. PR #83은 t141u 이전 실행기 리뷰만. Bugbot SKIPPED(t141u/D-21) | `event-ledger-view.ts`, `invalidation.ts` |
| 2026-12-01 01:08 KST | PR #86 merge commit으로 `release/gathering-ha`에 병합(`a0ef9b7`, head `c756beb`). 로컬 관련 112 PASS(DB 포함). CI verify PASS(run 46457844374, 2m36s) | https://github.com/tjddyd55-crypto/member/pull/86 |
| 2026-12-01 01:20 KST | HA-11 REVIEW: 모바일 홈 올해 중심(Figma `14:75`). `GET /home`·`home-view`·네이비 헤더·회장단·2×2 집계·다가오는/최근 행사·권한별 빠른 실행. 서버·스키마 무변경. UI·view 9 PASS, lint·typecheck·build PASS | `HomePane.tsx`, `home-view.ts`, `gathering-home-*.test.ts`, `TEST_RESULTS.md` |
| 2026-12-01 01:17 KST | HA-11 검토: 잔액 카드는 연도 있을 때만 "권한 없음", 연도 없으면 숨김. 0원과 null 구분. Bugbot SKIPPED(t141u/D-21) |
| 2026-12-01 01:29 KST | HA-11 CI: t48·invalidation 소스 테스트를 HomePane으로 갱신 |
| 2026-12-01 01:34 KST | PR #88 merge commit으로 `release/gathering-ha`에 병합(`f90c262`, head `6639f1e`). 로컬 전체 464 PASS(DB `gathering-home-summary` 포함). CI verify PASS(run 46462837071). Bugbot SKIPPED/NOT_RUN(t141u/D-21) | https://github.com/tjddyd55-crypto/member/pull/88 |
| 2026-12-01 01:45 KST | HA-12 REVIEW: 지난 기록 목록(Figma `14:211`)·읽기 전용 장부(`14:271`, `GroupFinancePane` 재사용)·행사 장부 `?year=`. `archive-view`·UI·view 테스트 10 PASS. 서버·Prisma 무변경. lint·typecheck·build PASS | `archive.tsx`, `years/[year].tsx`, `AccountingMainPane.tsx`, `gathering-archive-*.test.ts`, `TEST_RESULTS.md` |
| 2026-12-01 01:53 KST | HA-12 검토: 읽기 전용은 마감 연도 쓰기 UI를 차단(영수증·회비·추가·편집). 지난 연도 행사 장부에 year 전달. Bugbot SKIPPED(t141u/D-21) |
| 2026-12-01 01:56 KST | PR #90 merge commit으로 `release/gathering-ha`에 병합(`8393007`, head `e204feb`). 로컬 전체 474 PASS(DB 포함). CI verify PASS(run 46467103015). Bugbot SKIPPED/NOT_RUN(t141u/D-21) | https://github.com/tjddyd55-crypto/member/pull/90 |
| 2026-12-01 02:10 KST | HA-13 REVIEW: §4.9·S1~S8·P 커버리지 검사·공용 픽스처 모듈·HA-05/06/07 테스트 헬퍼 공유. 앱/스키마 동작 변경 없음. DB·preview·실기기는 NOT_RUN/BLOCKED | `fixtures/accounting.ts`, `gathering-accounting-fixtures-coverage.test.ts`, `TEST_RESULTS.md`, 브랜치 `test/home-accounting-suite` |
| 2026-12-01 02:14 KST | HA-13 검토: 픽스처 리팩터는 기대값 동일(단언 약화 없음). 로컬 전체 505 PASS(DB 포함). Bugbot SKIPPED(테스트만) |
| 2026-12-01 02:18 KST | PR #92 merge commit으로 `release/gathering-ha`에 병합(`7450862`, head `afdd1b8`). 로컬 전체 505 PASS(DB 포함). CI verify PASS(run 46471186530). Bugbot SKIPPED/NOT_RUN(테스트만) | https://github.com/tjddyd55-crypto/member/pull/92 |

| 2026-12-01 02:24–02:29 KST | HA-14 DONE(읽기 전용): development `api` `b2b06a10`·`gathering-admin` `80386a69`가 develop `7545061` 자동 배포 SUCCESS. 마이그레이션 `20261204090000_gathering_sponsorship_carry_over`는 2026-11-30 22:27 KST(#78 배포)에 적용, 현재 배포는 pending 없음(29 migrations). `/health` 200. 비로그인 finance/home GET 401. 인증 GET 스모크 BLOCKED(Dev 테스트 계정 없음). 수동 migrate/배포 없음. production `gathering-api` preDeploy는 `npm run db:migrate:deploy`(읽기 확인만) | Railway development 배포/로그, Dev `/health`, `TEST_RESULTS.md` |
| 2026-12-02 KST | STEP02/#103 REVIEW: PR #104 뒤로가기 10경로 코드·테스트 보완(`groupTabBackView`·`groupHomeHref`), 588 tests PASS, typecheck/lint PASS, Android/iOS 실기기 미검증 | `fix/issue-103-gathering-tab-back`, `TEST_RESULTS.md` STEP02 |

## JCI-7 초대장 연동 (별도 워크스트림)
| 날짜(KST) | 항목 | 증빙 |
|---|---|---|
| 2026-11-30 21:07 | INV-A·INV-B: GI `main` `87717cbb64`와 member `develop` `19396565`를 읽고 분석·설계. JCI 템플릿(`ORGANIZATION_02_JCI`)은 구현됨. GI는 유료 게시 유지($30/$10). RSVP API는 있고 웹훅·수신자 토큰은 없음. JCI 문자 시스템은 없음(P6-07). 문서만 추가, 기능 코드 없음. GI 저장소 변경 없음 | `docs/gathering/20-invitation-integration-plan.md`, 이 문서 PR |
| 2026-11-30 21:13 | t138u: 앱 출석과 초대장 RSVP는 별도 기록·나란히 표시(상호 동기화 금지). INV-OPEN-3→INV-D11, INV-OPEN-2→INV-D12(`maybe`는 초대장 집계만). INV-OPEN-1은 회장·총무 임시안 유지. 문서만 수정 | 이 문서 PR(#76) 후속 커밋 |

## 통합 출시 (D-22, 2026-12-02 t147u)
| 날짜(KST) | 항목 | 증빙 |
|---|---|---|
| 2026-12-02 13:55 | STEP01 인수: develop `7ebcb91`(cursor-gate #110/#111 포함), main `cfa6815`. 열린 PR #104·#108·#114(Draft), #109, #11/#22/#23(옛 기반 브랜치). 열린 Issue #102·#103·#106·#107·#112·#113·#115. 실행 중 Actions 없음, `cursor-in-progress`/`cursor-ready` 라벨 Issue 없음 → 진행 중 외부 에이전트 없음(중복 없음). P1-05/P1-06은 PR #66(`60a497b`) 병합·CI PASS로 DONE 정정. D-22~D-24·D-OPEN-8 추가 | `gh pr/issue/run list`, 이 문서 PR |
| 2026-12-02 14:04 | STEP04 PR #114 병합 `9de47bb`(429 테스트 `4834ebf`, CI 46813848351) | PR #114 |
| 2026-12-02 14:08 | STEP05 PR #117 병합 `02b7e28`(관리자 웹 '협의회장' 표기, 로컬 표시명 상수, 테스트 4, CI 46814236657) | PR #117 |
| 2026-12-02 14:10 | STEP02 PR #104 병합 `37d9b31`(탭별 뒤로가기 `groupTabBackView`/`groupHomeHref`, CI 46814643724). Android·iOS 실기기 NOT_RUN(dev build 없음, EAS·OTA 금지) | PR #104 |
| 2026-12-02 14:20 | STEP06 PR #118 병합 `e30a8dd`(안정 초대 링크 HMAC·사진 폴더 원터치 복사·토스트. 리뷰 보강 `ac58263`: 안정 링크는 모임 현재 승인 설정 추종. 로컬 api 607, CI 46815589186). 실기기 NOT_RUN | PR #118 |
| 2026-12-02 14:45 | STEP03 PR #108 병합 `676e477`(epoch 가드·로컬 우선 로그아웃. Bugbot 1회 Medium 1건 → `6cca547` 수정. 로컬 api 637, CI 46817245574). 실기기 NOT_RUN | PR #108 |
| 2026-12-02 15:30 | STEP07 PR #119 병합 `1205b8f`(공통 입력 폼·entry-events API. Bugbot 1회 High 1·Medium 1 → `4740845` 수정. 로컬 api 648, CI 46823878691). 실기기 NOT_RUN | PR #119 |
| 2026-12-02 15:45 | STEP07b PR #120 생성(회비 단순화, 추가형 마이그레이션, 리뷰 보강 `7b408d5`·`594ad53`, 로컬 api 667) — CI PASS, Bugbot 1회 완료(High1·Medium3), Codex P2 3 → 2차 보강 | PR #120 |
| 2026-12-02 16:00 | 작업자 교대(새 executor). PR #108 리뷰 7313839819 필수 7항목 develop 코드 대조: epoch 전달·refresh 전후·재실행 전 검증, 늦은 로그아웃 epoch 가드, 로컬 우선 로그아웃+revoke 제한시간, 일시 오류 토큰 유지, 만료·차단만 삭제 → 반영·테스트 존재. 실기기 검증 NOT_RUN. 후속 PR 불필요. STEP08 P1-09 착수 | 이 문서 PR |
| 2026-12-02 16:00 | STEP07b PR #120 병합 `180c74b`(2차 보강 `47eba7e`: 구형 스냅샷 컬럼 `legacyAmountWon/legacyPaidAmountWon/legacyPaidAt`(추가형 `20261205100000`)·통합 재계산·membershipId 보강·멱등 키 회전, `b4728c8`: 0원 행 납부 목록 제외. api 674·domain 279, CI 46828347702). PR #121 문서 병합 `82e3446`. Dev 배포 82e3446 SUCCESS | PR #120·#121 |
| 2026-12-02 16:15 | STEP08 P1-09 PR #122 병합 `777ca22`(내 로컬 드로어 진입·A/B/C/D, Codex P2 새로고침 표시 `c195549` 반영, api 688, CI 46830674830). 웹 스크린샷 NOT_RUN(Metro가 worktree 심볼릭 node_modules 미해석) | PR #122 |
| 2026-12-02 16:30 | STEP08 P1-10 PR #123(PHASE 1 HTTP 통합 테스트·모임 응답 키 회귀, 앱 버그 없음) | PR #123 |
| 2026-12-02 16:40 | STEP09 P2-01+P2-11 로컬 회원 프로필 PHASE2 스키마·조회·공개범위 API(worktree `jci-wt-p2a`, 마이그레이션 `20261206000000`) | 로컬 커밋 |
| 2026-12-02 19:10 | STEP09 P2-09 관리자 직접 등록·수정·CSV/XLSX 대량 등록(미리보기·중복 확인·명시 선택 커밋) PR #131 develop 병합(merge `c0003b1`, head `5a990a8`). ADD-ONLY 마이그레이션 `20261207000000_member_profile_roster_class`(`ALTER TABLE "MemberProfile" ADD COLUMN "memberClass" "LocalMemberClass";`). Codex 리뷰 P1 1·P2 4 반영(토큰 접미사 재사용 차단, self-closing 셀, XML 엔티티, 엑셀 날짜 직렬, 명부 회원 YB/OB 검색). api 742 + domain 281 PASS, CI PASS(run 46855180660). Dev 배포 SUCCESS | DONE(develop)·관리자 UI TODO |
| 2026-12-02 19:10 | STEP09 P2-12 모바일 회원수첩 목록·상세 PR #132 develop 병합(merge `5f5f288`, head `76dc99f`). 검색 q 선택(빈 값=전체 명단)·목록 연락처(공개범위). Codex 리뷰 P2 3건 반영(타인 사진 cropped, 필터 리셋 중 페이지 차단, 목록 있는 상태 오류 배너). api 753 + domain 281 PASS, CI PASS(run 46856850347). Dev 배포 SUCCESS | DONE(develop)·S25/Figma 360·390·430 NOT_RUN |
| 2026-12-02 19:10 | Dev JUSO 실연동 확인: dev api(운영용 JUSO 키, 값 미기록)에 테스트회원1 로그인 후 `GET /api/local/address-search?keyword=고양시 장항동` → 200, provider `juso`, total 1560 | PASS |
| 2026-12-02 18:45 | STEP09 P2-02 증명사진 PR #127 develop 병합(merge `cdc4200`, head `9b333fb`). Codex 리뷰 P2 2건 반영(commit 원자 점유·중복 commit 409/403, 원본 MIME 그대로 업로드). CI verify PASS(run 46845306731). Dev 배포 SUCCESS(라우트 401 확인) | DONE(develop)·실기기 NOT_RUN |
| 2026-12-02 18:45 | STEP09 P2-04~07 내 정보 수정 API PR #126 develop 병합(merge `028e08a`, head `f720a77`). Codex 리뷰 P2 4건 반영(주소 삭제 시 레거시 값 정리, 대표 사업체 재조회, 순서 중복 거부, 엄격 날짜). CI verify PASS(run 46846079898). Dev 배포 SUCCESS | DONE(develop)·모바일 편집 화면 TODO |
| 2026-12-02 18:45 | STEP09 P2-08 회원 검색 API PR #128 develop 병합(merge `45e5645`, head `ad8e3e9`). Codex 리뷰 P2 2건 반영(JS 단일 정렬·커서 일치, 부회사 포함 검색·비공개 미매칭). 로컬 domain 281 + api 718 PASS, CI verify PASS(run 46846974125). Dev 배포 SUCCESS(`/api/local/:id/members` 401) | DONE(develop)·모바일 목록 화면 TODO |
| 2026-12-02 17:10 | STEP09 P2-04~P2-07 내 정보 수정 API(worktree `jci-wt-p2edit`, 스키마 변경 없음, `local-member-profile-edit.test.ts`) | 로컬 커밋 |
| 2026-12-02 17:10 | STEP09 P2-02 증명사진 API·모바일 MemberPhoto/Editor(worktree `jci-wt-p2photo`, 스키마 변경 없음) | 로컬 커
| 2026-12-02 16:40 | STEP09 P2-03 도로명주소 검색 API·Mock/Juso provider·모바일 AddressSearchField(미연결), mock 동작·테스트 700 PASS | worktree feat/local-p2-address-search |
| 2026-12-02 19:00 | STEP05b 모임 설정 허브 통합(설정·관리·집행부 → '모임 설정' 1개, 모임 이름 변경, 이름 변경 시 헤더·목록 즉시 갱신). 스키마 변경 없음, 로컬 lint·typecheck·test 729 PASS, 실기기 NOT_RUN, Bugbot NOT_RUN | 브랜치 feat/group-settings-hub |
| 2026-12-02 19:40 | STEP09 P2-10 중복 후보·연결 제안 API PR #134 develop 병합(merge `2534317`). 읽기 전용 3개(duplicate-candidates·profile-link-suggestions·unlinked-memberships), 연결은 기존 POST profile-link(관리자 확인·감사)만. Codex P2(커서) 수정+회귀 테스트, 로컬 domain 281·api 758 PASS, CI verify PASS. Dev 배포 후 비인증 401 확인 | DONE(develop)·관리자 UI TODO |
| 2026-12-02 19:45 | STEP09 P2-13 모바일 내 정보 편집 PR #135 develop 병합(merge `7917f6e`). 사진·기본·주소·가족(동의)·사업체·공개설정·이력, 결혼기념일/배우자 생일 필드 없음. Codex P2 2건(섹션 저장 시 타 섹션 편집 유지, beforeRemove 이탈 확인) 반영, 로컬 domain 281·api 762 PASS, CI verify PASS. Dev JUSO 실검색 PASS(provider juso, 인증 계정, 키워드 '고양시 장항동', total 1560) | DONE(develop)·S25 실기기·실제 사진 업로드 NOT_RUN |
| 2026-12-02 20:00 | STEP09 P2-09 관리자 UI PR #137 develop 병합(merge `e1391b3`): 로컬 관리자 허브·직접 등록·수정·CSV/XLSX 일괄 등록(미리보기→오류·중복 표시→행별 선택→확인→커밋, 오류·중복 기본 건너뜀, 연락처 끝 4자리만 표시). api 776 PASS, CI verify PASS. Bugbot SKIPPED(UI 전용) | DONE(develop)·실기기 NOT_RUN |
| 2026-12-02 20:05 | STEP09 P2-10 관리자 UI PR #138 develop 병합(merge `c948f60`): 중복 후보(읽기 전용, 병합 UI 없음)·계정 연결(후보 직접 선택+본인 확인 체크+메모+최종 확인창 후에만 기존 POST profile-link). api 783 PASS, CI verify PASS. Bugbot SKIPPED(서버 권한 로직 무변경) | DONE(develop)·실기기·dev 인증 성공 경로 NOT_RUN |
| 2026-12-02 20:40 | STEP09 / PHASE 2 상태: 코드·API·모바일 UI 전부 develop 병합(P2-01~P2-13). 단 S25 실기기 확인·실제 사진 업로드(dev R2)·dev 인증 관리자 성공 경로·360/390/430 시각 확인이 NOT_RUN이라 STEP09는 **코드 DONE / 검증 일부 NOT_RUN**(실기기 QA는 P8-03에서 일괄). 다음 STEP10(PHASE 3) | STEP09 코드 DONE |
| 2026-12-02 20:55 | STEP10 P3-01 디자인 토큰·IdPhoto3x4 PR #140: `local-tokens.ts`(LOCAL_COLORS·LOCAL_PHOTO_SIZES·localPhotoBox3x4) 단일 출처, MemberPhoto는 IdPhoto3x4로 표시 위임(서명 URL 로직 유지). 동작 보존 리팩터, API·스키마 무변경. domain 281·api 788 PASS, CI verify PASS, Codex 자동리뷰 지적 0건. Bugbot SKIPPED | DONE(develop)·시각 NOT_RUN |
| 2026-12-02 21:35 | STEP10 P3-02 내 로컬 홈 Figma 01 정렬 PR #141(merge `0886274`): 그리드 6타일(`local-home-tiles.ts` 단일 라우트 테이블), '내 정보 편집' 링크 유지. api 793 PASS, CI verify PASS, Codex 지적 0건 | DONE(develop)·시각 NOT_RUN |
| 2026-12-02 21:35 | STEP10 P3-03 회원수첩 목록·상세 Figma 02 정렬 PR #142(merge `a614b55`): `buildMemberBookRowLines`, 필터 칩·placeholder, 상세 헤더·섹션. Codex P2(소개·도움 분야 텍스트 잘림) 수정+테스트. API·공개범위 무변경. api 792대 PASS, CI verify PASS | DONE(develop)·시각 NOT_RUN |
| 2026-12-02 21:35 | STEP10 P3-04 역대회장 화면 Figma 03·04 PR #143(merge `373683d`): `/local/presidents`(현역 행 목록·특우 4열), 순수 포맷 함수, 홈 타일 연결. **역대회장 데이터/API는 P4-05**, 지금은 `loadPresidents`=빈 목록 → 빈 상태 안내. api 805대 PASS, CI verify PASS, Codex 지적 0건 | DONE-UI(develop)·데이터 P4-05 |
| 2026-12-02 21:55 | STEP10 P3-05 내 정보 편집 Figma 로컬 룩 정렬 PR #145(merge `f30e1fb`): 증명사진 3:4 detail 크기(IdPhoto3x4/MemberPhoto), 섹션 제목·구분선·44px 터치 타깃, 원시 hex 제거(LOCAL_COLORS), 접근성 라벨. 동작·API 무변경. domain 281 + api 810 PASS, CI verify PASS, Codex 지적 0건 | DONE(develop)·실기기 NOT_RUN |
| 2026-12-02 21:55 | STEP10 P3-06 360/390/430 대조: 웹 번들 성공(`expo export -c`)·Playwright(시스템 Chrome)+목 API(가상 데이터)로 홈·회원수첩·회원 상세·역대회장·내 정보 편집 5화면×3폭 캡처, 가로 넘침 0·페이지 오류 0. 발견·수정: 회원수첩 구분 칩(전체/현역 YB/특우 OB)이 360에서 2줄로 접힘, 역대회장 빈 상태 좌측 여백 없음. 캡처 스크립트 `apps/gathering-mobile/scripts/local-web-capture.mjs` 추가 | DONE-웹·Figma 픽셀 대조/실기기 NOT_RUN |
| 2026-12-02 22:10 | STEP10 P3-05·P3-06 develop 병합: #145(`f30e1fb`), #146(`563cda1`, 웹 360/390/430 캡처 5화면×3폭 가로 넘침 0, 구분 칩 한 줄·역대회장 빈 상태 여백 수정). Figma 픽셀 대조·S25 NOT_RUN | DONE(develop) |
| 2026-12-02 22:10 | STEP11 P4-01 연도별 직책 구조 PR #147: 추가형 마이그레이션 `20261208000000_local_position_structure`(PositionOrganization 현역/특우·PositionCategory 회장단/사무국/임원, PositionMaster.organization/category/defaultCapacity, PositionYearSlot), API `/api/local/:localId/positions`(+`/years/:year`·`/years/:year/slots`). 쓰기 positions.manage, 조회 ACTIVE 멤버. 배정(P4-03)·기본 직책(P4-02)·UI 미포함. develop 병합 `f200f77`, CI verify PASS | DONE(develop) |
| 2026-12-02 22:30 | #147 배포 검증: 마이그레이션 SQL 검토(ENUM 2개 추가·PositionMaster 컬럼 3개 `NOT NULL DEFAULT` 추가·신규 테이블 PositionYearSlot·인덱스·FK만, DROP/데이터 변경 없음 = 추가형). Railway jci-korea **development** `api` 배포 `7183acef`(develop `f200f77`) SUCCESS, 배포 로그에 `20261208000000_local_position_structure` 적용(데이터소스 dev Postgres `postgres.railway.internal`, 34개 마이그레이션), `/health` 200 `{"ok":true}`. 운영(production) 환경 무변경 | DONE |
| 2026-12-02 22:30 | **STEP10(PHASE 3) 상태: 코드 DONE**(P3-01~P3-06 develop 병합 #140~#143·#145·#146). 미수행: Figma 픽셀 대조·S25 실기기·360/390/430 실기기 시각 확인(NOT_RUN, P8-03에서 일괄). STEP11(PHASE 4)은 IN_PROGRESS(P4-01 DONE, P4-02 이후 TODO) | STEP10 코드 DONE / 검증 일부 NOT_RUN |
