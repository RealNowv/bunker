-- ============================================================
-- BUNKER — Admin Moderation Migration (Run in Supabase SQL Editor)
-- Adds: is_site_admin(), room_members.is_muted, admin delete message,
--       admin_set_member_muted(), admin_kick_member(), get_room_members()
-- ============================================================

alter table public.room_members
  add column if not exists is_muted boolean not null default false;

create or replace function public.is_site_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(lower(auth.jwt() ->> 'email') = 'dingazemir7@gmail.com', false);
$$;

-- Allow site admin to delete any message, and block muted users from sending messages
drop policy if exists "messages_insert_member" on public.messages;
create policy "messages_insert_member" on public.messages
  for insert to authenticated with check (
    public.is_room_member(room_id)
    and author_id = auth.uid()
    and not exists (
      select 1 from public.room_members rm
      where rm.room_id = messages.room_id
        and rm.user_id = auth.uid()
        and rm.is_muted = true
    )
    and exists (
      select 1 from public.channels c
      where c.id = channel_id and c.room_id = messages.room_id and c.type = 'text'
    )
  );

drop policy if exists "messages_delete_author_or_owner" on public.messages;
create policy "messages_delete_author_or_owner" on public.messages
  for delete to authenticated using (
    public.is_site_admin()
    or (
      public.is_room_member(room_id)
      and (author_id = auth.uid() or public.is_room_owner(room_id))
    )
  );

-- RPC: List all members of a room with profile details & mute state
create or replace function public.get_room_members(p_room_id uuid)
returns table (
  user_id uuid,
  role text,
  is_muted boolean,
  username text,
  display_name text,
  avatar_color text,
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
    p.username,
    coalesce(p.display_name, p.username, 'Oyuncu') as display_name,
    coalesce(p.avatar_color, '#5865f2') as avatar_color,
    coalesce(p.status_mode, 'online') as status_mode,
    coalesce(p.status_text, '') as status_text,
    coalesce(p.is_admin, false) as is_admin
  from public.room_members rm
  left join public.profiles p on p.id = rm.user_id
  where rm.room_id = p_room_id
    and (public.is_room_member(p_room_id) or public.is_site_admin())
  order by rm.role desc, p.display_name asc;
$$;

-- RPC: Admin mute / unmute member in room (only dingazemir7@gmail.com)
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
begin
  if not public.is_site_admin() then
    raise exception 'Bu işlem yalnızca site yöneticisine aittir.';
  end if;
  if p_target_user_id = auth.uid() then
    raise exception 'Kendini susturamazsın.';
  end if;

  update public.room_members
  set is_muted = p_muted
  where room_id = p_room_id
    and user_id = p_target_user_id;
end;
$$;

-- RPC: Admin kick member from room (only dingazemir7@gmail.com)
create or replace function public.admin_kick_member(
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
  if p_target_user_id = auth.uid() then
    raise exception 'Kendini odadan atamazsın.';
  end if;

  delete from public.room_members
  where room_id = p_room_id
    and user_id = p_target_user_id;
end;
$$;

grant execute on function public.get_room_members(uuid) to authenticated;
grant execute on function public.admin_set_member_muted(uuid, uuid, boolean) to authenticated;
grant execute on function public.admin_kick_member(uuid, uuid) to authenticated;

-- Restrict creating and deleting text/voice channels to site admin only
drop policy if exists "channels_insert_member" on public.channels;
create policy "channels_insert_member" on public.channels
  for insert to authenticated
  with check (public.is_site_admin() and owner_id = auth.uid());

drop policy if exists "channels_delete_owner" on public.channels;
create policy "channels_delete_owner" on public.channels
  for delete to authenticated
  using (public.is_site_admin());

