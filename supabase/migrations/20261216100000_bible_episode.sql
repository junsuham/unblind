begin;

-- Episode 1 only. No record until explicit start; no location, faith text,
-- chat, character, timestamps or proof codes are retained.
create table public.bible_episode_jerusalem_v1 (
  user_id uuid primary key references auth.users(id) on delete cascade,
  sites text[] not null default '{}',
  complete boolean not null default false,
  version integer generated always as (1 + cardinality(sites) + complete::integer) stored,
  constraint episode_valid_discoveries check (
    sites <@ array['house','bethesda','temple']
    and cardinality(sites) = ('house' = any(sites))::integer
      + ('bethesda' = any(sites))::integer + ('temple' = any(sites))::integer
    and (not complete or cardinality(sites) = 3)
  )
);
alter table public.bible_episode_jerusalem_v1 enable row level security;
revoke all on public.bible_episode_jerusalem_v1 from public, anon, authenticated, service_role;

-- Only the service-role API can execute this function. The actor is derived
-- from a server-verified session, never the request body. Proof represents
-- puzzle order, not attestation of a client's 3D position.
create function public.bible_episode_progress_v1(
  p_user_id uuid, p_version integer, p_action text, p_proof text
) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  snapshot public.bible_episode_jerusalem_v1%rowtype;
  changed boolean := false;
  result_status integer := 200;
begin
  if public.community_member_is_eligible(p_user_id) is not true then
    raise exception 'Episode access denied' using errcode = '42501';
  end if;

  if p_action = 'start' and p_version = 0 and p_proof is null then
    insert into public.bible_episode_jerusalem_v1(user_id) values (p_user_id)
      on conflict (user_id) do nothing returning * into snapshot;
    changed := found;
  elsif p_action in ('house', 'bethesda', 'temple', 'finish') and
        p_proof = (case p_action when 'house' then '231' when 'bethesda' then '312'
                       when 'temple' then '132' when 'finish' then '231' end) then
    -- Compare and advance atomically. A concurrent UPDATE rechecks the
    -- version predicate after locking; a stale writer never overwrites.
    update public.bible_episode_jerusalem_v1
       set sites = case when p_action = 'finish' then sites else array_append(sites, p_action) end,
           complete = p_action = 'finish'
     where user_id = p_user_id and version = p_version and not complete
       and (case when p_action = 'finish' then cardinality(sites) = 3
                 else not (p_action = any(sites)) end)
     returning * into snapshot;
    changed := found;
  end if;

  if not changed then
    select * into snapshot from public.bible_episode_jerusalem_v1 where user_id = p_user_id;
    if p_action is distinct from 'read' then
      result_status := case when p_version is distinct from coalesce(snapshot.version, 0)
                            then 409 else 422 end;
    end if;
  end if;
  return jsonb_build_object('status', result_status, 'progress', jsonb_build_object(
    'version', coalesce(snapshot.version, 0),
    'started', snapshot.user_id is not null,
    'sites', coalesce(snapshot.sites, '{}'::text[]),
    'complete', coalesce(snapshot.complete, false)
  ));
end;
$$;

revoke all on function public.bible_episode_progress_v1(uuid, integer, text, text)
  from public, anon, authenticated;
grant execute on function public.bible_episode_progress_v1(uuid, integer, text, text) to service_role;

commit;
