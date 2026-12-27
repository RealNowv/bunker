-- ============================================================
-- BUNKER — Discord-Style Customizable User Profile & Bio Card
-- ============================================================

-- 1. Extend public.profiles with rich customization fields & join timestamp
alter table public.profiles
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists bio text not null default '' check (char_length(bio) <= 400),
  add column if not exists banner_color text not null default '#f59e0b' check (char_length(banner_color) <= 32),
  add column if not exists banner_url text check (banner_url is null or char_length(banner_url) <= 2048),
  add column if not exists accent_color text not null default '#f59e0b' check (char_length(accent_color) <= 32),
  add column if not exists favorite_games text not null default '' check (char_length(favorite_games) <= 160),
  add column if not exists profile_badge text not null default '' check (char_length(profile_badge) <= 36),
  add column if not exists social_link text not null default '' check (char_length(social_link) <= 160);

update public.profiles p
set created_at = coalesce(u.created_at, p.created_at)
from auth.users u
where u.id = p.id;

-- 2. Update get_room_members to include full bio & customization fields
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
  created_at timestamptz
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
    p.created_at
  from public.room_members rm
  left join public.profiles p on p.id = rm.user_id
  where rm.room_id = p_room_id
    and (public.is_room_member(p_room_id) or public.is_site_admin())
  order by p.is_admin desc, rm.role desc, p.display_name asc;
$$;

-- 3. Update get_dm_contacts to include full bio & customization fields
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
  created_at timestamptz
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
    p.created_at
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

-- 4. Single-user profile lookup RPC for clicking any member/author/self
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
  created_at timestamptz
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
    p.created_at
  from public.profiles p
  where p.id = p_user_id
    and auth.uid() is not null
  limit 1;
$$;

grant execute on function public.get_room_members(uuid) to authenticated;
grant execute on function public.get_dm_contacts() to authenticated;
grant execute on function public.get_user_profile(uuid) to authenticated;
