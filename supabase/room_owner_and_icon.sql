-- ============================================================
-- BUNKER — Room Owner Permissions, Custom Room Photo Icon,
--          and Site Admin Global Visibility Across All Rooms
-- ============================================================

-- 1. Add custom room icon photo/GIF URL column on rooms
alter table public.rooms
  add column if not exists icon_url text check (icon_url is null or char_length(icon_url) <= 2048);

-- 2. Site admin is implicitly authorized as a member of every room
create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.is_site_admin()
    or exists (
      select 1
      from public.room_members
      where room_id = p_room_id
        and user_id = auth.uid()
    );
$$;

-- 3. Rooms policies:
--    - Site admin sees ALL rooms; regular users see rooms they own or belong to
--    - Room owner OR site admin can update/delete the room (name, icon, icon_url, invite_code)
drop policy if exists "rooms_select_member" on public.rooms;
create policy "rooms_select_member" on public.rooms
  for select to authenticated using (
    public.is_site_admin()
    or owner_id = auth.uid()
    or public.is_room_member(id)
  );

drop policy if exists "rooms_update_owner" on public.rooms;
create policy "rooms_update_owner" on public.rooms
  for update to authenticated
  using (public.is_site_admin() or owner_id = auth.uid())
  with check (public.is_site_admin() or owner_id = auth.uid());

drop policy if exists "rooms_delete_owner" on public.rooms;
create policy "rooms_delete_owner" on public.rooms
  for delete to authenticated
  using (public.is_site_admin() or owner_id = auth.uid());

-- 4. Channels policies:
--    - Room owner OR site admin can create and delete text/voice channels inside the room
--    - Regular members still cannot create or delete channels
drop policy if exists "channels_insert_member" on public.channels;
create policy "channels_insert_member" on public.channels
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and (public.is_site_admin() or public.is_room_owner(room_id))
  );

drop policy if exists "channels_delete_owner" on public.channels;
create policy "channels_delete_owner" on public.channels
  for delete to authenticated
  using (public.is_site_admin() or public.is_room_owner(room_id));

-- 5. Explicit grants
grant select, insert, update, delete on table public.rooms to authenticated;
grant select, insert, delete on table public.channels to authenticated;
