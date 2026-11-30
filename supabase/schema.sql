create table public.rooms (
  room_code text primary key
    check (room_code ~ '^[A-HJ-NP-Z2-9]{10}$'),
  host_display_name text not null
    check (char_length(host_display_name) between 1 and 30),
  created_at timestamptz not null default now()
);

alter table public.rooms enable row level security;

revoke all on table public.rooms from anon, authenticated;
grant insert on table public.rooms to anon, authenticated;

create policy "Visitors can create rooms"
  on public.rooms
  for insert
  to anon, authenticated
  with check (
    char_length(host_display_name) between 1 and 30
  );
