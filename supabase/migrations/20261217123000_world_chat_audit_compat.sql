begin;
set local lock_timeout = '5s';

-- Older hosted databases have a target allowlist absent from the initial
-- migration. Preserve any additional target types on other installations.
do $audit$
declare
  previous_rule text;
begin
  select pg_get_expr(conbin, conrelid) into previous_rule
    from pg_constraint
   where conrelid = 'public.admin_actions'::regclass
     and conname = 'admin_actions_target_type_check' and contype = 'c';
  if previous_rule is not null and position('''world_chat''' in previous_rule) = 0 then
    execute format(
      'alter table public.admin_actions
         drop constraint admin_actions_target_type_check,
         add constraint admin_actions_target_type_check
           check ((%s) or target_type = %L)',
      previous_rule, 'world_chat'
    );
  end if;
end
$audit$;

commit;
