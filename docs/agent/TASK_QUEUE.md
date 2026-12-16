# TASK QUEUE

상태: `TODO` · `IN_PROGRESS` · `REVIEW` · `DONE` · `BLOCKED` · `WAITING_QUOTA` · `NOT_RUN`

## ⚠ 2026-12-02 통합 출시 계획(D-22, 사용자 t147u) — 아래 PHASE 표보다 우선
모임 단독 출시 계획(D-16)은 폐기. 로컬 회원수첩 + GLOBAL INVITATION 포함 통합 앱으로 Play/App Store 정식 출시. 총괄 Grok Bot, 코드는 Cursor 기본 Composer(`cursor-agent --model composer-2.5`). cursor-gate·GPT 예약은 필수 경로 아님.
| STEP | 작업 | 기존 ID/Issue/PR | 상태 |
|---|---|---|---|
| 01 | 인수: 저장소·PR·이슈·외부 에이전트 확인, 문서 갱신 | — / PR #116 | DONE (`2c2a284`) |
| 02 | 모임 뒤로가기 검증·보완 | #103 / PR #104 | DONE(코드·CI, develop `37d9b31`) · 실기기 Android/iOS NOT_RUN |
| 03 | 로그인 안정화 경합 수정(리뷰 7313839819) + vc17→vc18 부팅 토큰 삭제 | #106 / PR #108 | DONE(코드·CI·Bugbot 1회 반영, develop `676e477`) · 실기기 NOT_RUN |
| 04 | 로컬 거절 후 재요청 검토·통합(429 테스트 추가) | P1-09b · #113 / PR #114 | DONE (develop `9de47bb`) |
| 05 | 명칭 분리(모임=집행부/협의회장/총무/재무, 로컬=회장단/회장/사무국장/임원) — 표시명만 | PR #117 | DONE (develop `02b7e28`) |
| 06 | 초대 링크 상시·원클릭 복사, 사진 폴더 링크 복사, 토스트 | #112 / PR #118 | DONE(코드·CI, develop `e30a8dd`) · 실기기 NOT_RUN |
| 07 | 전체 회계·일정 재무 공통 입력 폼 | #115 / PR #119 | DONE(코드·CI·Bugbot 1회 반영, develop `1205b8f`) · 실기기 NOT_RUN |
| 07b | 회비 납부 단순화(납부일·금액, 장부 수입 1회, 납부/미납 목록, t148u) | PR #120 | DONE (develop `180c74b`, head `b4728c8`, CI 46828347702. 추가형 마이그레이션 `20261205090000`·`20261205100000`. Bugbot 1회 `594ad53` High1·Medium3 + Codex P2 3 → `47eba7e`·`b4728c8` 수정, 재실행 안 함. Dev 배포 SUCCESS) · 실기기 NOT_RUN |
| 08 | 로컬 PHASE 1 잔여(P1-09, P1-10) | P1-09 PR #122, P1-10 PR #123 | DONE(코드·CI) — P1-09 develop `777ca22`, P1-10 PR #123 · 웹 스크린샷·실기기 NOT_RUN |
| 09 | 로컬 PHASE 2(회원수첩·내 정보) | P2-01~P2-13 | DONE(코드·CI) · S25·dev 인증 관리자 경로 NOT_RUN |
| 10 | 로컬 PHASE 3(디자인·화면) | P3-01~P3-06 | DONE(코드·CI) · Figma 픽셀 대조·S25 NOT_RUN |
| 11 | 로컬 PHASE 4(직책·역대회장) | P4-01~P4-07, PR #147·#149~#152·#154·#155 | DONE(코드·CI·dev 배포, 2026-12-07) · dev 인증 호출·모바일 시각·S25 NOT_RUN |
| 12 | 로컬 PHASE 5(인계) | P5-01~P5-06 | DONE(코드·CI·dev 배포, 2026-12-08) · dev 인증 호출·모바일 시각·S25·Figma 픽셀 대조·Bugbot NOT_RUN |
| 13 | 로컬 PHASE 6(정관·소통) | P6-01~P6-07 | DONE(코드) — #166~#171 및 P6-07 PR. 실기기·모바일 시각 QA는 DEFERRED_TO_FINAL_QA |
| 14 | GLOBAL INVITATION 연동 | INV-C/D/E/F/GI | DONE(코드·CI·dev 배포) — #173~#177 및 INV-F PR, GI #8·#9·#10. 실기기·모바일 시각 QA는 DEFERRED_TO_FINAL_QA |
| 15 | 이용권(연 60,000원/단체)·저장공간(50GB/단체) 정책 통합 | #179, #180 | DONE(코드·CI·dev 배포) — 실제 결제 BLOCKED(별도 승인) · 실기기 DEFERRED_TO_FINAL_QA |
| 16–17 | 로컬 PHASE 7–8 통합·QA | P7, P8 | IN_PROGRESS — P7-01 #181, P7-02 #182, P8-01 #183, P8-02·P8-04 이 PR. P7-03 BLOCKED(유료 EAS 승인), P8-03 DEFERRED_TO_FINAL_QA, P8-05 BLOCKED(B-003) |
| 18–20 | 오류 보고서·수정·재검증 | STEP18 #185, STEP19–20 이 PR | DONE(코드 결함 없음, 문서 G-10·G-11 정정, 재검증 PASS) — 보고서 docs/gathering/step18-error-gap-report.md. 의존성 취약점 G-09 보류, 승인 대기·최종 QA 항목 유지 |
| G-09 | 의존성 취약점(메이저 없이 수정 가능한 것만) | 이 PR | 부분 완료 — 전체 100→68, 운영 96→84, 운영 critical 2→0. 메이저 필요 항목(vitest 4, zod 4, deepmerge-ts 8, tar 8, image-size 2, decode-uri-component ESM, expo 58)은 남김 |
| 21–26 | main·운영 반영, Android/iOS 정식 빌드, 스토어 심사·출시, 최종 보고 | REL | TODO (각 단계 별도 승인) |
기타: PR #109/#107 스모크 문서는 선행조건 아님(미병합 유지). PR #11/#22/#23은 오래된 기반 브랜치 대상이라 현재 develop과 무관 — 병합·삭제하지 않음.
규칙: 한 번에 하나만 IN_PROGRESS. DONE은 PR·CI·테스트 증빙(`PROGRESS.md`, `TEST_RESULTS.md`)이 있을 때만.
작업 브랜치 `feat/local-<id>` → PR → `develop`.

## 인증 세션 복구 (Issue #106, 단일 ID)
모임 앱이 네트워크 단절·시간 초과·429·5xx에서 저장된 로그인을 지우던 문제. 서버·DB 변경 없음. JCI-6·뒤로가기(#104)와 별도이며, 그 작업의 완료로 표시하지 않는다.

| ID | 작업 | 상태 | 비고 |
|---|---|---|---|
| AUTH-106 | 부팅·refresh에서 일시적 오류와 세션 만료를 구분하고, 연결 실패 시 재시도 화면을 보인다 | DONE(develop `676e477`, 실기기 NOT_RUN) | 브랜치 `cursor/issue-106-session-recovery`, PR #108. STEP03/#106 경합 수정(2026-12-02): epoch·로그아웃·딥링크. 리뷰 7313839819 필수 7항목 코드 대조(2026-12-02 16시): 1~6 반영·테스트 확인, 7(실기기 앱 재실행·네트워크 복구·계정 전환·딥링크) NOT_RUN |

## PHASE 0 — 분석
| ID | 작업 | 상태 | 비고 |
|---|---|---|---|
| P0-01 | 저장소·PR·CI·배포 환경 확인 | DONE | PHASE0_ANALYSIS §1–2 |
| P0-02 | Figma 6화면 구조·토큰 확인 | DONE | §3 |
| P0-03 | 종이 수첩 PDF 6개 구조 확인 | DONE | 재첨부 후 분석, PHASE0_ANALYSIS §10 (구조만 기록) |
| P0-04 | 데이터 모델·권한 매핑 | DONE | §4–5 |
| P0-05 | docs/agent 상태 파일 작성 | DONE | PR #60 |
| P0-06 | 사용자 확정(t122) 반영, 수첩 PDF 구조 기록 | REVIEW | 이 PR |

## PHASE 1 — 공통 계정·로컬 권한 통합
| ID | 작업 | 상태 | 의존 |
|---|---|---|---|
| P1-01 | 로컬 권한 guard: 기존 모임 세션(휴대폰+비밀번호 로그인) 기반 `requireLocalMember(localId)`(해당 로컬 LocalMembership ACTIVE만 통과, 매 요청 DB 검사), `requireLocalPermission(key)`; 다른 로컬/대기/거절/정지/탈퇴/모임 전용/비로그인 거부 API 테스트. 전화번호만으로 관리자 권한·기존 회원 자동 연결 금지(D-8) | DONE | D-7, D-8 |
| P1-02 | `Local` **서비스 활성화 상태** 별도 필드(추가형 마이그레이션, 기본 비활성; `Local.isActive`와 별개) + 본사 최고관리자 웹 토글 + 감사로그 | DONE | P1-01, D-10 |
| P1-03 | 내 로컬 상태 API `GET /api/local/me`: A 미활성 / B 미요청 / C 대기 / D 승인 (소속은 GatheringLocalAffiliation 기준) | DONE | P1-02 |
| P1-04 | 가입 승인 요청 `POST` (버튼 누를 때만 생성, 중복 방지) + 취소 | DONE | P1-03 |
| P1-05 | 로컬 관리자 승인/거절 API (관리자 확인 필수, 사유, 감사로그, 승인 시 YB/OB 지정) | DONE (PR #66 develop 병합 `60a497b`, 2026-11-29 04:41 KST, CI PASS — 2026-12-02 STEP01 정정) | P1-04 |
| P1-06 | YB/OB 고정 분류(enum) — 로컬 소속정보(LocalMembership) 연결 + 관리자 수동 YB→OB 전환·되돌리기 + 전환 이력(변경자·일시·사유) | DONE (PR #66 `60a497b`, STEP01 정정) | D-9 |
| P1-07 | 앱 미사용 회원 ↔ 앱 계정 연결: **관리자가 본인 여부 확인 후에만** link, 전화번호 일치만으로 자동 연결 금지, 과거 이력·사진 재생성 금지 | DONE | P1-05, D-8 |
| P1-08 | 본사 최고관리자 웹에서 최초 로컬 관리자(회장 등) 지정(LOCAL_OWNER, 감사로그). 이후 로컬 회장이 사무국장 지정·권한 부여는 PHASE 5 | DONE | P1-02, D-10 |
| P1-09 | gathering-mobile "내 로컬" 진입(드로어 전역 메뉴 맨 앞 추가 — 전역 하단 탭 바 없음) + A/B/C/D 상태 화면, 거절 시 "다시 가입 요청" (Figma 01 본문·토큰) | DONE (STEP 08 · PR #122, develop `777ca22`, CI 46830674830) · 스크린샷·실기기 NOT_RUN | P1-03 |
| P1-09b | **재가입 허용(D-14)**: 거절(REJECTED)된 요청이 있어도 사용자가 다시 요청하면 새 PENDING 요청 생성(거절 이력·감사 로그는 삭제·덮어쓰기 없이 유지, 거절 사유 이력 보존), 중복 PENDING은 계속 방지(현재 200 `{created:false}` 멱등 응답 유지), 취소(WITHDRAWN) 재요청 유지, 레이트리미터 유지. `LOCAL_REQUEST_REJECTED` 거절 제거. 현재 `LocalMembership`은 (userId, localId) 유니크 한 행이므로 거절 이력은 감사 로그/`AuditLog`에 남기고 필요하면 추가형 이력 테이블로 보강(추가만). 테스트: 거절→재요청 성공, 거절 감사 로그 보존, 중복 PENDING 409, 다른 로컬 영향 없음, 재요청 후 승인/재거절, 접근은 PENDING 동안 차단. P1-09 모바일 화면보다 먼저 서버 변경 | DONE (STEP 04 · PR #114, develop `9de47bb`) | P1-04, P1-05, D-14 |
| P1-10 | PHASE 1 권한 통합 테스트 묶음 + 모임 회귀 | DONE on merge (STEP 08 · PR #123) | P1-01..09 |

## PHASE 2 — 회원수첩·내 정보
| ID | 작업 | 상태 |
|---|---|---|
| P2-01 | MemberProfile 확장(주소 구조화·수령지 구분, 사진 원본/크롭 메타) 추가형 마이그레이션. 스키마 갭 목록에 결혼기념일·배우자 생일 필드는 넣지 않는다(D-15, 수집 안 함) | REVIEW |
| P2-02 | 증명사진 업로드(비공개 R2, 원본 보관, 3:4 크롭 좌표, 서명 URL 권한 검증) | REVIEW |
| P2-03 | 무료 도로명주소 검색(행안부 juso.go.kr 등; API 키가 필요하면 무료 키 신청 여부만 사용자에게 확인, 유료 금지). 자택·직장·우편물 수신지·선물 수신지를 각각 우편번호/도로명/상세로 관리 | REVIEW (비고: 실키 미발급, mock 동작) |
| P2-04 | 가족(배우자·자녀, 결혼기념일은 수집 안 함 D-15) 선택 입력 + 동의 기록 + 삭제 | REVIEW |
| P2-05 | 복수 사업체 + 대표 지정 + 업종/사업분야/소개 | REVIEW |
| P2-06 | 사업 소개·제공 서비스·도움 줄/받을 분야 | REVIEW |
| P2-07 | 내 정보 수정 API (회원번호·인증 휴대폰 등 보호 필드 잠금) + 수정 이력 | REVIEW |
| P2-08 | 회원 검색(이름·회사·업종·서비스·분야·직책·YB/OB), 로컬 범위 강제 | REVIEW |
| P2-09 | 관리자 회원 직접 등록 + CSV/엑셀 대량 등록(미리보기·중복 확인) — API #131 + 관리자 모바일 UI #137 | DONE(develop #131·#137, 실기기·실제 파일 업로드 E2E NOT_RUN) |
| P2-10 | 중복 후보 탐지(이름·회원번호·연락처)·병합 없이 연결(관리자 확인) — API #134 + 관리자 모바일 UI #138 | DONE(develop #134·#138, 실기기·dev 인증 관리자 성공 경로 NOT_RUN) |
| P2-11 | 수첩 필드 갭 반영(PHASE0_ANALYSIS §10.6): 직장·자택 전화/팩스 구분, 자녀 이름 목록, 회원 소개 문구 등 추가형 컬럼. 결혼기념일·배우자 생일 컬럼은 추가하지 않음(D-15) | REVIEW |
| P2-12 | 모바일 회원수첩 목록·상세 (Figma 02, Expo Router, P2-08 검색·프로필 조회 API) | REVIEW |
| P2-13 | 모바일 내 정보 편집 (섹션 저장·주소·가족·사업체·공개·이력, MemberPhotoEditor) | DONE(develop #135, 실기기 NOT_RUN) |

## PHASE 3 — Figma 기반 로컬 UI (gathering-mobile)
| ID | 작업 | 상태 |
|---|---|---|
| P3-01 | 디자인 토큰·`IdPhoto3x4` 컴포넌트(빈 자리 실루엣) | DONE(develop #140, 시각 360/390/430 NOT_RUN) |
| P3-02 | 01 내 로컬 홈 | DONE(develop #141 `0886274`, 시각 360/390/430·실기기 NOT_RUN) |
| P3-03 | 02 회원수첩 목록 + 회원 상세 | DONE(develop #142 `a614b55`, 시각·실기기 NOT_RUN) |
| P3-04 | 03 현역 역대회장 / 04 특우 역대회장 4열 | DONE-UI(develop #143 `373683d`; 데이터 없음 → 빈 상태, API 연결은 P4-05, 시각·실기기 NOT_RUN) |
| P3-05 | 내 정보 상세 편집 화면들 | DONE(develop #145 `f30e1fb`, 시각 확인은 P3-06 웹 스크린샷으로 대체, 실기기 NOT_RUN) |
| P3-06 | Figma 스크린샷 대조(360/390/430 폭) | DONE-웹(웹 번들 성공, 5화면×3폭 캡처·가로 넘침 0, 코드 리뷰로 명백한 레이아웃 2건 수정) · Figma 픽셀 대조·실기기(S25)는 NOT_RUN |

## PHASE 4 — 회장단·직책 관리
| ID | 작업 | 상태 |
|---|---|---|
| P4-01 | 연도별 직책 구조(조직: 현역/특우, 분류: 회장단/사무국/임원, 정원, 순서, 비활성) — PositionMaster 확장 | DONE(develop #147 `f200f77`, dev 배포·마이그레이션 적용·/health 200 확인, 모바일 UI는 P4-07·dev 인증 호출 NOT_RUN) |
| P4-02 | 기본 직책 자동 생성(회장·직전회장·상임/내무/외무부회장·감사1·2, 사무국장) | DONE(develop #149 `14f0d2a`, CI PASS, 마이그레이션 없음, dev 인증 호출·모바일 UI NOT_RUN) |
| P4-03 | 직책 배정/변경/공석, 복수 직책, 직전회장 후보 제안 | DONE(develop #150 `6d0ab10`, CI PASS, 마이그레이션 없음, 모바일 UI는 P4-07·dev 인증 호출 NOT_RUN) |
| P4-04 | 연도 복사, 직책 변경 이력 | DONE(develop #151 `7d053c8`, CI PASS, 마이그레이션 없음, 이력은 AuditLog 기반, 모바일 UI는 P4-07 NOT_RUN) |
| P4-05 | 역대회장 대수(연임 범위) + 03/04 화면 데이터 연결 | DONE(develop #152 `1363de6`, CI PASS, 추가형 마이그레이션 `20261209000000_position_assignment_term_number` dev 적용·/health 200 확인, 대수 입력 UI는 P4-07, dev 인증 호출·모바일 시각·S25 NOT_RUN, 실데이터 없음) |
| P4-06 | 회원 상세 직책 이력, 연도별 명부 조회 | DONE(develop #154 `3a3a2a2`, CI PASS, 마이그레이션 없음, dev 배포 SUCCESS, 모바일 시각·dev 인증 호출·S25 NOT_RUN) |
| P4-07 | 관리자 화면(Figma 06 메뉴): 직책·역대회장 배정, 대수 입력 UI | DONE(develop #155 `6a59d50`, CI PASS, 마이그레이션·서버 변경 없음, Codex P2 3건 반영, Bugbot SKIPPED(저위험 UI), dev 인증 호출·S25·Figma 픽셀 대조 NOT_RUN) |

## PHASE 5 — 인계
| ID | 작업 | 상태 |
|---|---|---|
| P5-01 | 권한 부여 기록 테이블(권한 키, 부여자, 기간) | DONE(develop #157 `99f1027`, CI PASS, 추가형 마이그레이션 `20261210000000_local_permission_grant` dev 적용·/health 200 확인, API만·모바일 UI 없음, LOCAL_ADMIN 전체 권한은 전환기 유지→P5-04, dev 인증 호출 NOT_RUN) |
| P5-02 | 차기 회장 지정→수락→차기 회장단 사전 구성 | DONE(develop #158 `559ac05`, CI PASS(head `af93997`, run 47848094341), 추가형 마이그레이션 `20261211000000_local_successor_plan` dev 적용(`88c1e315`)·/health 200(2026-12-08 00:03 KST), 권한·역할 전환 없음, 모바일 UI·dev 인증 호출 NOT_RUN) |
| P5-03 | 사무국장 지정, 명부 확정(확정 권한 설정 가능: D-OPEN-1) | DONE(develop #159 `6eea7e5`, CI PASS(head `0d67338`, run 47852640966), 추가형 마이그레이션 `20261212000000_local_secretary_roster` dev 적용(`e6da055c`)·/health 200(2026-12-08 00:25 KST), 역할 전환 없음, 모바일 UI·dev 인증 호출 NOT_RUN) |
| P5-04 | 효력일 기준 권한 전환·이전 권한 종료(스케줄/요청 시 평가) | DONE(develop #160 `189f0e1`, CI PASS(head `601cb93`, run 146762342099), 추가형 마이그레이션 `20261213000000_local_handover_apply` dev 적용(`682b0142`)·/health 200(2026-12-08 00:47 KST), LOCAL_OWNER 이전은 ACTIVE plan만, 모바일 UI·dev 인증 호출 NOT_RUN) |
| P5-05 | 실패·취소 시 기존 권한 보존, 비상 인계(본사 승인·감사로그) | DONE(develop #161 `4f534ce`, CI PASS(head `7d50090`, run 47861205867), 추가형 마이그레이션 `20261214000000_local_emergency_handover` dev 적용(`cfa96728`)·/health 200(2026-12-08 01:06 KST), 본사 승인은 기존 SUPER_ADMIN, 모바일 UI는 P5-06, dev 인증 호출 NOT_RUN) |
| P5-06 | 인계 모바일 화면(차기 회장 지정·수락, 차기 회장단 미리보기, 사무국장 지정·명부 확정, 인계 적용, 권한 부여 관리). 로컬 영역만, 모임 '차기 협의회장 인계' 화면과 분리 | DONE(#162~#164. #163 `a918c29` dev api `450dd1bc`·admin `5bb721db` `/health` 200(2026-12-08 01:47 KST). #164 `3aeba78` dev api `9bd86a71`·admin `699c3211` `/health` 200(2026-12-08 02:11 KST). 이 PR: 인계 적용·비상 인계 요청. S25·dev 인증 호출·시각 QA·Figma·Bugbot NOT_RUN) |

## PHASE 6 — 정관·소통
| ID | 작업 | 상태 |
|---|---|---|
| P6-01 | 정관(현역/특우) 장·조·항 구조, 개정/시행일, 버전 | DONE(#166 `b1d83e1`, 마이그레이션 `20261215000000_local_bylaw_structure` dev 적용) |
| P6-02 | PDF 텍스트 추출 → 검수 대기 → 게시 (원본 페이지와 비교). 수첩 PDF는 텍스트 추출 가능(정관 134개 조 제목 인식됨)이나 개인정보 포함 → 정관 구간만 비공개 폴더에서 추출, 저장소엔 구조 규칙만 | DONE(#167 `d842ff3`, 마이그레이션 `20261216000000_local_bylaw_extract` dev 적용) |
| P6-03 | 조항 검색 + 05 화면 | DONE(#168 `c0d255d`) |
| P6-04 | 로컬 공지 | DONE(#169 `f10027e`, 마이그레이션 `20261217000000_local_notice_audience` dev 적용) |
| P6-05 | 로컬 일정 + 전체 일정 통합(로컬+모임) | DONE(#170) |
| P6-06 | 로컬 자료실(권한 다운로드) + 정관 원본 PDF 보기 | DONE(#171, 마이그레이션 `20261219000000_local_library`) |
| P6-07 | 문자: 대상·예약·이력·수신동의 구조 + mock provider (실발송 비활성) | DONE(이 PR, 마이그레이션 `20261220000000_local_sms`). 실발송·업체 연동은 BLOCKED(별도 승인) |

## PHASE 7 — 통합
| ID | 작업 | 상태 |
|---|---|---|
| P7-01 | 하단 탭 로컬/모임/전체 일정/내 정보 재구성(모임 기능 무변경) | DONE(#181) — 모임 내부 화면은 기존 모임 하단 탭 유지 · 실기기 DEFERRED_TO_FINAL_QA |
| P7-02 | 통합 내 정보, 로컬·모임 권한 충돌 테스트 | DONE(이 PR) — 실기기 DEFERRED_TO_FINAL_QA |
| P7-03 | Android/iOS 빌드 검증(EAS 한도·승인 필요) | BLOCKED (유료 EAS 빌드 별도 승인 필요) |

## PHASE 8 — 검증·출시 준비
| ID | 작업 | 상태 |
|---|---|---|
| P8-01 | 전체 회귀·권한·개인정보 테스트 | DONE(#183) |
| P8-02 | 운영 마이그레이션 리허설(복제 DB, 추가형 확인) | DONE(이 PR, 로컬 임시 DB 리허설 — docs/gathering/p802-migration-rehearsal.md) |
| P8-03 | Android·iOS 실기기 QA | DEFERRED_TO_FINAL_QA |
| P8-04 | 배포 준비 보고서 (출시는 사용자 승인) | DONE(이 PR — docs/gathering/p804-release-readiness.md) |
| P8-05 | 휴대폰 본인 확인(최종 요구사항, 유료 문자/인증 서비스 별도 승인 후 연동; 그 전에는 mock/미구현으로 명시) | BLOCKED (사용자 승인 필요, B-003) |

## 별도 트랙 (기존 약속, 이 큐와 독립)
| ID | 작업 | 상태 |
|---|---|---|
| JCI-4 | vc17 AAB 빌드 → Play 업로드: **연기(D-16)** — HA 출시 단계(REL)에서 `release/gathering-ha` 승격 후 main 기준으로 빌드 | POSTPONED |
| JCI-6 | 모임 홈·회계 UI/UX 개편 — 아래 「홈·회계 개편 (JCI-6)」 HA-01~HA-14 | IN_PROGRESS — 최우선(D-16, D-19) (HA-01~13 DONE, HA-14 Dev 확인 완료·인증 GET 스모크 잔여, 다음 REL은 사용자 go) |
| JCI-7 | GLOBAL INVITATION 연동 — 아래 「초대장 연동 (JCI-7)」 INV-A~INV-F, INV-GI | TODO (문서 INV-A·INV-B는 PR #76에서 DONE). 기능 코드는 HA/REL 이후. 모임 먼저, 로컬 화면은 JCI-5와 순서 플래그(INV-OPEN-4) |

## 홈·회계 개편 (JCI-6, 별도 워크스트림)
기준: 사용자 지시문(2026-11-30) · 설계 `docs/gathering/19-home-accounting-plan.md` · 결정 `DECISIONS.md` HA-D1~HA-D12 · Figma `ZoATym2M1Kn3NwQjCFqj0n`(확정본 node `5:2` 회계 메인, `5:74` 내역 추가, `14:75` 홈, `14:145` 행사별 장부 상세, `14:211` 지난 기록 목록, `14:271` 지난 연도 장부 읽기 전용).
브랜치 `feat/home-accounting-<단계>` → PR → **`release/gathering-ha`**(main `1a63143` 기준, D-18) → 병합마다 `develop` 동기화. 병합 순서는 설계 문서 §3.1. 마이그레이션은 추가형만, 운영 DB·Production은 사용자 승인 후.
**순서 변경(2026-11-30, D-16)**: HA-03부터 바로 시작(JCI-5 P1-09b/P1-09/P1-10 은 출시 후로 보류). 운영 데이터 변경 금지(D-17). **#58 OTA 포함(D-18, t133u).** 코드 작성은 Cursor 기본 Composer(D-19, t134u).
각 단계 프롬프트는 작업 박스 `/workspace/jci-codex/prompts/{p1-09b,p1-09,p1-10,ha-03…ha-14}.md`에 준비됨(저장소 미포함). Cursor CLI `cursor-agent`에 입력한다. 회계 테스트 합성 픽스처 S1~S8·속성 테스트 P 포함.

| ID | 작업 | 상태 | 브랜치/PR | 비고 |
|---|---|---|---|---|
| HA-01 | STEP 1 기존 홈·회계 코드 분석(연도·인계·합계·기초잔액·회비·영수증·행사별 회계), 중복 계산 위험 7개, JCI-5 충돌 지점, 설계 문서 | DONE | `docs/home-accounting-plan` | 설계 문서 §1~4. 코드 변경 없음 |
| HA-02 | STEP 2 Figma 보정: 회계 메인 확정본(기초잔액 카드 삭제, 총수입/총지출 + 전체 폭 현재 잔액, 찬조·협찬 필터, 4개 탭) + 내역 추가(찬조·협찬) 화면 | DONE | Figma `5:2`, `5:74` | 원본 01~04 보존, 가상 이름만. 스크린샷 대조 완료 |
| HA-03 | 도메인: 표시용 합계 `presentYearTotals`(인계 이월 → 수입/결손 → 지출, 잔액 불변), 찬조 비합산, 단위 테스트 | DONE | `feat/home-accounting-api` → PR #77 `1f845e3` | `packages/gathering-domain/src/ledger.ts`, S1·S2·S3·S5·S7·P(200). Composer 2.5 |
| HA-04 | 추가형 마이그레이션: `gathering_sponsorships`, `gathering_sponsorship_attachments`, 거래 `kind`/`carryOverSourceYear`/`carryOverHandoverId`/`relatedMembershipId`/`counterpartyName`, 수동 이월 부분 유니크 인덱스, 영수증 `transactionId`(SET NULL) | DONE | `feat/home-accounting-api` → PR #77 `1f845e3` | `20261204090000_gathering_sponsorship_carry_over`, additive 테스트, Composer 2026-11-30 |
| HA-05 | API 찬조·협찬 CRUD(소프트 삭제)·첨부 업로드/다운로드·회원별/행사별 조회·권한(FINANCE_WRITE/RECEIPT_WRITE)·마감 연도 409·감사로그 + 테스트 | DONE | `feat/home-accounting-api` → PR #77 `1f845e3` | 설계 §4.3, §4.5, Composer 2026-11-30 |
| HA-06 | API 이월 수입 검증(첫 해 1회, 인계 기초잔액 있으면 409, 이전 연도 존재 시 409), 통합 장부 조회(`ledger?type=`), 행사별 장부 확장(날짜·찬조·영수증 수), 지난 기록 목록, 기존 요약 응답 추가형 확장 + 테스트 | DONE | `feat/home-accounting-api` → PR #77 `1f845e3` | 인계 로직·스냅샷 형식 무변경 |
| HA-07 | API 홈 요약 `GET /home`(운영 연도·상태·회장단·회원/행사/사진 수·잔액·다음/최근 행사) + 테스트 | DONE | `feat/home-accounting-api` → PR #77 `1f845e3`, 후속 PR #79 `aea0932` | `home-summary.ts`, Composer 2026-11-30. Bugbot 후속(kind·영수증 링크·원천연도)은 PR #79 |
| HA-08 | 모바일 회계 메인 개편: 연도 칩 제거, 3개 요약, 4개 탭, 필터 칩(찬조·협찬 포함), 통합 목록, 추가 버튼 2개, 회비 중복 안내 | DONE | `feat/home-accounting-mobile-ledger` → PR #80 `6b74379` | `AccountingMainPane`, `ledger-view`, `receipt-mime`, UI 테스트. Composer 2.5. Bugbot 4건 반영 |
| HA-09 | 모바일 내역 추가 화면(수입/지출/찬조·협찬 세그먼트, 찬조 금액·수량 선택, 회원 선택/직접 입력, 사진·증빙) | DONE | `feat/home-accounting-entry-form` → PR #83 `552083a` | `EntryFormScreen`, `sponsorship-form.ts`, Composer 2.5 |
| HA-10 | 모바일 행사별 장부·회원 회비(미납 금액)·영수증 탭·회원별 찬조 이력 | DONE | `feat/home-accounting-event-ledger` → PR #86 `a0ef9b7` | 행사 거래 연결 후보·receipts/:id 무효화 포함. Composer 2.5 + executor 검토 |
| HA-11 | 모바일 홈 개편(올해 중심 대시보드, "회장단", 권한별 빠른 실행) | DONE | `feat/home-accounting-home` → PR #88 `f90c262` | `HomePane`, `home-view`, UI·view 테스트. 잔액 null은 연도 있을 때만 권한 없음. Composer 2.5 + executor 검토 |
| HA-12 | 지난 기록 화면(홈·회계에서 진입, 연도 목록·인계 완료 배지, 읽기 전용 장부) | DONE | `feat/home-accounting-archive` → PR #90 `8393007` | 기록 없는 연도 미생성. readOnly·yearOverride. Composer 2.5 + executor 검토 |
| HA-13 | STEP 7 테스트 묶음(설계 §4.9) + 모임 회귀 + preview 360/390/430 캡처·Figma 대조 + Android/iOS 실기기(불가 시 BLOCKED) | DONE | `test/home-accounting-suite` → PR #92 `7450862` | 공용 픽스처·커버리지 31. preview/실기기 NOT_RUN/BLOCKED. Composer 2.5 + executor 검토 |
| HA-14 | Dev 배포·Dev DB 마이그레이션 확인 후 사용자 보고. Production·운영 DB는 사용자 승인 후 | DONE | develop `7545061` 자동 배포(수동 배포 없음) | 2026-12-01. api·gathering-admin SUCCESS. `20261204090000_gathering_sponsorship_carry_over` 이미 적용(최초 #78 배포 2026-11-30 22:27 KST). `/health` 200. 인증 GET 스모크는 Dev 테스트 계정 자격증명 부재로 BLOCKED. D-13 |
| REL | 출시: `release/gathering-ha` → `main` 승격 PR(merge commit) · Production 배포/HA 추가형 마이그레이션 운영 DB 적용 · vc17 AAB · Play 업로드 — **각 단계 사용자 승인**, 운영 데이터 무변경, EAS Update(#58) **포함**, 출시 전 실기기 OTA 검증 | TODO | `release/gathering-ha` | 박스 `/workspace/jci-codex/prompts/release.md` |
| STEP02/#103 | 모임 탭·상세 뒤로가기 검증·보완 (PR #104) | DONE(develop `37d9b31`) · 실기기 NOT_RUN | `fix/issue-103-gathering-tab-back` | 588 tests PASS; Android 실기기 PENDING, iOS NOT_RUN |

## 초대장 연동 (JCI-7, 별도 워크스트림)
기준: 사용자 지시문 t135u·t138u (2026-11-30) · 설계 `docs/gathering/20-invitation-integration-plan.md` · 결정 D-20, INV-D1~INV-D12, INV-OPEN-1·4·5.
기능 브랜치 `feat/invitation-<단계>` → PR → **`develop`**. `release/gathering-ha` 및 HA 구현 파일은 수정하지 않는다. GI(`tjddyd55-crypto/global-invitation`) 변경은 이 저장소가 아니라 GI 쪽 별도 브랜치/PR(INV-GI). 열린 GI PR/브랜치를 덮어쓰지 않는다. 운영 DB·Production·실제 문자·실제 결제는 사용자 승인 후. 코드 작성은 Cursor 기본 Composer(D-19).
**순서(D-16, INV-D7, INV-OPEN-4)**: HA/REL이 먼저. 그다음 모임 초대장(INV-C·INV-D 링크·INV-E)을 1차 출시 패키지 밖에서 진행. 로컬 초대장 UI는 로컬 회원 목록이 준비된 뒤(JCI-5와 병행 가능하나, 로컬 수첩 전체가 끝날 때까지 초대장 전체를 멈추지 않음). 문자 실연동은 P6-07·D-OPEN-5/B-003 이후. 한 번에 하나만 IN_PROGRESS(현재는 JCI-6).

| ID | 작업 | 상태 | 브랜치/PR | 비고 |
|---|---|---|---|---|
| INV-A | PHASE A: GI·JCI 최신 코드/브랜치 분석(템플릿, 제작·저장·링크, RSVP, 인증, 결제, 업로드, 행사 API, 권한, 문자, 용량, 화면) | DONE | PR #76 | 코드 변경 없음. GI는 읽기만 |
| INV-B | PHASE B: 연동 설계(서명 토큰 SSO, 프리필, 소유, 수신자 토큰, RSVP 멱등, 문자 어댑터, 용량 분리 집계, 웹뷰, 14개 테스트) | DONE | PR #76 | `docs/gathering/20-invitation-integration-plan.md` |
| INV-C | 앱·JCI API 연동: launch 토큰, 초대장 만들기/관리 화면, 웹뷰로 JCI 템플릿 직행, 행사 프리필, 결제 화면 차단 | DONE(C1/C2 develop) | `feat/invitation-app` | HA/REL 이후. INV-GI와 맞출 것 |
| INV-D | 발송: 전체/선택 회원, 외부인, 링크 복사·OS 공유. 문자는 mock 어댑터·연동 대기 표시. 실발송은 P6-07 이후 | DONE(코드·dev)  | `feat/invitation-send` | 실문자·대량 발송 테스트 금지 |
| INV-E | 초대장 RSVP를 JCI에서 조회·표시(웹훅 우선, 폴링 백업). 앱 출석과 별도 기록으로 나란히 표시, 상호 덮어쓰기·동기화 금지(INV-D11). 공개 링크는 신원 추정 금지 | PARTIAL(웹훅·요약 이 PR, 폴링 백업·행사 UI 나란히 표시 후속) | `feat/invitation-rsvp` | |
| INV-F | 지시문 14개 시나리오. 자동 테스트와 실기기를 분리 보고 | DONE(코드·dev)  | 각 PR | 시나리오 13은 실기기, 불가 시 BLOCKED |
| INV-GI | GI 저장소: 파트너 SSO·무료 entitlement·템플릿 직행·수신자 토큰·RSVP 웹훅·용량 보고. 일반 이용자 결제 정책 유지 | DONE(dev #8·#9) | GI 별도 브랜치/PR | member 쪽 소비 API·웹훅은 이 PR |
