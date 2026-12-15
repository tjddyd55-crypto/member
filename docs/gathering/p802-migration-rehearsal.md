# P8-02 운영 마이그레이션 리허설 (로컬 임시 DB)

- 일시: 2026-12-16 KST · 기준: main `cfa6815` → develop `790b7be`(#183 포함)
- **운영 DB에는 접속하지 않았다.** 읽기·복제도 하지 않았다. 리허설은 박스의 로컬 임시 Postgres(127.0.0.1:55432)에 새로 만든 DB `member_reh_p802`에서만 했고, 데이터는 합성 데이터만 넣었다.
- 그래서 "복제 DB"가 아니라 **main 스키마 + 합성 데이터**로 한 리허설이다. 실제 운영 데이터 양·분포에서의 잠금 시간이나 소요 시간은 확인하지 못했다(NOT_RUN).

## 절차
1. `origin/main`의 `prisma/`를 꺼내 빈 DB에 `prisma migrate deploy` → main 마이그레이션 25개 적용(테이블 68개).
2. 합성 기준 데이터 입력: District 2, Local 2, User 6, MemberProfile 6, LocalMembership 6. (main 스키마에는 develop용 Prisma 클라이언트의 seed를 쓸 수 없어 SQL로 직접 넣었다.)
3. 적용 전 스키마 스냅샷(컬럼·제약·인덱스)과 기준 테이블별 행 해시 저장, `pg_dump -Fc` 백업 생성.
4. develop의 마이그레이션 24개를 `prisma migrate deploy`로 순서대로 적용.
5. 적용 후 스키마·데이터 비교.
6. 백업을 새 DB `member_reh_p802_restore`에 `pg_restore`로 복구해 main 상태와 비교.

## 결과
| 항목 | 결과 |
|---|---|
| develop 마이그레이션 24개 적용 | 전부 성공, 실패·롤백 0 (총 49개 기록) |
| 기존 컬럼 삭제·변경 | 0 |
| 기존 제약 삭제·변경 | 0 |
| 기존 인덱스 삭제·변경 | 0 |
| 추가된 컬럼 / 제약 / 인덱스 | 285 / 98 / 77 (테이블 68 → 93) |
| 기존 행 데이터 | 기준 5개 테이블 모두 행 수·해시 동일(변경 없음) |
| 백업 복구 | 복구 DB의 스키마·데이터가 적용 전 main 상태와 일치 |

## 추가형 여부 (SQL 정적 검사 + 스키마 비교)
- 24개 파일 모두 `DROP`, `RENAME`, `SET NOT NULL`, 컬럼 타입 변경, `DELETE`, `TRUNCATE`, 데이터 `UPDATE` 없음. SQL에 나오는 `UPDATE`는 외래키의 `ON UPDATE CASCADE`뿐이다.
- 기존 테이블에 추가된 NOT NULL 컬럼은 모두 DEFAULT가 있다. 예: `Local.serviceEnabled BOOLEAN NOT NULL DEFAULT false`, 정관·직책·공지 분류 컬럼 등. 기존 행은 기본값으로 채워진다.
- DEFAULT 없는 NOT NULL 컬럼은 새로 만든 테이블에만 있다.
- 결론: **24개 모두 추가형**이다. 기존 테이블·컬럼·데이터는 바뀌지 않는다.

## 적용 대상 마이그레이션 (main에 없는 것)
`20261129031913_local_service_enabled`, `20261129040234_local_member_class`, `20261129044442_member_profile_link`, `20261129045855_local_owner_assignment`, `20261205090000_gathering_due_ledger_payments`, `20261205100000_gathering_due_legacy_snapshot`, `20261206000000_local_member_profile_phase2`, `20261207000000_member_profile_roster_class`, `20261208000000_local_position_structure`, `20261209000000_position_assignment_term_number`, `20261210000000_local_permission_grant`, `20261211000000_local_successor_plan`, `20261212000000_local_secretary_roster`, `20261213000000_local_handover_apply`, `20261214000000_local_emergency_handover`, `20261215000000_local_bylaw_structure`, `20261216000000_local_bylaw_extract`, `20261217000000_local_notice_audience`, `20261218000000_local_event_description`, `20261219000000_local_library`, `20261220000000_local_sms`, `20261221000000_gathering_invitation`, `20261222000000_gathering_invitation_send_rsvp`, `20261223000000_local_subscription`

## 롤백·복구 계획 (운영 적용 시, 별도 승인 후)
1. **적용 전**: 운영 DB 전체 백업(`pg_dump -Fc` 또는 Railway 백업/스냅샷)을 만들고, 별도 DB에 복구되는지 확인한다. 현재 운영 배포 SHA와 마이그레이션 수를 기록한다.
2. **적용**: 새 코드 배포 전에 `prisma migrate deploy`를 실행한다. 추가형이라 기존(main) 코드는 새 스키마에서도 그대로 동작해야 한다. 이 호환성은 리허설에서 스키마 비교로만 확인했고, main 코드를 새 스키마에 붙여 돌려 보지는 않았다.
3. **실패 시**: 마이그레이션은 각각 트랜잭션으로 적용되므로 실패한 것은 반영되지 않는다. `prisma migrate resolve`로 상태를 정리하고 원인을 확인한 뒤 다시 시도한다.
4. **되돌리기**: 추가형이라 새 테이블·컬럼을 지우지 않고 두면 이전 코드로 되돌릴 수 있다(코드만 이전 배포로 롤백). 데이터를 되돌려야 하면 1의 백업을 **새 DB**로 복구한 뒤 연결을 바꾼다. 적용 뒤 새로 생긴 데이터는 백업 시점으로 사라진다는 점을 승인 전에 알린다.
5. 새 테이블·컬럼을 지우는 down 마이그레이션은 만들지 않는다(데이터 삭제 위험).
