create table if not exists public.rooms (
  room_code text primary key
    check (room_code ~ '^[A-HJ-NP-Z2-9]{10}$'),
  host_display_name text not null
    check (char_length(host_display_name) between 1 and 30),
  code_content text not null default '',
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.rooms
  add column if not exists code_content text not null default '',
  add column if not exists created_by uuid default auth.uid() references auth.users(id);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'rooms_code_content_length'
      and conrelid = 'public.rooms'::regclass
  ) then
    alter table public.rooms
      add constraint rooms_code_content_length
      check (char_length(code_content) <= 200000);
  end if;
end
$$;

create table if not exists public.room_members (
  room_code text not null references public.rooms(room_code) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 30),
  joined_at timestamptz not null default now(),
  primary key (room_code, user_id)
);

create table if not exists public.room_snapshots (
  id uuid primary key default gen_random_uuid(),
  room_code text not null references public.rooms(room_code) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id),
  title text not null check (char_length(title) between 1 and 60),
  code_content text not null check (char_length(code_content) <= 200000),
  created_at timestamptz not null default now()
);

create table if not exists public.room_files (
  id uuid primary key default gen_random_uuid(),
  room_code text not null references public.rooms(room_code) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id),
  file_name text not null check (char_length(file_name) between 1 and 180),
  storage_path text not null unique,
  file_size bigint not null check (file_size between 0 and 10485760),
  created_at timestamptz not null default now()
);

create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_code text not null references public.rooms(room_code) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id),
  display_name text not null check (char_length(display_name) between 1 and 30),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists room_snapshots_room_created_idx
  on public.room_snapshots (room_code, created_at desc);
create index if not exists room_files_room_created_idx
  on public.room_files (room_code, created_at desc);
create index if not exists room_messages_room_created_idx
  on public.room_messages (room_code, created_at desc);

create or replace function public.is_room_member(requested_room_code text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.room_members
    where room_code = requested_room_code
      and user_id = auth.uid()
  );
$$;

create or replace function public.join_room(p_room_code text, p_display_name text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'A guest session is required to join a room.';
  end if;

  if char_length(trim(p_display_name)) not between 1 and 30 then
    raise exception 'Display name must be between 1 and 30 characters.';
  end if;

  if not exists (select 1 from public.rooms where room_code = p_room_code) then
    raise exception 'Room not found. Check the room code and try again.';
  end if;

  insert into public.room_members (room_code, user_id, display_name)
  values (p_room_code, auth.uid(), trim(p_display_name))
  on conflict (room_code, user_id)
  do update set display_name = excluded.display_name;
end;
$$;

create or replace function public.add_room_creator()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.created_by is not null then
    insert into public.room_members (room_code, user_id, display_name)
    values (new.room_code, new.created_by, new.host_display_name)
    on conflict (room_code, user_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists add_room_creator_member on public.rooms;
create trigger add_room_creator_member
  after insert on public.rooms
  for each row execute function public.add_room_creator();

create or replace function public.purge_expired_room_messages()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.room_messages
  where created_at < now() - interval '24 hours';
  return new;
end;
$$;

create or replace function public.cleanup_expired_room_messages()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from public.room_messages
  where created_at < now() - interval '24 hours';
$$;

drop trigger if exists purge_expired_room_messages on public.room_messages;
create trigger purge_expired_room_messages
  before insert on public.room_messages
  for each row execute function public.purge_expired_room_messages();

alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_snapshots enable row level security;
alter table public.room_files enable row level security;
alter table public.room_messages enable row level security;

revoke all on public.rooms, public.room_members, public.room_snapshots,
  public.room_files, public.room_messages from anon, authenticated;

grant insert (room_code, host_display_name) on public.rooms to authenticated;
grant select (room_code, host_display_name, code_content, created_at)
  on public.rooms to authenticated;
grant update (code_content) on public.rooms to authenticated;

grant select (room_code, user_id, display_name, joined_at)
  on public.room_members to authenticated;
grant select (id, room_code, created_by, title, code_content, created_at),
  insert (room_code, title, code_content)
  on public.room_snapshots to authenticated;
grant select (id, room_code, created_by, file_name, storage_path, file_size, created_at),
  insert (room_code, file_name, storage_path, file_size),
  delete on public.room_files to authenticated;
grant select (id, room_code, user_id, display_name, body, created_at),
  insert (room_code, display_name, body)
  on public.room_messages to authenticated;

revoke all on function public.is_room_member(text) from public, anon;
revoke all on function public.join_room(text, text) from public, anon;
revoke all on function public.add_room_creator() from public, anon, authenticated;
revoke all on function public.purge_expired_room_messages() from public, anon, authenticated;
revoke all on function public.cleanup_expired_room_messages() from public, anon;
grant execute on function public.is_room_member(text) to authenticated;
grant execute on function public.join_room(text, text) to authenticated;
grant execute on function public.cleanup_expired_room_messages() to authenticated;

drop policy if exists "Visitors can create rooms" on public.rooms;
drop policy if exists "Visitors can read rooms" on public.rooms;
drop policy if exists "Visitors can update room content" on public.rooms;
drop policy if exists "Room creators can create rooms" on public.rooms;
drop policy if exists "Room members can read rooms" on public.rooms;
drop policy if exists "Room members can update room content" on public.rooms;
create policy "Room creators can create rooms"
  on public.rooms for insert to authenticated
  with check (created_by = auth.uid());
create policy "Room members can read rooms"
  on public.rooms for select to authenticated
  using (public.is_room_member(room_code));
create policy "Room members can update room content"
  on public.rooms for update to authenticated
  using (public.is_room_member(room_code))
  with check (char_length(code_content) <= 200000);

drop policy if exists "Room members can read memberships" on public.room_members;
create policy "Room members can read memberships"
  on public.room_members for select to authenticated
  using (public.is_room_member(room_code));

drop policy if exists "Room members can read snapshots" on public.room_snapshots;
drop policy if exists "Room members can create snapshots" on public.room_snapshots;
create policy "Room members can read snapshots"
  on public.room_snapshots for select to authenticated
  using (public.is_room_member(room_code));
create policy "Room members can create snapshots"
  on public.room_snapshots for insert to authenticated
  with check (public.is_room_member(room_code) and created_by = auth.uid());

drop policy if exists "Room members can read files" on public.room_files;
drop policy if exists "Room members can register files" on public.room_files;
drop policy if exists "File owners can remove files" on public.room_files;
create policy "Room members can read files"
  on public.room_files for select to authenticated
  using (public.is_room_member(room_code));
create policy "Room members can register files"
  on public.room_files for insert to authenticated
  with check (public.is_room_member(room_code) and created_by = auth.uid());
create policy "File owners can remove files"
  on public.room_files for delete to authenticated
  using (public.is_room_member(room_code) and created_by = auth.uid());

drop policy if exists "Room members can read recent messages" on public.room_messages;
drop policy if exists "Room members can send messages" on public.room_messages;
create policy "Room members can read recent messages"
  on public.room_messages for select to authenticated
  using (
    public.is_room_member(room_code)
    and created_at >= now() - interval '24 hours'
  );
create policy "Room members can send messages"
  on public.room_messages for insert to authenticated
  with check (
    public.is_room_member(room_code)
    and user_id = auth.uid()
    and exists (
      select 1
      from public.room_members
      where room_code = room_messages.room_code
        and user_id = auth.uid()
        and display_name = room_messages.display_name
    )
    and char_length(body) between 1 and 2000
  );

insert into storage.buckets (id, name, public, file_size_limit)
values ('room-files', 'room-files', false, 10485760)
on conflict (id) do update
set public = false, file_size_limit = 10485760;

drop policy if exists "Room members can download room files" on storage.objects;
drop policy if exists "Room members can upload room files" on storage.objects;
drop policy if exists "File owners can delete room files" on storage.objects;
create policy "Room members can download room files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'room-files'
    and public.is_room_member((storage.foldername(name))[1])
  );
create policy "Room members can upload room files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'room-files'
    and public.is_room_member((storage.foldername(name))[1])
  );
create policy "File owners can delete room files"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'room-files'
    and owner_id = auth.uid()::text
    and public.is_room_member((storage.foldername(name))[1])
  );

drop policy if exists "Room members can use private realtime channels" on realtime.messages;
create policy "Room members can use private realtime channels"
  on realtime.messages for all to authenticated
  using (
    public.is_room_member(split_part(realtime.topic(), ':', 2))
  )
  with check (
    public.is_room_member(split_part(realtime.topic(), ':', 2))
  );
