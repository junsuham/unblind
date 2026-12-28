begin;

-- The existing report queue owns status, badge counts and audit references.
-- The body never goes into reports.detail (reporters can read their own rows).
alter table public.reports
  drop constraint reports_target_type_check,
  add constraint reports_target_type_check check (target_type in ('post', 'comment', 'world_chat'));

create table public.world_chat_evidence (
  message_id uuid primary key,
  author_user_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null,
  body text not null check (char_length(body) between 1 and 160),
  sent_at timestamptz not null,
  expires_at timestamptz not null default (now() + interval '30 days')
);
create index world_chat_evidence_expiry on public.world_chat_evidence (expires_at);

-- An opaque handle and the nickname as seen in this room, not a directory
-- joining arbitrary board blocks against otherwise private user profiles.
create table public.world_chat_blocks (
  block_id uuid primary key default gen_random_uuid(),
  blocker_user_id uuid not null,
  blocked_user_id uuid not null,
  nickname text not null,
  unique (blocker_user_id, blocked_user_id),
  foreign key (blocker_user_id, blocked_user_id)
    references public.user_blocks(blocker_user_id, blocked_user_id) on delete cascade
);
alter table public.world_chat_evidence enable row level security;
alter table public.world_chat_blocks enable row level security;
revoke all on public.world_chat_evidence, public.world_chat_blocks from public, anon, authenticated;
grant select, delete on public.world_chat_evidence to service_role;

-- Share exactly the same visibility window between the chat and safety RPCs.
-- Never expose these rows (which include internal user ids) in the browser.
create function public.visible_world_chat(p_user_id uuid)
returns table (id uuid, user_id uuid, nickname text, body text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.user_id, p.nickname, m.body, m.created_at
  from public.prayer_room_messages m
  join public.user_profiles p on p.user_id = m.user_id
  where m.created_at > now() - interval '15 minutes'
    and public.community_member_is_eligible(m.user_id)
    and not exists (select 1 from public.user_blocks b where
      (b.blocker_user_id = p_user_id and b.blocked_user_id = m.user_id)
      or (b.blocker_user_id = m.user_id and b.blocked_user_id = p_user_id))
  order by m.created_at desc, m.id desc
  limit 24;
$$;
revoke all on function public.visible_world_chat(uuid) from public, anon, authenticated;
grant execute on function public.visible_world_chat(uuid) to service_role;

-- Keep the original signatures, visit handling and world/chapel boundaries.
-- Only the message projection changes, adding a server-derived ownership flag.
create or replace function public.exchange_prayer_room_state_v3(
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
    select m.id, m.nickname, m.body as text, m.created_at as "sentAt", m.user_id = p_user_id as mine
    from public.visible_world_chat(p_user_id) m
  ) q;

  return jsonb_build_object('peers', peers, 'messages', messages, 'chatSent', sent);
end;
$$;

create function public.world_chat_safety(p_user_id uuid, p_action text, p_item_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  msg record;
  blocks jsonb;
  duplicate boolean;
begin
  if not public.community_member_is_eligible(p_user_id) then
    raise exception 'Not a member' using errcode = '42501';
  end if;
  if p_action = 'list' then
    select coalesce(jsonb_agg(jsonb_build_object('blockId', w.block_id, 'nickname', w.nickname)
      order by b.created_at desc, w.block_id), '[]'::jsonb) into blocks
    from public.world_chat_blocks w
    join public.user_blocks b using (blocker_user_id, blocked_user_id)
    where w.blocker_user_id = p_user_id;
    return jsonb_build_object('ok', true, 'blocks', blocks);
  end if;
  if p_action = 'unblock' then
    delete from public.user_blocks b using public.world_chat_blocks w
    where w.block_id = p_item_id and w.blocker_user_id = p_user_id
      and b.blocker_user_id = p_user_id and b.blocked_user_id = w.blocked_user_id;
    -- Unknown and another user's handles are indistinguishable from a retry.
    return jsonb_build_object('ok', true);
  end if;
  if p_action is null or p_action not in ('block', 'report') or p_item_id is null
     or (p_action = 'report' and (p_reason is null or p_reason not in
       ('personal_info', 'attack', 'sexual', 'cult', 'money', 'self_harm', 'spam', 'other'))) then
    raise exception 'Invalid safety action' using errcode = '22023';
  end if;

  -- Serialize different reporters and the final review for the same message.
  perform pg_advisory_xact_lock(hashtextextended(p_item_id::text, 17));
  if p_action = 'report' and exists (select 1 from public.reports r
      where r.target_type = 'world_chat' and r.target_id = p_item_id and r.reporter_user_id = p_user_id)
    or p_action = 'block' and exists (select 1 from public.world_chat_blocks b
      join public.prayer_room_messages m on m.user_id = b.blocked_user_id
      where b.blocker_user_id = p_user_id and m.id = p_item_id) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;
  select * into msg from public.visible_world_chat(p_user_id) v
    where v.id = p_item_id and v.user_id <> p_user_id;
  if not found then
    raise exception 'Message unavailable' using errcode = 'P0002';
  end if;

  if p_action = 'block' then
    insert into public.user_blocks (blocker_user_id, blocked_user_id)
    values (p_user_id, msg.user_id) on conflict do nothing;
    duplicate := not found;
    if not duplicate then
      insert into public.world_chat_blocks (blocker_user_id, blocked_user_id, nickname)
      values (p_user_id, msg.user_id, msg.nickname);
    end if;
  else
    -- Per-message deduplication without retaining an account id in actor_key
    -- when the existing account deletion process clears reporter_user_id.
    insert into public.reports (target_type, target_id, reporter_actor_key, reporter_user_id, reason)
    values ('world_chat', msg.id, encode(sha256(convert_to(p_user_id::text || ':' || msg.id::text, 'UTF8')), 'hex'),
      p_user_id, p_reason)
    on conflict (target_type, target_id, reporter_actor_key) do nothing;
    duplicate := not found;
    if not duplicate then
      insert into public.world_chat_evidence (message_id, author_user_id, nickname, body, sent_at)
      values (msg.id, msg.user_id, msg.nickname, msg.body, msg.created_at)
      on conflict (message_id) do nothing;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'duplicate', duplicate);
end;
$$;
revoke all on function public.world_chat_safety(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.world_chat_safety(uuid, text, uuid, text) to service_role;

-- The admin route authenticates the reviewer. Only a pending report bound to
-- the exact chat message can authorize removal. Never copy the body to audit.
create function public.moderate_world_chat(
  p_action text, p_target_id uuid, p_report_id uuid, p_memo text, p_admin_email text
) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if p_action is null or p_action not in ('delete', 'dismiss')
     or char_length(btrim(coalesce(p_memo, ''))) not between 3 and 500 then
    raise exception 'Invalid review' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_target_id::text, 17));
  perform 1 from public.reports
    where id = p_report_id and target_type = 'world_chat' and target_id = p_target_id
      and status = 'pending' for update;
  if not found then
    raise exception 'Report not available' using errcode = 'P0002';
  end if;
  if p_action = 'delete' then
    delete from public.prayer_room_messages where id = p_target_id;
  end if;
  update public.reports set
    status = case when p_action = 'dismiss' then 'dismissed' else 'reviewed' end,
    resolved_at = now(), resolution_note = btrim(p_memo)
  where target_type = 'world_chat' and target_id = p_target_id and status = 'pending';
  delete from public.world_chat_evidence where message_id = p_target_id;
  insert into public.admin_actions (action_type, target_type, target_id, report_id, memo, admin_email)
  values (p_action, 'world_chat', p_target_id, p_report_id, btrim(p_memo), p_admin_email);
end;
$$;
revoke all on function public.moderate_world_chat(text, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.moderate_world_chat(text, uuid, uuid, text, text) to service_role;

commit;
