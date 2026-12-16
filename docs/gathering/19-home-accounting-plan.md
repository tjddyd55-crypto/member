# 19. 모임 홈·회계 개편 — 분석과 설계 (JCI-6)

작성: 2026-11-30 KST · 기준 커밋 develop `5999a8a` · 출처: 사용자 지시문(2026-11-30 「JCI KOREA 모임 앱 홈·회계 UI/UX 개편 통합 개발 지시문」)과 직전 요청(금액 없는 식사·물품 후원 기록 필요).
작업 관리: `docs/agent/TASK_QUEUE.md`의 「홈·회계 개편 (JCI-6)」(HA-xx), 결정은 `docs/agent/DECISIONS.md`의 HA-D1~HA-D12.
> **2026-12-02 갱신(t147u, D-22)**: HA-03~14는 구현·main 반영 완료(PR #95, 핫픽스 #99/#101). 후속은 Issue #115(전체 회계·일정 재무 공통 입력 폼, STEP 07). 회계연도 표기는 D-OPEN-8 참고(현행 달력 연도 유지).

이 문서는 분석·설계만 담는다. 코드 변경은 아직 없다(Codex 한도로 2026-12-03 13:48 KST 이후).

---

## 1. 현재 구조 (STEP 1 분석, 읽기 전용)

### 1.1 관련 파일
| 영역 | 파일 |
|---|---|
| 모임 화면(탭 6개: 홈·회원·일정·사진·자료실·회계) | `apps/gathering-mobile/app/(app)/groups/[groupId]/index.tsx` (`HomePane`, `MembersPane`) |
| 회계 화면 | `apps/gathering-mobile/src/features/finance/FinancePanes.tsx` (`GroupFinancePane`, `FinanceLedgerPane`), `FiscalYearTabs.tsx`, `fiscal-year.ts`, `amount.ts` |
| 행사 상세의 행사 장부·영수증 | `apps/gathering-mobile/app/(app)/groups/[groupId]/events/[eventId].tsx`, `src/features/events/detail.ts` |
| 인계 화면 | `apps/gathering-mobile/app/(app)/groups/[groupId]/handover.tsx` |
| API 회계 | `apps/api/src/modules/gathering/finance/{summary,transactions,dues,receipts,years,open-year-instant}.ts`, `routes/finance.ts` |
| API 인계 | `apps/api/src/modules/gathering/handover/{commands,close,facts,hash}.ts`, `routes/handover.ts` |
| 계산 규칙(공용) | `packages/gathering-domain/src/ledger.ts` (`summarizeFinance`, `summarizeLedger`, `dueStanding`), `handover.ts`, `permissions.ts`, `fiscal-year.ts`, `object-key.ts`, `storage-policy.ts` |
| 계약 타입 | `packages/contracts/src/gathering.ts` (`GatheringFinanceSummary`, `GatheringFinanceYearView`, `GatheringGroupDetail` 등) |
| 테스트 | `apps/api/src/tests/gathering-finance.test.ts`, `gathering-handover.test.ts`, `packages/gathering-domain/src/ledger.test.ts` |

### 1.2 데이터 모델 (Prisma, 요약)
- `GatheringFinanceYear` (모임×연도 유니크): `year`, `startsAt`, `endsAt`, `status`(OPEN/CLOSED), **`openingBalanceWon`(기초잔액, 기본 0)**, `closedAt`.
- `GatheringFinanceTransaction`: `eventId?`(없으면 일반 거래), `financeYearId`, `direction`(INCOME/EXPENSE), `label`, `amountWon`(1원 이상 필수), `paidAt`, `note`, `adjustment`(정정 거래, 비고 필수). **거래 종류(이월 등) 구분 컬럼 없음.**
- `GatheringMemberDue` (모임×회원×회계연도 유니크): `amountWon`(청구), `paidAmountWon`(납부), `paidAt`, `status`(UNPAID/PARTIAL/PAID/WAIVED). **거래 테이블과 연결 없음(별도 합산).**
- `GatheringReceiptAsset`: `eventId?`, `financeYearId`, R2 `storageKey`, `version`, `immutable`, `status`. **거래(transaction)와 직접 연결 없음** — 행사 또는 연도(일반)에만 붙는다.
- `GatheringFinanceCloseSnapshot`: 인계 마감 시 연도 장부 JSON + 해시(`duesInClosingBalance: true` 포함).
- `GatheringHandover`: NOMINATED→ACCEPTED→CONFIRMED→FINALIZED.
- `GatheringExecutiveTerm`(연도별 임기 이력, `fiscalYear`), `GatheringRoleAssignment`(현재 직책·권한).
- 찬조·협찬(현물 후원) 모델 **없음**.

### 1.3 연도 처리
- 회계연도는 달력 연도(1/1~12/31, KST)로 정렬되어 있다(마이그레이션 `20261122140000_gathering_finance_year_calendar_align`). Figma 시안의 「회계기간 2025.12.24 ~ 2026.12.23」 문구는 옛 규칙이므로 구현은 서버의 실제 기간을 표시한다.
- 거래·회비·영수증은 날짜(`paidAt`)가 속한 회계연도에 귀속된다(`lockOpenYearForInstant`). 마감(CLOSED) 연도에는 쓰기·삭제가 409로 막힌다.
- 회계 요약 API는 연도를 주지 않으면 **가장 최근 OPEN 연도**를 고른다(`selectYear`). 응답의 `years`로 모든 연도 목록을 준다.
- 모바일 회계 화면 맨 위에 `FiscalYearTabs`(연도 칩 + "작년/올해" 라벨)가 크게 노출된다 → 이번에 제거 대상.

### 1.4 합계 계산 (현재)
`summarizeFinance` (`packages/gathering-domain/src/ledger.ts`):
- 전체 수입 = 해당 연도 거래 수입 합계 + 회비 납부액 합계
- 전체 지출 = 해당 연도 거래 지출 합계
- 현재 잔액 = **기초잔액(openingBalanceWon)** + 전체 수입 − 전체 지출
- 행사 수입 = 전체 거래 수입 − 일반(eventId 없음) 수입. 일반/행사는 같은 테이블의 한 행이 한 번만 더해진다.
- 마감 연도는 스냅샷의 `duesInClosingBalance`가 true일 때만 회비를 잔액에 포함(구 데이터 호환).

### 1.5 기초잔액(openingBalanceWon) 사용 현황
| 위치 | 동작 |
|---|---|
| `group-write.ts` | 모임 생성 시 첫 연도 `openingBalanceWon: 0` |
| `handover/close.ts` | 인계 확정 시 **다음 연도 `openingBalanceWon` = 마감 연도 최종 잔액**으로 자동 설정(새 연도 생성 또는 비어 있는 다음 연도 재사용) |
| `finance/summary.ts`, `handover/facts.ts` | 잔액 계산에 더함 |
| `handover/close.ts` 스냅샷 | `openingBalanceWon`을 스냅샷 JSON에 기록(해시 대상) |
| `presenters/group.ts`, 계약 타입 | 화면에 그대로 노출 |
| 모바일 `FinancePanes.tsx` | 「기초잔액」 요약 카드 |
| `gathering_finance_year_range_backups` | 달력 정렬 마이그레이션 백업에 값 보존 |

**사용자가 직접 기초잔액을 입력·수정하는 API는 없다.** 즉 0이 아닌 기초잔액은 모두 "앱 안에서 인계로 넘어온 전년도 잔액"이다.

### 1.6 회비
- 회원 회비 탭: 회원별 청구액·납부액·상태. 저장은 `PUT/POST dues`(FINANCE_WRITE).
- 회비 납부액은 거래 테이블과 별개로 **요약에서 한 번만** 더해진다. 장부(거래) 목록에는 회비가 보이지 않는다.
- 위험: 총무가 같은 회비를 일반 수입 거래("회비")로도 입력하면 두 번 합산된다(서버가 구분할 방법 없음).

### 1.7 영수증
- 일반 영수증: 연도 단위(`eventId = null`), 행사 영수증: 행사 단위. 거래 한 건과의 연결은 없다.
- 업로드는 R2 서명 URL(생성 → PUT → complete), 다운로드는 권한 검사 후 서명 URL, 마감 시 `immutable = true`.
- 모임 저장 용량 계산에 `receiptBytes`로 포함된다(`storage-policy.ts`).

### 1.8 행사별 회계
- 행사 상세 화면에서 행사 거래·영수증을 등록한다. 회계 화면 「행사별 장부」 탭은 행사별 수입·지출·순액 텍스트 한 줄만 보여 준다(날짜·영수증 수 없음).

### 1.9 홈
- `HomePane`: 「집행부」 카드(협의회장 + 현재 직책자 목록)와 「다음 행사」 1건만 표시. 회원·행사·사진 수, 잔액은 없다.
- 데이터: `GET group`(이름·회장·`memberCount`·현재 회계연도), `GET officers`(현재/이력), `GET events`(오늘 이후 SCHEDULED 오름차순).
- 사진 수: 행사별·폴더별 집계 API는 있으나 "올해 사진 수" API는 없다. 회원 수는 현재 ACTIVE 수만 있고 **연도별 소속 이력 테이블은 없다**.

### 1.10 권한
`permissions.ts`: 회장 = 전체, 총무(TREASURER) = FINANCE_WRITE·RECEIPT_WRITE, 사무(SECRETARY) = 회원·행사·초대·사진 관리, 임원(EXECUTIVE)·회원 = 읽기(FINANCE_READ 포함)와 사진 올리기.

---

## 2. 중복 계산 위험 점검 (지시문 §8)

| # | 위험 | 현재 동작 | 판정 | 대책(설계) |
|---|---|---|---|---|
| 1 | 같은 거래가 일반 장부와 행사 장부에 이중 합산 | 거래는 한 테이블 한 행. 일반 = `eventId null`, 행사 = 값 있음. 요약은 행을 한 번만 더함 | 코드상 없음. 사용자가 같은 지출을 일반·행사에 두 번 입력하는 것만 가능 | 구조 유지. 행사별 장부는 항상 "전체의 부분집합"으로만 표시, 총합에 다시 더하지 않음. 테스트로 고정 |
| 2 | 회비 이중 수입 | 회비는 별도 테이블에서 한 번 합산. 거래로 따로 입력하면 이중 | **위험 있음(입력 실수)** | 회비는 회비 탭에서만 기록(HA-D9). 전체 장부에 "회원 회비 납부 합계" 읽기 전용 줄로 보여 줘 총수입 구성이 보이게 함. 수입 항목명에 "회비"가 들어가면 안내 문구. 서버 자동 차단은 하지 않음(정상 기타 수입과 구분 불가) |
| 3 | 이월금이 기초잔액과 수입에 동시 합산 | 인계 시 기초잔액 자동 설정. 사용자가 "작년 잔액 이월" 수입을 또 넣으면 이중 | **위험 있음** | 기초잔액은 "인계 이월 수입" 줄로 표시하고 수동 이월 거래는 조건부 1회만 허용(§4.2). 서버가 409로 차단 |
| 4 | 찬조 가액이 수입으로 계산 | 찬조 모델이 없어 현재는 수입 거래로 넣는 수밖에 없음 | 신규 기능으로 해소 | 별도 테이블. 합계 함수에 입력으로 넘기지 않음 |
| 5 | 찬조가 지출로 계산 | 위와 같음(대납을 지출로 넣는 사례 가능) | 신규 기능으로 해소 | 위와 같음 |
| 6 | 과거 연도 거래가 올해 합계에 포함 | `financeYearId`로 필터. 날짜 기준 귀속 | 코드상 없음 | 유지. 홈 집계도 같은 연도 범위 사용. 테스트 추가 |
| 7 | 인계 후 잔액 이중 반영 | 마감 연도 잔액 → 다음 연도 기초잔액 1회. 다음 연도가 비어 있지 않으면 인계 확정 409 | 코드상 없음(수동 이월만 위험) | #3 대책과 동일. 인계 로직은 바꾸지 않음 |

---

## 3. JCI-5(로컬 회원수첩)와의 충돌 지점

| JCI-5 작업 | 예상 변경 파일 | 홈·회계와 겹치는 파일 | 위험 |
|---|---|---|---|
| P1-09b 재가입 허용(서버) | `apps/api/src/modules/local/*`, `apps/api/src/tests/local-*.test.ts`, 필요 시 `prisma/schema.prisma` + 추가형 마이그레이션 | `prisma/schema.prisma`(특히 `User` 모델 역관계 필드), `prisma/migrations` 순서 | 중 — 같은 스키마 블록 수정 시 텍스트 충돌, 마이그레이션 타임스탬프 순서 |
| P1-09 모바일 내 로컬 탭 | `app/(app)/_layout.tsx`, `src/features/group/AppChrome.tsx`, `src/api/client.ts`, `src/copy.ts`, 새 `src/features/local/*`, `app/(app)/local/*` | `src/api/client.ts`(양쪽 메서드 추가), 계약 타입 | 낮음~중 — 추가만 하면 단순 병합 |
| P1-10 통합 테스트 | `apps/api/src/tests/*` | 회계 테스트 파일과 별개 | 낮음 |
| 공통 | `docs/agent/*`(TASK_QUEUE·RESUME·PROGRESS·TEST_RESULTS) | 동일 | 중 — 매 PR 직전 develop 기준 재정렬 |

**홈·회계에서 건드리지 않는 파일**: `AppChrome.tsx`, `app/(app)/_layout.tsx`, `app-menu.ts`, `apps/api/src/modules/local/*`, 인증·세션 코드, `apps/mobile/*`. 「지난 기록」 진입은 홈·회계 화면 안의 버튼으로만 만든다(드로어 메뉴 변경 없음).

### 3.1 안전한 병합 순서 (HA-D11)
1. 이 문서 PR(docs only) → develop.
2. JCI-5: P1-09b → P1-09 → P1-10 (기존 예약대로, 12/3 13:48 KST 이후). PHASE 1 끝에서 멈춤(PHASE 2는 사용자 승인 후).
3. JCI-6 API PR(HA-03~HA-07, 스키마·마이그레이션 포함) — **P1-09b 병합 이후** develop 최신으로 리베이스하고 그때 마이그레이션 폴더를 생성(타임스탬프가 develop의 마지막 마이그레이션보다 늦어야 함). 스키마 충돌은 양쪽 필드 모두 보존으로 해결.
4. JCI-6 모바일 회계 PR(HA-08~HA-10) — **P1-09 병합 이후**(client.ts·계약 타입 정리 후).
5. JCI-6 홈·지난 기록 PR(HA-11~HA-12), 마지막 테스트·문서 PR(HA-13).
- Codex 사용량은 두 작업이 공유한다. 기본 순서는 JCI-5 P1-10 완료 후 JCI-6 HA-03 시작(사용자가 우선순위를 바꾸면 그에 따름). 한 번에 하나만 IN_PROGRESS.
- 브랜치: `feat/home-accounting-<단계>`(예: `feat/home-accounting-api`, `feat/home-accounting-mobile-ledger`, `feat/home-accounting-home`). 각 PR은 develop 대상, CI 통과 후 병합. `main`·Production·운영 DB는 사용자 승인 전 금지.

---

## 4. 설계

### 4.1 합계 규칙 (HA-D3, HA-D4)
선택 연도 Y에 대해:
- **총수입** = 거래 수입(Y) + 회비 납부액(Y, 기존 마감 연도 호환 규칙 유지) + 인계 이월 수입(Y의 `openingBalanceWon` > 0이면 그 값)
- **총지출** = 거래 지출(Y) + 인계 결손 이월(Y의 `openingBalanceWon` < 0이면 그 절댓값)
- **현재 잔액** = 총수입 − 총지출 → 수학적으로 기존 `balanceWon`(기초잔액 + 수입 − 지출)과 **항상 같다**. 따라서 인계 스냅샷·해시·`handoverAck` 계산은 바꾸지 않는다.
- 찬조·협찬은 어떤 합계에도 넣지 않는다(합계 함수 입력에 없음). 참고용으로 "찬조·협찬 N건, 가액 입력분 합계 X원"만 따로 표시.
- 음수 잔액은 그대로(빨간색) 표시, 0은 "0원".
- 구현: `packages/gathering-domain/src/ledger.ts`에 표시용 함수 `presentYearTotals({ openingBalanceWon, entries, duesPaidWon })` 추가(기존 `summarizeFinance` 유지). 응답에 `carryOver: { amountWon, sourceYear, source: 'HANDOVER' | 'MANUAL' | null }` 추가.

### 4.2 전년도 이월 수입 (중복 방지)
두 경로만 허용한다.
1. **인계 이월(자동, 기존 데이터 포함)**: 인계로 생긴 `openingBalanceWon`을 DB 변경 없이 "YYYY년도 잔액 이월(인계)" 시스템 줄로 표시한다(수정·삭제 불가, 출처 = 직전 연도 마감 스냅샷). 기존 인계 완료 데이터는 건드리지 않고 거래 행을 자동 생성하지 않는다.
2. **수동 이월(앱 도입 첫 해)**: 앱 밖 장부에서 넘어온 돈을 일반 수입 거래로 입력. 거래에 `kind = CARRY_OVER`, `carryOverSourceYear`를 저장.
   - 서버 검증(`createTransaction`/`updateTransaction`): 방향 = 수입, 일반 거래(행사 없음), `carryOverSourceYear < Y`, Y의 `openingBalanceWon = 0`, **그 모임에 Y보다 이전 회계연도 기록이 없을 것**(이전 연도가 앱에 있으면 인계로 넘겨야 함 → 409 `CARRY_OVER_USE_HANDOVER`), 기초잔액이 있으면 409 `CARRY_OVER_ALREADY_APPLIED`.
   - DB: 부분 유니크 인덱스 `UNIQUE (financeYearId) WHERE kind = 'CARRY_OVER'` → 같은 연도 수동 이월 2건 불가(409 `CARRY_OVER_DUPLICATE`).
   - 기존 인계 확정 로직은 "다음 연도가 비어 있어야 함" 규칙 그대로이므로, 수동 이월이 있는 연도로 다시 인계가 덮어써지는 일은 없다.
   - `carryOverHandoverId`(nullable) 컬럼은 추후 인계 확정이 수입 거래를 직접 만들도록 바꿀 때를 위한 자리만 둔다(이번 범위에서는 사용 안 함, 인계 로직 무변경).

### 4.3 찬조·협찬 모델 (신규, 추가형)
```prisma
enum GatheringSponsorshipKind { CHANJO  HYEOPCHAN }        // 찬조 / 협찬
enum GatheringTransactionKind { GENERAL  CARRY_OVER }

model GatheringSponsorship {
  id                   String   @id @default(cuid())
  groupId              String
  financeYearId        String                 // occurredAt이 속한 회계연도
  eventId              String?                // 관련 행사(선택)
  kind                 GatheringSponsorshipKind
  providerMembershipId String?                // 회원 선택 시
  providerUserId       String?                // 앱 가입 회원이면
  providerName         String                 // 표시용 이름(회원이면 저장 시점 이름, 외부인·업체는 직접 입력) 1~60자
  title                String                 // 항목명 1~80자
  description          String?                // 내용 ≤1000자
  valueWon             Int?                   // 금액 또는 추정가액(선택, 0 이상). null = 금액 없음
  quantity             String?                // 수량(선택, 자유 문구 ≤40자: "2개", "20인분")
  note                 String?                // 비고 ≤500자
  occurredAt           DateTime               // 날짜
  createdByUserId      String
  updatedByUserId      String?
  createdAt            DateTime @default(now())
  updatedAt            DateTime @updatedAt
  deletedAt            DateTime?              // 소프트 삭제(감사 추적)
  deletedByUserId      String?
  @@index([groupId, financeYearId])
  @@index([eventId])
  @@index([providerMembershipId])
  @@map("gathering_sponsorships")
}

model GatheringSponsorshipAttachment {
  id               String   @id @default(cuid())
  groupId          String
  sponsorshipId    String
  financeYearId    String
  storageKey       String   @unique
  originalName     String?
  mimeType         String               // 이미지·PDF (영수증 정책 재사용)
  sizeBytes        BigInt
  checksum         String?
  status           GatheringObjectStatus @default(PENDING)
  uploadedByUserId String
  createdAt        DateTime @default(now())
  deletedAt        DateTime?
  @@index([sponsorshipId])
  @@index([groupId, financeYearId])
  @@map("gathering_sponsorship_attachments")
}
```
- 회원 연결과 직접 입력은 둘 중 하나: `providerMembershipId`가 있으면 같은 모임 회원(ACTIVE 또는 과거 회원)인지 검증, 없으면 `providerName` 필수.
- 첨부 저장: 기존 R2 비공개 버킷과 서명 URL 흐름 재사용. 키 함수 `buildGatheringSponsorshipKey`(object-key.ts에 추가, `.../finance/{financeYearId}/sponsorships/{sponsorshipId}/{objectId}`). 파일 형식·크기 정책은 `receipt-policy.ts` 재사용. 저장 용량 합산에 포함(`receiptBytes`에 합산하거나 `otherBytes` — 구현 시 storage-policy 테스트로 고정).
- 마감 연도(인계 완료)의 찬조·협찬과 첨부는 쓰기·삭제 409(`FINANCE_YEAR_CLOSED`). 인계 스냅샷·해시(version 1)에는 넣지 않는다(돈 이동이 없고, 스냅샷 형식 변경은 인계 로직 변경이므로). 지난 기록 화면은 테이블을 읽기 전용으로 조회.
- 기존 데이터 변환 없음(과거에 찬조를 수입/지출로 넣은 거래는 그대로 둔다).

### 4.4 기존 테이블 추가 컬럼 (모두 nullable 또는 기본값, 추가형)
| 테이블 | 컬럼 | 용도 |
|---|---|---|
| `gathering_finance_transactions` | `kind GatheringTransactionKind @default(GENERAL)` | 이월 수입 구분 |
| | `carryOverSourceYear Int?`, `carryOverHandoverId String?` | 이월 원천 연도·인계 연결 |
| | `relatedMembershipId String?` | 수입의 관련 회원(선택) |
| | `counterpartyName String?` | 지출의 지급 대상(선택, ≤60자) |
| `gathering_receipt_assets` | `transactionId String?` (FK, 거래 삭제 시 SET NULL) | 영수증 ↔ 일반/행사 거래 연결(선택). 기존 행사·연도 연결은 그대로 |
- 마이그레이션 1개(`YYYYMMDDHHMMSS_gathering_sponsorship_carry_over`): `CREATE TYPE`, `CREATE TABLE`, `ALTER TABLE ... ADD COLUMN`, 인덱스·부분 유니크 인덱스만. DROP·UPDATE 없음. 인계 스냅샷 fingerprint 대상 필드는 바뀌지 않는다(새 컬럼은 fingerprint에 넣지 않음).
- Dev DB 적용은 develop 병합 후 Dev 배포로. 운영 DB 적용은 사용자 승인 후(D-13).

### 4.5 API (모두 `/api/gathering/groups/:groupId` 아래, 기존 인증·`requireGroupMember` 사용)
| 메서드 | 경로 | 권한 | 설명 |
|---|---|---|---|
| GET | `/finance?year=` (기존, 응답 확장) | FINANCE_READ | `carryOver`, 3개 요약(`incomeWon`·`expenseWon`·`balanceWon`), `sponsorship: { count, valuedCount, valueWon }`, `events[]`에 `startsAt`·`sponsorshipCount`·`receiptCount` 추가. 기존 필드 유지(구버전 앱 호환) |
| GET | `/finance/years/:year/ledger?type=all\|income\|expense\|sponsorship&eventId=&cursor=` | FINANCE_READ | 전체 탭 통합 목록. 항목 `entryType`: `TRANSACTION`·`SPONSORSHIP`·`CARRY_OVER_HANDOVER`·`DUES_TOTAL`(읽기 전용 합계 줄). 찬조는 `affectsBalance: false` |
| GET | `/finance/years` | FINANCE_READ | 지난 기록 목록: 연도, 상태, 인계 완료 여부(FINALIZED 인계/스냅샷 존재), 최종 잔액(스냅샷 값), 기록 존재 연도만 |
| POST·PUT | `/finance/general-transactions`, `/events/:eventId/transactions`, `/transactions/:id` (기존, 본문 확장) | FINANCE_WRITE | `kind`, `carryOverSourceYear`, `relatedMembershipId`, `counterpartyName` 선택 필드 추가. §4.2 검증 |
| GET | `/finance/years/:year/sponsorships?eventId=&membershipId=` | FINANCE_READ | 찬조·협찬 목록 |
| POST | `/finance/sponsorships` | FINANCE_WRITE | 생성(날짜로 연도 귀속, 마감 연도 409) |
| PUT | `/finance/sponsorships/:id` | FINANCE_WRITE | 수정(마감 연도 409) |
| DELETE | `/finance/sponsorships/:id` | FINANCE_WRITE | 소프트 삭제(마감 연도 409) |
| POST | `/finance/sponsorships/:id/attachments/uploads`, `/attachments/:attachmentId/complete` | RECEIPT_WRITE | 사진·증빙 업로드(서명 URL) |
| GET | `/sponsorship-attachments/:attachmentId/download` | FINANCE_READ | 서명 URL |
| DELETE | `/sponsorship-attachments/:attachmentId` | RECEIPT_WRITE | 마감 연도 409 |
| GET | `/members/:membershipId/sponsorships?year=` | FINANCE_READ | 회원별 찬조 이력(기본 현재 연도, 연도별 조회) |
| GET | `/home` | 모임 ACTIVE 회원 | 홈 대시보드(§4.7) |
- 모든 쓰기: 기존 `lockGroup`·`assertGatheringWritable`(이용권)·회계연도 잠금·`writeGatheringAudit`(새 액션 `GATHERING_SPONSORSHIP_WRITE`/`_DELETE`) 재사용. 로그에 개인정보(연락처 등) 미기록.

### 4.6 권한 (HA-D7)
- 읽기: 모임 ACTIVE 회원 전원(기존 FINANCE_READ와 동일).
- 쓰기(수입·지출·찬조·협찬·이월): 회장·총무(FINANCE_WRITE). 첨부: RECEIPT_WRITE.
- 인계 완료(CLOSED) 연도: 모든 쓰기 409. 예외 정정은 기존 정책(정정 거래·관리자 권한·감사로그)만 사용, 새 우회 경로 없음.
- 홈 빠른 실행은 권한별 노출: 행사 만들기(EVENT_MANAGE), 사진 올리기(MEDIA_UPLOAD), 수입·지출/찬조·협찬 등록(FINANCE_WRITE), 회원 관리(MEMBER_MANAGE). 일반 회원에게 관리 기능 미노출.

### 4.7 홈 요약 API 정의
- 운영 연도: 가장 최근 OPEN 회계연도(회계 화면과 동일). 없으면 최근 연도 + "인계 진행 필요" 상태.
- 운영 상태: 모임 정지(`suspendedAt`)·이용권 읽기 전용 여부·회계연도 상태를 조합해 "운영 중 / 읽기 전용 / 운영 정지".
- 회장단: 현재 `GatheringRoleAssignment`(회장 + 총무·사무·임원), 표시 직책명은 기존 `title`/역할 라벨 유지(협의회장 등). 없으면 빈 상태 안내.
- 회원 수: 현재 ACTIVE 회원 수(연도별 소속 이력 테이블이 없으므로 "현재 회원"으로 표기, 지난 기록에는 회원 수를 표시하지 않음).
- 행사 수: 운영 연도 기간 안 `startsAt`, 삭제 안 됨, 취소 제외.
- 사진 수: PHOTO·READY·미삭제 중 (행사 사진은 행사 `startsAt`이 기간 안) 또는 (행사 없는 사진은 `createdAt`이 기간 안).
- 현재 잔액: §4.1과 같은 함수.
- 행사: 오늘 이후 가장 가까운 예정 행사 1건, 없으면 기간 내 최근 행사 1건, 둘 다 없으면 null.
- 응답에 시연용 고정값 없음.

### 4.8 모바일 UI (STEP 4~6)
**회계 메인(HA-08)** — Figma 「JCI KOREA · 회계 메인 (확정)」
- 상단: "회계", "YYYY년도 · 진행 중", 회계기간(서버 값), 우측 작은 「지난 기록」 버튼. `FiscalYearTabs` 제거(컴포넌트는 지난 기록 화면용으로만 재사용 가능).
- 요약: 1행 총수입(좌)·총지출(우), 2행 전체 폭 현재 잔액(네이비 카드, 큰 글씨, 음수 빨강). 기초잔액 카드 없음. 보조 문구 "찬조·협찬은 반영되지 않음".
- 탭: 전체 / 행사별 장부 / 회원 회비 / 영수증.
- 전체 탭: 필터 칩 전체/수입/지출/찬조·협찬, 통합 목록(날짜·항목명·구분·금액·관련 행사). 찬조·협찬 행은 연한 금색 배경 + "잔액 미반영" 배지, 금액 없으면 "금액 없음". 이월(인계) 줄은 "이월" 배지·수정 불가. 회비 합계 줄 읽기 전용. 하단 버튼 2개: 「+ 수입·지출 추가」, 「+ 찬조·협찬 추가」(FINANCE_WRITE만).
**내역 추가(HA-09)** — Figma 「내역 추가 — 찬조·협찬 (확정)」
- 세그먼트 수입/지출/찬조·협찬. 수입: 날짜·항목명·금액(필수)·관련 행사·관련 회원·비고·증빙. 지출: 날짜·항목명·금액(필수)·관련 행사·지급 대상·비고·영수증. 찬조·협찬: 날짜·구분(찬조/협찬)·제공자(회원 선택|직접 입력)·관련 행사·항목명·내용·금액 또는 추정가액(선택)·수량(선택)·사진·증빙·비고 + "잔액에 반영되지 않습니다" 안내. 수입에 "전년도 잔액 이월" 선택지(조건 충족 시에만 활성).
- 기존 `FinanceLedgerPane` 입력·검증·업로드 코드 재사용, 필요한 필드만 확장.
**행사별 장부(HA-10)**: 행사 카드(행사명·날짜·수입·지출·잔액·찬조 N건·영수증 N장), 「장부 보기」(행사 거래 + 찬조 구분 표시), 「+ 거래 추가」. 행사 상세 화면의 기존 행사 장부·영수증 동작 유지.
**회원 회비(HA-10)**: 기존 기능 유지 + 미납 금액(청구 − 납부) 표시.
**영수증 탭(HA-10)**: 연도 영수증 + 행사 영수증 통합 목록(여러 장, PDF), 보기·다운로드, 권한별 삭제, 거래 연결 표시. 기존 저장 키·연결 유지.
**회원별 찬조 이력(HA-10)**: 회원 상세(회원 탭)에서 현재 연도 기본, 연도 선택.
**홈(HA-11)** — Figma 「홈 · 올해 중심」: 상단 네이비 카드(모임명·"YYYY년도 · 운영 중"·지난 기록), 올해 회장단 카드(회장 + 전체 보기, 관리자만 관리 링크), 한눈에 보는 올해 2×2(회원·행사·사진·현재 잔액), 다가오는/최근 행사 카드, 권한별 빠른 실행. 용어 "회장단".
**지난 기록(HA-12)** — Figma 「회계 · 지난 기록」: "지난 연도는 기록 조회가 기본" 안내, 연도 카드(연도·기간·인계 완료 배지), 선택 시 읽기 전용 장부(수입·지출·최종 잔액·행사별·회비·영수증·찬조). 기록 없는 연도는 만들지 않음.
- 하단 탭·네이비 색·NanumGothic 계열 스타일 유지. 360/390/430 폭 확인.

### 4.9 테스트 목록 (STEP 7, HA-13)
도메인(vitest): 수입·지출 합산, 잔액, 인계 이월 표시(양수→수입, 음수→지출, 잔액 불변), 찬조가 어떤 합계에도 안 들어감.
API(기존 `apps/api/src/tests` 방식, 테스트 DB):
1. 수입·지출 합산, 잔액 계산, 음수·0원
2. 인계 후 다음 연도: 기초잔액이 이월 수입 줄로 표시, 총수입−총지출 = 기존 balanceWon
3. 수동 이월: 첫 해 1건 성공, 2건째 409, 기초잔액 있는 연도 409, 이전 연도 존재 시 409, 행사 거래로 이월 409
4. 찬조 생성(금액 있음/없음/수량), 외부인 직접 입력, 회원 연결 검증(다른 모임 회원 거부)
5. 찬조가 총수입·총지출·잔액·인계 ack·스냅샷 해시를 바꾸지 않음
6. 행사별 찬조 조회, 회원별 찬조 이력(연도 필터)
7. 마감 연도 찬조·첨부 쓰기 409, 권한 없는 회원(회원·임원·사무) 쓰기 403
8. 첨부 업로드·complete·다운로드 권한, 용량 합산
9. 영수증 거래 연결, 거래 삭제 시 영수증 보존(연결만 해제)
10. 과거 연도 거래가 올해 합계·홈 집계에 섞이지 않음
11. 회비 한 번만 합산(기존 테스트 유지) + 통합 목록의 회비 합계 줄
12. 홈 API: 회원·행사(취소 제외)·사진(연도 귀속)·잔액·다음/최근 행사·빈 상태
13. 기존 회계·인계·모임 테스트 전체 회귀
모바일: lint·typecheck, 순수 함수 단위 테스트, preview 하네스(로컬 Postgres 임시 스키마 + expo web) 360/390/430 캡처 후 Figma 대조. Android(S25)·iOS 실기기는 연결 시 수행, 불가하면 BLOCKED로 기록.

---

## 5. Figma 보정 결과 (STEP 2, 2026-11-30)
파일 `ZoATym2M1Kn3NwQjCFqj0n`. 원본 01~04 프레임은 그대로 두고, 보드 아래(y≈1180)에 확정본 2개를 추가했다.
- 「JCI KOREA · 회계 메인 (확정)」(node `5:2`, 390×1010): 기초잔액 카드 삭제, 1행 총수입/총지출, 2행 전체 폭 현재 잔액(큰 글씨), 탭 전체/행사별 장부/회원 회비/영수증, 필터 칩 전체/수입/지출/찬조·협찬, 거래 행 예시(이월·지출·찬조·금액 없는 협찬), 「+ 수입·지출 추가」·「+ 찬조·협찬 추가」.
- 「JCI KOREA · 회계 · 내역 추가 — 찬조·협찬 (확정)」(node `5:74`, 390×1240): 세그먼트 수입/지출/찬조·협찬, 잔액 미반영 안내, 날짜·구분·제공자(회원 선택/직접 입력)·관련 행사·항목명·내용·금액 또는 추정가액(선택)·수량(선택)·사진·증빙·비고, 저장.
- 공용 컴포넌트: `COMP / 회계 거래 행`(`6:11`), `COMP / 입력 필드`(`7:43`).
- 예시 이름은 가상(회원 A/B), 금액은 시안용 예시. 홈 시안(01)은 지시대로 방향 유지.
- 2차 확정(2026-11-30, y≈2560 줄): 「홈 · 올해 중심 (확정)」 `14:75`(운영연도·상태 칩·작은 지난 기록, 회장단 카드, 한눈에 보는 올해 4카드, 다가오는 행사, 권한별 빠른 실행 — 컴포넌트 `15:153`), 「행사별 장부 상세 (확정)」 `14:145`(수입·지출·잔액, 영수증 수, 거래 내역, 잔액 미반영 찬조·협찬 섹션, 거래 추가), 「지난 기록 목록 (확정)」 `14:211`(연도별 인계 완료·최종 잔액), 「지난 연도 장부 읽기 전용 (확정)」 `14:271`(추가 버튼 대신 수정 불가 안내). 예시 이름은 "예시 모임", "회원 A/B", "외부 업체 가".

## 6. 남은 확인 사항
- 없음(차단 항목 없음). 아래는 기본값으로 진행하며, 사용자가 다르게 원하면 바꾼다.
  - 인계로 넘어온 기존 기초잔액은 "잔액 이월(인계)" 수입 줄로 표시(총수입 숫자가 그만큼 커지지만 잔액은 동일).
  - 전년도 잔액이 음수로 넘어온 경우 "결손 이월" 지출 줄로 표시.
  - 찬조·협찬 등록 권한은 회장·총무(현재 회계 쓰기 권한과 동일).

## 진행 상태 메모
- 2026-12-15 STEP 13(로컬 PHASE 6 정관·소통, P6-01~P6-07) 코드 DONE(#166~#171 및 P6-07 PR). 실기기·모바일 시각 QA는 DEFERRED_TO_FINAL_QA. 다음: STEP 14 GLOBAL INVITATION 연동.


## STEP16 상태 (2026-12-16 KST)
- P8-01 전체 회귀·권한·개인정보 테스트 DONE(#183). P8-02 마이그레이션 리허설·P8-04 배포 준비 보고서: [p802](./p802-migration-rehearsal.md), [p804](./p804-release-readiness.md). P7-03 BLOCKED(유료 EAS 승인), P8-03 DEFERRED_TO_FINAL_QA, P8-05 BLOCKED(B-003).

## STEP18–20 (2026-12-16 KST)
- 오류·갭 보고서와 수정·재검증 결과: [step18-error-gap-report](./step18-error-gap-report.md). 코드 결함 없음, 문서 정정 2건, 재검증 PASS.
