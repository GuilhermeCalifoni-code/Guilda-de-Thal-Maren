-- Ciclo 4, segundo fator obrigatório: executar em banco local/de teste com a migração
-- 20261224233000 aplicada (psql -v ON_ERROR_STOP=1 -f ...). Não executar em produção.
-- Ela só se aplica com um Super ADM ativo de fator confirmado: crie um antes.
-- rodada-4.sql usa um Super ADM sem fator; rode-o antes desta migração.
-- Contas fictícias; tudo é revertido no fim.
begin;
set constraints all immediate;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('c4f00000-0000-4000-8000-00000000000'||n)::uuid $$;
create function pg_temp.entrar(n int,aal text) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal',aal)::text,true) $$;
create function pg_temp.err(comando text) returns text language plpgsql as $$
begin
  execute comando;
  return null;
exception when others then return sqlerrm;
end $$;

-- 1 Super ADM sem fator, 2 com fator, 3 com fator não confirmado, 4 ADM sem fator, 5 jogador.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'c4f-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case when n<=3 then 'super_admin' when n=4 then 'admin' else 'player' end),jsonb_build_object('display_name','C4F '||n)
from generate_series(1,5) n;
insert into auth.mfa_factors(id,user_id,friendly_name,factor_type,status,created_at,updated_at) values
  (pg_temp.id(8),pg_temp.id(2),'C4','totp','verified',now(),now()),
  (pg_temp.id(9),pg_temp.id(3),'C4','totp','unverified',now(),now());

set local role authenticated;
do $$
declare n int; negado text:='Acesso não autorizado';
begin
  foreach n in array array[1,3] loop
    perform pg_temp.entrar(n,'aal1');
    if pg_temp.err('select public.guild_member_list()') is distinct from 'Acesso administrativo necessário'
       or pg_temp.err($q$select public.guild_action('credit_set','{}')$q$) is distinct from negado
       or pg_temp.err($q$select public.guild_edit('mission_cancel','{}')$q$) is distinct from negado
       or pg_temp.err($q$select public.guild_extra('sheet_review','{}')$q$) is distinct from negado
       or pg_temp.err('select public.guild_credits_ensure()') is distinct from negado then raise exception 'FAIL 1: conta % administrou',n; end if;
    if exists(select 1 from public.account_admin_audit) or exists(select 1 from public.guild_items) then raise exception 'FAIL 1: conta % leu dados',n; end if;
    -- O que não pode trancar: o próprio perfil e saber que a exigência está ligada.
    if (select role from public.profiles where id=auth.uid()) is distinct from 'super_admin' or not public.guild_mfa_required() then
      raise exception 'FAIL 2: conta % não chega ao cadastro',n; end if;
  end loop;
  raise notice 'PASS 1: Super ADM sem fator confirmado não administra nem lê';
  raise notice 'PASS 2: mas lê o próprio perfil e sabe que precisa cadastrar';

  perform pg_temp.entrar(1,'aal2');
  if private.guild_role() is not null then raise exception 'FAIL 3: aal2 sem fator'; end if;
  perform pg_temp.entrar(2,'aal1');
  if private.guild_role() is not null then raise exception 'FAIL 3: fator pendente'; end if;
  perform pg_temp.entrar(2,'aal2');
  if private.guild_role() is distinct from 'super_admin' or pg_temp.err('select public.guild_member_list()') is not null then raise exception 'FAIL 3: com fator e aal2'; end if;
  raise notice 'PASS 3: com fator, exige aal2 e administra normalmente';

  perform pg_temp.entrar(4,'aal1');
  if private.guild_role() is distinct from 'admin' then raise exception 'FAIL 4: ADM'; end if;
  perform pg_temp.entrar(5,'aal1');
  if private.guild_role() is distinct from 'player' then raise exception 'FAIL 4: jogador'; end if;
  raise notice 'PASS 4: os outros cargos não mudam';
end $$;
reset role;

-- Cadastrou e confirmou: volta a administrar sem mais nada.
update auth.mfa_factors set status='verified' where id=pg_temp.id(9);
set local role authenticated;
do $$
begin
  perform pg_temp.entrar(3,'aal2');
  if private.guild_role() is distinct from 'super_admin' then raise exception 'FAIL 5: cadastro não liberou'; end if;
  raise notice 'PASS 5: confirmar o fator libera';
end $$;
reset role;

-- Botão de emergência descrito na migração.
create or replace function private.guild_mfa_required() returns boolean
 language sql stable security definer set search_path='' as $$select false$$;
set local role authenticated;
do $$
begin
  perform pg_temp.entrar(1,'aal1');
  if private.guild_role() is distinct from 'super_admin' or public.guild_mfa_required() then raise exception 'FAIL 6: emergência'; end if;
  perform pg_temp.entrar(2,'aal1');
  if private.guild_role() is not null then raise exception 'FAIL 6: a emergência dispensou quem tem fator'; end if;
  raise notice 'PASS 6: a emergência desliga só a exigência nova';
end $$;
reset role;

do $$
declare f regprocedure;
begin
  foreach f in array array['private.guild_mfa_required()','public.guild_mfa_required()','private.guild_role()']::regprocedure[] loop
    if not exists(select 1 from pg_proc p where p.oid=f and p.proconfig=array['search_path=""'] and p.prosecdef=(p.pronamespace='private'::regnamespace))
       or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0)
       or has_function_privilege('anon',f,'EXECUTE') or not has_function_privilege('authenticated',f,'EXECUTE')
       or (f::text like '%mfa_required%' and not has_function_privilege('service_role',f,'EXECUTE')) then
      raise exception 'FAIL 7: % com search_path ou permissão errada',f; end if;
  end loop;
  raise notice 'PASS 7: search_path vazio e permissões';
end $$;

rollback;
