-- ============================================================
-- BUNKER — Discord-Style Room Roles & Granular Permissions
-- ============================================================

-- 1. Room Roles table (per-room custom roles with color, priority, hoist, and permissions)
create table if not exists public.room_roles (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 28),
  color text not null default '#5865f2' check (char_length(color) <= 32),
  position integer not null default 0,
  hoist boolean not null default false,
  can_manage_channels boolean not null default false,
  can_manage_messages boolean not null default false,
  can_manage_roles boolean not null default false,
  can_mute_members boolean not null default false,
  can_kick_members boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_room_roles_room on public.room_roles(room_id, position desc, created_at asc);

-- 2. Member <-> Role assignment table (a member can hold multiple roles in a room)
create table if not exists public.room_member_roles (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id uuid not null references public.room_roles(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (room_id, user_id, role_id)
);

create index if not exists idx_room_member_roles_room_user on public.room_member_roles(room_id, user_id);
create index if not exists idx_room_member_roles_role on public.room_member_roles(role_id);

-- 3. Granular room permission checker (Site Admin OR Room Owner OR Role Permission)
create or replace function public.has_room_permission(p_room_id uuid, p_perm text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select
    public.is_site_admin()
    or public.is_room_owner(p_room_id)
    or exists (
      select 1
      from public.room_member_roles rmr
      join public.room_roles rr on rr.id = rmr.role_id and rr.room_id = rmr.room_id
      where rmr.room_id = p_room_id
        and rmr.user_id = auth.uid()
        and (
          (p_perm = 'manage_channels' and rr.can_manage_channels)
          or (p_perm = 'manage_messages' and rr.can_manage_messages)
          or (p_perm = 'manage_roles' and rr.can_manage_roles)
          or (p_perm = 'mute_members' and rr.can_mute_members)
          or (p_perm = 'kick_members' and rr.can_kick_members)
        )
    );
$$;

-- 4. RLS for room_roles & room_member_roles
alter table public.room_roles enable row level security;
alter table public.room_member_roles enable row level security;

drop policy if exists "room_roles_select_member" on public.room_roles;
create policy "room_roles_select_member" on public.room_roles
  for select to authenticated using (public.is_room_member(room_id));

drop policy if exists "room_roles_insert_manager" on public.room_roles;
create policy "room_roles_insert_manager" on public.room_roles
  for insert to authenticated with check (public.has_room_permission(room_id, 'manage_roles'));

drop policy if exists "room_roles_update_manager" on public.room_roles;
create policy "room_roles_update_manager" on public.room_roles
  for update to authenticated
  using (public.has_room_permission(room_id, 'manage_roles'))
  with check (public.has_room_permission(room_id, 'manage_roles'));

drop policy if exists "room_roles_delete_manager" on public.room_roles;
create policy "room_roles_delete_manager" on public.room_roles
  for delete to authenticated using (public.has_room_permission(room_id, 'manage_roles'));

drop policy if exists "room_member_roles_select_member" on public.room_member_roles;
create policy "room_member_roles_select_member" on public.room_member_roles
  for select to authenticated using (public.is_room_member(room_id));

drop policy if exists "room_member_roles_insert_manager" on public.room_member_roles;
create policy "room_member_roles_insert_manager" on public.room_member_roles
  for insert to authenticated with check (
    public.has_room_permission(room_id, 'manage_roles')
    and exists (
      select 1 from public.room_roles rr
      where rr.id = role_id and rr.room_id = room_member_roles.room_id
    )
  );

drop policy if exists "room_member_roles_delete_manager" on public.room_member_roles;
create policy "room_member_roles_delete_manager" on public.room_member_roles
  for delete to authenticated using (public.has_room_permission(room_id, 'manage_roles'));

-- 5. Update channels & messages policies to honor role permissions
drop policy if exists "channels_insert_member" on public.channels;
create policy "channels_insert_member" on public.channels
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and public.has_room_permission(room_id, 'manage_channels')
  );

drop policy if exists "channels_delete_owner" on public.channels;
create policy "channels_delete_owner" on public.channels
  for delete to authenticated
  using (public.has_room_permission(room_id, 'manage_channels'));

drop policy if exists "messages_update_author_or_admin" on public.messages;
create policy "messages_update_author_or_admin" on public.messages
  for update to authenticated
  using (
    (public.is_room_member(room_id) and author_id = auth.uid())
    or public.has_room_permission(room_id, 'manage_messages')
  )
  with check (
    (public.is_room_member(room_id) and author_id = auth.uid())
    or public.has_room_permission(room_id, 'manage_messages')
  );

drop policy if exists "messages_delete_author_or_owner" on public.messages;
create policy "messages_delete_author_or_owner" on public.messages
  for delete to authenticated
  using (
    (public.is_room_member(room_id) and author_id = auth.uid())
    or public.has_room_permission(room_id, 'manage_messages')
  );

-- 6. Update mute & kick RPCs to honor room role permissions (protecting Site Admin & Room Owner)
create or replace function public.admin_set_member_muted(
  p_room_id uuid,
  p_target_user_id uuid,
  p_muted boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target_is_admin boolean := false;
  v_target_is_owner boolean := false;
begin
  if not public.has_room_permission(p_room_id, 'mute_members') then
    raise exception 'Üyeleri susturma yetkin yok.';
  end if;
  if p_target_user_id = auth.uid() then
    raise exception 'Kendini susturamazsın.';
  end if;

  select coalesce(is_admin, false) into v_target_is_admin
  from public.profiles where id = p_target_user_id;

  select exists (
    select 1 from public.rooms where id = p_room_id and owner_id = p_target_user_id
  ) into v_target_is_owner;

  if v_target_is_admin then
    raise exception 'Site yöneticisi susturulamaz.';
  end if;
  if v_target_is_owner and not public.is_site_admin() then
    raise exception 'Oda kurucusu susturulamaz.';
  end if;

  update public.room_members
  set is_muted = coalesce(p_muted, false)
  where room_id = p_room_id
    and user_id = p_target_user_id;
end;
$$;

create or replace function public.admin_kick_member(
  p_room_id uuid,
  p_target_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target_is_admin boolean := false;
  v_target_is_owner boolean := false;
begin
  if not public.has_room_permission(p_room_id, 'kick_members') then
    raise exception 'Üyeleri odadan atma yetkin yok.';
  end if;
  if p_target_user_id = auth.uid() then
    raise exception 'Kendini odadan atamazsın.';
  end if;

  select coalesce(is_admin, false) into v_target_is_admin
  from public.profiles where id = p_target_user_id;

  select exists (
    select 1 from public.rooms where id = p_room_id and owner_id = p_target_user_id
  ) into v_target_is_owner;

  if v_target_is_admin then
    raise exception 'Site yöneticisi odadan atılamaz.';
  end if;
  if v_target_is_owner and not public.is_site_admin() then
    raise exception 'Oda kurucusu odadan atılamaz.';
  end if;

  delete from public.room_member_roles
  where room_id = p_room_id and user_id = p_target_user_id;

  delete from public.room_members
  where room_id = p_room_id
    and user_id = p_target_user_id;
end;
$$;

-- 7. RPC to atomically replace all assigned roles for a member in a room
create or replace function public.set_member_room_roles(
  p_room_id uuid,
  p_target_user_id uuid,
  p_role_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rid uuid;
begin
  if not public.has_room_permission(p_room_id, 'manage_roles') then
    raise exception 'Bu odada rolleri yönetme yetkin yok.';
  end if;

  delete from public.room_member_roles
  where room_id = p_room_id
    and user_id = p_target_user_id;

  if p_role_ids is not null then
    foreach v_rid in array p_role_ids loop
      if exists (select 1 from public.room_roles where id = v_rid and room_id = p_room_id) then
        insert into public.room_member_roles (room_id, user_id, role_id)
        values (p_room_id, p_target_user_id, v_rid)
        on conflict do nothing;
      end if;
    end loop;
  end if;
end;
$$;

-- 8. Update get_room_members to include role_ids uuid[] ordered by role position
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
  awarded_badges text[],
  role_ids uuid[]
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
    coalesce(p.awarded_badges, '{}') as awarded_badges,
    coalesce(
      (
        select array_agg(rmr.role_id order by rr.position desc, rr.created_at asc)
        from public.room_member_roles rmr
        join public.room_roles rr on rr.id = rmr.role_id
        where rmr.room_id = p_room_id
          and rmr.user_id = rm.user_id
      ),
      '{}'::uuid[]
    ) as role_ids
  from public.room_members rm
  left join public.profiles p on p.id = rm.user_id
  where rm.room_id = p_room_id
    and (public.is_room_member(p_room_id) or public.is_site_admin())
  order by p.is_admin desc, rm.role desc, p.display_name asc;
$$;

-- 9. Enable Realtime & explicit grants
do $$ begin alter publication supabase_realtime add table public.room_roles; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.room_member_roles; exception when duplicate_object then null; end $$;

grant select, insert, update, delete on table public.room_roles to authenticated;
grant select, insert, delete on table public.room_member_roles to authenticated;
grant execute on function public.has_room_permission(uuid, text) to authenticated;
grant execute on function public.set_member_room_roles(uuid, uuid, uuid[]) to authenticated;
grant execute on function public.admin_set_member_muted(uuid, uuid, boolean) to authenticated;
grant execute on function public.admin_kick_member(uuid, uuid) to authenticated;
grant execute on function public.get_room_members(uuid) to authenticated;
