-- ============================================================
-- BUNKER — Custom SVG Badges & Authority Icon System
-- ============================================================

-- 1. Add user-selectable personal badges + admin-awarded badges on profiles
alter table public.profiles
  add column if not exists badges text[] not null default '{}',
  add column if not exists awarded_badges text[] not null default '{}';

-- Protect awarded_badges (and is_admin) so non-admins cannot self-award via direct profile UPDATE
create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_site_admin() then
    new.awarded_badges := old.awarded_badges;
    new.is_admin := old.is_admin;
  end if;
  -- Cap personal badges array to 6 items max
  if coalesce(array_length(new.badges, 1), 0) > 6 then
    new.badges := new.badges[1:6];
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileged_fields on public.profiles;
create trigger trg_protect_profile_privileged_fields
  before update on public.profiles
  for each row
  execute function public.protect_profile_privileged_fields();

-- 2. Admin RPC to grant/revoke awarded badges on any user (including self)
create or replace function public.admin_set_user_badges(
  p_target_user_id uuid,
  p_badges text[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_site_admin() then
    raise exception 'Bu işlem yalnızca site yöneticisine aittir.';
  end if;

  update public.profiles
  set awarded_badges = coalesce(p_badges, '{}'),
      updated_at = now()
  where id = p_target_user_id;
end;
$$;

-- 3. Update get_room_members, get_dm_contacts, get_user_profile to return badges & awarded_badges
drop function if exists public.get_room_members(uuid);
create or replace function public.get_room_members(p_room_id uuid)
returns table (
  user_id uuid,
  role text,
  is_muted boolean,
  custom_role text,
  role_color text,
  username text,
  display_name text,
  avatar_color text,
  avatar_url text,
  status_mode text,
  status_text text,
  is_admin boolean,
  bio text,
  banner_color text,
  banner_url text,
  accent_color text,
  favorite_games text,
  profile_badge text,
  social_link text,
  created_at timestamptz,
  badges text[],
  awarded_badges text[]
)
language sql
security definer
set search_path = public
stable
as $$
  select
    rm.user_id,
    rm.role,
    rm.is_muted,
    rm.custom_role,
    rm.role_color,
    p.username,
    coalesce(p.display_name, p.username, 'Oyuncu') as display_name,
    coalesce(p.avatar_color, '#5865f2') as avatar_color,
    p.avatar_url,
    coalesce(p.status_mode, 'online') as status_mode,
    coalesce(p.status_text, '') as status_text,
    coalesce(p.is_admin, false) as is_admin,
    coalesce(p.bio, '') as bio,
    coalesce(p.banner_color, '#f59e0b') as banner_color,
    p.banner_url,
    coalesce(p.accent_color, '#f59e0b') as accent_color,
    coalesce(p.favorite_games, '') as favorite_games,
    coalesce(p.profile_badge, '') as profile_badge,
    coalesce(p.social_link, '') as social_link,
    p.created_at,
    coalesce(p.badges, '{}') as badges,
    coalesce(p.awarded_badges, '{}') as awarded_badges
  from public.room_members rm
  left join public.profiles p on p.id = rm.user_id
  where rm.room_id = p_room_id
    and (public.is_room_member(p_room_id) or public.is_site_admin())
  order by p.is_admin desc, rm.role desc, p.display_name asc;
$$;

drop function if exists public.get_dm_contacts();
create or replace function public.get_dm_contacts()
returns table (
  user_id uuid,
  username text,
  display_name text,
  avatar_color text,
  avatar_url text,
  status_mode text,
  status_text text,
  is_admin boolean,
  bio text,
  banner_color text,
  banner_url text,
  accent_color text,
  favorite_games text,
  profile_badge text,
  social_link text,
  created_at timestamptz,
  badges text[],
  awarded_badges text[]
)
language sql
security definer
set search_path = public
stable
as $$
  select distinct
    p.id as user_id,
    p.username,
    coalesce(p.display_name, p.username, 'Oyuncu') as display_name,
    coalesce(p.avatar_color, '#5865f2') as avatar_color,
    p.avatar_url,
    coalesce(p.status_mode, 'online') as status_mode,
    coalesce(p.status_text, '') as status_text,
    coalesce(p.is_admin, false) as is_admin,
    coalesce(p.bio, '') as bio,
    coalesce(p.banner_color, '#f59e0b') as banner_color,
    p.banner_url,
    coalesce(p.accent_color, '#f59e0b') as accent_color,
    coalesce(p.favorite_games, '') as favorite_games,
    coalesce(p.profile_badge, '') as profile_badge,
    coalesce(p.social_link, '') as social_link,
    p.created_at,
    coalesce(p.badges, '{}') as badges,
    coalesce(p.awarded_badges, '{}') as awarded_badges
  from public.profiles p
  where p.id <> auth.uid()
    and (
      public.is_site_admin()
      or exists (
        select 1
        from public.room_members rm1
        join public.room_members rm2 on rm1.room_id = rm2.room_id
        where rm1.user_id = auth.uid()
          and rm2.user_id = p.id
      )
      or exists (
        select 1
        from public.direct_messages dm
        where (dm.sender_id = auth.uid() and dm.receiver_id = p.id)
           or (dm.receiver_id = auth.uid() and dm.sender_id = p.id)
      )
    )
  order by is_admin desc, display_name asc;
$$;

drop function if exists public.get_user_profile(uuid);
create or replace function public.get_user_profile(p_user_id uuid)
returns table (
  user_id uuid,
  username text,
  display_name text,
  avatar_color text,
  avatar_url text,
  status_mode text,
  status_text text,
  is_admin boolean,
  bio text,
  banner_color text,
  banner_url text,
  accent_color text,
  favorite_games text,
  profile_badge text,
  social_link text,
  created_at timestamptz,
  badges text[],
  awarded_badges text[]
)
language sql
security definer
set search_path = public
stable
as $$
  select
    p.id as user_id,
    p.username,
    coalesce(p.display_name, p.username, 'Oyuncu') as display_name,
    coalesce(p.avatar_color, '#5865f2') as avatar_color,
    p.avatar_url,
    coalesce(p.status_mode, 'online') as status_mode,
    coalesce(p.status_text, '') as status_text,
    coalesce(p.is_admin, false) as is_admin,
    coalesce(p.bio, '') as bio,
    coalesce(p.banner_color, '#f59e0b') as banner_color,
    p.banner_url,
    coalesce(p.accent_color, '#f59e0b') as accent_color,
    coalesce(p.favorite_games, '') as favorite_games,
    coalesce(p.profile_badge, '') as profile_badge,
    coalesce(p.social_link, '') as social_link,
    p.created_at,
    coalesce(p.badges, '{}') as badges,
    coalesce(p.awarded_badges, '{}') as awarded_badges
  from public.profiles p
  where p.id = p_user_id
    and auth.uid() is not null
  limit 1;
$$;

-- Automatically award 'og_founder' badge to existing site admin so it looks great out of the box
update public.profiles
set awarded_badges = array['og_founder']
where is_admin = true
  and coalesce(array_length(awarded_badges, 1), 0) = 0;

grant execute on function public.admin_set_user_badges(uuid, text[]) to authenticated;
grant execute on function public.get_room_members(uuid) to authenticated;
grant execute on function public.get_dm_contacts() to authenticated;
grant execute on function public.get_user_profile(uuid) to authenticated;
