create or replace function private.create_profile() returns trigger language plpgsql security definer set search_path='' as $$
declare account auth.users%rowtype; assigned_role text;
begin
 select * into account from auth.users where id=new.id;
 if not found then return null; end if;
 if account.raw_app_meta_data->>'guild_managed' is distinct from 'true' then
   raise exception 'Guild access is by administrator provisioning only' using errcode='42501';
 end if;
 assigned_role := coalesce(account.raw_app_meta_data->>'guild_role','player');
 if assigned_role not in ('player','gm','admin','super_admin') then raise exception 'Invalid guild role'; end if;
 insert into public.profiles(id,display_name,role) values(account.id,coalesce(nullif(left(trim(account.raw_user_meta_data->>'display_name'),80),''),'Aventureiro'),assigned_role);
 return null;
end;
$$;
revoke all on function private.create_profile() from public, anon, authenticated;
drop trigger thalmaren_create_profile on auth.users;
create constraint trigger thalmaren_create_profile after insert on auth.users deferrable initially deferred for each row execute function private.create_profile();