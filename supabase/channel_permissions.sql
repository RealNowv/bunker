-- ============================================================
-- BUNKER — Discord-Style Role-Based Channel Permissions
-- ============================================================

-- 1. Add role-based access columns to public.channels
alter table public.channels
  add column if not exists is_private boolean not null default false,
  add column if not exists allowed_view_role_ids uuid[] not null default '{}',
  add column if not exists allowed_send_role_ids uuid[] not null default '{}';

-- 2. Helper: can current user VIEW / ENTER a channel?
create or replace function public.can_view_channel(p_channel_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_room_id uuid;
  v_is_private boolean;
  v_view_roles uuid[];
begin
  select room_id, coalesce(is_private, false), coalesce(allowed_view_role_ids, '{}')
  into v_room_id, v_is_private, v_view_roles
  from public.channels
  where id = p_channel_id;

  if v_room_id is null then
    return false;
  end if;

  -- Site Admin, Room Owner, and roles with can_manage_channels always see every channel
  if public.has_room_permission(v_room_id, 'manage_channels') then
    return true;
  end if;

  if not public.is_room_member(v_room_id) then
    return false;
  end if;

  if not v_is_private then
    return true;
  end if;

  return exists (
    select 1
    from public.room_member_roles rmr
    where rmr.room_id = v_room_id
      and rmr.user_id = auth.uid()
      and rmr.role_id = any(v_view_roles)
  );
end;
$$;

-- 3. Helper: can current user SEND MESSAGES / SPEAK in a channel?
create or replace function public.can_send_channel(p_channel_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_room_id uuid;
  v_send_roles uuid[];
begin
  if not public.can_view_channel(p_channel_id) then
    return false;
  end if;

  select room_id, coalesce(allowed_send_role_ids, '{}')
  into v_room_id, v_send_roles
  from public.channels
  where id = p_channel_id;

  if v_room_id is null then
    return false;
  end if;

  -- Site Admin, Room Owner, and roles with can_manage_channels always can write/speak
  if public.has_room_permission(v_room_id, 'manage_channels') then
    return true;
  end if;

  -- Empty allowed_send_role_ids means everyone who can view can also write/speak
  if coalesce(array_length(v_send_roles, 1), 0) = 0 then
    return true;
  end if;

  return exists (
    select 1
    from public.room_member_roles rmr
    where rmr.room_id = v_room_id
      and rmr.user_id = auth.uid()
      and rmr.role_id = any(v_send_roles)
  );
end;
$$;

-- 4. Update channels RLS policies
drop policy if exists "channels_select_member" on public.channels;
create policy "channels_select_member" on public.channels
  for select to authenticated
  using (public.can_view_channel(id));

drop policy if exists "channels_update_manager" on public.channels;
create policy "channels_update_manager" on public.channels
  for update to authenticated
  using (public.has_room_permission(room_id, 'manage_channels'))
  with check (public.has_room_permission(room_id, 'manage_channels'));

grant update on table public.channels to authenticated;

-- 5. Update messages RLS policies to enforce channel view & send permissions
drop policy if exists "messages_select_member" on public.messages;
create policy "messages_select_member" on public.messages
  for select to authenticated
  using (public.can_view_channel(channel_id));

drop policy if exists "messages_insert_member" on public.messages;
create policy "messages_insert_member" on public.messages
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.can_send_channel(channel_id)
    and not exists (
      select 1
      from public.room_members rm
      where rm.room_id = messages.room_id
        and rm.user_id = auth.uid()
        and coalesce(rm.is_muted, false) = true
    )
  );
