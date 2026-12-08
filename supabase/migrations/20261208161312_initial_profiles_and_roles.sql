create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null default 'Aventureiro' check (char_length(display_name) between 1 and 80),
 role text not null default 'player' check (role in ('player','gm','admin')),
 created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update(display_name) on public.profiles to authenticated;
create policy profiles_read_own on public.profiles for select to authenticated using ((select auth.uid())=id);
create policy profiles_update_own on public.profiles for update to authenticated using ((select auth.uid())=id) with check ((select auth.uid())=id);
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create function private.create_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,display_name) values(new.id,coalesce(nullif(left(trim(new.raw_user_meta_data->>'display_name'),80),''),'Aventureiro'));
 return new;
end;
$$;
revoke all on function private.create_profile() from public, anon, authenticated;
create trigger thalmaren_create_profile after insert on auth.users for each row execute function private.create_profile();
insert into public.profiles(id,display_name) select id,coalesce(nullif(left(trim(raw_user_meta_data->>'display_name'),80),''),'Aventureiro') from auth.users on conflict(id) do nothing;
