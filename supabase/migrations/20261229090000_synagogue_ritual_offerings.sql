-- Step 3 · 1세기 회당 리추얼 헌정 — 올리브유 등잔(24시간) · 에벤에셀 기념돌(7일)
--
-- Visitors leave only two things in the synagogue: a Herodian clay oil lamp
-- and/or a smooth Ebenezer memorial stone. One of each per KST calendar day,
-- so a double tap is idempotent. The table stores only the slot, kind, an
-- allowlisted intention tag and the expiry — never a free-text prayer.
--
-- Every read and write goes through the two SECURITY DEFINER functions below
-- (called by the server route with the service role). The browser receives
-- no user id, e-mail or nickname: get_active_synagogue_offerings() projects
-- exactly { slot_index, kind, intention_tag, is_mine, created_at, expires_at }.
begin;

create table public.synagogue_offerings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  -- 0..11 = terracotta oil lamp ledge (left benches), 12..23 = memorial stone ledge (right benches).
  slot_index smallint not null,
  intention_tag text null,
  lit_date date not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint synagogue_offerings_kind_check check (kind in ('oil_lamp', 'memorial_stone')),
  constraint synagogue_offerings_slot_check check (
    (kind = 'oil_lamp' and slot_index between 0 and 11)
    or (kind = 'memorial_stone' and slot_index between 12 and 23)
  ),
  constraint synagogue_offerings_intention_check check (
    intention_tag is null or intention_tag in ('peace', 'gratitude', 'family', 'guidance', 'healing', 'church')
  ),
  -- One oil lamp and one memorial stone per person per KST day (idempotent).
  constraint synagogue_offerings_daily_unique unique (user_id, kind, lit_date)
);
create index synagogue_offerings_expiry_idx on public.synagogue_offerings (expires_at);
create index synagogue_offerings_active_slot_idx on public.synagogue_offerings (kind, slot_index, expires_at);

-- Service role only. No policy is created: the browser never touches rows directly.
alter table public.synagogue_offerings enable row level security;
revoke all on public.synagogue_offerings from public, anon, authenticated;
grant select, insert, update, delete on public.synagogue_offerings to service_role;

create function public.get_active_synagogue_offerings(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  active jsonb;
begin
  if p_user_id is null or not public.community_member_is_eligible(p_user_id) then
    raise exception 'Synagogue offering access denied' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'slot_index', o.slot_index,
      'kind', o.kind,
      'intention_tag', o.intention_tag,
      'is_mine', o.user_id = p_user_id,
      'created_at', o.created_at,
      'expires_at', o.expires_at
    ) order by o.kind, o.slot_index), '[]'::jsonb)
  into active
  from public.synagogue_offerings o
  where o.expires_at > now();

  return active;
end;
$$;

revoke all on function public.get_active_synagogue_offerings(uuid) from public, anon, authenticated;
grant execute on function public.get_active_synagogue_offerings(uuid) to service_role;

create function public.place_synagogue_offering(
  p_user_id uuid, p_kind text, p_intention_tag text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  -- KST calendar day: an oil lamp lasts 24 hours, a memorial stone 7 days.
  today date := (now() at time zone 'Asia/Seoul')::date;
  room_first smallint;
  room_last smallint;
  chosen smallint;
  existing_id uuid;
  status text;
begin
  if p_user_id is null or not public.community_member_is_eligible(p_user_id) then
    raise exception 'Synagogue offering access denied' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('oil_lamp', 'memorial_stone') then
    raise exception 'Invalid offering kind' using errcode = '22023';
  end if;
  if p_intention_tag is not null and p_intention_tag not in
    ('peace', 'gratitude', 'family', 'guidance', 'healing', 'church') then
    raise exception 'Invalid offering tag' using errcode = '22023';
  end if;

  -- Serialise slot choice so two visitors arriving together never share a slot.
  perform pg_advisory_xact_lock(hashtextextended('synagogue_offerings_slots', 29));

  -- Keep the ledge tidy: drop rows a full day after they expired.
  delete from public.synagogue_offerings where expires_at < now() - interval '1 day';

  if p_kind = 'oil_lamp' then
    room_first := 0;
    room_last := 11;
  else
    room_first := 12;
    room_last := 23;
  end if;

  select o.id into existing_id
  from public.synagogue_offerings o
  where o.user_id = p_user_id and o.kind = p_kind and o.lit_date = today;

  if existing_id is not null then
    -- Same-day retry: keep the one offering, optionally update its intention tag.
    update public.synagogue_offerings
      set intention_tag = coalesce(p_intention_tag, intention_tag),
          expires_at = case
            when expires_at <= now() then now() + case when kind = 'oil_lamp' then interval '24 hours' else interval '7 days' end
            else expires_at
          end
    where id = existing_id;
    status := 'already_today';
  else
    select s.slot_index::smallint into chosen
    from generate_series(room_first, room_last) as s(slot_index)
    where not exists (
      select 1 from public.synagogue_offerings o
      where o.kind = p_kind and o.slot_index = s.slot_index and o.expires_at > now()
    )
    order by s.slot_index
    limit 1;

    if chosen is null then
      return jsonb_build_object(
        'status', 'full',
        'offerings', public.get_active_synagogue_offerings(p_user_id)
      );
    end if;

    insert into public.synagogue_offerings
      (user_id, kind, slot_index, intention_tag, lit_date, created_at, expires_at)
    values (
      p_user_id, p_kind, chosen, p_intention_tag, today, now(),
      now() + case when p_kind = 'oil_lamp' then interval '24 hours' else interval '7 days' end
    );
    status := 'placed';
  end if;

  return jsonb_build_object(
    'status', status,
    'offerings', public.get_active_synagogue_offerings(p_user_id)
  );
end;
$$;

revoke all on function public.place_synagogue_offering(uuid, text, text) from public, anon, authenticated;
grant execute on function public.place_synagogue_offering(uuid, text, text) to service_role;

commit;
