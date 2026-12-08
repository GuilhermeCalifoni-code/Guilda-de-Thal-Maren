alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check(role in ('player','gm','admin','super_admin'));
create or replace function private.create_profile() returns trigger language plpgsql security definer set search_path='' as $$
declare assigned_role text;
begin
 if new.raw_app_meta_data->>'guild_managed' is distinct from 'true' then
   raise exception 'Guild access is by administrator provisioning only' using errcode='42501';
 end if;
 assigned_role := coalesce(new.raw_app_meta_data->>'guild_role','player');
 if assigned_role not in ('player','gm','admin','super_admin') then raise exception 'Invalid guild role'; end if;
 insert into public.profiles(id,display_name,role) values(new.id,coalesce(nullif(left(trim(new.raw_user_meta_data->>'display_name'),80),''),'Aventureiro'),assigned_role);
 return new;
end;
$$;
revoke all on function private.create_profile() from public, anon, authenticated;
create table public.account_admin_audit (
 id bigint generated always as identity primary key,
 actor_id uuid not null,
 target_id uuid,
 action text not null check(action in ('create','password_reset')),
 created_at timestamptz not null default now()
);
alter table public.account_admin_audit enable row level security;
revoke all on public.account_admin_audit from public,anon,authenticated;
grant insert,select on public.account_admin_audit to service_role;
grant usage,select on sequence public.account_admin_audit_id_seq to service_role;
grant select,update on public.profiles to service_role;