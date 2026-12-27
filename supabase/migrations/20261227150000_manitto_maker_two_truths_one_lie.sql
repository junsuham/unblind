-- Manitto Maker "진짜 진짜 가짜" (two truths, one lie): each participant stores
-- their own story as a JSON object { truth1, truth2, lie, updatedAt } so the
-- person who picked them can read three shuffled sentences offline and guess
-- who wrote them.
-- Additive and safe to run more than once: the column is nullable with a null
-- default, so existing rows (and the legacy completed_missions column) stay
-- untouched. Row level security and grants stay as created for the table
-- (anon / authenticated revoked, service_role only).

alter table public.manitto_maker_participants
  add column if not exists two_truths_one_lie jsonb default null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'manitto_maker_participants_two_truths_one_lie_check'
      and conrelid = 'public.manitto_maker_participants'::regclass
  ) then
    alter table public.manitto_maker_participants
      add constraint manitto_maker_participants_two_truths_one_lie_check
      check (
        two_truths_one_lie is null
        or (
          jsonb_typeof(two_truths_one_lie) = 'object'
          and two_truths_one_lie ?& array['truth1', 'truth2', 'lie']
        )
      );
  end if;
end
$$;

revoke all on public.manitto_maker_participants from anon, authenticated;
grant select, insert, update, delete on public.manitto_maker_participants to service_role;
