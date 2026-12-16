## 운영 반영 (2026-12-16 KST)
- 사용자 승인(21:01 KST)으로 develop `e27b314`를 main에 반영. PR #190 병합 `dee11e8` (충돌 2개 파일은 develop 쪽 유지, 결과 트리는 develop과 동일). CI verify 통과.
- 적용 전 운영 DB(gathering-postgres) 전체 백업 `pg_dump -Fc` 356,191 bytes, 68개 테이블. 저장소 밖 박스 `/workspace/jci-prod-backup/`에 보관, 로컬 복구로 확인.
- 운영 gathering-api `b67f2ce1` SUCCESS, gathering-admin-prod `fbb8ccfc` SUCCESS. preDeploy `prisma migrate deploy`로 마이그레이션 24개 적용(25 → 49). 운영 api `/health` 200, admin 200.
- 행 수: 기존 68개 테이블 중 감소 없음(`_prisma_migrations` 25 → 49만 증가). 테이블 68 → 93.
- 임시 TCP 프록시는 작업 후 삭제 확인. 운영 환경변수는 추가하지 않음(GI 파트너 연동·juso·SMS는 미설정 시 503/mock/비활성).
- 폰의 `kr.jcikorea.app`(JCI KOREA)과 `kr.jcikorea.app.qa`(JCI KOREA QA)는 둘 다 dev API 설정이라 운영 APK를 설치하지 않음.

## UI 기준 반영 (2026-12-16 KST)
- #188 develop 병합 `19c90ed`. #188 병합 후 Dev api 배포 `fa166147`·gathering-admin `92bed708` SUCCESS, `/health` 200 (19:42 KST). 운영 미적용.
- 이 PR: 사용자 UI 기준(t163u) — 중첩 카드 최소화(바깥 패널 제거·구분선/섹션 제목), 가로 폭 활용, 날짜·시간 입력은 달력/시간 선택. 로컬 화면 헤더 축소(부제 제거·높이 축소), 로그인 안내 박스 축소. 로컬 일정 등록 저장·취소 버튼을 폼 상단으로, 일정·공지 탭 고정, 회원수첩 검색 분야 칩 줄바꿈. 내 로컬 정보: 회원 프로필 미연결 시 오류 대신 안내 문구. 행사 상세의 초대장 응답·앱 출석은 계속 별도 표시.
- lint·typecheck PASS, 전체 테스트 281 + 1048 PASS. 운영·main·dev DB·EAS·OTA 변경 없음.

## 실기기 QA 수정 (2026-12-16 KST)
- #187(G-09) develop 병합 `2023c21`. #187 병합 후 Dev api 배포 `9924459f`·gathering-admin `9311c2ce` SUCCESS, `/health` 200 (10:56 KST). 운영 미적용.
- 이 PR: 실기기 QA 결함 2건. 내 모임 카드의 "일정 기능이 준비되면 표시됩니다" → 기존 전체 일정 upcoming 타임라인으로 모임별 다음 일정 표시, 없으면 "예정된 일정이 없습니다". 내 정보 프로필 저장 시 저장 성공 안내 후 내 정보 화면 유지(최초 프로필 등록은 복구 코드 화면을 위해 기존 동작 유지).

## G-09 의존성 취약점 (2026-12-16 KST)
- #186(STEP19–20) develop 병합 `f06df9b`. #186 병합 후 Dev api 배포 `b95b907d`·gathering-admin `7c3a3c78` SUCCESS, `/health` 200 (02:19 KST). 운영 미적용.
- 이 PR (G-09, 사용자 승인: 메이저 업그레이드 없이 고칠 수 있는 것만 dev에서 수정): 루트 `overrides`로 전이 의존성 패치. `npm audit fix`는 prisma 6.19.3→6.12.0 다운그레이드와 expo 패키지 재배치를 동반해 사용하지 않음.
- `npm audit` 전체 100→68 (critical 4→2, high 20→10), 운영 의존성 96→84 (critical 2→0, high 19→10). 보고서 기준선(99/95)과 현재 측정값(100/96)은 audit DB 갱신 차이.
- 남김: vitest·tinypool(vitest 4 메이저), zod(4 메이저), prisma·@prisma/config·deepmerge-ts(deepmerge-ts 8 메이저), tar(8 메이저), image-size(2 메이저, metro 의존), decode-uri-component·query-string·expo-router·@react-navigation/core(수정본 0.5.1이 ESM 전용이라 query-string의 require가 깨짐 — 확인 후 제외), expo/react-native 계열 moderate(expo 58·RN 0.89 메이저).
- 검증: lint·typecheck·전체 테스트(281+1044) PASS, api 빌드 PASS, gathering-admin vite 빌드 PASS, gathering-mobile `expo install --check` 최신·`expo-doctor` 18/18, `expo export --platform android` 성공. EAS 빌드 안 함.

## STEP19–20 (2026-12-16 KST)
- #185(STEP18 오류·갭 보고서 `6d6274c`) develop 병합 `1d1d3aa`. #185 병합 후 Dev api 배포 `53a68855`·gathering-admin `a745a75d` SUCCESS, `/health` 200. 운영 미적용.
- 이 PR (STEP19–20): 문서 정정 G-10(docs/gathering/20 P6-05 표기), G-11(TASK_QUEUE STEP02/#103 상태). 코드 결함 수정 없음. 재검증 lint·typecheck·전체 테스트(281+1044) PASS.
- 보류: G-09 의존성 취약점(별도 판단), G-08 회계연도 기준(B-012 사용자 확인), 승인 대기 G-01·G-03~G-05, 최종 QA G-02. 다음: STEP 21.

## STEP18 (2026-12-16 KST)
- #184(STEP16 P8-02·P8-04) develop 병합 `bd863c8`. #184 병합 후 Dev api 배포 `fc53993d`·gathering-admin `1f9e8da7` SUCCESS, `/health` 200 (01:54 KST). 운영 미적용.
- 이 PR (STEP18): 오류·갭 보고서 `docs/gathering/step18-error-gap-report.md`. 기준선 lint·typecheck·전체 테스트(281+1044) PASS, 코드 기능 결함 없음. 남은 항목은 승인 대기·최종 QA·문서 정리·의존성 취약점(G-09).
- STEP16–17 남은 항목: P7-03 BLOCKED(유료 EAS), P8-03 DEFERRED_TO_FINAL_QA, P8-05 BLOCKED(B-003).

## STEP16 4차 (2026-12-16 KST)
- #183(STEP16 P8-01 `0d20e9f`) develop 병합 `790b7be`. #183 병합 후 Dev api 배포 `d03696ba`·gathering-admin `4ba23b71` SUCCESS, `/health` 200 (01:48 KST). 운영 미적용.
- 이 PR (STEP16 / P8-02·P8-04): 운영 마이그레이션 리허설 문서 `docs/gathering/p802-migration-rehearsal.md`(로컬 임시 DB, 운영 DB 미접속, 24개 모두 추가형, 백업 복구 확인)와 배포 준비 보고서 `docs/gathering/p804-release-readiness.md`(승인 목록·체크리스트).
- P7-03 BLOCKED(유료 EAS 빌드 승인 필요). P8-03 DEFERRED_TO_FINAL_QA. P8-05 BLOCKED(B-003).
- **STEP16 남은 항목**: P7-03(승인 대기), P8-03(최종 QA 때), P8-05(B-003). 다음: STEP 17.

## STEP16 3차 (2026-12-16 KST)
- #182(STEP16 P7-02 `56d626e`) develop 병합 `2bb6dd4`. #182 병합 후 Dev api 배포 `3e163a04`·gathering-admin `0ddcb2a1` SUCCESS, `/health` 200 (2026-12-16 01:30 KST). 운영 미적용.
- 이 PR (STEP16 / P8-01): 전체 회귀·권한·개인정보 점검. 합성 데이터 테스트 `apps/api/src/tests/regression-privacy-permission-p801.test.ts` 추가(비로그인·타 로컬·대기/정지 회원 거부, 일반 회원 관리자 기능 거부, 결혼기념일·배우자 생일 미저장, 배우자 생일 컬럼 미추가, 초대장 RSVP·앱 출석 별도 테이블). 마이그레이션 없음.
- P7-03 Android/iOS 빌드 검증: BLOCKED(유료 EAS 빌드 별도 승인 필요).

## STEP16 2차 (2026-12-16 KST)
- #181(STEP16 P7-01) develop 병합 `3a0c981`. 전역 하단 탭 로컬·모임·전체 일정·내 정보 추가. #181 병합 후 Dev api 배포 `412a1cc7`·gathering-admin `4f3e01d8` SUCCESS, `/health` 200 (2026-12-16 01:12 KST). 운영 미적용.
- 이 PR (STEP16 / P7-02): 모바일 '내 정보'에 통합 요약(로컬 소속·회원 상태, 내 로컬 정보 수정 링크, 가입 모임 목록·내 역할) 추가. 로컬·모임 권한 충돌 테스트 `apps/api/src/tests/local-gathering-permission-conflict-s16.test.ts`(로컬 관리자≠모임 관리, 모임 회장·총무≠로컬 관리, 교차 접근 거부, 한쪽 자격 상실이 다른 쪽에 영향 없음). 마이그레이션 없음.
- **STEP16 남은 항목**: P7-03(Android/iOS 빌드 검증, EAS 한도·승인 필요), P8-01 전체 회귀·권한·개인정보 테스트, P8-02 운영 마이그레이션 리허설(복제 DB), P8-04 배포 준비 보고서. P8-03 실기기 QA는 DEFERRED_TO_FINAL_QA. P8-05 휴대폰 본인 확인 BLOCKED(B-003).

## STEP16 진행 (2026-12-16 KST)
- #180(STEP15-2 `0cb96cb`) develop 병합. #180 병합 후 Dev api 배포 `1a7afbd8`·gathering-admin `bd065588` SUCCESS, `/health` 200 (2026-12-16 00:54 KST). 운영 미적용.
- #179 마이그레이션 `20261223000000_local_subscription`: #179 dev api 배포 `a2059fc8` 로그에서 적용 확인, #180 배포 `1a7afbd8` 로그는 "No pending migrations".
- 이 PR (STEP16 / P7-01): gathering-mobile 전역 하단 탭(로컬·모임·전체 일정·내 정보, 활성 탭 상단 3px 바) 추가. 특정 모임 내부 화면은 기존 모임 하단 탭 유지(전역 탭 숨김). 드로어 전역 메뉴 유지. 마이그레이션 없음.
- **DEFERRED_TO_FINAL_QA**: 실기기·모바일 시각 QA.

# RESUME — 작업 재개용 (가장 먼저 읽을 파일)

## STEP15 2차 (2026-12-16 KST)
- #179(STEP15-1 `616981f`) develop 병합. #179 병합 후 Dev api 배포 `a2059fc8`·gathering-admin `9526b5bc` SUCCESS, `/health` 200 (2026-12-16 00:43 KST). 운영 미적용. 추가형 마이그레이션 `20261223000000_local_subscription` dev 적용(자동 배포).
- 이 PR (STEP15-2): 로컬 자료실·회원 사진·정관 PDF 새 업로드 시 이용권 만료/정지·50GB 초과면 409(기록 없는 기존 로컬은 기간으로 막지 않음, 읽기·삭제 유지). 모임 이용권 응답·관리자 모임 상세에 공통 정책(연 60,000원·50GB·초대장 무료·문자 별도) 추가, 관리자 모임 상세에 정책 문구. 모바일: 로컬 관리 '이용권·저장공간' 화면, 모임 설정 하단 이용권·저장공간 요약. 마이그레이션 없음.
- **STEP15 코드 완료(develop)**. 실제 결제(PG·실결제·인앱결제 상품)는 BLOCKED(별도 승인). 실기기·모바일 시각 QA는 DEFERRED_TO_FINAL_QA.
- **다음 작업: STEP 16–17** 로컬 PHASE 7–8 통합·QA.

## STEP15 진행 (2026-12-16 KST)
- #178(STEP14 INV-F `ff958d1`) develop 병합. #178 병합 후 Dev api 배포 `e62c6746`·gathering-admin `c7b265e6` SUCCESS, `/health` 200 (2026-12-16 00:29 KST). 운영 미적용. STEP14 완료.
- 이 PR (STEP15-1): 로컬 단체 이용권·저장공간 상태 API. 추가형 마이그레이션 `20261223000000_local_subscription`(`local_subscriptions`). `GET /api/local/:localId/subscription`(로컬 회원): 상태 UNSET/SCHEDULED/ACTIVE/EXPIRED/REVOKED, 만료, 사용량(로컬 FileObject 합산)·50GB 한도·초과 여부, 공통 정책(연 60,000원, 50GB, 초대장 무료, 문자 별도). 기록이 없는 기존 로컬은 UNSET으로 제한하지 않음. `POST /api/local/admin/:localId/subscription`: 운영자 비밀 수동 부여(1년, 멱등). 실제 결제 연동 없음.
- **BLOCKED(메모)**: 실제 결제(PG 키·실결제·인앱결제 상품 등록)는 별도 승인.
- **STEP15 남은 항목**: 로컬 만료·용량 초과 시 새 업로드 차단, 모임 이용권 응답에 정책·GI 용량 표시, 모바일·관리자 표시 화면, 문서 상태 갱신.
- **DEFERRED_TO_FINAL_QA**: 실기기·모바일 시각 QA.

## STEP14 진행 (2026-12-16 KST)
- #177(STEP14 INV-E `203fe93`) develop 병합. #177 병합 후 Dev api 배포 `6f3a7f72`·gathering-admin `fce3db85` SUCCESS, `/health` 200 (2026-12-16 00:21 KST). 운영 미적용. 행사 상세에 초대장 응답·앱 출석 나란히 표시.
- 이 PR (STEP14 / INV-F): 자동 시나리오 테스트 `apps/api/src/tests/gathering-invitation-invf.test.ts`(시나리오 1·3·4·5·6·7·8·9·10·11, 공개 링크 자동 전달 포함). 시나리오 2·12는 GI 쪽, 13은 실기기(DEFERRED_TO_FINAL_QA).
- **STEP14 코드 DONE**: INV-C1 #173, C2 #174, D #175, 공개 링크 자동 전달 #176, E #177, GI #8·#9·#10, F 이 PR. 실기기·모바일 시각 QA는 DEFERRED_TO_FINAL_QA.
- **다음 작업: STEP 15** 이용권(연 60,000원/단체)·저장공간(50GB/단체) 정책 통합.
- #176(STEP14 공개 링크 자동 전달 `a953bf4`) develop 병합. #176 병합 후 Dev api 배포 `fd3fd388`·gathering-admin `f970590b` SUCCESS, `/health` 200 (2026-12-16 00:07 KST). GI #10 (`chore/cleanup-legacy` `7fc7ee2`) GI dev Backend `cea88252`·Frontend `f023cde3` SUCCESS. 운영 미적용.
- 이 PR (STEP14 / INV-E): 행사 상세에 초대장 응답(RSVP 요약)과 앱 출석을 나란히 표시(`EventInvitationRsvpPane`, INVITE_MANAGE만). 초대장 RSVP 저장소만 읽고 앱 출석 데이터는 읽기 표시만 하며 통합·덮어쓰기 없음. 마이그레이션 없음.
- #175(STEP14 INV-D `f8080b0`) develop 병합. #175 병합 후 Dev api 배포 `c396cf13`·gathering-admin `51b9656b` SUCCESS, `/health` 200 (2026-12-15 23:51 KST). 운영 미적용.
- GI #10 (`chore/cleanup-legacy` 병합 `7fc7ee2`): 파트너 초대장 공개 링크 조회 `GET /api/partner/jci/invitations/:jciInvitationId/public-link`(서버 시크릿, 읽기 전용, 마이그레이션 없음).
- 이 PR: 공개 링크 자동 전달. 공유 조회·수신자 링크 생성 시 publicUrl이 비어 있으면 GI 공개 링크를 조회해 자동 저장(기존 수동 값은 덮어쓰지 않음). `POST .../public-url/sync` 추가. 수동 붙여넣기(`PUT .../public-url`)는 대체 수단으로 유지. 마이그레이션 없음.
- #174(STEP14 INV-C2) develop 병합 `150c9ff`. #174 병합 후 Dev api 배포 `9eaa4244`·gathering-admin `4d513358` SUCCESS, `/health` 200 (2026-12-15 22:51 KST). 운영 미적용.
- GI #8 (INV-GI 1차, `chore/cleanup-legacy` 병합 `a57fd50`): JCI 파트너 SSO·무료 entitlement·템플릿 ORGANIZATION_02_JCI 직행·launch consume.
- GI #9 (INV-GI 2차, 병합 `1570482`): 수신자 토큰·RSVP 웹훅·단체 storage 보고 API. GI dev Backend `649e4a49`·Frontend `81daaa02` SUCCESS.
- 이 PR (STEP14 / INV-D): 발송 대상·수신자 GI 링크(reissue)·공개 링크 복사/공유·`public-url` 저장·문자 mock(`INVITATION_SMS_PROVIDER`)·RSVP 웹훅 수신·RSVP 요약(출석과 분리)·GI storage refresh→50GB `otherBytes` 합산. 마이그레이션 `20261222000000_gathering_invitation_send_rsvp`. 모바일 발송 화면 `invitations/[invitationId]/send.tsx`.
- #173(STEP14 INV-C1 launch API·소유 매핑) develop 병합 `0dc5a31`. #173 병합 후 Dev `api` 배포 `becabfdf`·gathering-admin `28a30ca7` SUCCESS, 추가형 마이그레이션 `20261221000000_gathering_invitation`, `/health` 200(2026-12-15 21:33 KST). 운영 미적용.
- 이 PR: STEP14 / INV-C2 모임 초대장 모바일 화면. 목록·만들기·편집(`app/(app)/groups/[groupId]/invitations/`), launch 결과는 메모리에만 보관하고 토큰은 URL fragment(#token=)로만 전달, 결제 경로 차단(`isPaymentUrl`), Android 뒤로가기·닫기 시 목록 복귀, 행사 상세 「초대장」 버튼(INVITE_MANAGE만). launchUrl 없으면 '준비 중' 안내. 앱 출석·RSVP 데이터 무관. 웹뷰 실기기 DEFERRED_TO_FINAL_QA.
- #172(P6-07 로컬 문자 `38c8ae0`) develop 병합. #172 병합 후 Dev `api` 배포 `ad03a79e`·gathering-admin `b73b2021` SUCCESS, 마이그레이션 `20261220000000_local_sms` dev 적용, `/health` 200(2026-12-15 20:36 KST). 운영 미적용.
- 이 PR: STEP14 / INV-C1 JCI API 파트너 launch 토큰. 추가형 마이그레이션 `20261221000000_gathering_invitation`(GatheringInvitation·GatheringInvitationLaunch). `POST /api/gathering/groups/:groupId/invitations/launch`(INVITE_MANAGE·이용권 확인, 5분 HS256 토큰, 템플릿 ORGANIZATION_02_JCI, free=true, 행사 프리필), 목록·상세, GI 서버용 1회용 교환 `POST /api/integrations/global-invitation/launch/consume`. `GI_PARTNER_LAUNCH_SECRET`(32자 이상) 없으면 503 비활성. 앱 출석과 무관.
- **STEP14 PR 계획**: (1) INV-C1 launch API·매핑 ← 이 PR (2) INV-C2 모바일 초대장 화면·웹뷰·결제 화면 차단 (3) INV-GI GI 저장소 dev 브랜치: 파트너 SSO·무료 entitlement·템플릿 직행 (4) INV-D 발송 대상·링크 복사/공유, 문자 mock (5) INV-E 초대장 RSVP 별도 저장·조회(앱 출석과 나란히, 덮어쓰기 금지) (6) INV-F 14개 시나리오 자동 테스트.
- **BLOCKED(메모)**: GI 파트너 비밀·dev base URL 설정은 환경변수로만(저장소 기록 금지). GI production 변경은 별도 승인.
- **DEFERRED_TO_FINAL_QA**: 모바일 시각 QA, S25 실기기, 웹뷰 실기기(시나리오 13).
- 병합 후 worktree `s14a` 재사용 금지.

## STEP13 진행 (2026-12-15 KST)
- #171(P6-06 로컬 자료실 `18b8bb6`) develop 병합, CI verify PASS(head `3c845f8`). Codex P1(폴더 audience 상속)·P2(staging 키 분리) 반영.
- #171 병합 후 Dev `api` 배포 `d9ed13ed`·gathering-admin `324fd2d2` SUCCESS, 마이그레이션 `20261219000000_local_library` dev 적용, `/health` 200(2026-12-15 20:18 KST). 운영 미적용.
- 이 PR: STEP13 / P6-07 로컬 문자. 추가형 마이그레이션 `20261220000000_local_sms`(LocalSmsConsent·LocalSmsBatch·LocalSmsRecipient). API `/api/local/:localId/sms` preview·batches(이력)·consents, 본인 `my-consent`. 권한 `sms.manage`/LOCAL_OWNER. 어댑터는 기본 비활성, `LOCAL_SMS_PROVIDER=mock`일 때만 mock(기록만). 실제 SMS 발송·업체 연동 없음. 모바일 관리자 '문자 보내기' 화면, 내 정보 수신동의 토글. 예약(scheduledAt)은 기록만, 스케줄러 없음.
- **STEP13(로컬 PHASE 6) 코드 DONE**: P6-01~P6-07(#166~#171 및 이 PR).
- **BLOCKED(메모)**: 실제 문자 발송은 SMS 업체 선정·발신번호 승인·단가 확정·별도 승인 필요(B-003, B-010).
- **다음 작업: STEP 14** GLOBAL INVITATION 연동(INV-C/D/E/F/GI).
- **NOT_RUN**: dev 인증 호출, 실제 dev R2 업로드, Figma 픽셀 대조, Bugbot, 운영/OTA.
- **DEFERRED_TO_FINAL_QA**: 모바일 시각 QA, S25 실기기 테스트.
- 병합 완료 worktree `p601`~`p606` 및 이 PR 병합 후 `p607` 재사용 금지.

## STEP13 진행 (2026-12-15 KST)
- develop 최신: #170(P6-05 로컬 일정 `8f6db9d`). #170 병합 후 Dev `api` 배포 `5e568428`·gathering-admin `7b4cb3bf` SUCCESS, 마이그레이션 `20261218000000` 적용, `/health` 200(2026-12-15 19:24 KST). 운영 미적용.
- 이 PR: STEP13 / P6-06 로컬 자료실(폴더·파일, audience ALL|YB|OB, 권한 다운로드 presignGet) + 정관 원본 PDF 업로드·'원본 PDF 보기'. 추가형 마이그레이션 `20261219000000_local_library`. 관리 권한 `documents.manage`.
- **다음 작업: P6-07** 문자(대상·미리보기·이력·비용 안내, mock/비활성 어댑터, 실발송 없음).
- **NOT_RUN**: dev 인증 호출, 실제 dev R2 업로드, Figma 픽셀 대조, Bugbot, 운영/OTA.
- **DEFERRED_TO_FINAL_QA**: 모바일 시각 QA, S25 실기기 테스트.
- 병합 완료 worktree `p601`~`p605` 및 이 PR 병합 후 `p606` 재사용 금지.

## STEP13 진행 (2026-12-15 KST)
- develop 최신: #169(P6-04 로컬 공지 `f10027e`, CI verify PASS head `5d2c5ea` run 49512714675). #169 병합 후 Dev `api` 배포 `a19f1527`·gathering-admin `df7c3fa2` SUCCESS, 마이그레이션 `20261217000000_local_notice_audience` 적용, `/health` 200(2026-12-15 19:02 KST). 운영 미적용.
- **STEP12(PHASE 5 인계) 코드 DONE**: P5-01~P5-06(#157~#165).
- 이 PR: STEP13 / P6-05 로컬 일정 + 전체 일정 통합. 기존 `Event`에 추가형 `description`(마이그레이션 `20261218000000_local_event_description`). API `/api/local/:localId/events` 목록·상세·등록·수정·삭제(soft), 관리 권한은 `notices.manage`. `GET /api/local/:localId/schedule`은 로컬 일정 + 내가 ACTIVE 멤버인 모임 일정(`listMyEvents`)을 시작순으로 합침(읽기 전용 통합, 원본 데이터 변경 없음). 모바일 `/(app)/local/schedule`: 전체/로컬 탭, 공지 이동, 관리자 등록·수정·삭제. 홈 '일정 · 공지' 타일을 이 화면으로 연결.
- **다음 작업: P6-06** 로컬 자료실. Bugbot 미사용.
- **NOT_RUN**: P6-06~P6-07, dev 인증 호출, Figma 픽셀 대조, Bugbot, 운영/OTA.
- **DEFERRED_TO_FINAL_QA**: 모바일 시각 QA, S25 실기기 테스트. 개발이 모두 끝난 뒤 QA STEP에서 한 번에 진행.
- 병합 완료 worktree `p601`~`p604` 및 이 PR 병합 후 `p605` 재사용 금지.

## STEP13 진행 (2026-12-15 KST)
- develop 최신: #168(P6-03 조항 검색·전자 정관 화면 `c0d255d`, CI verify PASS head `79909db` run 49508424168). #168 병합 후 Dev `api` 배포 `a508bb93`·gathering-admin `e6377564` SUCCESS, 신규 마이그레이션 없음, `/health` 200(2026-12-15 18:40 KST). 운영 미적용.
- **STEP12(PHASE 5 인계) 코드 DONE**: P5-01~P5-06(#157~#165).
- 이 PR: STEP13 / P6-04 로컬 공지. 기존 `Notice`에 추가형 컬럼 `audience`(ALL|YB|OB)·`pinned`·`publishedAt`·`authorUserId`(마이그레이션 `20261217000000_local_notice_audience`). API `/api/local/:localId/notices` 목록·상세·작성·수정·게시·게시취소·삭제(soft). 회원은 게시된 공지 중 전체+본인 구분(YB/OB)만, 관리(`notices.manage`)는 초안 포함. 모바일 `/(app)/local/notices` 목록·상세 펼침·관리자 작성/게시/삭제. 홈 '일정 · 공지' 타일 연결(P6-05에서 일정 통합 예정).
- **다음 작업: P6-05** 로컬 일정 + 전체 일정 통합. Bugbot 미사용.
- **NOT_RUN**: P6-05~P6-07, dev 인증 호출, Figma 픽셀 대조, Bugbot, 운영/OTA.
- **DEFERRED_TO_FINAL_QA**: 모바일 시각 QA, S25 실기기 테스트. 개발이 모두 끝난 뒤 QA STEP에서 한 번에 진행.
- 병합 완료 worktree `p601`·`p602`·`p602b`·`p603` 및 이 PR 병합 후 `p604` 재사용 금지.

## STEP13 진행 (2026-12-15 KST)
- develop 최신: #167(P6-02 PDF 추출 `d842ff3`, CI verify PASS head `a0a0490` run 49503499410). #167 병합 후 Dev `api` 배포 `920c79ca`·gathering-admin `78515072` SUCCESS, 마이그레이션 `20261216000000_local_bylaw_extract` 적용, `/health` 200(2026-12-15 18:12 KST). 운영 미적용.
- **STEP12(PHASE 5 인계) 코드 DONE**: P5-01~P5-06(#157~#165).
- 이 PR: STEP13 / P6-03 조항 검색 + 05 전자 정관 화면. 회원용 `GET /api/local/:localId/bylaws/current`·`/bylaws/search`(게시·현행 정관만, organization=ACTIVE|OB). 모바일 `/(app)/local/bylaws`: 현역/특우 탭, 조항 검색, 장 카드, 개정 이력(현행 버전·시행일). 홈 '정관 · 규정' 타일 연결. 마이그레이션 없음. 원본 PDF 보기는 P6-06 이후.
- **다음 작업: P6-04** 로컬 공지. Bugbot 미사용.
- **NOT_RUN**: P6-04~P6-07, dev 인증 호출, Figma 픽셀 대조, Bugbot, 운영/OTA.
- **DEFERRED_TO_FINAL_QA**: 모바일 시각 QA, S25 실기기 테스트. 개발이 모두 끝난 뒤 QA STEP에서 한 번에 진행.
- 병합 완료 worktree `p601`·`p602`·`p602b` 및 이 PR 병합 후 `p603` 재사용 금지.

## STEP13 진행 (2026-12-08 KST)
- develop 최신: #166(P6-01 정관 구조 `b1d83e1`, CI verify PASS head `b7cc406` run 47881812025). #166 병합 후 Dev `api` 배포 `6787d787`(02:50:42 KST)·gathering-admin `11de48ad`(02:50:08 KST) SUCCESS, 마이그레이션 `20261215000000_local_bylaw_structure` 적용(02:50:23 KST), `/health` 200(2026-12-08 02:51 KST). 운영 미적용.
- **STEP12(PHASE 5 인계) 코드 DONE**: P5-01~P5-06(#157~#165).
- 이 PR: STEP13 / P6-02 PDF 텍스트 추출→검수 대기→게시. 추가형 마이그레이션 `20261216000000_local_bylaw_extract`. 정관 페이지만 `pageFrom`~`pageTo`로 추출, 원문 페이지 대조, 성공 시 `PENDING_REVIEW`. 2016 정관 본문·수첩 PDF 미수록. 가상 픽스처만.
- **다음 작업: P6-03** 조항 검색 + 05 화면. Bugbot 미사용.
- **NOT_RUN**: P6-03~P6-07, dev 인증 호출, Figma 픽셀 대조, Bugbot, 운영/OTA.
- **DEFERRED_TO_FINAL_QA**: 모바일 시각 QA, S25 실기기 테스트. 개발이 모두 끝난 뒤 QA STEP에서 한 번에 진행. 이 PR에서 실기기 확인 시도 없음.
- 병합 완료 worktree `jci-wt-p501`~`p506d`·`p601` 및 이 PR 병합 후 `p602` 재사용 금지.

## STEP12 진행 (2026-12-08 KST)
- develop 최신(당시): #165(P5-06 인계 적용 `1448516`, CI verify PASS head `ce4f5c3` run 47877587457). #165 병합 후 Dev `api` 배포 `c4bf6ff4`·gathering-admin `ca0763ee` SUCCESS, 신규 마이그레이션 없음, `/health` 200(2026-12-08 02:26 KST). 운영 미적용.
- **STEP12(PHASE 5 인계) 코드 DONE**: P5-01~P5-06(#157~#165).

## STEP11 완료 → STEP12 시작 (2026-12-07 KST)
- develop 병합: #154(P4-06 `3a3a2a2`), #155(P4-07 `6a59d50`) — 모두 CI verify PASS, 마이그레이션 없음(서버·스키마 변경 없음). Dev 두 서비스(api·gathering-admin) 배포 SUCCESS(`9b41f067`·`af593777`), `/health` 200(2026-12-07 23:10 KST), 운영 미적용. 운영 미적용.
- **STEP11(PHASE 4) 코드 DONE**: P4-01~P4-07(#147·#149~#152·#154·#155). NOT_RUN: dev 인증 호출(직책·배정·역대회장·명부), 모바일 시각 확인, Figma 픽셀 대조, S25 실기기(→ P8-03). 역대회장·직책 실데이터는 만들지 않았다(대수는 관리자 입력값만, 없으면 null).
- **다음 작업: STEP12 / PHASE 5(인계) — P5-01 권한 부여 기록 테이블(권한 키, 부여자, 기간)** → P5-02 차기 회장 지정→수락 → P5-03 사무국장 지정·명부 확정 → P5-04 효력일 권한 전환 → P5-05 실패·취소·비상 인계. 새 worktree 는 `/workspace/jci-codex/mkwt-full.sh`.
- 병합 완료 worktree `jci-wt-p406`·`p407`·`docs6` 재사용 금지(`docs7` 은 이 문서 PR 병합 후 재사용 금지).

## STEP11 진행 (2026-12-07 KST)
- develop 병합: #149(P4-02 `14f0d2a`), #150(P4-03 `6d0ab10`), #151(P4-04 `7d053c8`), #152(P4-05 `1363de6`) — 모두 CI verify PASS. #149~#151 마이그레이션 없음, #152 는 추가형 `20261209000000_position_assignment_term_number`(nullable `termNumber`)가 Railway dev `api` 배포 `cf1f51ee` 에서 적용됨, `/health` 200(2026-12-07 22:00 KST 확인). 운영 미적용.
- **다음 작업**: **P4-06**(회원 상세 직책 이력, 연도별 명부 조회) → P4-07(관리자 화면 Figma 06, 대수 입력 UI 포함) → STEP12. 역대회장 03/04 화면은 API 에 연결됨(데이터 없으면 빈 상태 유지).
- 기본 직책·배정·복사·이력·역대회장 API 는 모두 dev 인증 호출·모바일 UI·S25 NOT_RUN. 연도 lock 키는 `local-position-year:<localId>:<year>`(슬롯·배정·복사 공통, 두 연도는 오름차순). 이력은 AuditLog 기반(`LOCAL_POSITION_*`), 필터는 metaJson 스캔(상한·cursor).
- 역대회장 대수는 관리자가 입력한 값만 사용, 없으면 null(추정 금지). 전국 JC 조직·역대회장 실데이터 임의 생성 금지.
- 병합 완료 worktree `jci-wt-p402`·`p403`·`p404`·`p405` 재사용 금지(`docs6` 는 이 문서 PR 병합 후 재사용 금지).

## STEP10 완료 / STEP11 시작 (2026-12-02 21:55 KST)
- develop 병합: #145(P3-05 내 정보 편집 Figma 정렬, `f30e1fb`) + P3-06 PR(웹 스크린샷 대조·레이아웃 2건 수정·캡처 스크립트). STEP10 코드 DONE, 검증: 웹 360/390/430 PASS, Figma 픽셀 대조·S25 NOT_RUN.
- **웹 캡처 방법**: worktree 에서 `npx expo export -c --platform web --output-dir <dir>` 후 `CHROME_PATH=/usr/bin/google-chrome node apps/gathering-mobile/scripts/local-web-capture.mjs <dir> <out>`(가상 데이터·목 API). `-c` 필수, 앱 전용 패키지(`expo-image-picker` 등)는 worktree 루트 `node_modules` 에 복사 필요.
- **P4-01**: PR #147(`f200f77`) develop 병합 완료, CI verify PASS. 마이그레이션 `20261208000000_local_position_structure`(추가형)가 Railway dev `api` 배포 `7183acef`에서 dev DB에 적용됨, `/health` 200. 운영 미적용.
- **STEP10 상태**: 코드 DONE(#140~#143·#145·#146). Figma 픽셀 대조·S25 실기기 NOT_RUN(P8-03). **STEP11**: IN_PROGRESS.
- **다음 작업**: STEP11 / PHASE 4 — P4-02 기본 직책 자동 생성 → P4-03 배정 → P4-04 연도 복사·이력 → P4-05 역대회장 데이터(`loadPresidents` 연결) → P4-06 → P4-07. 전국 JC 조직·역대회장 실데이터 임의 생성 금지.
- 병합 완료 worktree `jci-wt-p305`·`p306` 재사용 금지(`jci-wt-p401`·`docs5`는 병합 후 재사용 금지).

## STEP10 진행 (2026-12-02 21:35 KST)
- develop 병합: #140(P3-01), #141(P3-02 홈, `0886274`), #142(P3-03 회원수첩 목록·상세, `a614b55`), #143(P3-04 역대회장 UI, `373683d`). 모두 CI verify PASS.
- **다음 작업**: P3-05 내 정보 상세 편집 화면들(Figma 정렬; 편집 기능 자체는 P2-13 #135 완료) → P3-06 360/390/430 Figma 스크린샷 대조(web preview 또는 S25) → STEP11(PHASE 4 직책·역대회장 데이터, P4-05에서 `loadPresidents` 연결).
- 병합 완료 worktree `jci-wt-p301`~`p304`, `docs3`, `docs4` 재사용 금지.

## STEP09 진행 4 / STEP10 시작 (2026-12-02 20:40 KST)
- develop 병합: #137(P2-09 관리자 등록·수정·CSV/XLSX 가져오기 UI, `e1391b3`), #138(P2-10 관리자 중복 후보·계정 연결 UI, `c948f60`). CI verify PASS(run 46869976502, 46872887269).
- **STEP09/PHASE 2 상태**: P2-01~P2-13 코드 develop 병합 완료. NOT_RUN: S25 실기기, 실제 사진 업로드(dev R2), dev 인증 관리자 성공 경로, 360/390/430 시각 확인(→ P3-06·P8-03에서 수행). 결혼기념일·배우자 생일은 수집하지 않음(D-15).
- STEP10 P3-01(디자인 토큰·`IdPhoto3x4`) PR #140 병합. **다음 작업**: P3-02 01 내 로컬 홈 → P3-03 02 회원수첩 목록·상세 → P3-04 03/04 역대회장 → P3-05 내 정보 편집 화면 → P3-06 360/390/430 대조. 색은 `local-tokens.ts`의 LOCAL_COLORS, 사진은 `IdPhoto3x4` 사용.
- 병합 완료 worktree `jci-wt-adm1`·`jci-wt-adm2` 재사용 금지.

## STEP09 진행 3 (2026-12-02 19:50 KST)
- develop 병합: #134(P2-10, `2534317`), #135(P2-13 내 정보 편집, `7917f6e`). Dev JUSO 실연동 확인(provider juso).
- **다음 작업**: P2-09 관리자 등록/가져오기·P2-10 중복 후보 모바일 관리자 UI(Figma 06) → S25 실기기 확인(내 정보 편집·회원수첩) → STEP10(PHASE 3).
- NOT_RUN: S25 실기기, 실제 사진 업로드(dev R2), 360/390/430 시각 확인, 인증 dev에서 P2-10 관리자 성공 경로.
- 병합 완료 worktree `jci-wt-p210`·`jci-wt-p2myinfo` 재사용 금지.

## STEP09 진행 2 (2026-12-02 19:10 KST)
- develop 병합: #131(P2-09 API, `c0003b1`, 마이그레이션 `20261207000000_member_profile_roster_class`), #132(P2-12 모바일 회원수첩 목록·상세, `5f5f288`). Dev 배포 SUCCESS. Dev JUSO 실연동 PASS(provider juso).
- **다음 작업**: P2-10 중복 후보·관리자 확인 계정 연결(기존 `admin-profile-link.ts` 재사용, 자동 연결·병합 금지) → P2-09 관리자 등록/가져오기 UI(모바일 로컬 관리자 Figma 06) → 모바일 내 정보 편집 화면(MemberPhotoEditor 3:4·AddressSearchField·가족·사업체, P2-04~07 API) → S25 확인.
- 병합 완료 worktree `jci-wt-p2admin`·`jci-wt-p2book` 재사용 금지. 다른 작업자 `feat/group-settings-hub`(#130) 병합됨.

## STEP09 진행 (2026-12-02 18:45 KST)
- develop 병합: #124(P2-03), #125(P2-01·P2-11), #127(P2-02, `cdc4200`), #126(P2-04~07, `028e08a`), #128(P2-08, `45e5645`). 모두 스키마 변경 없음(추가 마이그레이션은 #125만). Dev api·gathering-admin 배포 SUCCESS.
- **다음 작업**: P2-09 관리자 직접 등록 + CSV/엑셀 대량 등록(미리보기·중복 확인) → P2-10 중복 후보·계정 연결 → 모바일 회원수첩 목록·상세(검색 API 사용) → 내 정보 편집 화면(증명사진 MemberPhotoEditor·주소 AddressSearchField·가족·사업체 연결) → S25 실기기 확인.
- worktree `jci-wt-p2photo`·`jci-wt-p2edit`·`jci-wt-p2search`는 병합 완료(재사용 금지, 새 작업은 mkwt-full.sh로 새로).
- 검증 스크립트: `/workspace/jci-codex/verify-wt.sh <worktree>`(패키지 dist 재빌드·generate·migrate·lint·typecheck·test).

## STEP08 완료 후 다음 (2026-12-02)
- P1-09 PR #122 병합(`777ca22`), P1-10 PR #123. **다음 작업: STEP09 PHASE 2(P2-01~P2-11, 회원수첩·내 정보, Figma SSdT1N1zyaaOjFBteoksYo)**. 새 worktree는 `/workspace/jci-codex/mkwt-full.sh <이름> <브랜치>`(전용 prisma client·패키지 dist·시드된 DB). 공유 dist 심볼릭에 `npm run build` 하지 말 것.
- worktree DB `member_wtp109` foundation 시드 없으면 `npm test` 12건 회원수첩 회귀 실패 — CI(깨끗한 DB) 기준 재확인 필요.

## 재개 지시문 (매 실행 시작 시 그대로 수행)
"JCI KOREA 프로젝트의 최신 저장소 상태와 docs/agent 문서를 확인하라. 마지막 완료 작업과 미완료 작업을 대조하고, Codex 사용량이 이용 가능한 상태라면 중단된 개발 작업부터 재개하라. 이미 완료한 기능을 다시 만들지 말고 테스트 및 PR 상태를 검증한 후 다음 작업을 진행하라. Production은 변경하지 말라."

재개 절차: `git fetch` → develop/main·`release/gathering-ha` 최신 커밋·열린 PR 확인 → 이 파일 → `TASK_QUEUE.md` → `BLOCKERS.md` → Cursor CLI(`cursor-agent status`) 인증·Composer 사용 가능 여부 확인 → IN_PROGRESS/WAITING_QUOTA 작업부터. 고급·프리미엄 모델로 우회하지 말 것(D-19).

## ⚠⚠ 최신 지시 (2026-12-02, t147u · D-22) — 아래 모든 내용보다 우선
- 모임 단독 출시 폐기 → 로컬 회원수첩 + GLOBAL INVITATION 포함 통합 앱 정식 출시(Play·App Store). 실행 순서는 `TASK_QUEUE.md` 상단 STEP 01~26.
- 총괄 Grok Bot. 코드 작성은 박스 `cursor-agent --model composer-2.5`(D-19), 작업마다 worktree `/workspace/jci-wt-<작업>`(테스트 DB `member_wt<작업>`, `env.sh`가 PWD로 선택). cursor-gate/GPT 예약 경로는 쓰지 않는다.
- 2026-12-02 16:22 KST 기준: develop `82e3446` worktree. STEP01~07b·P1-09b 병합 완료. STEP08 **P1-10 완료(REVIEW)** — worktree `/workspace/jci-wt-p110`, 브랜치 `test/local-p1-10`. **다음 작업: STEP09 PHASE 2(회원수첩·내 정보)** — 바로 착수(t147u: 사용자 재지시 대기 없음). P1-09는 PR #122로 develop 병합(`777ca22`).
- worktree 주의: 공유 node_modules의 `@member/*`·`@prisma/client`는 `/workspace/jci-gathering-ha`를 가리킨다. 패키지·스키마를 바꾸는 작업은 `/workspace/jci-codex/localize-nm.sh <worktree>`로 `@member/*`를 분리하고 prisma client를 worktree 로컬로 복사·generate 한다(공유 client는 develop 스키마로 유지).
- 사용량 소진 시: 이 섹션에 재개 STEP·브랜치·마지막 커밋을 적고 WAITING_QUOTA. 무한 재시도·유료 모델 전환 금지.
- 확인 필요: D-OPEN-8(회계연도 12/24 기준 vs 현행 달력 연도).

## AUTH-106 (2026-12-01 22:15 KST) — 모임 앱 세션 복구, REVIEW
- Issue #106. 일시적 네트워크·서버 오류에서 로그인 토큰을 지우지 않고 다시 시도 화면을 보인다. 서버·DB 변경 없음.
- 상태 REVIEW. DONE이 아니다. 같은 작업을 다시 구현하지 않는다. JCI-6·PR #104 완료로 바꾸지 않는다.
- 상세는 `TASK_QUEUE.md` AUTH-106, `PROGRESS.md`, `TEST_RESULTS.md`.

## (대체됨, D-22) 우선순위 변경 (2026-11-30, D-16·D-17·D-18·D-19) — 아래 내용보다 우선
- **모임 기능(JCI-6 홈·회계 개편) 먼저 → main → vc17 빌드 → Play 출시. 로컬·회원수첩(JCI-5 P1-09b/P1-09/P1-10 이후)은 출시 뒤 업데이트로.** 12/1 빌드는 연기.
- 운영 데이터(운영 DB 행·R2 사진/영상·파일) 변경 절대 금지. Production·main·운영 DB 는 단계별 사용자 승인.
- 기준 브랜치 `release/gathering-ha`(main `1a63143` + EAS Update #58 cherry-pick `48925ef` + develop `docs/` 만). 로컬 서버·관리자 코드와 로컬 마이그레이션 `20261129*` 는 포함하지 않음. HA PR → `release/gathering-ha` → 병합마다 `develop` 동기화 PR.
- **즉시 재개(2026-11-30 20:53 KST, t134u)**: 12/3 Codex 한도 대기를 기다리지 않는다. 코드 작성은 Cursor Composer 2.5(`cursor-agent --model composer-2.5`, D-19). B-009 RESOLVED(2026-11-30 21:04 KST 인증, PR #75 develop 병합). HA-03~07 API는 PR #77로 `release/gathering-ha`에 병합됨(`1f845e3`, 2026-11-30 21:51 KST). 순서: **HA-08**~10 → HA-11~12 → HA-13 → HA-14(Dev 확인) → REL(승격 PR·vc17 AAB·Play 업로드, 각 단계 사용자 go) → **JCI-7 모임 초대장 기능 코드(INV-C~E, INV-OPEN-4)** 와 JCI-5 재개(사용자 지시 시). JCI-7 분석·설계 문서는 2026-11-30에 develop으로 올라갔다. 기능 코드는 HA/REL보다 앞당기지 않고 `release/gathering-ha`는 수정하지 않는다.
- 확정: EAS Update(#58) 이번 출시 포함(t133u). 출시 전 실기기 OTA 검증. 남은 사용자 승인: HA-04 추가형 마이그레이션의 운영 DB 적용(출시 시점, SQL 첨부 보고), main 승격·Production·vc17 빌드·Play 업로드(각 단계 go).
- 박스 프롬프트: `/workspace/jci-codex/prompts/{ha-03…ha-14,release}.md`. 코드는 `cursor-agent`(Composer). 고급·프리미엄 모델 기본 사용 금지. `p1-*` 는 보류 표시.

## 현재 상태 (2026-11-29 KST)
- PHASE 1. P1-01~P1-04 DONE(develop에 병합, PR #62~#64). P1-05~P1-06은 develop에 병합됨(PR #66, `60a497b`). P1-07 DONE(PR #67, `4835bb8`, CI PASS, Codex 자동리뷰 지적 0). P1-08 DONE(PR #69, `c12d4ae`, CI PASS, ADD-ONLY 마이그레이션 `20261129045855_local_owner_assignment`, Codex 자동리뷰 P2 1건(후보 50건 제한) 반영). Dev 배포 SUCCESS·마이그레이션 적용 확인. **P1-09는 WAITING_QUOTA**(Codex 한도, 코드 변경 없음).
- 내 로컬 상태는 모임 로그인과 가장 최근의 현재 소속을 기준으로 조회한다. 가입 요청은 사용자가 직접 제출할 때만 생성되며 대기 중에는 로컬 데이터 접근이 차단된다.
- 가입 요청과 취소는 기존 프로세스 메모리 레이트리미터를 공유하며 계정당 분당 30회로 제한한다.
- 취소한 요청은 다시 제출할 수 있다. 거절 후 재요청은 **허용으로 확정**(D-14, P1-09b에서 코드 변경 예정, 현재 서버는 아직 `409 LOCAL_REQUEST_REJECTED`). 검증 결과는 `TEST_RESULTS.md` 참고.
- 사용량: Codex는 2026-12-03 13:48 KST까지 한도. JCI-6는 2026-11-30 20:53 KST(t134u)부터 Cursor 기본 Composer로 재개(D-19). 고급 모델 우회 금지.
- P8-05 휴대폰 본인 확인은 유료 연동 승인 대기. 별도 트랙 JCI-4(12/1 09:00 KST) 유지.
- 로컬 관리자의 명시적 본인 확인과 메모를 받아 기존 프로필을 앱 계정에 연결한다. 후보는 이름·회원번호로 찾을 수 있으며 연결과 해제는 감사로그와 이력에 기록한다(D-8).

## ⏸ 보류: JCI-5 다음 작업 (P1-09b → P1-09 → P1-10 — 모임 기능 출시 후 사용자 재개 지시 시, develop 기준)

- **먼저 P1-09b(재가입 허용, D-14)**: 서버 변경 — 거절된 요청이 있어도 새 PENDING 요청 생성 허용(거절 이력·감사 로그 유지, 중복 PENDING은 새 행을 만들지 않음 — 현재 서버는 200 `{created:false}` 멱등 응답이므로 응답 형태 유지, 테스트 포함). 브랜치 `feat/local-p1-09b`, develop PR, CI 통과 후 병합. 상세는 TASK_QUEUE P1-09b. 모바일 P1-09 화면은 그 뒤.
- 확정: 수첩 둘째 날짜(결혼기념일)는 앱에서 수집하지 않는다(D-15). 필드 추가 없음, 질문 종결.

- 브랜치: develop 최신(`c12d4ae` 이후)에서 `feat/local-p1-09` 새로 생성(이전 시도는 탐색만 하고 커밋 없음 → 원격 브랜치 없음).
- Codex 지시문 초안: 박스 `/workspace/jci-codex/codex-prompt-p109.md` (Figma 01 기준 이미지 `/workspace/jci-codex/figma/01-local-home.png`). 그대로 `codex exec` 실행.
- 내용: gathering-mobile 드로어 전역 메뉴(`app-menu.ts` `GLOBAL_MENU_ROUTES`) 맨 앞에 "내 로컬" 항목 추가(정정: 현재 앱에는 전역 하단 탭 바가 없음. 새 하단 탭 바를 만들지 않고 기존 메뉴 라벨·경로·기본 진입 화면·`GATHERING_TABS`는 그대로, 기존 UI 테스트는 기대값 추가만), `GET /api/local/me` 상태별 화면 A(SERVICE_NOT_ENABLED)/B(미요청: 가입 요청)/C(대기: 취소)/D(승인: Figma 01 배치, 타일은 "준비 중"만). 거절 후 재요청은 D-14 확정에 따라 B 화면의 가입 요청 버튼을 다시 보여 준다(P1-09b 서버 변경 후).
- 완료 기준: lint·typecheck·전체 테스트 PASS, preview 하네스로 A~D 390폭 캡처 후 Figma 대조, PR → CI → 병합, docs 갱신.
- 그다음 P1-10(PHASE 1 권한 통합 테스트 + 모임 회귀). 반드시 포함: 본사 서비스 활성화 → 최초 관리자 지정 → 로컬 관리자 가입 승인/거절 → YB/OB 전환까지 HTTP 단일 흐름 테스트(Dev에서 관리자 성공 경로를 못 본 부분의 대체 검증).
- PHASE 1 끝에서 멈춘다. PHASE 2 시작 금지.

## 별도 워크스트림 JCI-6 — 모임 홈·회계 개편 (2026-11-30 추가)
- 지시: 사용자 지시문(2026-11-30). 설계 `docs/gathering/19-home-accounting-plan.md`, 작업 `TASK_QUEUE.md` 「홈·회계 개편 (JCI-6)」 HA-01~HA-14, 결정 `DECISIONS.md` HA-D1~HA-D12.
- 완료: HA-01(분석·설계 문서, docs PR `docs/home-accounting-plan`), HA-02(Figma 확정본: 회계 메인 node `5:2`, 내역 추가 찬조·협찬 node `5:74`). 코드 변경 없음.
- **HA-03~07 DONE(2026-11-30, Composer 2.5)**: 표시용 합계·장부 줄, 찬조 스키마/API, 이월·통합 장부·지난 기록, 홈 요약 API. PR #77+#79가 `release/gathering-ha`에 병합됨(`aea0932`).
- **HA-08 DONE(2026-11-30, Composer 2.5)**: 모바일 회계 메인(Figma `5:2`, `presentTotals` 요약·4탭·필터·통합 장부·지난 기록 라우트). PR #80 merge `6b74379`, 후속 PR #82 merge `ac2f8c2`(head `c23e2ac`). preview 캡처는 NOT_RUN(expo web 미연결).
- **HA-09 DONE(2026-12-01, Composer 2.5, Cursor cloud agent)**: 모바일 내역 추가(`EntryFormScreen`). PR #83 merge `552083a`(head `b7f4877`). 로컬 UI/폼+DB `gathering-sponsorships` 포함 81 PASS. t141u 이전이라 실행기 코드 리뷰만(Bugbot 없음).
- **HA-10 DONE(2026-12-01, Composer 2.5, Cursor cloud agent + executor 검토)**: 행사별 장부 상세·회비 미납(청구-납부, 0 바닥)·영수증 거래 연결·회원 찬조 이력. 검토 수정: 연결 후보에 행사 거래 포함, `receipts/:id` PATCH/DELETE 무효화. PR #86 merge `a0ef9b7`(head `c756beb`). 로컬 관련 112 PASS(DB 포함), typecheck/lint/build PASS, CI verify PASS. Bugbot SKIPPED/NOT_RUN(t141u/D-21, 서버·스키마·권한·결제 변경 없음, `bugbot run` 미게시).
- **HA-11 DONE(2026-12-01, Composer 2.5, Cursor cloud agent + executor 검토)**: 모바일 홈 올해 중심(Figma `14:75`). `HomePane`·`home-view`·`api.home`. 잔액 카드는 연도 있을 때만 "권한 없음", 연도 없으면 숨김. t48·invalidation 테스트를 HomePane으로 갱신. PR #88 merge `f90c262`(head `6639f1e`). 로컬 전체 464 PASS(DB `gathering-home-summary` 포함), typecheck/lint/build PASS, CI verify PASS(run 46462837071). Bugbot SKIPPED/NOT_RUN(t141u/D-21, 서버·스키마·권한·결제 변경 없음, `bugbot run` 미게시).
- **HA-12 DONE(2026-12-01, Composer 2.5, Cursor cloud agent + executor 검토)**: 지난 기록 목록·읽기 전용 장부(`GroupFinancePane` `readOnly`·`yearOverride`)·행사 장부 `?year=`. 마감 연도 쓰기 UI(추가·편집·회비·영수증 첨부/연결) 차단. PR #90 merge `8393007`(head `e204feb`). 로컬 전체 474 PASS(DB 포함), typecheck/lint/build PASS, CI verify PASS(run 46467103015). Bugbot SKIPPED/NOT_RUN(t141u/D-21, 서버·스키마·권한·결제 변경 없음, `bugbot run` 미게시).
- **HA-13 DONE(2026-12-01, Composer 2.5, Cursor cloud agent + executor 검토)**: §4.9·S1~S8·P 커버리지와 공용 픽스처. HA-05/06/07 헬퍼 공유, `it()` 단언 동일. PR #92 merge `7450862`(head `afdd1b8`). 로컬 전체 505 PASS(DB 포함), typecheck/lint/build PASS, CI verify PASS(run 46471186530). Bugbot SKIPPED/NOT_RUN(테스트만, `bugbot run` 미게시). preview·실기기는 NOT_RUN/BLOCKED.
- **HA-14 DONE(2026-12-01, 읽기 전용 Dev 확인)**: development `api`·`gathering-admin`이 develop tip `7545061`(PR #93)을 자동 배포 SUCCESS. 수동 배포·수동 `migrate deploy` 없음. 마이그레이션 `20261204090000_gathering_sponsorship_carry_over`는 2026-11-30 22:27 KST(#78 배포 `5727988b`, commit `3861b27`)에 적용되었고, 현재 배포(02:24 KST)는 `29 migrations found` · `No pending migrations to apply`. Dev `/health` 200(`{"ok":true}`), gathering-admin `/health` 200(`ok`). 비로그인 home/finance/ledger/archive GET은 401 `UNAUTHORIZED`. 인증 GET 스모크는 박스에 기존 Dev 테스트 계정 자격증명이 없어 BLOCKED(신규 계정 생성·Prod 심사용 계정 사용 안 함). Production 서비스·old api/Postgres·main·ONE FC는 읽기 전용으로 production `gathering-api` 배포 설정만 확인: preDeploy `npm run db:migrate:deploy`(= `prisma migrate deploy --schema prisma/schema.prisma`), start `npm run start -w @member/api`. 설정 변경 없음.
- **다음 작업: REL** — `release/gathering-ha` → main 승격 PR, Production 배포/HA 마이그레이션, 실기기 OTA, vc17 AAB, Play 업로드. **각 단계 사용자 go**(D-13). 인증 Dev GET 스모크는 기존 Dev 테스트 계정이 있으면 보강 가능.
- **재개 순서(2026-11-30 변경, D-16)**: ① HA-03~HA-14 DONE(인증 GET 스모크 잔여) → ② REL(사용자 go) → ③ JCI-7 모임 초대장 기능 코드 및 JCI-5 재개(사용자 지시 시). 한 번에 하나만 IN_PROGRESS.
- 병합 규칙(D-18): HA 는 `release/gathering-ha` 기준. 마이그레이션은 생성 시각 타임스탬프(develop 로컬 마이그레이션 `20261129*` 보다 늦음), 로컬 테이블 비참조, 데이터 변경문 금지. 각 HA PR 병합 뒤 `release/gathering-ha` → `develop` 동기화 PR(merge commit, 충돌 시 양쪽 유지). `AppChrome.tsx`·`app/(app)/_layout.tsx`·`app-menu.ts`·`apps/api/src/modules/local/*`·인증 코드는 HA에서 수정 금지. 겹치는 파일(`src/api/client.ts`, 계약 타입, `prisma/schema.prisma`의 `User` 역관계, docs/agent)은 추가만 하고 PR 직전 리베이스.
- **프롬프트 준비 완료**: 작업 박스의 `/workspace/jci-codex/prompts/`에 `ha-03`~`ha-14`·`release` 및 보류된 `p1-*` 가 있다(저장소 미포함). JCI-6는 `cursor-agent`(Composer, D-19)에 이 프롬프트를 입력해 순서대로 실행한다. 기준 브랜치 `release/gathering-ha`에는 #58이 이미 포함되어 있으며, 로컬 코드는 가져오지 않는다.
- **Figma 확정 화면 2차(2026-11-30)**: 홈(올해 중심) `14:75`, 행사별 장부 상세 `14:145`, 지난 기록 목록 `14:211`, 지난 연도 장부 읽기 전용 `14:271`, 빠른 실행 컴포넌트 `15:153`. 원본 01~04와 1차 확정본 `5:2`·`5:74`는 보존. 예시 이름·금액은 가상.
- 핵심 불변식: 현재 잔액 = 기존 `balanceWon`(인계 이월을 수입 줄로 보여도 숫자 동일), 찬조·협찬은 어떤 합계에도 안 들어감, 인계 로직·스냅샷 해시 무변경, 기존 `openingBalanceWon` 삭제·수정 금지.

## Dev 스모크 메모
- Dev 관리자 성공 경로(본사 지정, 로컬 관리자 승인/거절, YB/OB)는 **BLOCKED**: Dev SUPER_ADMIN 자격증명이 박스에 없고 Dev DB는 외부 접근 불가(`railway ssh` 연결 종료). 필요 시 사용자에게 Dev 전용 SUPER_ADMIN 테스트 계정 제공 여부 확인.
- HA-14 인증 GET 스모크(`/home`, finance 요약, ledger, archive)는 **BLOCKED**: 기존 Dev 모임 테스트 계정 자격증명이 박스에 없음. 신규 실명 계정 생성과 Prod 심사용 계정 사용은 하지 않았다. 비로그인 401과 `/health`만 확인.

## 별도 워크스트림 JCI-7 — GLOBAL INVITATION 연동 (2026-11-30 추가)
- 지시: 사용자 t135u·t138u. 설계 `docs/gathering/20-invitation-integration-plan.md`, 작업 `TASK_QUEUE.md` INV-*, 결정 D-20 · INV-D1~INV-D12 · INV-OPEN-1·4·5. t138u: 앱 출석과 초대장 RSVP는 별도 기록, 나란히 표시, 상호 동기화 금지. 앱과 초대장은 따로 출시한다(외부 수신자).
- 완료(문서): INV-A 분석, INV-B 설계. GI는 읽기만 했고 코드를 바꾸지 않았다. 열린 GI PR은 없었다(main `87717cbb64`).
- 핵심 실측: JCI 템플릿 `ORGANIZATION_02_JCI` 구현됨. GI 게시는 유료($30/$10, 전체 무료 아님). RSVP API는 있고 웹훅·수신자 토큰은 없음. JCI 단체 문자 시스템은 없음.
- **기능 코드 시작 금지(현재)**: 다음 IN_PROGRESS는 JCI-6 HA-08(API PR #77 병합 후). INV-C 이후는 REL 다음. 모임 먼저, 로컬 초대장 UI는 INV-OPEN-4.
- GI 작업 시 초대장 전담 봇/열린 브랜치를 확인하고 별도 PR로만 진행. 실문자·실결제·운영 DB 변경 금지.
