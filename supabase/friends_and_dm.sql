-- ============================================================
-- BUNKER — Discord-Style Friend Requests & Friends-Only DMs
-- ============================================================

-- 1. Friendships table (one unique row per unordered user pair)
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_not_self check (requester_id <> addressee_id)
);

create unique index if not exists idx_friendships_unique_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

create index if not exists idx_friendships_requester on public.friendships (requester_id, status);
create index if not exists idx_friendships_addressee on public.friendships (addressee_id, status);

alter table public.friendships enable row level security;

drop policy if exists "friendships_select_participant" on public.friendships;
create policy "friendships_select_participant" on public.friendships
  for select to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());

-- 2. Helper function to check accepted friendship
create or replace function public.are_friends(p_user_a uuid, p_user_b uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.friendships f
    where f.status = 'accepted'
      and (
        (f.requester_id = p_user_a and f.addressee_id = p_user_b)
        or (f.requester_id = p_user_b and f.addressee_id = p_user_a)
      )
  );
$$;

-- 3. Enforce Friends-Only DM insert policy at DB level
drop policy if exists "dm_insert_sender" on public.direct_messages;
create policy "dm_insert_sender" on public.direct_messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and receiver_id <> auth.uid()
    and public.are_friends(auth.uid(), receiver_id)
  );

-- 4. RPC: List all friendships (accepted + incoming pending + outgoing pending) with profile info
drop function if exists public.get_friendships();
create or replace function public.get_friendships()
returns table (
  friendship_id uuid,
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
  awarded_badges text[],
  status text,
  direction text,
  requested_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select
    f.id as friendship_id,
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
    coalesce(p.awarded_badges, '{}') as awarded_badges,
    f.status,
    case
      when f.status = 'accepted' then 'accepted'
      when f.requester_id = auth.uid() then 'outgoing'
      else 'incoming'
    end as direction,
    f.created_at as requested_at
  from public.friendships f
  join public.profiles p
    on p.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
  where f.requester_id = auth.uid() or f.addressee_id = auth.uid()
  order by
    case
      when f.status = 'pending' and f.addressee_id = auth.uid() then 0
      when f.status = 'accepted' then 1
      else 2
    end asc,
    p.display_name asc;
$$;

-- 5. RPC: Send friend request by user ID (auto-accepts if opposite pending request exists)
create or replace function public.send_friend_request(p_target_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_existing public.friendships%rowtype;
begin
  if v_me is null then
    raise exception 'Giriş yapmalısın.';
  end if;
  if p_target_user_id is null or p_target_user_id = v_me then
    raise exception 'Kendine arkadaşlık isteği gönderemezsin.';
  end if;
  if not exists (select 1 from public.profiles where id = p_target_user_id) then
    raise exception 'Kullanıcı bulunamadı.';
  end if;

  select *
  into v_existing
  from public.friendships
  where (requester_id = v_me and addressee_id = p_target_user_id)
     or (requester_id = p_target_user_id and addressee_id = v_me)
  limit 1;

  if found then
    if v_existing.status = 'accepted' then
      return 'already_friends';
    end if;
    if v_existing.requester_id = p_target_user_id then
      update public.friendships
      set status = 'accepted', updated_at = now()
      where id = v_existing.id;
      return 'accepted';
    end if;
    return 'already_pending';
  end if;

  insert into public.friendships (requester_id, addressee_id, status)
  values (v_me, p_target_user_id, 'pending');

  return 'pending';
end;
$$;

-- 6. RPC: Send friend request by @username
create or replace function public.send_friend_request_by_username(p_username text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := lower(regexp_replace(trim(coalesce(p_username, '')), '^@+', ''));
  v_target_id uuid;
  v_target_name text;
  v_result text;
begin
  if auth.uid() is null then
    raise exception 'Giriş yapmalısın.';
  end if;
  if char_length(v_clean) < 2 then
    raise exception 'Geçerli bir kullanıcı adı yaz.';
  end if;

  select id, coalesce(display_name, username, 'Oyuncu')
  into v_target_id, v_target_name
  from public.profiles
  where lower(username) = v_clean
  limit 1;

  if v_target_id is null then
    raise exception '@% kullanıcısı bulunamadı.', v_clean;
  end if;

  v_result := public.send_friend_request(v_target_id);
  return jsonb_build_object(
    'status', v_result,
    'userId', v_target_id,
    'displayName', v_target_name
  );
end;
$$;

-- 7. RPC: Accept or decline an incoming friend request
create or replace function public.respond_friend_request(p_target_user_id uuid, p_accept boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_row public.friendships%rowtype;
begin
  if v_me is null then
    raise exception 'Giriş yapmalısın.';
  end if;

  select *
  into v_row
  from public.friendships
  where requester_id = p_target_user_id
    and addressee_id = v_me
    and status = 'pending'
  limit 1;

  if not found then
    return 'not_found';
  end if;

  if p_accept then
    update public.friendships
    set status = 'accepted', updated_at = now()
    where id = v_row.id;
    return 'accepted';
  else
    delete from public.friendships where id = v_row.id;
    return 'declined';
  end if;
end;
$$;

-- 8. RPC: Cancel outgoing request or unfriend an existing friend
create or replace function public.remove_friend(p_target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'Giriş yapmalısın.';
  end if;
  delete from public.friendships
  where (requester_id = v_me and addressee_id = p_target_user_id)
     or (requester_id = p_target_user_id and addressee_id = v_me);
end;
$$;

-- 9. Update get_dm_contacts() to return ONLY accepted friends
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
  from public.friendships f
  join public.profiles p
    on p.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
  where f.status = 'accepted'
    and (f.requester_id = auth.uid() or f.addressee_id = auth.uid())
  order by is_admin desc, display_name asc;
$$;

-- 10. Realtime publication & grants
do $$ begin alter publication supabase_realtime add table public.friendships; exception when duplicate_object then null; end $$;

grant select on table public.friendships to authenticated;
grant execute on function public.are_friends(uuid, uuid) to authenticated;
grant execute on function public.get_friendships() to authenticated;
grant execute on function public.send_friend_request(uuid) to authenticated;
grant execute on function public.send_friend_request_by_username(text) to authenticated;
grant execute on function public.respond_friend_request(uuid, boolean) to authenticated;
grant execute on function public.remove_friend(uuid) to authenticated;
grant execute on function public.get_dm_contacts() to authenticated;
