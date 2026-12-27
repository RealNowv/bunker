-- ============================================================
-- BUNKER — Supabase PostgreSQL Schema, RLS, RPC, Realtime & Storage
-- Supabase Dashboard -> SQL Editor -> New query -> yapıştır -> Run
-- ============================================================

-- 1. Tables (created first so SQL helper functions can reference them)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique check (username is null or username ~ '^[a-z0-9_.]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 32),
  status_text text not null default 'Bunker''da hazır' check (char_length(status_text) <= 60),
  status_mode text not null default 'online' check (status_mode in ('online', 'idle', 'dnd')),
  avatar_color text not null default '#5865f2' check (avatar_color ~ '^#[0-9a-fA-F]{6}$'),
  is_admin boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 50),
  icon text not null default '🎮' check (char_length(icon) between 1 and 8),
  invite_code text unique not null check (invite_code ~ '^[A-Z0-9]{6,10}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.room_members (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table if not exists public.channels (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  type text not null check (type in ('text', 'voice')),
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  channel_id uuid not null references public.channels(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 40),
  author_color text not null default '#5865f2' check (author_color ~ '^#[0-9a-fA-F]{6}$'),
  content text not null default '' check (char_length(content) <= 1000),
  attachment_url text check (attachment_url is null or char_length(attachment_url) <= 2048),
  created_at timestamptz not null default now(),
  constraint message_has_content_or_attachment check (char_length(trim(content)) > 0 or attachment_url is not null)
);

create table if not exists public.game_scores (
  room_id uuid not null references public.rooms(id) on delete cascade,
  player_id uuid not null references auth.users(id) on delete cascade,
  player_name text not null check (char_length(player_name) between 1 and 40),
  points integer not null default 0 check (points >= 0),
  wins integer not null default 0 check (wins >= 0),
  updated_at timestamptz not null default now(),
  primary key (room_id, player_id)
);

create index if not exists idx_room_members_user on public.room_members(user_id);
create index if not exists idx_channels_room on public.channels(room_id, created_at);
create index if not exists idx_messages_channel on public.messages(channel_id, created_at desc);
create index if not exists idx_game_scores_room on public.game_scores(room_id, points desc);

-- 2. Helper functions (created after tables)
create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.room_members
    where room_id = p_room_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.is_room_owner(p_room_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.rooms
    where id = p_room_id
      and owner_id = auth.uid()
  );
$$;

-- 3. Auto-create profile on signup & auto-add owner + starter channels on room create
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := coalesce(new.email, '');
  v_is_admin boolean := (lower(v_email) = 'dingazemir7@gmail.com');
  v_username text := null;
  v_display text;
begin
  if v_email like '%@bunker.app' then
    v_username := lower(split_part(v_email, '@', 1));
  end if;

  v_display := left(
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
      v_username,
      'Oyuncu'
    ),
    32
  );

  insert into public.profiles (id, username, display_name, is_admin)
  values (new.id, v_username, v_display, v_is_admin)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_new_room()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.room_members (room_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict do nothing;

  insert into public.channels (room_id, name, type, owner_id, created_at)
  values
    (new.id, 'genel', 'text', new.owner_id, now()),
    (new.id, 'oyun-buluşma', 'text', new.owner_id, now() + interval '10 milliseconds'),
    (new.id, 'Lobi', 'voice', new.owner_id, now() + interval '20 milliseconds'),
    (new.id, 'Oyun Odası', 'voice', new.owner_id, now() + interval '30 milliseconds'),
    (new.id, 'Yayın & İzle', 'voice', new.owner_id, now() + interval '40 milliseconds');

  return new;
end;
$$;

drop trigger if exists on_room_created on public.rooms;
create trigger on_room_created
  after insert on public.rooms
  for each row execute function public.handle_new_room();

-- 4. RPC: Join room by invite code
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

-- 5. RPC: Award mini-game points
create or replace function public.award_game_points(
  p_room_id uuid,
  p_player_id uuid,
  p_player_name text,
  p_points integer,
  p_wins integer default 1
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_room_member(p_room_id) then
    raise exception 'Yetkisiz işlem.';
  end if;
  if p_points < 0 or p_points > 200 or p_wins < 0 or p_wins > 1 then
    raise exception 'Geçersiz puan değeri.';
  end if;

  insert into public.game_scores (room_id, player_id, player_name, points, wins, updated_at)
  values (p_room_id, p_player_id, left(coalesce(p_player_name, 'Oyuncu'), 40), p_points, p_wins, now())
  on conflict (room_id, player_id)
  do update set
    player_name = excluded.player_name,
    points = public.game_scores.points + excluded.points,
    wins = public.game_scores.wins + excluded.wins,
    updated_at = now();
end;
$$;

-- 6. Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.channels enable row level security;
alter table public.messages enable row level security;
alter table public.game_scores enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (id = auth.uid());

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (id = auth.uid() and is_admin = false);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "rooms_select_member" on public.rooms;
create policy "rooms_select_member" on public.rooms
  for select to authenticated using (owner_id = auth.uid() or public.is_room_member(id));

drop policy if exists "rooms_insert_auth" on public.rooms;
create policy "rooms_insert_auth" on public.rooms
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists "rooms_update_owner" on public.rooms;
create policy "rooms_update_owner" on public.rooms
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "rooms_delete_owner" on public.rooms;
create policy "rooms_delete_owner" on public.rooms
  for delete to authenticated using (owner_id = auth.uid());

drop policy if exists "room_members_select" on public.room_members;
create policy "room_members_select" on public.room_members
  for select to authenticated using (public.is_room_member(room_id));

drop policy if exists "room_members_delete_self" on public.room_members;
create policy "room_members_delete_self" on public.room_members
  for delete to authenticated using (user_id = auth.uid() and role <> 'owner');

drop policy if exists "channels_select_member" on public.channels;
create policy "channels_select_member" on public.channels
  for select to authenticated using (public.is_room_member(room_id));

drop policy if exists "channels_insert_member" on public.channels;
create policy "channels_insert_member" on public.channels
  for insert to authenticated with check (public.is_room_member(room_id) and owner_id = auth.uid());

drop policy if exists "channels_delete_owner" on public.channels;
create policy "channels_delete_owner" on public.channels
  for delete to authenticated using (
    public.is_room_member(room_id)
    and (owner_id = auth.uid() or public.is_room_owner(room_id))
  );

drop policy if exists "messages_select_member" on public.messages;
create policy "messages_select_member" on public.messages
  for select to authenticated using (public.is_room_member(room_id));

drop policy if exists "messages_insert_member" on public.messages;
create policy "messages_insert_member" on public.messages
  for insert to authenticated with check (
    public.is_room_member(room_id)
    and author_id = auth.uid()
    and exists (
      select 1 from public.channels c
      where c.id = channel_id and c.room_id = messages.room_id and c.type = 'text'
    )
  );

drop policy if exists "messages_delete_author_or_owner" on public.messages;
create policy "messages_delete_author_or_owner" on public.messages
  for delete to authenticated using (
    public.is_room_member(room_id)
    and (author_id = auth.uid() or public.is_room_owner(room_id))
  );

drop policy if exists "game_scores_select_member" on public.game_scores;
create policy "game_scores_select_member" on public.game_scores
  for select to authenticated using (public.is_room_member(room_id));

-- 7. Realtime publication
do $$ begin alter publication supabase_realtime add table public.rooms; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.room_members; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.channels; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.messages; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.game_scores; exception when duplicate_object then null; end $$;

-- 8. Storage bucket for chat images / screenshots (bunker-media)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bunker-media',
  'bunker-media',
  true,
  10485760,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

drop policy if exists "bunker_media_public_read" on storage.objects;
create policy "bunker_media_public_read" on storage.objects
  for select to public using (bucket_id = 'bunker-media');

drop policy if exists "bunker_media_auth_upload" on storage.objects;
create policy "bunker_media_auth_upload" on storage.objects
  for insert to authenticated with check (bucket_id = 'bunker-media');

-- 9. Explicit SQL privileges for Supabase API roles
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.profiles to authenticated;
grant select, insert, update, delete on table public.rooms to authenticated;
grant select, insert, delete on table public.room_members to authenticated;
grant select, insert, delete on table public.channels to authenticated;
grant select, insert, delete on table public.messages to authenticated;
grant select on table public.game_scores to authenticated;
grant execute on function public.join_room_by_code(text) to authenticated;
grant execute on function public.award_game_points(uuid, uuid, text, integer, integer) to authenticated;

