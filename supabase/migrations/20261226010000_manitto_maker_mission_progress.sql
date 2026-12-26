-- Manitto Maker mission progress: each participant keeps the ids of the
-- missions they completed ('pray', 'word', 'serve', 'thanks').
-- Safe to run more than once and safe for existing rows: the column is
-- additive and defaults to an empty list. Row level security and grants stay
-- as created for the table (anon / authenticated revoked, service_role only).

alter table public.manitto_maker_participants
  add column if not exists completed_missions text[] not null default '{}'::text[];

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'manitto_maker_participants_completed_missions_check'
      and conrelid = 'public.manitto_maker_participants'::regclass
  ) then
    alter table public.manitto_maker_participants
      add constraint manitto_maker_participants_completed_missions_check
      check (
        completed_missions <@ array['pray', 'word', 'serve', 'thanks']::text[]
        and cardinality(completed_missions) <= 4
      );
  end if;
end
$$;

revoke all on public.manitto_maker_participants from anon, authenticated;
grant select, insert, update, delete on public.manitto_maker_participants to service_role;
