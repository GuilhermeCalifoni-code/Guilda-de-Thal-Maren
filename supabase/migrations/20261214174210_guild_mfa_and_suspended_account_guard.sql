-- Require verified MFA when enrolled, and reject suspended accounts on Guild RPCs and RLS reads.
create or replace function private.guild_role() returns text language sql stable security definer set search_path='' as $fn$
select p.role from public.profiles p join auth.users u on u.id=p.id
where p.id=auth.uid() and u.email_confirmed_at is not null
and (u.banned_until is null or u.banned_until<=now())
and (coalesce(auth.jwt()->>'aal','')='aal2' or not exists(select 1 from auth.mfa_factors f where f.user_id=u.id and f.status='verified'))
$fn$;
