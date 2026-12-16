# 20. JCI KOREA × GLOBAL INVITATION 연동 — 분석과 설계 (JCI-7)

> **2026-12-16 STEP 14 상태**: INV-C/D/E/F/GI 코드 DONE(member #173~#177 및 INV-F PR, GI #8·#9·#10 dev). 공개 링크는 GI 파트너 조회로 자동 저장(수동 붙여넣기 대체 유지). 실기기·웹뷰(시나리오 13)는 DEFERRED_TO_FINAL_QA. 실제 문자 발송·GI production은 별도 승인.

작성: 2026-11-30 21:07 KST · 출처: 사용자 지시문 t135u. 2026-11-30 21:13 KST t138u로 앱 출석과 초대장 RSVP는 별도 기록·나란히 표시(상호 동기화·덮어쓰기 금지)로 수정.
> **2026-12-02 갱신(t147u, D-22)**: 통합 출시로 전환. INV-A/B는 완료(재개발 금지)이고, INV-C/D/E/F/GI는 HA/REL 대기 없이 STEP 14에서 구현한다. 제작 권한 임시안 INVITE_MANAGE(회장·총무) 유지, JCI 무료 사용은 서버 서명 토큰·일회성 교환으로만. 저장공간은 단체당 50GB(D-24)이며 GI가 보고한 사용량을 합산한다.

기준 커밋(읽기 전용 확인):

| 저장소 | 기본 브랜치 | SHA | 참고 |
|---|---|---|---|
| `tjddyd55-crypto/member` (JCI KOREA) | `develop` | `19396565` (#75 병합 포함) | `main` `1a63143`. 출시 브랜치 `release/gathering-ha` `dbf92a0` — **이 작업에서 수정하지 않음** |
| `tjddyd55-crypto/global-invitation` (GI) | `main` | `87717cbb64` (2026-11-25, "fix: use general Korean invitation attendance copy") | 열린 PR **0건**. Development 감시 브랜치 `chore/cleanup-legacy`는 main보다 **1커밋 뒤처짐**(11/25 출석 문구 커밋 미포함) |

작업 관리: `docs/agent/TASK_QUEUE.md`의 「초대장 연동 (JCI-7)」(INV-*), 결정은 `docs/agent/DECISIONS.md`의 D-20, INV-D1~INV-D10, INV-OPEN-*.
이 문서는 **분석·설계만** 담는다. 앱·API 기능 코드와 GI 저장소 변경은 이 PR에 없다. 기능 구현은 홈·회계 출시(HA/REL, D-16) 이후에 시작한다.

팀 규칙: GI는 별도 저장소이며 초대장 전담 봇이 작업할 수 있다. 이 계획의 GI 변경은 **이후 별도 브랜치/PR**로만 진행하고, 열린 작업이 있으면 덮어쓰지 않는다. 2026-11-30 기준 GI 열린 PR은 없다. 운영 DB·운영 서버·실제 문자·실제 결제는 사용자 승인 없이 하지 않는다. ONE FC는 건드리지 않는다.

---

## 1. PHASE A — GLOBAL INVITATION 실제 코드

### 1.1 JCI 전용 템플릿 위치와 상태

**구현되어 있다.** 새로 만들 대상이 아니다.

| 항목 | 실제 값 |
|---|---|
| 비주얼 템플릿 ID | `ORGANIZATION_02_JCI` (표시명: JCI) |
| 프리셋 ID | `JCI` (로고·추천 음악 초기값만. 렌더는 저장된 `organization.logo` / `music` 사용) |
| 형제 템플릿 | `ORGANIZATION_01_OFFICIAL` (공식) — 유지 |
| 렌더러 | `frontend/src/templates/organizationJci/` (`OrganizationJciInvitation.tsx`, 테마 `organizationJciTheme.ts`) |
| 에디터 | `frontend/src/editors/messageBranded/jci/` 및 단체 제작 흐름의 organization 단계 |
| 프리셋 코드 | `frontend/src/invitation/organizationPresets.ts` |
| 가이드 | `docs/ORGANIZATION_JCI_TEMPLATE.md`, `docs/ORGANIZATION_PRESETS.md` |
| 브랜드 로고(저장소) | `frontend/public/brands/jci/jci-logo.png` |
| 공유 자산 | R2 `invitation/shared/...` (공식/JCI 로고·Creed Song). 사용자 경로로 복사하지 않음 |
| 기본 음악 | JCI Creed Song (`JCI_CREED_SONG`), 추천곡 2곡 |
| e2e | `e2e/organization-concept.spec.ts` |
| 생성 기본값 | `visualTemplateId=ORGANIZATION_02_JCI`, `presetId=JCI`, 샘플 행사/단체명으로 오염하지 않음 |

레거시 `frontend/src/templates/messageBranded/jci/` 는 트리에 남아 있으나, `docs/INVITATION_SYSTEM_STRUCTURE.md` 기준으로 운영 카탈로그에서 Message/Branded 계열은 제거된 상태다. 연동 진입점은 **`ORGANIZATION_02_JCI` 비주얼 템플릿**이다.

테마 토큰(요약): Blue `#0097D7`, Navy `#1F4789`, ink `#130F2D`, Teal `#57BCBC`. JCI KOREA 앱의 네이비 계열과 가깝지만, GI 문서도 FE SaaS UI 색(`#4F46E5`)과 JCI 초대장 테마를 구분하라고 못 박고 있다. 앱 셸은 JCI KOREA 네이비를 유지하고, 초대장 본문 렌더는 GI 템플릿을 그대로 쓴다.

### 1.2 초대장 제작 흐름 (실제)

일반 사용자 웹 흐름:

1. `/create` → `/create/concept` 로 리다이렉트 (컨셉 선택: WEDDING / FUNERAL / GENERAL / ORGANIZATION).
2. 템플릿 카탈로그에서 비주얼 템플릿 선택.
3. 로그인된 사용자만 `POST /api/invitations` 로 초안 생성 (`GUEST_CREATE_DISABLED`. 게스트 토큰 생성 경로는 403).
4. 본문 필드: `visualTemplateId`, `conceptType`(ORGANIZATION 가능), `data`/`data_json`, `locale`, `templateId`/`templateKey`.
5. 에디터(`/m/editor/[slug]`, `/pc/editor/[slug]`)에서 편집·사진·문구·미리보기.
6. `PATCH /api/invitations/:id` 초안 저장.
7. 네이티브/웹뷰 미리보기용 `POST /api/invitations/:id/owner-preview-token`.
8. 게시: `POST /api/invitations/:id/publish`. **유료 권한(`hasPaidEntitlement`)이 없으면 402 `PAYMENT_REQUIRED`.**
9. 게시 성공 시 8~10자 난수 `shareSlug` 할당, 공개 URL `/i/:shareSlug`.
10. 공개 조회 `GET /api/invitations/share/:slug` — 게시됨 + 결제 권한 필요. 미결제 공개 요청은 결제 화면이 아니라 **404**로 위장한다.

JCI 앱 연동 시 **컨셉·일반 템플릿 선택 화면을 건너뛰고** `ORGANIZATION_02_JCI`로 바로 생성·에디터를 열어야 한다(스펙 STEP 1). 이 직행 진입점은 현재 없다. 추가해야 한다.

### 1.3 저장 API와 링크 생성

| 동작 | API |
|---|---|
| 목록 | `GET /api/invitations`, `GET /api/invitations/recent` |
| 생성 | `POST /api/invitations` (인증 필수) |
| 초안 저장 | `PATCH /api/invitations/:id` |
| 조회(에디터) | `GET /api/invitations/:id` |
| 게시 | `POST /api/invitations/:id/publish` → `{ share_url, shareSlug }` |
| 공개 | `GET /api/invitations/share/:slug`, 페이지 `/i/:slug` |
| 삭제 | `DELETE /api/invitations/:id` |
| 수정 | `PUT /api/invitations/:id` |

`shareSlug`는 crypto 난수(8~10자, `[a-z0-9]`). 초대장 모델에 `title`, `eventDate`, `locationText`, `message`, `data`/`dataJson`, `visualTemplateVersionId`, `status`(DRAFT/SHARED/PUBLISHED), `isPublished`, `isPaid`, `canShare` 가 있다. **단체 ID·JCI 행사 ID·작성자(JCI userId) 소유 필드는 없다.** 연동 시 추가형 컬럼 또는 별도 매핑 테이블이 필요하다.

### 1.4 참석 응답 (RSVP)

서버 API가 **이미 있다.** (`docs/INVITATION_RUNTIME_CONTRACT.md`의 “서버 저장 없음/localStorage만” 서술은 구버전으로, 코드를 우선한다.)

- 공개 제출: `POST /api/rsvp` (`invitationSlug`, `guestName`, `attendance`=`yes|no|maybe`, `guestCount`, `mealChoice`, `message`).
- 유니크 키: **`(invitationId, guestName)`**. 같은 이름이면 upsert로 덮어쓴다.
- 수정: `PATCH /api/rsvp/:id` (이름은 변경 불가).
- 소유자 목록: `GET /api/invitations/:id/rsvps` (로그인 + 편집 권한). 요약 `total` / `attending` / `declined` / `maybe`.
- 관리자 목록: `GET /api/rsvp/:invitationId` (관리자 세션).
- 새 응답 시 초대장 소유자에게 인앱 `Notification`(`RSVP_NEW`)만 생성.
- **RSVP 웹훅은 없다.** 웹훅은 결제(`POST /api/payments/webhook`, `PAYMENT_STATUS_CHANGED`)만 있다.
- 수신자별 고유 링크·철회 가능한 식별 토큰은 **없다**. 공개 링크 `/i/:slug` 공유가 기본이다.
- IP 당 5분에 10회 제한.

JCI 연동에는 수신자 토큰과, 초대장 RSVP를 JCI 앱에 **조회·표시**하기 위한 웹훅(또는 폴링)이 **추가**되어야 한다. 이 데이터는 모임 출석 테이블과 동기화하지 않는다(INV-D11). 기존 이름 기반 유니크는 동명이인·회원 식별에 충분하지 않다.

### 1.5 로그인·인증

- 이메일+비밀번호 가입/로그인 (`POST /api/auth/register|signup|login`), `GET /me`, `POST /logout`, 비밀번호 복구.
- 세션: httpOnly 쿠키 `auth_session_token`(30일) + `Authorization: Bearer` 병행. Railway/프로덕션에서는 `Secure` + `SameSite=None`.
- 매직링크·이메일 코드 엔드포인트는 라우트만 있고 본 기능은 비활성(즉시 반환)으로 보인다.
- 게스트 초대장 생성은 비활성.
- **SSO / 파트너 토큰 교환은 없다.** JCI 앱에서 다시 가입하지 않으려면 GI 쪽에 검증된 파트너 진입을 새로 만들어야 한다.

### 1.6 결제 정책 — 전체 무료가 아님

GI는 **유료 게시 모델이 유지**되고 있다. 일반 이용자 정책을 바꾸지 않는다(스펙과 일치).

| 항목 | 실제 |
|---|---|
| 정가 / 행사 | USD **$30 / $10** (`invitationPricing.ts`, 프로모션 키 `OPENING`). 관리자 DB 설정이 있으면 그것이 권위 |
| 권한 | `hasPaidEntitlement(invitationId)` = 유효한 **PAID** `InvitationPayment` 행이 있을 때만 |
| 게시·공개 | 미결제면 402 또는 공개 404 |
| 결제사 | Toss Payments (USD 외화 MID 중심). Stripe는 런타임 비활성. `PAYMENT_PROVIDER=mock` 은 개발/테스트만, 프로덕션 거절 |
| 웹훅 | 결제 상태만 |
| 쿠폰 | PERCENT / FIXED_AMOUNT, prepare 시 RESERVE, 결제 시 REDEEM. 100% 쿠폰은 `POST /api/invitations/:id/payment/settle-zero` (provider=`coupon`, 금액 0) |
| 개발 시드 쿠폰 | `JCI50`, `DEVFREE100`. **프로덕션 시드 금지**(문서). JCI 무료 권한을 이 쿠폰/쿼리스트링에 의존하면 안 된다 |
| 구 문서 | `docs/pricing.md`, `docs/01_CURRENT_PHASE.md` 는 오래된 서술($10/$20, Stripe 준비)이 남아 있음. 런타임 SSOT는 `docs/PAYMENT_IMPLEMENTATION.md` + 코드 |

JCI 회원 무료는 **서버가 확인한 연동 권한으로 PAID와 동등한 entitlement를 부여**하는 방식으로 설계한다. 공개 쿠폰, `isJci=true` 같은 클라이언트 플래그, 웹뷰에서 settle-zero를 직접 호출하는 방식은 사용하지 않는다.

### 1.7 사진 업로드·저장

- Cloudflare R2 버킷 `platform-assets`, 프로젝트 루트 `invitation`.
- 흐름: `POST /api/media/presign` → 브라우저가 presigned URL로 PUT → `POST /api/media/confirm`.
- 사용자 자산 키: `invitation/{environment}/users/{userId}/invitations/{invitationId}/{assetScope}/{uuid}.{ext}`.
- 공유 자산: `invitation/shared/...` (환경 세그먼트 없음). 일반 사용자는 업로드·삭제 불가.
- 프론트는 object key를 조합하지 않고 서버가 준 `publicUrl`만 저장.
- JCI KOREA R2(모임 키 `.../gatherings/{groupId}/...`)와 **버킷 정책·키 공간이 다르다.** 무리하게 한 버킷/프리픽스로 합치지 않는다.

조회량 모니터링용 `InvitationView` 테이블과 `invitationAnalytics` 라우트가 이미 있다.

---

## 2. PHASE A — JCI KOREA 실제 코드

### 2.1 행사 API와 프리필에 쓸 필드

기본 경로 `/api/gathering`. 행사:

- `GET/POST /groups/:groupId/events`
- `GET/PATCH /groups/:groupId/events/:eventId`
- `PUT /groups/:groupId/events/:eventId/attendance` (모임 앱 자체 출석)

`GatheringEvent` 필드: `title`, `startsAt`, `endsAt?`, `place?`, `description?`, `status`, `groupId`, `createdByUserId`.
뷰에 `groupName`, `myAttendance`, 집계(`ATTENDING` / `DECLINED` / `UNDECIDED`)가 포함된다.

스펙이 요구하는 자동 입력 매핑:

| 스펙 | JCI 필드 |
|---|---|
| 행사명 | `title` |
| 행사 날짜·시작 시간 | `startsAt` (ISO, KST 표시) |
| 장소 | `place` |
| 행사 설명 | `description` |
| 주최 모임명 | `groupName` |

행사 없이 새 초대장을 만드는 경로도 필요하다. **로컬 일정/행사 API는 PHASE 6(P6-05) TODO**였으나 이후 P6-05 DONE(#170). 로컬은 당분간 “행사 없이 만들기” 또는 후속 일정 연동이 된다.

모임 앱에도 이미 행사 출석(`GatheringEventAttendance`, 로그인 회원×행사 유니크)이 있다. GI RSVP와 **별개 기록으로 유지**한다(INV-D11, t138u). 한쪽을 다른 쪽에 덮어쓰거나 동기화하지 않고, 행사 화면에서 나란히 보여 준다. 초대장 응답에는 외부인이 포함된다. 일반 공유 링크로는 신원을 추정하지 않는다.

### 2.2 모임·로컬 회원과 권한

모임:

- 활성 회원 목록 `GET /groups/:groupId/members` (검색은 앱 회원 탭에 있음).
- 권한 키에 이미 **`INVITE_MANAGE`** 가 있다. 회장(`PRESIDENT`)·총무(`SECRETARY`)에게 부여. 재무·추가 임원·일반 회원은 없음.
- 이 키는 현재 모임 초대 코드(`INVITE_MANAGE`/초대 링크) 용도에 가깝다. 초대장 제작 권한으로 **재사용을 권장**하되, “승인된 모든 회원이 만들 수 있는지”는 INV-OPEN-1.
- 이용권: `GET /groups/:groupId/subscription`. 기간 만료·정지 시 새 행사·장부·업로드는 409. 초대장 제작도 **단체 서비스 활성(이용권)** 을 같은 기준으로 검사한다.

로컬:

- P1 서버: 로그인 + `LocalMembership` ACTIVE, 서비스 활성화 필드, 가입 승인, YB/OB, 최초 관리자 지정 등이 develop에 있다.
- 로컬 회원 목록·필터 UI와 로컬 일정은 JCI-5/PHASE 6이 아직이다. 로컬 초대장 화면은 회원 API가 허용하는 범위부터, 전체 UX는 로컬 기능 재개 후가 안전하다.

### 2.3 문자 발송 구조 — 아직 없음

재사용할 “JCI KOREA 문자 발송 시스템”은 **구현되어 있지 않다.**

- 회원 탭의 “전화·문자”는 기기 `tel:` / `sms:` 링크 수준이다.
- PHASE 6 `P6-07`: 대상·예약·이력·수신동의 + **mock provider**, 실발송 비활성 — 구조·mock/비활성 어댑터 구현(P6-07 PR). 실발송·업체 연동은 BLOCKED(별도 승인).
- `D-OPEN-5` / `B-003`: 문자 업체(알리고 통합 vs 단체별 계정 등) 미정, 유료, 승인 필요.

따라서 PHASE D는 **링크 복사·시스템 공유·외부 번호 입력부터 완료**하고, 실제 단체 문자는 어댑터 설계만 지금 고정한 뒤 P6-07(및 업체 결정)과 연결한다. 테스트에서 실발송·대량 발송을 하지 않는다.

### 2.4 저장 공간 사용량

- 한도: 십진 **50GB** (`STORAGE_QUOTA_BYTES = 50_000_000_000`). 사진·영상·영수증·자료를 합산 (`storage-policy.ts`, `usage.ts`).
- 조회: `GET /groups/:groupId/storage`.
- 모임 R2 키: `{env}/gatherings/{groupId}/events/...`. 회원수첩 프로필 키 규칙은 있으나 연동하지 않음.
- GI 업로드 용량은 현재 이 합계에 **포함되지 않는다.** 합치지 않고, GI가 보고한 바이트를 모임의 `invitationBytes`(또는 `otherBytes` 확장)로 더하는 방식이 안전하다.

요금 문구: 지시문은 일반 모임·로컬JC 연 60,000원. 도메인 코드에는 예전 3만 원 상수와 “새 정식 요금은 별도 상수” 주석이 있다. 이번 연동에서 요금 체계를 바꾸지 않는다.

### 2.5 네이티브 화면

앱은 `apps/gathering-mobile` (표시명 JCI KOREA, 네이비 톤). 모임 상세 탭: 홈·회원·일정·사진·자료실·회계. 행사 만들기·상세(`events/new.tsx`, `events/[eventId].tsx`), 전체 일정, 회원 검색이 있다.

**초대장 만들기·내 초대장·발송 대상 선택 화면은 없다.** `react-native-webview` / `expo-web-browser` 의존성도 develop 트리에 없다. 웹뷰 연동은 신규다. 딥링크 스킴 `jcikorea://` 는 모임 초대 수락에 이미 쓰인다. 복귀용으로 확장할 수 있다.

로컬 홈·회원수첩 화면은 D-16으로 출시 제외·일시 정지 상태다.

---

## 3. 재사용 목록과 신규 개발 항목

### 3.1 재사용 (다시 만들지 않음)

- GI: `ORGANIZATION_02_JCI` 템플릿·에디터·미리보기·저장·게시·공개 페이지 `/i/:slug`
- GI: RSVP 폼·서버 저장·소유자 목록 API (토큰/웹훅은 확장)
- GI: R2 presign/confirm 업로드, 공유 로고·Creed Song
- GI: 세션(쿠키/Bearer), 초안 PATCH, owner-preview-token
- JCI: 모임 행사 API(프리필), 회원 목록·검색, `INVITE_MANAGE` 권한 키, 이용권·50GB 사용량 프레임, 행사 출석 테이블, 네이비 앱 셸, `jcikorea://` 스킴
- 나중에: 문자 어댑터는 P6-07 인터페이스를 재사용(구현은 후속)

### 3.2 신규 (최소 추가)

**JCI KOREA (`member`)**

- 파트너 토큰 발급 API: 로그인·소속·이용권·제작 권한·무료 대상 검증 후 짧은 TTL 서명 토큰
- 소유·매핑 테이블(추가형): `groupId` 또는 `localId`, `eventId?`, `authorUserId`, GI `invitationId`, 운영 연도
- 내 초대장 목록/상세/추가 발송/참석 현황 조회 API·화면
- 행사·모임·로컬 화면의 「초대장 만들기」 버튼
- 웹뷰(뒤로가기, 복귀 딥링크, 업로드, 결제 화면 차단)
- 발송: 전체/선택 회원, 외부 번호, 링크 공유. 발송 전 확인 요약(대상 수, 유효 번호, 중복·제외, 예상 금액, 발신번호) — 문자 준비 전이면 금액·발신번호는 “문자 연동 대기”
- 수신자 레코드 + 고유 링크 요청(GI)
- 초대장 RSVP를 JCI에서 조회·표시(행사 출석 테이블과 분리, 나란히 표시. 상호 덮어쓰기·동기화 금지)
- GI 업로드 바이트를 50GB에 포함하는 사용량 반영(버킷 병합 없이)
- 생성량·조회량·용량·API 요청 모니터링(초기엔 기존 로그/카운트 재사용)

**GLOBAL INVITATION (이후 별도 PR, 이번 런에서 코드 변경 없음)**

- 파트너 SSO 진입: 서명 토큰 검증, JCI 재검증, 세션 수립, 별도 회원가입 없음
- JCI 템플릿 직행 URL (컨셉/카탈로그 생략)
- 행사 프리필 수신(수정 가능)
- 서버 entitlement(`provider` 예: `jci_sso` 또는 별도 테이블). `hasPaidEntitlement`가 이를 인정. 일반 결제 우회 방지
- JCI 웹뷰에서 결제 화면 비노출 + 서버에서도 결제 불필요
- 소유 메타(jci group/local/event/author) 저장
- 수신자별 추측 불가 토큰, 만료·철회, 해당 링크로 RSVP 시 회원 연결
- 외부인용 초대 대상 레코드
- RSVP 웹훅 또는 서명된 콜백 (재시도 멱등)
- JCI 소유 초대장의 업로드 바이트 보고 API
- 기존 일반 사용자 결제·템플릿·공개 URL 동작 회귀 유지

---

## 4. PHASE B — 연동 구조

### 4.1 인증된 JCI 무료 진입 (SSO)

권장 흐름:

1. 앱이 JCI API에 `POST /api/gathering/groups/:groupId/invitations/launch`(가칭) 또는 로컬 대응 경로를 호출한다. `eventId`는 선택.
2. 서버가 모두 확인한다: (1) 로그인 (2) 해당 단체 ACTIVE 회원 (3) 이용권/로컬 서비스 활성 (4) 제작 권한 (5) JCI 전용 템플릿 무료 대상.
3. 짧은 TTL(예: 5분)의 서명 토큰을 발급한다. 클레임 예: `iss=jci-korea`, `aud=global-invitation`, `sub=jciUserId`, `groupId` 또는 `localId`, `eventId?`, `jti`, `exp`, `scope=invitation:create|edit`. **클라이언트 쿼리 `isJci=true` 는 권한이 아니다.**
4. 앱이 GI 파트너 URL을 웹뷰로 연다. 토큰은 프래그먼트 또는 일회 교환용 POST/코드로 전달하고, 로그에 남기지 않는다.
5. GI가 서명을 검증하고(공유 비밀 또는 JCI JWKS), 필요하면 JCI 서버에 토큰 `jti`를 재확인(1회용). 통과 시에만 세션을 만들고 JCI entitlement를 부여한다.
6. 이미 연결된 GI 사용자 식별자가 있으면 재사용하고, 없으면 파트너 계정/세션을 서버가 만든다. 사용자에게 이메일 가입·결제를 요구하지 않는다.
7. 일반 GI 이용자가 같은 엔드포인트를 호출하거나 토큰을 위조하면 거절한다. 공개 쿠폰·mock 결제·클라이언트 settle-zero로 무료 게시를 열지 않는다.

웹뷰 쿠키: GI가 이미 `SameSite=None; Secure` 를 쓰므로 크로스 사이트 웹뷰에 맞춰져 있다. 구현 시 Android/iOS 쿠키·파일 업로드 권한을 실기기로 확인한다(시나리오 13).

### 4.2 행사 정보 전달

런치 API가 행사·단체 스냅샷을 토큰 또는 일회 페이로드로 넘긴다. GI 생성 시 `title` / `eventDate` / `locationText` / `message`(설명) / 주최명에 채운다. 사용자는 에디터에서 수정할 수 있다. `eventId`가 없으면 빈 초안만 연다.

### 4.3 소유 관계

JCI 쪽이 권위의 매핑을 가진다.

- `orgType`: `GATHERING` | `LOCAL`
- `orgId`: `groupId` 또는 `localId`
- `eventId` (nullable)
- `authorUserId`
- `giInvitationId`
- `operatingYear` (기본 목록 필터용, 기록은 연도 삭제 없이 보존)

목록 권한은 기존 단체 권한과 같게: 제작·관리(권한 키)는 수정/추가 발송/관리, 일반 회원은 공개 링크 수준의 보기만. 다른 단체 ID로 조회하면 404/403.

### 4.4 발송 대상과 수신자 토큰

- **전체/선택 회원**: JCI가 회원 범위를 강제하고, GI에 수신자 생성(회원 ID 해시 또는 opaque id, **전화번호는 필요 최소만**, 가능하면 GI에는 번호를 안 넘기고 문자는 JCI가 보낸다).
- 수신자마다 추측 불가 토큰, 만료·철회 가능. 링크 예: `/i/:shareSlug?t=...` (구현 시 GI 규칙에 맞게). 이 링크로 RSVP하면 회원과 연결.
- **외부인**: 별도 수신자(이름/번호 또는 링크만). 공개 초대장 열람·응답은 가능, 단체 내부 관리 화면은 불가.
- **일반 공유 링크**: 신원 추정 금지. 미응답 집계는 “고유 링크로 초대한 인원 중 미응답”과 “공개 링크 응답”을 구분해 보여 준다.
- 카카오톡은 OS 공유 시트 우선. 비즈메시지 대량 발송은 별도 계약으로 분리(이번 범위 밖).

### 4.5 초대장 RSVP와 앱 출석은 별도 (INV-D11, t138u)

앱 출석(`GatheringEventAttendance`)과 초대장 RSVP는 **별도 기록**이다. 한쪽을 다른 쪽에 덮어쓰거나 동기화하지 않는다. 초대장 응답에는 외부인이 포함되므로, 행사 관리 화면에서는 두 집계를 **나란히 표시**한다.

- GI에 RSVP 웹훅이 없으므로, 초대장 현황을 JCI 앱에 보여 주기 위한 **최소 콜백(또는 폴링)** 을 GI에 추가하는 것을 권장: RSVP 변경 시 JCI `POST`(서명, `eventId`, `invitationId`, `recipientId?`, `attendance`, `occurredAt`, `idempotencyKey=rsvpId+updatedRevision`). 이 콜백은 **초대장 RSVP 저장소만** 갱신한다. `GatheringEventAttendance`에는 쓰지 않는다.
- 없거나 실패하면 JCI가 `GET .../rsvps`를 주기적으로 풀링(백업). 동일 키는 초대장 현황만 멱등 갱신.
- GI `yes` / `no` / `maybe`는 모두 초대장 집계에만 반영한다. **`maybe`는 초대장 집계에만 표시**하고 모임 출석으로 매핑하지 않는다(INV-D12).
- 고유 링크 응답이 회원과 연결되더라도 모임 출석 행을 만들거나 바꾸지 않는다. 공개 링크 응답도 초대장 현황에만 집계하며 신원을 추정하지 않는다.

### 4.6 문자 어댑터 (업체 비종속)

인터페이스만 지금 고정한다. 구현체는 mock이 기본, 실발송은 승인 후.

- `quote(recipients) → { billableCount, excluded, estimatedCost, senderNumber }`
- `send(approvedQuoteId)` — 사용자가 확인한 뒤에만
- 발신번호는 그 단체에서 **승인된 번호만**. 회장 교체 후 새 번호가 승인되기 전에는 그 번호로 보내지 않음
- 실패·중복·재시도 기록, 수신거부·미동의는 정책대로 제외
- 알리고에 하드코딩하지 않음
- 초대장 제작·링크는 무료, 문자만 단체 충전 잔액 차감

문자가 준비되기 전 UI는 링크 공유를 완료 경로로 두고, 문자 버튼은 “연동 대기”로 명확히 구분한다.

### 4.7 저장 용량 — 버킷을 합치지 않음

- 파일은 계속 GI R2(`invitation/...`)에 둔다. JCI R2(`gatherings/...`)로 복사·이관하지 않는다.
- GI는 JCI 소유 초대장의 확인된 업로드 바이트를 보고한다(초대장 ID, orgId, bytes, object count). 삭제는 음수/재계산.
- JCI는 단체 사용량에 `invitationBytes`를 더해 50GB를 넘으면 새 업로드를 거절한다. 거절은 GI presign 전에 JCI 쿼터 확인(토큰 또는 서버 간 호출)으로 막는다.
- 공유 템플릿 로고·공용 음악은 단체 용량에 넣지 않는다(공유 자산).

### 4.8 웹뷰 UX·보안

앱 흐름: 일정/행사 → 초대장 만들기 → (세션 토큰) → GI JCI 템플릿 에디터 → 미리보기 → 저장·링크 생성 → 앱으로 복귀 → 발송 방법 → 참석 현황.

확인 항목:

- Android 하드웨어 뒤로가기 = 웹뷰 히스토리, 첫 페이지에서는 앱 화면으로
- iOS 완료/닫기 및 `jcikorea://invitation/...` 복귀
- 사진 업로드(권한, 카메라/앨범, multipart/presign PUT)
- JCI entitlement이면 결제 라우트 진입 차단(프론트+서버)
- 세션 만료 시 재발급, 토큰 재사용 금지
- 외부 공개 링크는 시스템 브라우저/공유로, 내부 관리 URL은 비회원에게 열리지 않음

### 4.9 비용 모니터링 (초기)

기존 인프라 재사용. 모임마다 Railway 서비스를 만들지 않는다.

- 생성량: JCI 매핑 테이블 수
- 조회량: GI `InvitationView` / analytics API
- 이미지 용량: 4.7 보고 값 + 모임 storage API
- API 요청: 기존 서버 로그/레이트리미트
- Railway 사용량: 각 프로젝트 대시보드(GI 공동 사용). 운영 변경 없음

---

## 5. 테스트 계획 (스펙 14개, PHASE F)

자동 테스트와 실기기를 분리해 `TEST_RESULTS.md`에 기록한다. 실발송·실제 카드 결제는 하지 않는다.

| # | 시나리오 | 자동 | 실기기 |
|---|---|---|---|
| 1 | JCI 회원이 무료로 초대장 생성·게시 | 권한·entitlement 단위/API | 앱에서 생성 후 결제 화면이 안 보임 |
| 2 | 일반 GI 사용자의 무료 권한 우회 차단 | `isJci` 쿼리, 위조 토큰, 만료 토큰, 타 단체 토큰, 쿠폰 없는 settle-zero | — |
| 3 | 행사 정보 자동 입력·수정 가능 | 프리필 매핑 테스트 | 행사 상세에서 만들기 |
| 4 | 편집·저장·재접속 | API 초안 라운드트립 | 웹뷰 재진입 |
| 5 | 전체 회원 선택(미리보기 숫자, 발송 전 확인) | 권한·중복·제외 계산(문자 mock) | UI 확인, 실발송 없음 |
| 6 | 선택 회원 발송 | 필터·선택 API | 동일 |
| 7 | 외부인 링크 공유 | 공개 링크 열람, 내부 API 403 | OS 공유 시트 |
| 8 | 참석 여부 응답 | RSVP upsert, 토큰 링크 | 공개 페이지 |
| 9 | 행사 화면에 초대장 현황과 앱 출석을 나란히 표시(출석 테이블 불변) | 웹훅/폴링이 초대장 저장소만 멱등 갱신, 출석 행 0건 변경 | 두 집계가 따로 보임 |
| 10 | 중복 응답·중복 발송 | idempotency, 문자 mock 중복 거절 | — |
| 11 | 다른 로컬·모임 초대장 접근 차단 | 403/404 | — |
| 12 | 기존 GI 일반 사용자 기능 유지 | GI 회귀(생성·결제 mock·게시·RSVP) | — |
| 13 | Android·iOS 웹뷰(뒤로가기, 복귀, 업로드, 결제 차단) | 가능한 단위만 | **실기기 필수**, 불가 시 BLOCKED |
| 14 | 기존 로컬·회계 회귀 | 기존 `npm test` + 로컬/회계 스위트 | HA 화면 회귀는 HA-13과 분리 기록 |

이번 문서 PR은 기능 테스트를 실행하지 않는다(코드 변경 없음).

---

## 6. 작업 순서와 JCI-5(로컬)와의 관계

기능 코드는 HA/REL보다 앞당기지 않는다(D-16). 이 문서 PR만 develop에 올린다. `release/gathering-ha` 파일은 수정하지 않는다.

권장 순서:

1. **HA-03~HA-14 → REL** (진행 중, 최우선)
2. **INV-C · INV-D(링크 공유) · INV-E** 를 **모임**부터 (행사·회원·`INVITE_MANAGE`·50GB가 이미 있음). 1차 Play 출시 패키지에는 넣지 않음
3. **JCI-5** 로컬·회원수첩 재개(기존 계획: P1-09b → P1-09 → P1-10 → PHASE 2…)
4. **로컬 초대장 UI·YB/OB 필터·로컬 일괄 발송**은 로컬 회원 목록이  usable 한 뒤(또는 P1 서버 API만으로 최소 구현 후 UI는 후속)
5. **문자 실연동(INV-D 후반)** 은 P6-07 + D-OPEN-5/B-003 해소 후
6. **INV-F** 14개 시나리오, 자동/실기기 분리 보고

플래그(INV-OPEN-4): 스펙은 로컬과 모임 모두 지원해야 한다. 로컬 수첩이 끝날 때까지 초대장 전체를 멈추지 말고, **모임부터 구현**하는 것을 권장한다. 순서를 바꾸려면 성용님 확인.

구현 모델: 코드는 Cursor 기본 Composer(D-19). GI 변경은 GI 저장소의 별도 브랜치/PR, Development는 `chore/cleanup-legacy` 감시 정책을 존중하고 열린 작업과 충돌하지 않게 한다.

---

## 7. 성용님 확인이 필요한 항목

t138u로 해소된 항목: INV-OPEN-3 → INV-D11(별도 기록·나란히 표시, 상호 동기화 금지). INV-OPEN-2 → INV-D12(`maybe`는 초대장 집계에만, 출석 매핑 없음).


| ID | 질문 | 임시안(구현 전 확인) |
|---|---|---|
| INV-OPEN-1 | 초대장 제작 권한: 승인된 모든 회원인가, 회장·총무(`INVITE_MANAGE`)만인가 | **임시 유지**: `INVITE_MANAGE`(회장·총무)만 제작·발송. 다른 회원은 링크 수신·응답만 |
| INV-OPEN-4 | 로컬 초대장 화면을 JCI-5보다 앞당길지, 모임 먼저인지 | 모임 먼저, 로컬은 회원 목록 이후(§6) |
| INV-OPEN-5 | GI 운영/개발 공개 도메인(웹뷰 base URL) | 저장소에 비밀을 적지 않고, 구현 시 환경 변수로. 운영 배포는 승인 후 |

운영 배포, 운영 DB 추가형 마이그레이션, GI 프로덕션 배포, 실제 문자·결제는 기존처럼 **단계별 승인**이 필요하다.


## STEP15 이용권·저장공간 정책 통합 (2026-12-16)
- 공통 정책 `ORGANIZATION_PLAN_POLICY`: 단체당 연 60,000원, 단체당 50GB, 초대장 무료, 문자 별도 과금.
- 모임: 기존 이용권·50GB(초대장 GI 용량 합산 포함) 재사용. 이용권 응답·관리자 상세에 정책 표시, 모바일 모임 설정에 요약.
- 로컬: `local_subscriptions`(추가형). 상태·만료·사용량(로컬 FileObject 합산) API, 운영자 수동 부여, 만료·용량 초과 시 새 업로드 409, 모바일 이용권·저장공간 화면. 기록 없는 기존 로컬은 제한하지 않음.
- 실제 결제 연동은 별도 승인(BLOCKED). 상태: 코드 DONE(develop #179 및 STEP15-2 PR).

## STEP16 로컬 PHASE 7 통합 (2026-12-16)
- P7-01 (#181): gathering-mobile 전역 하단 탭 로컬·모임·전체 일정·내 정보. 특정 모임 내부 화면은 기존 모임 하단 탭 유지.
- P7-02: '내 정보' 통합 요약(로컬 소속·상태, 가입 모임·역할). 로컬·모임 권한은 독립이며 충돌 테스트로 확인. 초대장 RSVP·앱 출석 데이터는 변경 없음.
- 남은 항목: P7-03, P8-01·P8-02·P8-04. 실기기·시각 QA는 DEFERRED_TO_FINAL_QA.


## STEP16 상태 (2026-12-16 KST)
- P8-01 전체 회귀·권한·개인정보 테스트 DONE(#183). P8-02 마이그레이션 리허설·P8-04 배포 준비 보고서: [p802](./p802-migration-rehearsal.md), [p804](./p804-release-readiness.md). P7-03 BLOCKED(유료 EAS 승인), P8-03 DEFERRED_TO_FINAL_QA, P8-05 BLOCKED(B-003).

## STEP18–20 (2026-12-16 KST)
- 오류·갭 보고서와 수정·재검증 결과: [step18-error-gap-report](./step18-error-gap-report.md). 코드 결함 없음, 문서 정정 2건, 재검증 PASS.
