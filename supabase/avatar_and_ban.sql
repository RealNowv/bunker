-- ============================================================
-- BUNKER — Profile Avatars (PNG/GIF) & Room Ban System
-- ============================================================

-- 1. Avatar URL on profiles, messages, and direct_messages
alter table public.profiles
  add column if not exists avatar_url text check (avatar_url is null or char_length(avatar_url) <= 2048);

alter table public.messages
  add column if not exists author_avatar_url text check (author_avatar_url is null or char_length(author_avatar_url) <= 2048);

alter table public.direct_messages
  add column if not exists sender_avatar_url text check (sender_avatar_url is null or char_length(sender_avatar_url) <= 2048);

-- 2. Room Bans table
create table if not exists public.room_bans (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  banned_by uuid not null references auth.users(id) on delete cascade,
  reason text not null default '' check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create index if not exists idx_room_bans_room on public.room_bans(room_id);

alter table public.room_bans enable row level security;

drop policy if exists "room_bans_select_admin" on public.room_bans;
create policy "room_bans_select_admin" on public.room_bans
  for select to authenticated using (public.is_site_admin() or user_id = auth.uid());

-- 3. Update join_room_by_code to block banned users
create or replace function public.join_room_by_code(p_invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_room public.rooms%rowtype;
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'Oturum açmanız gerekiyor.';
  end if;

  select * into v_room
  from public.rooms
  where invite_code = v_code
  limit 1;

  if not found then
    raise exception 'Bu davet koduna ait bir Bunker bulunamadı.';
  end if;

  if exists (
    select 1 from public.room_bans
    where room_id = v_room.id and user_id = auth.uid()
  ) then
    raise exception 'Bu Bunker odasından yasaklandın (ban).';
  end if;

  if not exists (
    select 1 from public.room_members
    where room_id = v_room.id and user_id = auth.uid()
  ) then
    select count(*) into v_count
    from public.room_members
    where room_id = v_room.id;

    if v_count >= 20 then
      raise exception 'Bu Bunker maksimum üye sayısına ulaştı.';
    end if;

    insert into public.room_members (room_id, user_id, role)
    values (v_room.id, auth.uid(), 'member');
  end if;

  return jsonb_build_object('roomId', v_room.id, 'name', v_room.name);
end;
$$;

-- 4. Update get_room_members & get_dm_contacts to include avatar_url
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
  is_admin boolean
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
    coalesce(p.is_admin, false) as is_admin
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
  is_admin boolean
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
    coalesce(p.is_admin, false) as is_admin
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

-- 5. Admin Ban, Unban & Ban List RPCs (Site Admin Only)
create or replace function public.admin_ban_member(
  p_room_id uuid,
  p_target_user_id uuid,
  p_reason text default ''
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
  if p_target_user_id = auth.uid() then
    raise exception 'Kendini yasaklayamazsın.';
  end if;

  insert into public.room_bans (room_id, user_id, banned_by, reason)
  values (p_room_id, p_target_user_id, auth.uid(), left(coalesce(p_reason, ''), 200))
  on conflict (room_id, user_id) do update set
    reason = excluded.reason,
    created_at = now();

  delete from public.room_members
  where room_id = p_room_id
    and user_id = p_target_user_id;
end;
$$;

create or replace function public.admin_unban_member(
  p_room_id uuid,
  p_target_user_id uuid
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

  delete from public.room_bans
  where room_id = p_room_id
    and user_id = p_target_user_id;
end;
$$;

create or replace function public.get_room_bans(p_room_id uuid)
returns table (
  user_id uuid,
  username text,
  display_name text,
  avatar_color text,
  avatar_url text,
  reason text,
  created_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select
    rb.user_id,
    p.username,
    coalesce(p.display_name, p.username, 'Oyuncu') as display_name,
    coalesce(p.avatar_color, '#5865f2') as avatar_color,
    p.avatar_url,
    rb.reason,
    rb.created_at
  from public.room_bans rb
  left join public.profiles p on p.id = rb.user_id
  where rb.room_id = p_room_id
    and public.is_site_admin()
  order by rb.created_at desc;
$$;

grant select on table public.room_bans to authenticated;
grant execute on function public.get_room_members(uuid) to authenticated;
grant execute on function public.get_dm_contacts() to authenticated;
grant execute on function public.admin_ban_member(uuid, uuid, text) to authenticated;
grant execute on function public.admin_unban_member(uuid, uuid) to authenticated;
grant execute on function public.get_room_bans(uuid) to authenticated;
