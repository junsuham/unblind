-- Older branches use the Google beta gate. Never replace the membership
-- policy on databases that already have the newer shared predicate.
do $guard$
begin
  if to_regprocedure('public.community_member_is_eligible(uuid)') is null then
    execute $definition$
      create function public.community_member_is_eligible(p_user_id uuid)
      returns boolean language sql stable security definer set search_path = ''
      as $body$
        select exists (
          select 1 from public.user_profiles p
          join auth.users u on u.id = p.user_id and lower(u.email) = lower(p.email)
          join public.allowed_users a on lower(a.email) = lower(u.email)
          where p.user_id = p_user_id
            and u.raw_app_meta_data ->> 'provider' = 'google'
            and u.email_confirmed_at is not null
            and p.completed_at is not null and p.reference_age between 20 and 59
            and a.status = 'active' and a.agreed_at is not null
        )
      $body$
    $definition$;
    revoke all on function public.community_member_is_eligible(uuid) from public, anon, authenticated;
    grant execute on function public.community_member_is_eligible(uuid) to service_role;
  end if;
end
$guard$;
