-- ============================================================
-- BUNKER — Discord Core Features Migration
-- Replies, Edits, Pins, Reactions, Custom Roles, Direct Messages
-- ============================================================

-- 1. Extend messages with reply, edit, and pin fields
alter table public.messages
  add column if not exists edited_at timestamptz,
  add column if not exists is_pinned boolean not null default false,
  add column if not exists reply_to_id uuid references public.messages(id) on delete set null,
  add column if not exists reply_author text check (reply_author is null or char_length(reply_author) <= 40),
  add column if not exists reply_snippet text check (reply_snippet is null or char_length(reply_snippet) <= 160);

-- Allow authors to edit their own messages and admin/room owner to pin/unpin
drop policy if exists "messages_update_author_or_admin" on public.messages;
create policy "messages_update_author_or_admin" on public.messages
  for update to authenticated
  using (
    public.is_site_admin()
    or (public.is_room_member(room_id) and (author_id = auth.uid() or public.is_room_owner(room_id)))
  )
  with check (
    public.is_site_admin()
    or (public.is_room_member(room_id) and (author_id = auth.uid() or public.is_room_owner(room_id)))
  );

-- 2. Message Reactions table
create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 12),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create index if not exists idx_reactions_room on public.message_reactions(room_id);
create index if not exists idx_reactions_message on public.message_reactions(message_id);

alter table public.message_reactions enable row level security;

drop policy if exists "reactions_select_member" on public.message_reactions;
create policy "reactions_select_member" on public.message_reactions
  for select to authenticated using (public.is_room_member(room_id));

drop policy if exists "reactions_insert_member" on public.message_reactions;
create policy "reactions_insert_member" on public.message_reactions
  for insert to authenticated with check (
    public.is_room_member(room_id) and user_id = auth.uid()
  );

drop policy if exists "reactions_delete_own" on public.message_reactions;
create policy "reactions_delete_own" on public.message_reactions
  for delete to authenticated using (user_id = auth.uid() or public.is_site_admin());

-- 3. Custom member roles on room_members
alter table public.room_members
  add column if not exists custom_role text check (custom_role is null or char_length(custom_role) <= 24),
  add column if not exists role_color text check (role_color is null or role_color ~ '^#[0-9a-fA-F]{6}$');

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
    coalesce(p.status_mode, 'online') as status_mode,
    coalesce(p.status_text, '') as status_text,
    coalesce(p.is_admin, false) as is_admin
  from public.room_members rm
  left join public.profiles p on p.id = rm.user_id
  where rm.room_id = p_room_id
    and (public.is_room_member(p_room_id) or public.is_site_admin())
  order by p.is_admin desc, rm.role desc, p.display_name asc;
$$;

create or replace function public.admin_set_member_role(
  p_room_id uuid,
  p_target_user_id uuid,
  p_custom_role text,
  p_role_color text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := nullif(trim(coalesce(p_custom_role, '')), '');
  v_color text := nullif(trim(coalesce(p_role_color, '')), '');
begin
  if not public.is_site_admin() then
    raise exception 'Bu işlem yalnızca site yöneticisine aittir.';
  end if;
  if v_role is not null and char_length(v_role) > 24 then
    raise exception 'Rol adı en fazla 24 karakter olabilir.';
  end if;
  if v_color is not null and v_color !~ '^#[0-9a-fA-F]{6}$' then
    v_color := '#5865f2';
  end if;

  update public.room_members
  set custom_role = v_role,
      role_color = case when v_role is null then null else coalesce(v_color, '#5865f2') end
  where room_id = p_room_id
    and user_id = p_target_user_id;
end;
$$;

-- 4. Direct Messages (DM) table + friend discovery RPC
create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  receiver_id uuid not null references auth.users(id) on delete cascade,
  sender_name text not null check (char_length(sender_name) between 1 and 40),
  sender_color text not null default '#5865f2' check (sender_color ~ '^#[0-9a-fA-F]{6}$'),
  content text not null default '' check (char_length(content) <= 1000),
  attachment_url text check (attachment_url is null or char_length(attachment_url) <= 2048),
  created_at timestamptz not null default now(),
  constraint dm_not_self check (sender_id <> receiver_id),
  constraint dm_has_content check (char_length(trim(content)) > 0 or attachment_url is not null)
);

create index if not exists idx_dm_pair on public.direct_messages(sender_id, receiver_id, created_at desc);
create index if not exists idx_dm_receiver on public.direct_messages(receiver_id, created_at desc);

alter table public.direct_messages enable row level security;

drop policy if exists "dm_select_participant" on public.direct_messages;
create policy "dm_select_participant" on public.direct_messages
  for select to authenticated using (sender_id = auth.uid() or receiver_id = auth.uid());

drop policy if exists "dm_insert_sender" on public.direct_messages;
create policy "dm_insert_sender" on public.direct_messages
  for insert to authenticated with check (sender_id = auth.uid() and receiver_id <> auth.uid());

drop policy if exists "dm_delete_sender" on public.direct_messages;
create policy "dm_delete_sender" on public.direct_messages
  for delete to authenticated using (sender_id = auth.uid() or public.is_site_admin());

-- Users who share a room with caller (or all users for admin) for DM list
create or replace function public.get_dm_contacts()
returns table (
  user_id uuid,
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
  select distinct
    p.id as user_id,
    p.username,
    coalesce(p.display_name, p.username, 'Oyuncu') as display_name,
    coalesce(p.avatar_color, '#5865f2') as avatar_color,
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

-- 5. Realtime publication & SQL grants
do $$ begin alter publication supabase_realtime add table public.message_reactions; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.direct_messages; exception when duplicate_object then null; end $$;

grant select, insert, update, delete on table public.messages to authenticated;
grant select, insert, delete on table public.message_reactions to authenticated;
grant select, insert, delete on table public.direct_messages to authenticated;
grant execute on function public.get_room_members(uuid) to authenticated;
grant execute on function public.admin_set_member_role(uuid, uuid, text, text) to authenticated;
grant execute on function public.get_dm_contacts() to authenticated;
