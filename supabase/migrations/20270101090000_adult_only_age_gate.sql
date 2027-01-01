-- 성인(20세 이상) 기준으로 연령 상한 59세를 해제한다.
--
-- 확인 결과 user_profiles.reference_age의 DB CHECK 제약은 최초 스키마
-- (20260714062000_add_user_profiles.sql)의 `between 0 and 130`뿐이고
-- `<= 59` 제약은 없다. 따라서 60세 이상 reference_age 저장 자체는 막히지 않는다.
--
-- 다만 몇몇 public 함수가 함수 본문에 `reference_age between 20 and 59`
-- (또는 `not between 20 and 59`)를 하드코딩하고 있어, 60세 이상으로 승인된
-- 사용자가 기도실·바이블 월드 채팅·성경 에피소드·회당 예물·교회 대시보드 권한에서
-- 거부된다. 저장소 마이그레이션 기준 대상은 아래 3개다.
--   * public.community_member_is_eligible(uuid)
--   * public.set_church_dashboard_access(uuid, uuid, text, text)
--   * public.set_church_dashboard_access_v2(uuid, uuid, text, text, text)
--
-- 배포 DB에 같은 조건을 가진 함수가 더 있더라도 함께 처리되도록, public 스키마
-- 함수 중 해당 조건 문자열이 남아 있는 함수만 골라 그 조건만 `>= 20` / `< 20`으로
-- 바꾼다. 조건이 이미 없으면 아무것도 하지 않으므로 여러 번 실행해도 안전하다.
begin;

do $adult_only$
declare
  fn record;
  definition text;
  updated text;
begin
  for fn in
    select p.oid, p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (
        p.prosrc like '%reference_age between 20 and 59%'
        or p.prosrc like '%reference_age not between 20 and 59%'
      )
  loop
    definition := pg_get_functiondef(fn.oid);
    updated := replace(
      replace(definition, 'reference_age not between 20 and 59', 'reference_age < 20'),
      'reference_age between 20 and 59',
      'reference_age >= 20'
    );

    if updated <> definition then
      execute regexp_replace(updated, ';\s*$', '');
      raise notice 'adult-only age gate updated: %', fn.signature;
    end if;
  end loop;
end
$adult_only$;

commit;
