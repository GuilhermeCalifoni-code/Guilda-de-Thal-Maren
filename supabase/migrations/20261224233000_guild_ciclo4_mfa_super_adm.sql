-- Ciclo 4: segundo fator obrigatório para o Super ADM.
-- APLIQUE SÓ DEPOIS que todos os Super ADM cadastrarem o autenticador, o front do
-- ciclo 4 estiver no ar e a Edge Function guild-accounts do ciclo 4 estiver publicada:
-- a versão antiga da função ainda atende Super ADM sem autenticador.
-- A transação é controlada pelo executor da migração.
--
-- Super ADM sem fator verificado passa a ser tratado como quem tem o fator pendente:
-- lê o próprio perfil e cadastra o fator (o cadastro é do Supabase Auth e não passa por
-- guild_role), mas nenhuma função nem leitura protegida da Guilda responde.
--
-- Emergência (desliga no banco, no site e na Edge Function de uma vez):
--   create or replace function private.guild_mfa_required() returns boolean
--    language sql stable security definer set search_path='' as $$select false$$;

do $$
declare ready int; missing int;
begin
 -- Conta suspensa ou sem e-mail confirmado não administra (ver private.guild_role).
 -- Só TOTP conta: é o único fator que a tela de entrada do site sabe confirmar.
 select count(*) filter (where f.ok),count(*) filter (where not f.ok) into ready,missing
 from public.profiles p join auth.users u on u.id=p.id
 cross join lateral (select exists(select 1 from auth.mfa_factors m
   where m.user_id=u.id and m.status::text='verified' and m.factor_type::text='totp') as ok) f
 where p.role='super_admin' and u.email_confirmed_at is not null
   and (u.banned_until is null or u.banned_until<=now());
 if ready=0 then
   raise exception 'MFA obrigatório não aplicado: nenhum Super ADM ativo tem o autenticador confirmado. Cadastre o fator antes. Nada foi alterado.';
 end if;
 if missing>0 then
   raise warning '% Super ADM ativo(s) sem autenticador só voltam a administrar depois de cadastrá-lo.',missing;
 end if;
end $$;

-- Diz se a exigência está ligada. O front e a Edge Function perguntam aqui; enquanto a
-- função não existe (PGRST202), a exigência está desligada.
create function private.guild_mfa_required() returns boolean
 language sql stable security definer set search_path='' as $$select true$$;
revoke all on function private.guild_mfa_required() from public,anon,authenticated,service_role;
grant usage on schema private to service_role;
grant execute on function private.guild_mfa_required() to authenticated,service_role;
create function public.guild_mfa_required() returns boolean
 language sql stable security invoker set search_path='' as $$select private.guild_mfa_required()$$;
revoke all on function public.guild_mfa_required() from public,anon,authenticated,service_role;
grant execute on function public.guild_mfa_required() to authenticated,service_role;

-- Cópia da definição de 20261214174210; acrescenta só a última condição.
create or replace function private.guild_role() returns text language sql stable security definer set search_path='' as $fn$
select p.role from public.profiles p join auth.users u on u.id=p.id
where p.id=auth.uid() and u.email_confirmed_at is not null
and (u.banned_until is null or u.banned_until<=now())
and (coalesce(auth.jwt()->>'aal','')='aal2' or not exists(select 1 from auth.mfa_factors f where f.user_id=u.id and f.status='verified'))
and (p.role<>'super_admin' or not private.guild_mfa_required() or exists(select 1 from auth.mfa_factors f where f.user_id=u.id and f.status='verified'))
$fn$;

notify pgrst,'reload schema';
