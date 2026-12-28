begin;

alter table public.prayer_room_presence
  add column chapel_z smallint check (chapel_z between 0 and 360),
  drop constraint prayer_room_presence_ascent_check,
  add constraint prayer_room_presence_world_check check (
    (world_version = 1 and visit_id is null and chapel_z is null and not is_praying and y between 0 and 1120)
    or (world_version = 2 and visit_id is not null and chapel_z is null and y between 0 and 2240)
    or (world_version = 3 and visit_id is not null and y between 0 and 2240)
  );

-- V1/v2 keep their original RPC signatures and world rules through wrappers.
-- All variants share the current membership helper and one per-user visit row.
create function public.exchange_prayer_room_state_v3(
  p_user_id uuid, p_x smallint, p_y smallint, p_facing text, p_avatar_id text, p_chat text,
  p_visit_id uuid, p_is_praying boolean, p_chapel_z smallint, p_world_version smallint default 3
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  stamp timestamptz := now();
  own_join timestamptz;
  sent boolean := false;
  peers jsonb;
  messages jsonb;
begin
  if not public.community_member_is_eligible(p_user_id) then
    raise exception 'Prayer room access denied' using errcode = '42501';
  end if;

  if p_world_version is null or p_world_version not in (1, 2, 3)
    or (p_world_version = 1) <> (p_visit_id is null)
    or (p_chapel_z is not null and (p_world_version <> 3 or p_chapel_z not between 0 and 360)) then
    raise exception 'Invalid prayer room coordinates or visit' using errcode = '22023';
  end if;

  insert into public.prayer_room_presence as existing
    (user_id, x, y, facing, avatar_id, last_seen, world_version, visit_id, is_praying, chapel_z)
  values
    (p_user_id, p_x, p_y, p_facing, p_avatar_id, stamp, p_world_version, p_visit_id,
     p_world_version > 1 and coalesce(p_is_praying, false), p_chapel_z)
  on conflict (user_id) do update set
    x = excluded.x, y = excluded.y, facing = excluded.facing, avatar_id = excluded.avatar_id,
    presence_id = case when existing.last_seen < stamp - interval '15 seconds'
      or existing.world_version <> excluded.world_version
      or existing.visit_id is distinct from excluded.visit_id
      or (existing.chapel_z is null) <> (excluded.chapel_z is null)
      then gen_random_uuid() else existing.presence_id end,
    last_seen = excluded.last_seen,
    world_version = excluded.world_version,
    visit_id = excluded.visit_id,
    is_praying = excluded.is_praying,
    chapel_z = excluded.chapel_z
  where existing.last_seen <= excluded.last_seen
  returning last_seen into own_join;

  if own_join is not null and p_chat is not null and not exists (
    select 1 from public.prayer_room_messages m
    where m.user_id = p_user_id and m.created_at > stamp - interval '4 seconds'
  ) then
    insert into public.prayer_room_messages (user_id, body, created_at) values (p_user_id, p_chat, stamp);
    sent := true;
  end if;

  -- Distant floors never exchange positional data. Messages remain shared.
  select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(q))), '[]'::jsonb) into peers from (
    select r.presence_id as id, p.nickname, r.x, r.y, r.facing, r.avatar_id as "avatarId",
      r.is_praying as "isPraying", r.chapel_z as "chapelZ"
    from public.prayer_room_presence r
    join public.user_profiles p on p.user_id = r.user_id
    where r.user_id <> p_user_id and r.world_version = p_world_version
      and (r.chapel_z is null) = (p_chapel_z is null)
      and r.last_seen > stamp - interval '15 seconds'
      and public.community_member_is_eligible(r.user_id)
      and not exists (select 1 from public.user_blocks b where
        (b.blocker_user_id = p_user_id and b.blocked_user_id = r.user_id)
        or (b.blocker_user_id = r.user_id and b.blocked_user_id = p_user_id))
    order by r.last_seen desc
    limit 30
  ) q;

  select coalesce(jsonb_agg(to_jsonb(q) order by q."sentAt", q.id), '[]'::jsonb) into messages from (
    select m.id, p.nickname, m.body as text, m.created_at as "sentAt"
    from public.prayer_room_messages m
    join public.user_profiles p on p.user_id = m.user_id
    where m.created_at > stamp - interval '15 minutes'
      and public.community_member_is_eligible(m.user_id)
      and not exists (select 1 from public.user_blocks b where
        (b.blocker_user_id = p_user_id and b.blocked_user_id = m.user_id)
        or (b.blocker_user_id = m.user_id and b.blocked_user_id = p_user_id))
    order by m.created_at desc, m.id desc
    limit 24
  ) q;

  return jsonb_build_object('peers', peers, 'messages', messages, 'chatSent', sent);
end;
$$;

create or replace function public.exchange_prayer_room_state_v2(
  p_user_id uuid, p_x smallint, p_y smallint, p_facing text, p_avatar_id text, p_chat text,
  p_visit_id uuid, p_is_praying boolean
)
returns jsonb
language sql
set search_path = ''
as $$
  select public.exchange_prayer_room_state_v3(
    p_user_id, p_x, p_y, p_facing, p_avatar_id, p_chat,
    p_visit_id, p_is_praying, null::smallint, (case when p_visit_id is null then 1 else 2 end)::smallint
  );
$$;

revoke all on function public.exchange_prayer_room_state_v3(uuid, smallint, smallint, text, text, text, uuid, boolean, smallint, smallint)
  from public, anon, authenticated;
grant execute on function public.exchange_prayer_room_state_v3(uuid, smallint, smallint, text, text, text, uuid, boolean, smallint, smallint)
  to service_role;

commit;
