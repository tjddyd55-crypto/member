# JCI KOREA 통합 앱 — MASTER PLAN

> 장기 개발의 기준 문서. 대화 기억이 아니라 이 디렉터리(`docs/agent/`)를 기준으로 재개한다.
> 개인정보·비밀정보(API 키, 비밀번호, 실제 회원 연락처·주소)는 이 문서들에 절대 기록하지 않는다.

## 1. 최종 목표
기존 **모임 관리 기능(apps/gathering-mobile + apps/api gathering 모듈 + apps/gathering-admin)** 을 유지하면서
JCI KOREA **로컬JC 전자 회원수첩·로컬 운영 기능**을 하나의 iOS·Android 네이티브 앱(JCI KOREA)에 통합한다.

- 최상위 메뉴: 내 로컬 / 내 모임 / 전체 일정 / 내 정보 (Figma 하단 탭: 로컬 · 모임 · 전체 일정 · 내 정보)
- 같은 `User` 계정을 공유하되, 로컬 가입 승인·회원 관계·관리자 권한은 모임과 **독립**
- 로컬 정보는 해당 로컬 **승인(ACTIVE) 회원만** 열람 — 서버(API·DB 조회·파일 다운로드·검색)에서 강제

## 2. 기준 자료
| 자료 | 위치 | 상태 |
|---|---|---|
| 확정 Figma (6화면) | https://www.figma.com/design/SSdT1N1zyaaOjFBteoksYo | 접근 가능 (PHASE 0에서 구조·토큰 확인) |
| 종이 회원수첩 PDF 6개 (서울광진JC 2016) | 저장소 밖 비공개 보관만 허용 (`/home/box/.secrets/jci-handbook`) | 확인 완료, 구조 요약은 PHASE0_ANALYSIS §10 |
| 기존 저장소 | https://github.com/tjddyd55-crypto/member | 접근 가능 |

PDF는 개인정보 포함 과거 자료다. 저장소·로그·데모 데이터·스크린샷에 내용을 복사하지 않는다. 2016년 내용을 현재 회장단·현행 정관으로 표시하지 않는다.

## 2.1 확정된 아키텍처 방침 (DECISIONS D-6~D-13)
- 통합 앱 = `apps/gathering-mobile`(JCI KOREA)에 "내 로컬" 추가. `apps/mobile`은 참고용 유지(삭제·수정 금지)
- 공통 로그인 = 기존 모임 로그인(휴대폰 번호). 로컬 API는 매 요청 서버에서 (userId, localId) ACTIVE 멤버십 + 권한 검사
- 휴대폰 본인 확인은 최종 요구사항(유료 서비스 승인 후). 인증 전 자동 연결·번호만으로 관리자 부여 금지
- YB/OB 고정 분류(로컬 소속 단위), YB→OB 관리자 수동
- 서비스 활성화(본사 웹) ≠ `Local.isActive`. 최초 로컬 관리자도 본사 웹에서 지정 → 이후 회장이 사무국장 지정·권한 부여·매년 인계
- 주소: 무료 도로명주소 검색, 우편번호·도로명·상세·우편물/선물 수신지 분리 관리

## 3. Phase 개요와 완료 조건
| Phase | 내용 | 완료 조건 |
|---|---|---|
| 0 | 기존 시스템 분석, 상태 파일 | 유지/추가 정리 보고서(`PHASE0_ANALYSIS.md`) |
| 1 | 공통 계정·로컬 권한 통합 | 해당 로컬 승인 회원만 데이터 접근 — API 테스트로 검증 |
| 2 | 회원수첩·내 정보 | 본인 수정이 해당 로컬 수첩에 반영 |
| 3 | Figma 기반 로컬 UI | Figma와 주요 배치 일치(스크린샷 비교) |
| 4 | 회장단·직책 관리 | 특정 연도 명부 수정이 다른 연도에 영향 없음 |
| 5 | 연도별 회장 인계 | 인계 전후 권한 정확 전환, 과거 기록 유지 |
| 6 | 정관·공지·일정·자료실·문자 구조 | 등록·조회 정상 + 접근 권한 검증 (실제 문자 발송은 승인 후) |
| 7 | 앱 전체 통합 | 모임 기능 그대로 + 로컬 기능 동시 이용, Android/iOS 빌드 |
| 8 | 통합 검증·출시 준비 | 회귀·권한·실기기 QA, 배포 준비 보고서. 이후 main·운영·양대 스토어 정식 출시(D-22, 단계별 승인) |

세부 작업은 `TASK_QUEUE.md`.

## 2.2 통합 출시(D-22, 2026-12-02)
모임 단독 출시 계획은 폐기했다. 로컬 전자 회원수첩, GLOBAL INVITATION 연동, 이용권(단체당 연 60,000원)·저장공간(단체당 50GB) 정책을 포함한 통합 앱을 1차 정식 출시(Google Play·Apple App Store)한다. 순서는 `TASK_QUEUE.md` STEP 01~26.

## 3.1 별도 워크스트림 — 초대장 연동 (JCI-7)
기존 GLOBAL INVITATION 서비스를 JCI KOREA 앱에 연결한다. 초대장을 새로 만들지 않고 JCI 전용 템플릿(`ORGANIZATION_02_JCI`)과 제작 흐름을 재사용한다.
설계: `docs/gathering/20-invitation-integration-plan.md`. 작업: `TASK_QUEUE.md` INV-*. 결정: D-20, INV-D1~INV-D12.
기능 코드는 홈·회계 출시(HA/REL, D-16) 이후에 시작하며, `release/gathering-ha`는 수정하지 않는다. GI 저장소 변경은 이후 별도 브랜치/PR. 운영 DB·실제 문자·실제 결제는 승인 후.

## 4. 운영 원칙 (요약)
1. 기존 코드 재사용 우선. 기존 DB 구조를 확인하지 않고 중복 테이블을 만들지 않는다 (PHASE0_ANALYSIS §4).
2. 작업 브랜치 → PR → `develop`. CI 필수. Bugbot은 Manual Only(D-21): 고위험 작업의 안정된 최종 커밋에서 필요 시 1회, Autofix·자동 반복 금지. `@codex review` 금지.
3. `main`/Production 배포, 운영 DB 변경, 유료 외부 API(문자·주소검색 유료 플랜 등)는 사용자 별도 승인.
4. 마이그레이션은 추가형만. 비-QA 데이터 삭제·초기화 금지.
5. ONE FC 프로젝트, 기존 운영 회원수첩 Railway `api`/`Postgres` 서비스는 건드리지 않는다.
6. 실제로 테스트하지 않은 기능은 DONE/PASS로 기록하지 않는다. 실기기 QA 불가 시 BLOCKED.
7. Cursor/Codex 사용량 소진 시 WAITING_QUOTA + `RESUME.md` 갱신, 무한 재시도·유료 모델 전환 금지.
8. 미확정 정책은 설정 가능한 구조로 만들고, 적용 직전에만 사용자에게 묻는다 (`DECISIONS.md`).

## 5. 핵심 보안 요구 (Phase 공통)
- 모든 로컬 API: 로그인 + 해당 localId ACTIVE 멤버십 검증, 관리자 API는 부여된 권한(직책 아님) 검증
- 사진·PDF·자료 파일: 비공개 버킷 + 권한 검증 후 단기 서명 URL
- 주소·가족·연락처는 로그 기록 금지, 필드별 공개 범위(PrivacySetting) 적용
- 권한 변경·개인정보 수정·YB/OB 전환·인계는 감사로그
- 운영 DB를 개발용 테스트 데이터로 사용하지 않음. 실제 PDF 회원정보를 샘플로 쓰지 않음
